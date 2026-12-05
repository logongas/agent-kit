package factory

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"testing/synctest"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/config"
	"github.com/logongas/agent-kit/software-factory/engine/internal/git"
	"github.com/logongas/agent-kit/software-factory/engine/internal/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/proc"
	"github.com/logongas/agent-kit/software-factory/engine/internal/sandbox"
)

// fixWarning es el aviso del arreglo del clon roto.
const fixWarning = "se vacía y se vuelve a clonar"

// requireNoFix falla si Start ha arreglado el clon de e.
func requireNoFix(t *testing.T, e *startEnv, f *factory) {
	t.Helper()
	if f.fix.cause != nil || strings.Contains(e.logs.String(), fixWarning) {
		t.Errorf("Start ha arreglado el clon (%v):\n%s", f.fix.cause, e.logs)
	}
}

// gitState es lo que dice git de un repositorio: HEAD, las refs y el índice.
func gitState(t *testing.T, dir string) string {
	t.Helper()
	return setupGit(t, dir, "rev-parse", "HEAD") + "\n" +
		setupGit(t, dir, "for-each-ref") + "\n" +
		setupGit(t, dir, "ls-files", "--stage")
}

func TestClassifyClone(t *testing.T) {
	remote := &git.RemoteError{Cmd: "git fetch", Err: errors.New("unable to access")}
	for _, tc := range []struct {
		name     string
		err      error
		stopping bool
		want     cloneClass
	}{
		{"sin error", nil, false, cloneReady},
		{"sin error y con la parada", nil, true, cloneReady},
		{"con la parada", remote, true, cloneStopped},
		{"--run-once que tendría que esperar", fmt.Errorf("%w: preparar el clon: %w", errWouldWait, remote), false, cloneStopped},
		{"fatal", &fatalError{errors.New("de otro repositorio")}, false, cloneFatal},
		{"sin clase", errors.New("git status: exit status 128"), false, cloneBroken},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := classifyClone(tc.err, tc.stopping); got != tc.want {
				t.Errorf("classifyClone = %d, se esperaba %d", got, tc.want)
			}
		})
	}
}

// lockIndex deja en el clon de e un index.lock, como el de un git que se cayó a medias: falla toda
// orden que escribe el índice.
func lockIndex(t *testing.T, e *startEnv) {
	t.Helper()
	if err := os.WriteFile(filepath.Join(e.clone, ".git", "index.lock"), nil, 0o600); err != nil {
		t.Fatal(err)
	}
}

// brokenClone es una prueba del arreglo: breakClone rompe el clon y want es lo que dice el aviso
// del error que lleva al arreglo.
type brokenClone struct {
	name       string
	want       string
	breakClone func(t *testing.T, e *startEnv)
}

// brokenClones son las pruebas de lo que lleva al arreglo del clon.
func brokenClones() []brokenClone {
	return []brokenClone{
		{".git vacío", "git config --local", func(t *testing.T, e *startEnv) {
			git := filepath.Join(e.clone, ".git")
			if err := os.RemoveAll(git); err != nil {
				t.Fatal(err)
			}
			if err := os.Mkdir(git, 0o700); err != nil {
				t.Fatal(err)
			}
		}},
		{"clon vacío", "git config --local", func(t *testing.T, e *startEnv) {
			if err := emptyDir(e.clone); err != nil {
				t.Fatal(err)
			}
		}},
		{"sin origin", "el clon no tiene remoto origin", func(t *testing.T, e *startEnv) {
			setupGit(t, e.clone, "remote", "remove", "origin")
		}},
		{"origin/<rama> no llega al clon con la rama en GitHub", "origin/develop no está en el clon ya traído", func(t *testing.T, e *startEnv) {
			setupGit(t, e.clone, "config", "remote.origin.fetch", "+refs/heads/main:refs/remotes/origin/main")
			setupGit(t, e.clone, "update-ref", "-d", "refs/remotes/origin/develop")
		}},
		{"ResetHard que falla", "git reset --hard", func(t *testing.T, e *startEnv) {
			lockIndex(t, e)
		}},
		{"HEAD separado y SwitchDev que falla", "antes no se pudo volver a la rama de desarrollo", func(t *testing.T, e *startEnv) {
			setupGit(t, e.clone, "switch", "-q", "--detach", "origin/develop")
			lockIndex(t, e)
		}},
		{"MergeAbort que falla", "git merge --abort", func(t *testing.T, e *startEnv) {
			head := setupGit(t, e.clone, "rev-parse", "HEAD")
			if err := os.WriteFile(filepath.Join(e.clone, ".git", "MERGE_HEAD"), []byte(head+"\n"), 0o600); err != nil {
				t.Fatal(err)
			}
			lockIndex(t, e)
		}},
	}
}

