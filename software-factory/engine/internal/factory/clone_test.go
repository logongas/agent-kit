package factory

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"testing/synctest"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/fakes"

	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/infra"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
)

// fixWarning es el aviso del arreglo del clon roto.
const fixWarning = "se vacía y se vuelve a clonar"

// requireNoFix falla si Start ha arreglado el clon de e.
func requireNoFix(t *testing.T, e *startEnv, f *factory) {
	t.Helper()
	if f.ws.FixCause() != nil || strings.Contains(e.logs.String(), fixWarning) {
		t.Errorf("Start ha arreglado el clon (%v):\n%s", f.ws.FixCause(), e.logs)
	}
}

// gitState es lo que dice git de un repositorio: HEAD, las refs y el índice.
func gitState(t *testing.T, dir string) string {
	t.Helper()
	return setupGit(t, dir, "rev-parse", "HEAD") + "\n" +
		setupGit(t, dir, "for-each-ref") + "\n" +
		setupGit(t, dir, "ls-files", "--stage")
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
			entries, err := os.ReadDir(e.clone)
			if err != nil {
				t.Fatal(err)
			}
			for _, entry := range entries {
				if err := os.RemoveAll(filepath.Join(e.clone, entry.Name())); err != nil {
					t.Fatal(err)
				}
			}
		}},
		{"sin origin", "el clon no tiene remoto origin", func(t *testing.T, e *startEnv) {
			setupGit(t, e.clone, "remote", "remove", "origin")
		}},
		{"origin/<rama> no llega al clon con la rama en GitHub", "origin/develop no está en el clon ya traído", func(t *testing.T, e *startEnv) {
			setupGit(t, e.clone, "config", "remote.origin.fetch", "+refs/heads/main:refs/remotes/origin/main")
			setupGit(t, e.clone, "update-ref", "-d", "refs/remotes/origin/develop")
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
			if f.ws.FixCause() == nil || !strings.Contains(fixLine(e.logs.String()), tc.want) {
				t.Errorf("Start no dice que ha arreglado el clon por %q (%v):\n%s", tc.want, f.ws.FixCause(), e.logs)
			}
			if after := gitState(t, outer); after != before {
				t.Errorf("el repositorio de fuera ha cambiado:\n%s\nantes:\n%s", after, before)
			}
		})
	}
}

// deleteOnFetch es el proc.Runner de la factoría que, al primer git fetch, borra la rama de
// desarrollo en origin: se borra en GitHub entre la primera mirada de la rama y la segunda.
type deleteOnFetch struct {
	proc.Runner
	t      *testing.T
	origin string
	once   *sync.Once
}

func (r deleteOnFetch) Run(ctx context.Context, c proc.Cmd) (proc.Result, error) {
	if c.Name == "git" && slices.Contains(c.Args, "fetch") {
		r.once.Do(func() {
			if _, err := fakes.RunGit(ctx, r.origin, "update-ref", "-d", "refs/heads/develop"); err != nil {
				r.t.Error(err)
			}
		})
	}
	return r.Runner.Run(ctx, c)
}

// isLook dice si c es una mirada de una rama en GitHub, un git ls-remote.
func isLook(c proc.Cmd) bool {
	return c.Name == "git" && len(c.Args) > 0 && c.Args[0] == "ls-remote"
}

// lookCounter es el proc.Runner de la factoría que cuenta las miradas y que, con fail, hace que la
// número fail no llegue a GitHub.
type lookCounter struct {
	proc.Runner
	n    *int
	fail int
}

func (r lookCounter) Run(ctx context.Context, c proc.Cmd) (proc.Result, error) {
	if isLook(c) {
		*r.n++
		if *r.n == r.fail {
			return proc.Result{}, errors.New("GitHub no responde")
		}
	}
	return r.Runner.Run(ctx, c)
}

// countLooks cuenta en lo que devuelve las miradas de la factoría de e; fail es la de lookCounter.
func countLooks(e *startEnv, fail int) *int {
	n := new(int)
	e.run.wrap(func(r proc.Runner) proc.Runner { return lookCounter{Runner: r, n: n, fail: fail} })
	return n
}

// seenAt es el proc.Runner de la factoría que hace que las miradas de url respondan como las de
// origin: GitHub dice que tiene la rama, pero de url no se puede clonar.
type seenAt struct {
	proc.Runner
	url, origin string
}

func (r seenAt) Run(ctx context.Context, c proc.Cmd) (proc.Result, error) {
	if isLook(c) {
		c.Args = slices.Clone(c.Args)
		if i := slices.Index(c.Args, r.url); i >= 0 {
			c.Args[i] = r.origin
		}
	}
	return r.Runner.Run(ctx, c)
}

// startFrom es la factoría de e que clona de url, un sitio del que no se puede clonar, con la rama
// de desarrollo en GitHub.
func startFrom(t *testing.T, e *startEnv, url string) *factory {
	t.Helper()
	e.run.wrap(func(r proc.Runner) proc.Runner { return seenAt{Runner: r, url: url, origin: e.origin} })
	return e.factoryFrom(t, Options{}, "", url)
}

