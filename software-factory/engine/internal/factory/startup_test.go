package factory

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"testing/synctest"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/comment"
	"github.com/logongas/agent-kit/software-factory/engine/internal/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/lock"
	"github.com/logongas/agent-kit/software-factory/engine/internal/proc"
)

// lookPath es el proc.Runner de verdad con un LookPath que encuentra todo salvo missing, para que
// checkFatal no dependa de lo que hay instalado en la máquina.
type lookPath struct {
	proc.Runner
	missing string
}

func (r lookPath) LookPath(name string) (string, error) {
	if name == r.missing {
		return "", fmt.Errorf("%s no está en el PATH", name)
	}
	return "/usr/bin/" + name, nil
}

// logBuffer es un log que se puede leer mientras Start escribe en él desde otra goroutine.
type logBuffer struct {
	mu  sync.Mutex
	buf bytes.Buffer
}

func (b *logBuffer) Write(p []byte) (int, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.buf.Write(p)
}

func (b *logBuffer) String() string {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.buf.String()
}

// startEnv es lo que necesita una prueba de Start: los repositorios y la configuración, los fakes y
// el log.
type startEnv struct {
	*testEnv
	gh   *fakeGitHub
	sbx  *fakeSandboxes
	logs *logBuffer
	// kvm y locks hacen de /dev/kvm y de /run/lock.
	kvm, locks string
}

// newStartEnv prepara una prueba de Start en la que todo cuadra: GitHub y sbx sin nada que esperar,
// /dev/kvm con permiso y el clon del Engine ya hecho.
func newStartEnv(t *testing.T) *startEnv {
	t.Helper()
	env := newTestEnv(t)
	e := &startEnv{
		testEnv: env,
		gh:      newFakeGitHub(env.origin),
		sbx:     newFakeSandboxes(t, env.cfg.Repo, env.clone),
		logs:    &logBuffer{},
		kvm:     filepath.Join(t.TempDir(), "kvm"),
		locks:   t.TempDir(),
	}
	if err := os.WriteFile(e.kvm, nil, 0o600); err != nil {
		t.Fatal(err)
	}
	return e
}

// factory devuelve una factoría nueva de e con opts y con LookPath sin missing ("": no falta nada).
func (e *startEnv) factory(t *testing.T, opts Options, missing string) *factory {
	t.Helper()
	log := slog.New(slog.NewTextHandler(e.logs, nil))
	texts, err := comment.New()
	if err != nil {
		t.Fatal(err)
	}
	f := New(e.cfg, lookPath{Runner: proc.New(), missing: missing}, javaAngular(t), e.gh, e.sbx, texts, log, opts).(*factory)
	f.url, f.kvm, f.lockDir = e.origin, e.kvm, e.locks
	return f
}

// start lanza Start en una factoría nueva de e, sin --run-once.
func (e *startEnv) start(t *testing.T) (*factory, error) {
	t.Helper()
	f := e.factory(t, Options{}, "")
	return f, f.Start(t.Context())
}

func TestStartChecksTheToken(t *testing.T) {
	unauthorized := fmt.Errorf("leer la cuenta del token: %w, %w: 401", github.ErrUnavailable, github.ErrUnauthorized)
	for _, tc := range []struct {
		name   string
		scopes []string
		err    error
		want   string
	}{
		{"sin la cabecera de los scopes", nil, nil, "token no clásico"},
		{"sin project", []string{"repo", "workflow"}, nil, "faltan los scopes project"},
		{"sin workflow", []string{"repo", "project", "read:org"}, nil, "faltan los scopes workflow"},
		{"sin project ni workflow", []string{"repo"}, nil, "faltan los scopes project, workflow"},
		{"token rechazado (401)", nil, unauthorized, "token no válido"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newStartEnv(t)
			e.gh.account.Scopes = tc.scopes
			if tc.err != nil {
				e.gh.errs["Account"] = []injected{{err: tc.err}}
			}
			_, err := e.start(t)
			if err == nil || errors.Is(err, errWouldWait) || !strings.Contains(err.Error(), tc.want) {
				t.Fatalf("Start = %v; se esperaba un error fatal con %q", err, tc.want)
			}
			if slices.ContainsFunc(e.gh.calls, func(c string) bool { return strings.HasPrefix(c, "BranchExists") }) {
				t.Errorf("con el token mal, Start ha seguido: %q", e.gh.calls)
			}
		})
	}
}