// outerRepo hace de la carpeta de trabajo de e un repositorio con un commit y con origin en el
// bare de e, y devuelve la carpeta.
func outerRepo(t *testing.T, e *startEnv) string {
	t.Helper()
	outer := e.cfg.Dir
	if err := os.WriteFile(filepath.Join(outer, "fuera.txt"), []byte("fuera\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	setupGit(t, outer, "init", "-q", "-b", "main")
	setupGit(t, outer, "add", "fuera.txt")
	setupGit(t, outer, "commit", "-q", "-m", "fuera")
	setupGit(t, outer, "remote", "add", "origin", e.origin)
	setupGit(t, outer, "fetch", "-q", "origin")
	return outer
}

// fixLine es la línea del log del aviso del arreglo, o "".
func fixLine(logs string) string {
	for line := range strings.Lines(logs) {
		if strings.Contains(line, fixWarning) {
			return line
		}
	}
	return ""
}

// La carpeta de trabajo va dentro de otro repositorio, con origin en el mismo bare: sin el techo de
// git, las órdenes del clon roto irían contra él. El arreglo no lo toca.
func TestStartRemakesABrokenClone(t *testing.T) {
	for _, tc := range brokenClones() {
		t.Run(tc.name, func(t *testing.T) {
			e := newStartEnv(t)
			outer := outerRepo(t, e)
			before := gitState(t, outer)
			tc.breakClone(t, e)

			f, err := e.start(t)
			if err != nil {
				t.Fatal(err)
			}
			requireCleanOnDev(t, e.testEnv)
			if f.fix.cause == nil || !strings.Contains(fixLine(e.logs.String()), tc.want) {
				t.Errorf("Start no dice que ha arreglado el clon por %q (%v):\n%s", tc.want, f.fix.cause, e.logs)
			}
			if after := gitState(t, outer); after != before {
				t.Errorf("el repositorio de fuera ha cambiado:\n%s\nantes:\n%s", after, before)
			}
		})
	}
}

// deleteOnFetch es el proc.Runner de la factoría que, al primer git fetch, borra la rama de
// desarrollo en api: se borra en GitHub entre la primera mirada de BranchExists y la segunda.
type deleteOnFetch struct {
	proc.Runner
	t    *testing.T
	api  string
	once *sync.Once
}

func (r deleteOnFetch) Run(ctx context.Context, c proc.Cmd) (proc.Result, error) {
	if c.Name == "git" && slices.Contains(c.Args, "fetch") {
		r.once.Do(func() {
			if _, err := runGit(ctx, r.api, "update-ref", "-d", "refs/heads/develop"); err != nil {
				r.t.Error(err)
			}
		})
	}
	return r.Runner.Run(ctx, c)
}

// La rama está en GitHub al mirarla y ya no al traer el clon: se espera sin arreglo.
func TestStartWaitsWithoutTheFixIfTheBranchIsGone(t *testing.T) {
	e := newStartEnv(t)
	api := filepath.Join(t.TempDir(), "api.git")
	setupGit(t, e.work, "clone", "-q", "--bare", e.origin, api)
	e.gh.origin = api
	setupGit(t, e.work, "push", "-q", "origin", "--delete", "develop")
	f := e.factory(t, Options{RunOnce: true}, "")
	f.run = deleteOnFetch{Runner: f.run, t: t, api: api, once: &sync.Once{}}

	err := f.Start(t.Context())
	if !errors.Is(err, errWouldWait) || !strings.Contains(err.Error(), "la rama de desarrollo develop no existe en GitHub") {
		t.Fatalf("Start = %v; se esperaba errWouldWait porque la rama no existe", err)
	}
	if n := countCalls(e.gh.calls, "BranchExists"); n != 2 {
		t.Errorf("BranchExists %d veces, se esperaban 2: %q", n, e.gh.calls)
	}
	requireNoFix(t, e, f)
}

func TestStartStopsOnACloneOfAnotherRepository(t *testing.T) {
	e := newStartEnv(t)
	other := filepath.Join(t.TempDir(), "otro.git")
	setupGit(t, e.work, "clone", "-q", "--bare", e.origin, other)
	commit(t, e.work, "del otro", map[string]string{"otro.txt": "otro\n"})
	setupGit(t, e.work, "push", "-q", other, "HEAD:refs/heads/develop")
	setupGit(t, e.clone, "remote", "set-url", "origin", other)
	before := gitState(t, e.clone)

	_, err := e.start(t)
	if err == nil || errors.Is(err, errWouldWait) || !strings.Contains(err.Error(), "la carpeta de trabajo es de otro repositorio (origin "+other) {
		t.Fatalf("Start = %v; se esperaba un error fatal de otro repositorio", err)
	}
	if after := gitState(t, e.clone); after != before {
		t.Errorf("Start ha tocado el clon:\n%s\nantes:\n%s", after, before)
	}
	if strings.Contains(e.logs.String(), fixWarning) {
		t.Errorf("Start ha intentado arreglar el clon:\n%s", e.logs)
	}
}

// moveClone lleva el clon de e a otra carpeta, que devuelve.
func moveClone(t *testing.T, e *startEnv) string {
	t.Helper()
	target := filepath.Join(t.TempDir(), "clon")
	if err := os.Rename(e.clone, target); err != nil {
		t.Fatal(err)
	}
	return target
}

func TestStartUsesALinkToAHealthyClone(t *testing.T) {
	e := newStartEnv(t)
	if err := os.Symlink(moveClone(t, e), e.clone); err != nil {
		t.Fatal(err)
	}
	f, err := e.start(t)
	if err != nil {
		t.Fatal(err)
	}
	requireCleanOnDev(t, e.testEnv)
	requireNoFix(t, e, f)
}

// Si el clon no se puede usar y en su sitio hay un enlace o un fichero, el arreglo para sin tocarlo.
func TestStartDoesNotEmptyACloneThatIsNotAFolder(t *testing.T) {
	for _, tc := range []struct {
		name    string
		replace func(t *testing.T, clone, target string)
	}{
		{"enlace a un clon roto", func(t *testing.T, clone, target string) {
			setupGit(t, target, "remote", "remove", "origin")
			if err := os.Symlink(target, clone); err != nil {
				t.Fatal(err)
			}
		}},
		{"enlace que se apunta a sí mismo", func(t *testing.T, clone, _ string) {
			if err := os.Symlink(clone, clone); err != nil {
				t.Fatal(err)
			}
		}},
		{"fichero", func(t *testing.T, clone, _ string) {
			if err := os.WriteFile(clone, []byte("no es un clon\n"), 0o600); err != nil {
				t.Fatal(err)
			}
		}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newStartEnv(t)
			target := moveClone(t, e)
			tc.replace(t, e.clone, target)
			before := gitState(t, target)

			_, err := e.start(t)
			if err == nil || errors.Is(err, errWouldWait) || !strings.Contains(err.Error(), "no es una carpeta") || !strings.Contains(err.Error(), "(antes: ") {
				t.Fatalf("Start = %v; se esperaba un error fatal de que el clon no es una carpeta, con el de antes", err)
			}
			if fixLine(e.logs.String()) == "" {
				t.Errorf("Start no ha avisado del arreglo:\n%s", e.logs)
			}
			if after := gitState(t, target); after != before {
				t.Errorf("Start ha tocado el destino del enlace:\n%s\nantes:\n%s", after, before)
			}
			if _, err := os.Lstat(e.clone); err != nil {
				t.Errorf("Start ha quitado lo que había en el sitio del clon: %v", err)
			}
		})
	}
}

func TestStartStopsIfTheBrokenCloneCannotBeEmptied(t *testing.T) {
	if os.Geteuid() == 0 {
		t.Skip("root puede borrar en una carpeta sin permiso de escritura")
	}
	e := newStartEnv(t)
	setupGit(t, e.clone, "remote", "remove", "origin")
	info, err := os.Stat(e.clone)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.Chmod(e.clone, info.Mode()&^0o200); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := os.Chmod(e.clone, info.Mode()); err != nil {
			t.Error(err)
		}
	})

	_, err = e.start(t)
	if err == nil || errors.Is(err, errWouldWait) || !strings.Contains(err.Error(), "no se puede usar ni rehacer") ||
		!strings.Contains(err.Error(), "permission denied") || !strings.Contains(err.Error(), "(antes: ") {
		t.Fatalf("Start = %v; se esperaba un error fatal con el de vaciar y el de antes", err)
	}
	if !strings.Contains(e.logs.String(), fixWarning) {
		t.Errorf("Start no ha avisado antes de vaciar el clon:\n%s", e.logs)
	}
	if _, err := os.Stat(filepath.Join(e.clone, ".git")); err != nil {
		t.Errorf("el clon que no se podía vaciar ha perdido .git: %v", err)
	}
}