// La rama está en GitHub al mirarla y ya no al traer el clon: se espera sin arreglo.
func TestStartWaitsWithoutTheFixIfTheBranchIsGone(t *testing.T) {
	e := newStartEnv(t)
	f := e.factory(t, Options{RunOnce: true}, "")
	e.run.wrap(func(r proc.Runner) proc.Runner {
		return deleteOnFetch{Runner: r, t: t, origin: e.origin, once: &sync.Once{}}
	})
	looks := countLooks(e, 0)

	err := f.Start(t.Context())
	if !errors.Is(err, infra.ErrWouldWait) || !strings.Contains(err.Error(), "la rama de desarrollo develop no existe en GitHub") {
		t.Fatalf("Start = %v; se esperaba infra.ErrWouldWait porque la rama no existe", err)
	}
	if *looks != 2 {
		t.Errorf("%d miradas de la rama, se esperaban 2", *looks)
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
	if err == nil || errors.Is(err, infra.ErrWouldWait) || !strings.Contains(err.Error(), "la carpeta de trabajo es de otro repositorio (origin "+other) {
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
			if err == nil || errors.Is(err, infra.ErrWouldWait) || !strings.Contains(err.Error(), "no es una carpeta") || !strings.Contains(err.Error(), "(antes: ") {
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
	if err == nil || errors.Is(err, infra.ErrWouldWait) || !strings.Contains(err.Error(), "no se puede usar ni rehacer") ||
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
	f := startFrom(t, e, t.TempDir()) // no es un repositorio: el reclonado falla sin clase

	err := f.Start(t.Context())
	if err == nil || errors.Is(err, infra.ErrWouldWait) || !strings.Contains(err.Error(), "ni tras volver a clonarlo") ||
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
		f := startFrom(t, e, "http://127.0.0.1:1/repo.git")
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

// oldWorktree deja en el clon de e el worktree de un issue en el bucle, con cambios sin commit, y
// devuelve su carpeta.
func oldWorktree(t *testing.T, e *startEnv) string {
	t.Helper()
	n := e.issueIn(colPending)
	dir := e.worktree(n)
	setupGit(t, e.clone, "worktree", "add", "-q", "-b", issueBranch(n), dir, "origin/develop")
	leaveChanges(t, dir)
	return dir
}

// requireWorktreeKept falla si la carpeta dir del worktree sigue o no como dice kept.
func requireWorktreeKept(t *testing.T, dir string, kept bool) {
	t.Helper()
	_, err := os.Stat(dir)
	if (err == nil) != kept {
		t.Errorf("el worktree %s: %v; se esperaba que siguiera: %v", dir, err, kept)
	}
}

// Los worktrees de un clon que se vuelve a clonar se borran: el nuevo no los conoce. Sin arreglo, se
// quedan.
func TestStartRemovesTheWorktreesOnlyAfterTheFix(t *testing.T) {
	for _, tc := range []struct {
		name   string
		broken bool
	}{
		{"con arreglo", true},
		{"sin arreglo", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newStartEnv(t)
			dir := oldWorktree(t, e)
			if tc.broken {
				setupGit(t, e.clone, "remote", "remove", "origin")
			}
			if _, err := e.start(t); err != nil {
				t.Fatal(err)
			}
			requireWorktreeKept(t, dir, !tc.broken)
			if got := strings.Contains(e.logs.String(), "se borra un worktree de un clon que ya no está"); got != tc.broken {
				t.Errorf("aviso del borrado del worktree = %v, se esperaba %v:\n%s", got, tc.broken, e.logs)
			}
		})
	}
}

// El arreglo del clon no se repite tras una espera de waitReady: el intento siguiente no vuelve a
// clonar.
func TestStartDoesNotCloneAgainAfterAWait(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		ctx, cancel := context.WithTimeout(t.Context(), time.Hour)
		defer cancel()
		e := newStartEnv(t)
		dir := oldWorktree(t, e)
		setupGit(t, e.clone, "remote", "remove", "origin")
		e.agents.Errs["CheckSetup"] = []error{errors.New("falta el login de Claude")}
		f := e.factory(t, Options{}, "")
		done := make(chan error, 1)
		go func() { done <- f.Start(ctx) }()

		synctest.Wait()
		if logs := e.logs.String(); !strings.Contains(logs, "falta el login de Claude") {
			t.Fatalf("el log no dice que espera el login de Claude:\n%s", logs)
		}
		<-time.After(e.cfg.Wait)
		if err := <-done; err != nil {
			t.Fatal(err)
		}
		requireWorktreeKept(t, dir, false)
		if n := strings.Count(e.logs.String(), fixWarning); n != 1 {
			t.Errorf("%d arreglos, se esperaba 1:\n%s", n, e.logs)
		}
	})
}