func TestStartChecksTheMachine(t *testing.T) {
	t.Run("sin /dev/kvm", func(t *testing.T) {
		e := newStartEnv(t)
		e.kvm = filepath.Join(t.TempDir(), "no-existe")
		if _, err := e.start(t); err == nil || !strings.Contains(err.Error(), e.kvm) {
			t.Errorf("Start = %v; se esperaba un error fatal que nombre %s", err, e.kvm)
		}
	})
	for _, missing := range []string{"sbx", "docker", "git"} {
		t.Run("sin "+missing, func(t *testing.T) {
			e := newStartEnv(t)
			err := e.factory(t, Options{}, missing).Start(t.Context())
			if want := missing + " no está instalado"; err == nil || !strings.Contains(err.Error(), want) {
				t.Errorf("Start = %v; se esperaba un error fatal con %q", err, want)
			}
		})
	}
}

func TestStartWarnsWhenThePersonIsTheTokenAccount(t *testing.T) {
	const warning = "persona es la cuenta del token"
	for _, tc := range []struct {
		name, person, want string
		warns              bool
	}{
		{"sin persona: la cuenta del token", "", "fabrica", true},
		{"con otra persona", "persona", "persona", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newStartEnv(t)
			e.cfg.Person = tc.person
			f, err := e.start(t)
			if err != nil {
				t.Fatal(err)
			}
			if f.cfg.Person != tc.want {
				t.Errorf("persona = %q, se esperaba %q", f.cfg.Person, tc.want)
			}
			if got := strings.Contains(e.logs.String(), warning); got != tc.warns {
				t.Errorf("aviso de que las menciones no le notificarán = %v, se esperaba %v:\n%s", got, tc.warns, e.logs)
			}
		})
	}
}

func TestStartDefaultsTheCommitAuthorToTheTokenAccount(t *testing.T) {
	for _, tc := range []struct {
		name, accountName, want string
	}{
		{"con nombre", "Fábrica", "Fábrica <1001+fabrica@users.noreply.github.com>"},
		{"sin nombre: el login", "", "fabrica <1001+fabrica@users.noreply.github.com>"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newStartEnv(t)
			e.cfg.GitAuthor = nil
			e.gh.account.Name = tc.accountName
			commit(t, e.work, "trabajo del issue", map[string]string{"a.txt": "a\n"})
			setupGit(t, e.work, "push", "-q", "origin", "HEAD:refs/heads/issue-3")
			f, err := e.start(t)
			if err != nil {
				t.Fatal(err)
			}
			if _, err := f.repo.SquashCommit(t.Context(), "origin/issue-3", "squash", nil); err != nil {
				t.Fatal(err)
			}
			for _, format := range []string{"%an <%ae>", "%cn <%ce>"} {
				if got := setupGit(t, e.clone, "log", "-1", "--format="+format); got != tc.want {
					t.Errorf("git log --format=%s = %q, se esperaba %q", format, got, tc.want)
				}
			}
		})
	}
}