func TestStartFixesTheCloneOnlyOnce(t *testing.T) {
	e := newStartEnv(t)
	setupGit(t, e.clone, "remote", "remove", "origin")
	f := e.factory(t, Options{}, "")
	f.url = t.TempDir() // no es un repositorio: el reclonado falla sin clase

	err := f.Start(t.Context())
	if err == nil || errors.Is(err, errWouldWait) || !strings.Contains(err.Error(), "ni tras volver a clonarlo") ||
		!strings.Contains(err.Error(), "(antes: el clon no tiene remoto origin") {
		t.Fatalf("Start = %v; se esperaba un error fatal tras el arreglo", err)
	}
	if n := strings.Count(e.logs.String(), fixWarning); n != 1 {
		t.Errorf("%d arreglos, se esperaba 1:\n%s", n, e.logs)
	}
}

// Mientras git no llega a GitHub, el arreglo sigue pendiente: el intento siguiente vuelve a vaciar
// la carpeta, aunque haya quedado algo de un clon cortado, sin gastar otro arreglo.
func TestStartRepeatsTheFixWhileGitHubIsUnreachable(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		ctx, cancel := context.WithTimeout(t.Context(), time.Hour)
		defer cancel()
		e := newStartEnv(t)
		setupGit(t, e.clone, "remote", "remove", "origin")
		f := e.factory(t, Options{}, "")
		f.url = "http://127.0.0.1:1/repo.git"
		done := make(chan error, 1)
		go func() { done <- f.Start(ctx) }()

		synctest.Wait()
		if logs := e.logs.String(); !strings.Contains(logs, infraWait) || !strings.Contains(logs, "unable to access") {
			t.Fatalf("el log no dice que espera a GitHub:\n%s", logs)
		}
		leftover := filepath.Join(e.clone, "a-medias")
		if err := os.WriteFile(leftover, nil, 0o600); err != nil {
			t.Fatal(err)
		}
		<-time.After(e.cfg.Wait)
		synctest.Wait()
		if _, err := os.Stat(leftover); err == nil {
			t.Error("el segundo intento no ha vaciado lo que quedó del primero")
		}
		if n := strings.Count(e.logs.String(), fixWarning); n != 1 {
			t.Errorf("%d avisos de arreglo, se esperaba 1:\n%s", n, e.logs)
		}
		cancel()
		if err := <-done; !errors.Is(err, context.Canceled) {
			t.Errorf("Start = %v tras la parada, se esperaba context.Canceled", err)
		}
	})
}

// withSandboxes pone en e dos sandboxes de la factoría, uno en marcha y otro parado, y uno de otra
// factoría de la máquina, y devuelve el nombre de este último. El que está en marcha es de un issue
// en el bucle, con su issue-N en GitHub: sin el arreglo del clon, la limpieza del arranque lo
// conserva.
func withSandboxes(t *testing.T, e *startEnv) string {
	t.Helper()
	prefix := sandbox.Prefix(e.cfg.Repo)
	e.sbx.SetTemplate("software-factory-java-angular:0123456789ab")
	n := e.issueIn(colPending)
	e.pushOn(t, e.cfg.DevBranch, issueBranch(n), "en el issue", map[string]string{"issue.md": "issue\n"})
	running, stopped := sandbox.IssueName(prefix, n), sandbox.VerifyName(prefix, "issue-4")
	for _, p := range []struct{ name, branch string }{{running, issueBranch(n)}, {stopped, "issue-4"}} {
		if err := e.sbx.Prepare(t.Context(), p.name, p.branch, "refs/remotes/origin/develop"); err != nil {
			t.Fatal(err)
		}
	}
	if err := e.sbx.Stop(t.Context(), stopped); err != nil {
		t.Fatal(err)
	}
	other := sandbox.IssueName(sandbox.Prefix(config.Repo{Owner: "otra", Name: "repo"}), 3)
	e.sbx.boxes[other] = &fakeBox{dir: filepath.Join(t.TempDir(), "clon"), home: t.TempDir()}
	return other
}