func TestStartClonesTheFirstTimeAndThenOpens(t *testing.T) {
	e := newStartEnv(t)
	if err := os.RemoveAll(e.clone); err != nil {
		t.Fatal(err)
	}
	if _, err := e.start(t); err != nil {
		t.Fatal(err)
	}
	// La rama por defecto del origin es main, pero la única rama local es la de desarrollo.
	if branches := setupGit(t, e.clone, "for-each-ref", "--format=%(refname)", "refs/heads/"); branches != "refs/heads/develop" {
		t.Errorf("ramas locales del clon = %q, se esperaba solo develop", branches)
	}

	// Una marca sin seguimiento: un clon nuevo no la tendría.
	mark := filepath.Join(e.clone, "marca")
	if err := os.WriteFile(mark, nil, 0o600); err != nil {
		t.Fatal(err)
	}
	commit(t, e.work, "avance", map[string]string{"b.txt": "b\n"})
	setupGit(t, e.work, "push", "-q", "origin", "HEAD:refs/heads/develop")
	if _, err := e.start(t); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(mark); err != nil {
		t.Errorf("el segundo Start no ha abierto el clon que había: %v", err)
	}
	requireCleanOnDev(t, e.testEnv)
	if head, want := setupGit(t, e.clone, "rev-parse", "HEAD"), setupGit(t, e.work, "rev-parse", "HEAD"); head != want {
		t.Errorf("el segundo Start no ha traído origin: HEAD = %s, se esperaba %s", head, want)
	}
}

// requireCleanOnDev falla si el clon de env no está en la rama de desarrollo, igual que
// origin/<rama> y sin cambios ni merges a medias.
func requireCleanOnDev(t *testing.T, env *testEnv) {
	t.Helper()
	if head := setupGit(t, env.clone, "symbolic-ref", "HEAD"); head != "refs/heads/"+env.cfg.DevBranch {
		t.Errorf("HEAD = %q, se esperaba la rama de desarrollo", head)
	}
	if head, origin := setupGit(t, env.clone, "rev-parse", "HEAD"), setupGit(t, env.clone, "rev-parse", "origin/"+env.cfg.DevBranch); head != origin {
		t.Errorf("HEAD = %s, se esperaba origin/%s (%s)", head, env.cfg.DevBranch, origin)
	}
	// Lo que no tiene seguimiento se queda: el Engine no lo crea y no lo limpia.
	if status := setupGit(t, env.clone, "status", "--porcelain", "--untracked-files=no"); status != "" {
		t.Errorf("quedan cambios en el clon:\n%s", status)
	}
	if _, err := os.Stat(filepath.Join(env.clone, ".git", "MERGE_HEAD")); err == nil {
		t.Error("queda un merge a medias en el clon")
	}
}

// startMerge empieza en el clon de env un merge de origin/otra que choca en README.md con lo que
// hay en HEAD, y lo deja a medias.
func startMerge(t *testing.T, env *testEnv) {
	t.Helper()
	commit(t, env.clone, "README del clon", map[string]string{"README.md": "del clon\n"})
	if _, err := runGit(t.Context(), env.clone, "merge", "-q", "origin/otra"); err == nil {
		t.Fatal("el merge de origin/otra no ha chocado")
	}
}