// requireSandboxes falla si los sandboxes de la factoría de e no son want, o si no está other.
func requireSandboxes(t *testing.T, e *startEnv, other string, want int) {
	t.Helper()
	ours, err := e.sbx.Ours(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if len(ours) != want {
		t.Errorf("quedan %d sandboxes de la factoría, se esperaban %d: %v", len(ours), want, ours)
	}
	if _, ok := e.sbx.boxes[other]; !ok {
		t.Errorf("Start ha borrado el sandbox %s, de otra factoría", other)
	}
}

func TestStartRemovesTheSandboxesOnlyAfterTheFix(t *testing.T) {
	for _, tc := range []struct {
		name   string
		broken bool
		want   int
	}{
		{"con arreglo", true, 0},
		{"sin arreglo", false, 1},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newStartEnv(t)
			other := withSandboxes(t, e)
			if tc.broken {
				setupGit(t, e.clone, "remote", "remove", "origin")
			}
			if _, err := e.start(t); err != nil {
				t.Fatal(err)
			}
			requireSandboxes(t, e, other, tc.want)
			if got := strings.Contains(e.logs.String(), "se borran los sandboxes de la factoría"); got != tc.broken {
				t.Errorf("aviso del borrado de los sandboxes = %v, se esperaba %v:\n%s", got, tc.broken, e.logs)
			}
		})
	}
}

// Que hubo arreglo sobrevive a una espera de waitReady: el intento siguiente no vuelve a clonar y,
// cuando todo cuadra, se borran los sandboxes.
func TestStartRemovesTheSandboxesAfterAWait(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		ctx, cancel := context.WithTimeout(t.Context(), time.Hour)
		defer cancel()
		e := newStartEnv(t)
		other := withSandboxes(t, e)
		setupGit(t, e.clone, "remote", "remove", "origin")
		e.sbx.secrets = nil
		f := e.factory(t, Options{}, "")
		done := make(chan error, 1)
		go func() { done <- f.Start(ctx) }()

		synctest.Wait()
		if logs := e.logs.String(); !strings.Contains(logs, "secreto anthropic") {
			t.Fatalf("el log no dice que espera el login de Claude:\n%s", logs)
		}
		e.sbx.mu.Lock()
		e.sbx.secrets = []string{"anthropic"}
		e.sbx.mu.Unlock()
		<-time.After(e.cfg.Wait)
		if err := <-done; err != nil {
			t.Fatal(err)
		}
		requireSandboxes(t, e, other, 0)
		if n := strings.Count(e.logs.String(), fixWarning); n != 1 {
			t.Errorf("%d arreglos, se esperaba 1:\n%s", n, e.logs)
		}
	})
}