func TestStartCleansWhatACrashLeftInTheClone(t *testing.T) {
	for _, tc := range []struct {
		name  string
		crash func(t *testing.T, env *testEnv)
	}{
		{"squash sin subir", func(t *testing.T, env *testEnv) {
			commit(t, env.clone, "feat(#3): squash sin subir", map[string]string{"c.txt": "c\n"})
		}},
		{"HEAD separado con un commit", func(t *testing.T, env *testEnv) {
			setupGit(t, env.clone, "switch", "-q", "--detach", "origin/develop")
			commit(t, env.clone, "a medias", map[string]string{"c.txt": "c\n"})
		}},
		{"merge a medias en HEAD separado", func(t *testing.T, env *testEnv) {
			setupGit(t, env.clone, "switch", "-q", "--detach", "origin/develop")
			startMerge(t, env)
		}},
		{"squash con conflicto, sin merge en curso", func(t *testing.T, env *testEnv) {
			commit(t, env.clone, "README del clon", map[string]string{"README.md": "del clon\n"})
			if _, err := runGit(t.Context(), env.clone, "merge", "--squash", "origin/otra"); err == nil {
				t.Fatal("el merge --squash de origin/otra no ha chocado")
			}
		}},
		{"rama de desarrollo reescrita en GitHub y HEAD separado", func(t *testing.T, env *testEnv) {
			setupGit(t, env.clone, "switch", "-q", "--detach", "origin/develop")
			commit(t, env.clone, "a medias", map[string]string{"c.txt": "c\n"})
			setupGit(t, env.work, "checkout", "-q", "--orphan", "reescrita")
			commit(t, env.work, "historia nueva", map[string]string{"d.txt": "d\n"})
			setupGit(t, env.work, "push", "-q", "--force", "origin", "HEAD:refs/heads/develop")
		}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newStartEnv(t)
			commit(t, e.work, "README de otra", map[string]string{"README.md": "de otra\n"})
			setupGit(t, e.work, "push", "-q", "origin", "HEAD:refs/heads/otra")
			setupGit(t, e.clone, "fetch", "-q", "origin")
			tc.crash(t, e.testEnv)
			f, err := e.start(t)
			if err != nil {
				t.Fatal(err)
			}
			requireCleanOnDev(t, e.testEnv)
			requireNoFix(t, e, f)
		})
	}
}

// La segunda mirada al daemon se hace ya con el cerrojo exclusivo: mientras lo tiene otro, solo ha
// habido una.
func TestStartLooksAtTheDaemonAgainWithTheLock(t *testing.T) {
	for _, tc := range []struct {
		name            string
		daemon          []bool
		looks, restarts int
	}{
		{"lo pide y, con el cerrojo, ya no", []bool{true, false}, 2, 0},
		{"lo sigue pidiendo con el cerrojo", []bool{true, true}, 2, 1},
		{"no lo pide", nil, 1, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				e := newStartEnv(t)
				e.sbx.daemon = tc.daemon
				startWithTheDaemonLockHeld(t, e)
				if got := countCalls(e.sbx.calls, "DaemonNeedsRestart"); got != tc.looks {
					t.Errorf("DaemonNeedsRestart %d veces, se esperaban %d: %q", got, tc.looks, e.sbx.calls)
				}
				if got := countCalls(e.sbx.calls, "RestartDaemon"); got != tc.restarts {
					t.Errorf("RestartDaemon %d veces, se esperaban %d: %q", got, tc.restarts, e.sbx.calls)
				}
			})
		})
	}
}

// startWithTheDaemonLockHeld lanza Start en una factoría de e mientras otro tiene el cerrojo del
// daemon, comprueba que entretanto solo se ha mirado el daemon una vez, suelta el cerrojo y espera a
// que acabe Start. Va dentro de synctest.Test.
func startWithTheDaemonLockHeld(t *testing.T, e *startEnv) {
	t.Helper()
	ctx, cancel := context.WithTimeout(t.Context(), time.Hour)
	defer cancel()
	other, err := lock.Exclusive(ctx, filepath.Join(e.locks, "software-factory-sbx-daemon.lock"))
	if err != nil {
		t.Fatal(err)
	}
	f := e.factory(t, Options{}, "")
	done := make(chan error, 1)
	go func() { done <- f.Start(ctx) }()

	synctest.Wait()
	e.sbx.mu.Lock()
	looks := countCalls(e.sbx.calls, "DaemonNeedsRestart")
	e.sbx.mu.Unlock()
	if looks != 1 {
		t.Errorf("DaemonNeedsRestart %d veces sin el cerrojo, se esperaba 1", looks)
	}
	if err := other.Release(); err != nil {
		t.Fatal(err)
	}
	if err := <-done; err != nil {
		t.Fatal(err)
	}
}

// countCalls cuenta las llamadas de calls al método method.
func countCalls(calls []string, method string) int {
	n := 0
	for _, c := range calls {
		if c == method || strings.HasPrefix(c, method+" ") {
			n++
		}
	}
	return n
}