func TestStartWaitsToRemoveTheSandboxes(t *testing.T) {
	for _, method := range []string{"Ours", "Remove"} {
		unavailable := fmt.Errorf("sbx no responde: %w", sandbox.ErrUnavailable)
		t.Run(method, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				ctx, cancel := context.WithTimeout(t.Context(), time.Hour)
				defer cancel()
				e := newStartEnv(t)
				other := withSandboxes(t, e)
				setupGit(t, e.clone, "remote", "remove", "origin")
				e.sbx.errs[method] = []error{unavailable}
				f := e.factory(t, Options{}, "")
				done := make(chan error, 1)
				go func() { done <- f.Start(ctx) }()

				synctest.Wait()
				if logs := e.logs.String(); !strings.Contains(logs, infraWait) || !strings.Contains(logs, `operación="borrar los sandboxes de la factoría" err="sbx no responde`) {
					t.Fatalf("el log no dice que espera para borrar los sandboxes:\n%s", logs)
				}
				<-time.After(e.cfg.Wait)
				if err := <-done; err != nil {
					t.Fatal(err)
				}
				requireSandboxes(t, e, other, 0)
			})
		})
		t.Run(method+" con --run-once", func(t *testing.T) {
			e := newStartEnv(t)
			withSandboxes(t, e)
			setupGit(t, e.clone, "remote", "remove", "origin")
			e.sbx.errs[method] = []error{unavailable}
			err := e.factory(t, Options{RunOnce: true}, "").Start(t.Context())
			if !errors.Is(err, errWouldWait) || !strings.Contains(err.Error(), "borrar los sandboxes de la factoría") {
				t.Fatalf("Start = %v; se esperaba errWouldWait al borrar los sandboxes", err)
			}
		})
	}
}

// Los sandboxes se borran antes de la etiqueta y de la plantilla, que pueden tardar.
func TestStartRemovesTheSandboxesBeforeTheLabelAndTheTemplate(t *testing.T) {
	e := newStartEnv(t)
	withSandboxes(t, e)
	setupGit(t, e.clone, "remote", "remove", "origin")
	e.sbx.calls = nil
	if _, err := e.start(t); err != nil {
		t.Fatal(err)
	}
	removed := slices.IndexFunc(e.sbx.calls, func(c string) bool { return strings.HasPrefix(c, "Remove ") })
	template := slices.IndexFunc(e.sbx.calls, func(c string) bool { return strings.HasPrefix(c, "SetTemplate ") })
	if removed < 0 || template < removed || countCalls(e.sbx.calls[template:], "Remove") != 0 {
		t.Errorf("las llamadas a sbx no borran los sandboxes antes de la plantilla: %q", e.sbx.calls)
	}

	// Con la etiqueta que no se puede preparar, los sandboxes ya están borrados.
	e = newStartEnv(t)
	other := withSandboxes(t, e)
	setupGit(t, e.clone, "remote", "remove", "origin")
	e.gh.errs["EnsureLabel"] = []injected{{err: fmt.Errorf("crear la etiqueta: %w: 502", github.ErrUnavailable)}}
	err := e.factory(t, Options{RunOnce: true}, "").Start(t.Context())
	if !errors.Is(err, errWouldWait) || !strings.Contains(err.Error(), "preparar la etiqueta") {
		t.Fatalf("Start = %v; se esperaba errWouldWait en la etiqueta", err)
	}
	requireSandboxes(t, e, other, 0)
}