// infraWait es lo que apunta infra al esperar.
const infraWait = "se espera por un fallo de infraestructura"

// waitingStart es una prueba de Start que tiene que esperar: unready deja sin cuadrar lo que se
// prueba, want es lo que dice el log de la espera y ready lo arregla. Con infra, la espera es de
// infraestructura; si no, una comprobación que espera.
type waitingStart struct {
	name    string
	want    string
	infra   bool
	unready func(t *testing.T, e *startEnv)
	ready   func(t *testing.T, e *startEnv)
}

// pushDev sube a GitHub la rama de desarrollo de work.
func pushDev(t *testing.T, e *startEnv) {
	setupGit(t, e.work, "push", "-q", "origin", "HEAD:refs/heads/develop")
}

// devGoneBeforeTheFetch borra la rama de desarrollo en GitHub para git, pero la API la sigue viendo
// la primera vez y la segunda no responde.
func devGoneBeforeTheFetch(t *testing.T, e *startEnv) {
	api := filepath.Join(t.TempDir(), "api.git")
	setupGit(t, e.work, "clone", "-q", "--bare", e.origin, api)
	e.gh.origin = api
	e.gh.errs["BranchExists"] = []injected{{}, {err: fmt.Errorf("leer la rama: %w: 502", github.ErrUnavailable)}}
	setupGit(t, e.work, "push", "-q", "origin", "--delete", "develop")
}

// waits es lo que apunta en el log el arranque al ponerse a esperar.
func (w waitingStart) waits() string {
	if w.infra {
		return infraWait
	}
	return "el arranque espera"
}

// infraStarts son las pruebas de lo que hace esperar al arranque dentro de infra.
func infraStarts() []waitingStart {
	return []waitingStart{
		{
			name:  "GitHub no responde al leer la cuenta",
			want:  "GitHub no disponible",
			infra: true,
			unready: func(_ *testing.T, e *startEnv) {
				e.gh.errs["Account"] = []injected{{err: fmt.Errorf("leer la cuenta del token: %w: 502", github.ErrUnavailable)}}
			},
			ready: func(*testing.T, *startEnv) {}, // el error se gasta en el primer intento
		},
		{
			name:  "cupo de GitHub agotado al leer la cuenta",
			want:  "cupo de GitHub agotado",
			infra: true,
			unready: func(_ *testing.T, e *startEnv) {
				e.gh.errs["Account"] = []injected{{err: &github.RateLimitError{Reset: time.Now().Add(time.Minute)}}}
			},
			ready: func(*testing.T, *startEnv) {},
		},
		{
			// Al arrancar no hay issue al que culpar: un error que en la vuelta sería del issue espera.
			name:  "error permanente de GitHub al preparar la etiqueta",
			want:  "GitHub 422: Validation Failed",
			infra: true,
			unready: func(_ *testing.T, e *startEnv) {
				e.gh.errs["EnsureLabel"] = []injected{{err: &github.PermanentError{Status: http.StatusUnprocessableEntity, Msg: "Validation Failed"}}}
			},
			ready: func(*testing.T, *startEnv) {},
		},
		{
			name:    "sin poder coger el cerrojo de la plantilla",
			want:    "no-existe/software-factory-plantilla-",
			infra:   true,
			unready: func(_ *testing.T, e *startEnv) { e.locks = filepath.Join(e.locks, "no-existe") },
			ready: func(t *testing.T, e *startEnv) {
				if err := os.Mkdir(e.locks, 0o700); err != nil {
					t.Fatal(err)
				}
			},
		},
	}
}

// waitingStarts son las pruebas de lo que hace esperar al arranque.
func waitingStarts() []waitingStart {
	return append(infraStarts(), []waitingStart{
		{
			name: "sin la rama de desarrollo en GitHub",
			want: "la rama de desarrollo develop no existe en GitHub",
			unready: func(t *testing.T, e *startEnv) {
				if err := os.RemoveAll(e.clone); err != nil {
					t.Fatal(err)
				}
				setupGit(t, e.work, "push", "-q", "origin", "--delete", "develop")
			},
			ready: pushDev,
		},
		{
			name: "con el clon y sin la rama de desarrollo en GitHub",
			want: "la rama de desarrollo develop no existe en GitHub",
			unready: func(t *testing.T, e *startEnv) {
				setupGit(t, e.work, "push", "-q", "origin", "--delete", "develop")
			},
			ready: pushDev,
		},
		{
			// La API ve la rama y el fetch ya no: se ha borrado entre las dos. Al volver a mirarla,
			// GitHub no responde: se espera sin gastar el arreglo del clon.
			name:    "origin/<rama> no llega al clon y GitHub no responde al volver a mirar la rama",
			want:    "mirar si la rama develop existe en GitHub",
			unready: devGoneBeforeTheFetch,
			ready:   pushDev,
		},
		{
			name:    "sin el login de Claude en sbx",
			want:    "secreto anthropic",
			unready: func(_ *testing.T, e *startEnv) { e.sbx.secrets = nil },
			ready: func(_ *testing.T, e *startEnv) {
				e.sbx.mu.Lock()
				defer e.sbx.mu.Unlock()
				e.sbx.secrets = []string{"anthropic"}
			},
		},
		{
			name: "sin do-proyecto en la rama de desarrollo",
			want: "faltan .claude/skills/do-proyecto/SKILL.md, .claude/skills/do-proyecto/proyecto.sh",
			unready: func(t *testing.T, e *startEnv) {
				setupGit(t, e.work, "rm", "-q", "-r", ".claude")
				commit(t, e.work, "sin do-proyecto", nil)
				pushDev(t, e)
			},
			ready: func(t *testing.T, e *startEnv) {
				setupGit(t, e.work, "revert", "--no-edit", "HEAD")
				pushDev(t, e)
			},
		},
		{
			name:    "con el tablero ambiguo",
			want:    "el tablero es ambiguo",
			unready: func(_ *testing.T, e *startEnv) { e.gh.ambiguous = true },
			ready: func(_ *testing.T, e *startEnv) {
				e.gh.mu.Lock()
				defer e.gh.mu.Unlock()
				e.gh.ambiguous = false
			},
		},
	}...)
}

func TestStartWaitsUntilEverythingIsReady(t *testing.T) {
	for _, tc := range waitingStarts() {
		t.Run(tc.name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				// Con plazo: si Start no deja de esperar, la prueba acaba en vez de colgarse.
				ctx, cancel := context.WithTimeout(t.Context(), time.Hour)
				defer cancel()
				e := newStartEnv(t)
				tc.unready(t, e)
				f := e.factory(t, Options{}, "")
				done := make(chan error, 1)
				go func() { done <- f.Start(ctx) }()

				synctest.Wait()
				select {
				case err := <-done:
					t.Fatalf("Start ha acabado sin esperar: %v", err)
				default:
				}
				if logs := e.logs.String(); !strings.Contains(logs, tc.waits()) || !strings.Contains(logs, tc.want) {
					t.Fatalf("el log no dice que espera por %q:\n%s", tc.want, logs)
				}
				tc.ready(t, e)
				<-time.After(e.cfg.Wait)
				if err := <-done; err != nil {
					t.Fatal(err)
				}
				requireCleanOnDev(t, e.testEnv)
				requireNoFix(t, e, f)
				if f.board.Number == 0 {
					t.Error("Start ha acabado sin el tablero")
				}
			})
		})
	}
}

func TestStartWithRunOnceDoesNotWait(t *testing.T) {
	cases := append(waitingStarts(), waitingStart{
		name: "con un fallo de red al clonar",
		want: "unable to access",
		unready: func(t *testing.T, e *startEnv) {
			if err := os.RemoveAll(e.clone); err != nil {
				t.Fatal(err)
			}
			e.origin = "http://127.0.0.1:1/repo.git" // la URL de la que clona; GitHub sigue viendo la rama
		},
	})
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				ctx, cancel := context.WithTimeout(t.Context(), time.Hour)
				defer cancel()
				e := newStartEnv(t)
				tc.unready(t, e)
				f := e.factory(t, Options{RunOnce: true}, "")
				// En la burbuja el reloj solo avanza si Start se pone a esperar.
				begin := time.Now()
				err := f.Start(ctx)
				if !errors.Is(err, errWouldWait) || !strings.Contains(err.Error(), tc.want) {
					t.Fatalf("Start = %v; se esperaba errWouldWait con el motivo %q", err, tc.want)
				}
				if waited := time.Since(begin); waited != 0 {
					t.Errorf("Start ha esperado %s", waited)
				}
				// El motivo lo apunta main, una vez: Start solo lo devuelve.
				if logs := e.logs.String(); strings.Contains(logs, tc.want) {
					t.Errorf("Start ha apuntado el motivo además de devolverlo:\n%s", logs)
				}
			})
		})
	}
}

func TestStartWarnsAboutTheGitHubSecretInSbx(t *testing.T) {
	const warning = "sbx tiene el secreto github"
	for _, tc := range []struct {
		name    string
		secrets []string
		warns   bool
	}{
		{"con el secreto github", []string{"anthropic", "github"}, true},
		{"sin él", []string{"anthropic"}, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newStartEnv(t)
			e.sbx.secrets = tc.secrets
			if _, err := e.start(t); err != nil {
				t.Fatal(err)
			}
			if got := strings.Contains(e.logs.String(), warning); got != tc.warns {
				t.Errorf("aviso del secreto github = %v, se esperaba %v:\n%s", got, tc.warns, e.logs)
			}
		})
	}
}

func TestStartCreatesTheWorkingFoldersOnlyForThePerson(t *testing.T) {
	e := newStartEnv(t)
	if err := os.RemoveAll(e.cfg.Dir); err != nil {
		t.Fatal(err)
	}
	f, err := e.start(t)
	if err != nil {
		t.Fatal(err)
	}
	requireOnlyForThePerson(t, f.dirs.root, f.dirs.logs, f.dirs.issues, f.dirs.clone)

	// El arreglo vacía la carpeta del clon sin volver a crearla: sigue solo para la persona.
	if err := os.RemoveAll(filepath.Join(f.dirs.clone, ".git")); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(filepath.Join(f.dirs.clone, ".git"), 0o700); err != nil {
		t.Fatal(err)
	}
	f, err = e.start(t)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(e.logs.String(), "se vacía y se vuelve a clonar") {
		t.Fatalf("no se arregló el clon; log:\n%s", e.logs)
	}
	requireOnlyForThePerson(t, f.dirs.clone)
}

func requireOnlyForThePerson(t *testing.T, dirs ...string) {
	t.Helper()
	for _, dir := range dirs {
		info, err := os.Stat(dir)
		if err != nil {
			t.Fatal(err)
		}
		if mode := info.Mode().Perm(); mode != 0o700 {
			t.Errorf("%s con permisos %#o, se esperaba 0700", dir, mode)
		}
	}
}

func TestStartPreparesTheLabelAndTheTemplate(t *testing.T) {
	e := newStartEnv(t)
	if _, err := e.start(t); err != nil {
		t.Fatal(err)
	}
	if color := e.gh.labels[workingLabel]; color != workingColor {
		t.Errorf("etiqueta %q con el color %q, se esperaba %q", workingLabel, color, workingColor)
	}
	_, hash, err := javaAngular(t).Template()
	if err != nil {
		t.Fatal(err)
	}
	tag := "software-factory-java-angular:" + hash
	if e.sbx.template != tag {
		t.Errorf("plantilla de los sandboxes = %q, se esperaba %q", e.sbx.template, tag)
	}
}
