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

	"github.com/logongas/agent-kit/software-factory/engine/internal/fakes"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/agentsandbox"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/gitmanager"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/infra"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/issues"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/comment"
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
	gh *fakes.GitHub
	// client es el GitHub de la factoría: gh, o el que ponga la prueba.
	client github.Client
	agents *fakes.Sandboxes
	logs   *logBuffer
}

// newStartEnv prepara una prueba de Start en la que todo cuadra: GitHub y agent-sandbox sin nada que
// esperar y el clon del Engine ya hecho.
func newStartEnv(t *testing.T) *startEnv {
	t.Helper()
	e := &startEnv{
		testEnv: newTestEnv(t),
		gh:      fakes.NewGitHub(),
		agents:  fakes.NewSandboxes(),
		logs:    &logBuffer{},
	}
	e.client = e.gh
	return e
}

// factory devuelve una factoría nueva de e con opts y con LookPath sin missing ("": no falta nada).
func (e *startEnv) factory(t *testing.T, opts Options, missing string) *factory {
	t.Helper()
	return e.factoryFrom(t, opts, missing, e.origin)
}

// factoryFrom es factory con url, en vez del bare de e, como la URL de la que se clona.
func (e *startEnv) factoryFrom(t *testing.T, opts Options, missing, url string) *factory {
	t.Helper()
	log := slog.New(slog.NewTextHandler(e.logs, nil))
	texts, err := comment.New()
	if err != nil {
		t.Fatal(err)
	}
	return wiring{
		cfg:        e.cfg,
		brain:      javaAngular(t),
		texts:      texts,
		run:        lookPath{Runner: e.run, missing: missing},
		gh:         e.client,
		agents:     e.agents,
		gitManager: e.gitManager,
		url:        url,
		log:        log,
		opts:       opts,
	}.factory()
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
			e.gh.TokenAccount.Scopes = tc.scopes
			if tc.err != nil {
				e.gh.Errs["Account"] = []fakes.Injected{{Err: tc.err}}
			}
			looks := countLooks(e, 0)
			_, err := e.start(t)
			if err == nil || errors.Is(err, infra.ErrWouldWait) || !strings.Contains(err.Error(), tc.want) {
				t.Fatalf("Start = %v; se esperaba un error fatal con %q", err, tc.want)
			}
			if *looks != 0 {
				t.Errorf("con el token mal, Start ha seguido: %d miradas de la rama", *looks)
			}
		})
	}
}

func TestStartChecksTheMachine(t *testing.T) {
	const install = " no está instalado: lanza agent-kit-install.sh"
	for _, missing := range []string{
		"git", "gh", github.IssueCommand, github.KanbanCommand, gitmanager.Command, agentsandbox.Command,
	} {
		t.Run("sin "+missing, func(t *testing.T) {
			e := newStartEnv(t)
			err := e.factory(t, Options{}, missing).Start(t.Context())
			if err == nil || !strings.Contains(err.Error(), missing+install) {
				t.Errorf("Start = %v; se esperaba un error fatal con %q", err, missing+install)
			}
			if len(e.gh.Calls) != 0 {
				t.Errorf("sin %s, Start ha hablado con GitHub: %q", missing, e.gh.Calls)
			}
		})
	}
}

// kitReply es lo que contesta kitCommands a una orden: stdout o, con exit, el error msg.
type kitReply struct {
	stdout string
	exit   int
	msg    string
}

// kitCommands es un proc.Runner que hace de github-issue.sh y github-kanban.sh sin lanzar nada:
// contesta a cada orden según su nombre y su subcomando y guarda lo que le piden. Solo tiene Run,
// que es lo único que usa el adaptador de GitHub.
type kitCommands struct {
	proc.Runner
	replies map[string]kitReply
	calls   []proc.Cmd
}

// newKitCommands contesta como con un token clásico y un repositorio sin issues.
func newKitCommands() *kitCommands {
	return &kitCommands{replies: map[string]kitReply{
		github.IssueCommand + " whoami":  {stdout: `{"login":"fabrica","id":1001,"name":"Fábrica","scopes":["repo","project","workflow"]}`},
		github.IssueCommand + " label":   {stdout: `{}`},
		github.IssueCommand + " list":    {stdout: `[]`},
		github.KanbanCommand + " ensure": {stdout: `{"number":7,"columns":[{"name":"Backlog","id":"a"}]}`},
		github.KanbanCommand + " items":  {stdout: `[]`},
	}}
}

func (k *kitCommands) Run(_ context.Context, c proc.Cmd) (proc.Result, error) {
	k.calls = append(k.calls, c)
	r, known := k.replies[c.Name+" "+c.Args[0]]
	if !known {
		return proc.Result{}, fmt.Errorf("orden no esperada: %s %q", c.Name, c.Args)
	}
	if r.exit == 0 {
		return proc.Result{Stdout: []byte(r.stdout)}, nil
	}
	stderr := c.Name + ": error: " + r.msg + "\n"
	res := proc.Result{ExitCode: r.exit, Stderr: []byte(stderr)}
	return res, &proc.ExitError{Cmd: c.Name, Code: r.exit, Stderr: stderr}
}

// lines son las órdenes pedidas, cada una con sus argumentos.
func (k *kitCommands) lines() []string {
	lines := make([]string, 0, len(k.calls))
	for _, c := range k.calls {
		lines = append(lines, c.Name+" "+strings.Join(c.Args, " "))
	}
	return lines
}

// newKitStartEnv es newStartEnv con el adaptador de GitHub de verdad sobre unas órdenes falsas.
func newKitStartEnv(t *testing.T) (*startEnv, *kitCommands) {
	t.Helper()
	e := newStartEnv(t)
	kit := newKitCommands()
	e.client = github.New(kit, e.cfg.Token, e.cfg.Repo, github.Commands{})
	return e, kit
}

func TestStartAsksGitHubWithTheKitCommands(t *testing.T) {
	e, kit := newKitStartEnv(t)
	f, err := e.start(t)
	if err != nil {
		t.Fatal(err)
	}
	if number := f.issues.Board().Number; number != 7 {
		t.Errorf("tablero = %d, se esperaba el que da ensure (7)", number)
	}
	const end = " --repo duena/repo --json"
	lines := kit.lines()
	for _, want := range []string{
		github.IssueCommand + " whoami" + end,
		github.IssueCommand + " label create " + issues.WorkingLabel + " --color " + issues.WorkingColor + " --force" + end,
	} {
		if !slices.Contains(lines, want) {
			t.Errorf("no se ha lanzado %q:\n%s", want, strings.Join(lines, "\n"))
		}
	}
	if !slices.ContainsFunc(lines, func(l string) bool {
		return strings.HasPrefix(l, github.KanbanCommand+" ensure --title repo --column Backlog:GRAY ") &&
			strings.HasSuffix(l, " --view Kanban --owner duena"+end)
	}) {
		t.Errorf("no se ha asegurado el tablero:\n%s", strings.Join(lines, "\n"))
	}
	for i, c := range kit.calls {
		if !slices.Contains(c.Env, "GH_TOKEN="+e.cfg.Token.Reveal()) || strings.Contains(lines[i], e.cfg.Token.Reveal()) {
			t.Errorf("%q: el token no va solo en el entorno", c.Args)
		}
	}
}

// Lo que las órdenes dicen con su código de salida y su mensaje llega al arranque.
func TestStartUnderstandsTheErrorsOfTheKitCommands(t *testing.T) {
	for _, tc := range []struct {
		name, command string
		reply         kitReply
		want          string
		waits         bool
	}{
		{
			"token rechazado", github.IssueCommand + " whoami",
			kitReply{exit: 4, msg: "Bad credentials (HTTP 401)"},
			"token no válido", false,
		},
		{
			"token de grano fino", github.IssueCommand + " whoami",
			kitReply{stdout: `{"login":"fabrica","id":1001,"name":"","scopes":null}`},
			"token no clásico", false,
		},
		{
			"tablero ambiguo", github.KanbanCommand + " ensure",
			kitReply{exit: 2, msg: "several projects are called 'repo' (1, 2)"},
			"el tablero es ambiguo", true,
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, kit := newKitStartEnv(t)
			kit.replies[tc.command] = tc.reply
			err := e.factory(t, Options{RunOnce: true}, "").Start(t.Context())
			if err == nil || !strings.Contains(err.Error(), tc.want) || errors.Is(err, infra.ErrWouldWait) != tc.waits {
				t.Errorf("Start = %v; se esperaba %q (espera: %v)", err, tc.want, tc.waits)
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
			e.gh.TokenAccount.Name = tc.accountName
			f, err := e.start(t)
			if err != nil {
				t.Fatal(err)
			}
			if _, err := f.ws.Start(t.Context(), 3, "un issue"); err != nil {
				t.Fatal(err)
			}
			wt, err := f.ws.Worktree(t.Context(), 3)
			if err != nil {
				t.Fatal(err)
			}
			if _, err := wt.CommitAll(t.Context(), "del Engine", true); err != nil {
				t.Fatal(err)
			}
			for _, format := range []string{"%an <%ae>", "%cn <%ce>"} {
				if got := setupGit(t, wt.Dir(), "log", "-1", "--format="+format); got != tc.want {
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
	if head, want := setupGit(t, e.clone, "rev-parse", "origin/develop"), setupGit(t, e.work, "rev-parse", "HEAD"); head != want {
		t.Errorf("el segundo Start no ha traído origin: origin/develop = %s, se esperaba %s", head, want)
	}
}

// requireCleanOnDev falla si el clon de env no está en la rama de desarrollo, sin commits propios y
// sin cambios ni merges a medias: el Engine trabaja en los worktrees de los issues, nunca en él.
func requireCleanOnDev(t *testing.T, env *testEnv) {
	t.Helper()
	if head := setupGit(t, env.clone, "symbolic-ref", "HEAD"); head != "refs/heads/"+env.cfg.DevBranch {
		t.Errorf("HEAD = %q, se esperaba la rama de desarrollo", head)
	}
	if _, err := fakes.RunGit(t.Context(), env.clone, "merge-base", "--is-ancestor", "HEAD", "origin/"+env.cfg.DevBranch); err != nil {
		t.Errorf("la rama de desarrollo del clon tiene commits que no están en origin: %v", err)
	}
	// Lo que no tiene seguimiento se queda: el Engine no lo crea y no lo limpia.
	if status := setupGit(t, env.clone, "status", "--porcelain", "--untracked-files=no"); status != "" {
		t.Errorf("quedan cambios en el clon:\n%s", status)
	}
	if _, err := os.Stat(filepath.Join(env.clone, ".git", "MERGE_HEAD")); err == nil {
		t.Error("queda un merge a medias en el clon")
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

// devGoneBeforeTheFetch borra la rama de desarrollo en GitHub entre la primera mirada y el fetch, y
// la segunda mirada no responde.
func devGoneBeforeTheFetch(t *testing.T, e *startEnv) {
	e.run.wrap(func(r proc.Runner) proc.Runner {
		return deleteOnFetch{Runner: r, t: t, origin: e.origin, once: &sync.Once{}}
	})
	countLooks(e, 2)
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
				e.gh.Errs["Account"] = []fakes.Injected{{Err: fmt.Errorf("leer la cuenta del token: %w: 502", github.ErrUnavailable)}}
			},
			ready: func(*testing.T, *startEnv) {}, // el error se gasta en el primer intento
		},
		{
			name:  "cupo de GitHub agotado al leer la cuenta",
			want:  "cupo de GitHub agotado",
			infra: true,
			unready: func(_ *testing.T, e *startEnv) {
				e.gh.Errs["Account"] = []fakes.Injected{{Err: &github.RateLimitError{Reset: time.Now().Add(time.Minute)}}}
			},
			ready: func(*testing.T, *startEnv) {},
		},
		{
			// Al arrancar no hay issue al que culpar: un error que en la vuelta sería del issue espera.
			name:  "error permanente de GitHub al preparar la etiqueta",
			want:  "GitHub 422: Validation Failed",
			infra: true,
			unready: func(_ *testing.T, e *startEnv) {
				e.gh.Errs["EnsureLabel"] = []fakes.Injected{{Err: &github.PermanentError{Status: http.StatusUnprocessableEntity, Msg: "Validation Failed"}}}
			},
			ready: func(*testing.T, *startEnv) {},
		},
		{
			name:  "sin poder escribir los skills del Brain",
			want:  "escribir los skills del Brain",
			infra: true,
			unready: func(t *testing.T, e *startEnv) {
				if err := os.WriteFile(filepath.Join(e.cfg.Dir, "brain"), nil, 0o600); err != nil {
					t.Fatal(err)
				}
			},
			ready: func(t *testing.T, e *startEnv) {
				if err := os.Remove(filepath.Join(e.cfg.Dir, "brain")); err != nil {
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
			// La primera mirada ve la rama y el fetch ya no: se ha borrado entre las dos. Al volver a mirarla,
			// GitHub no responde: se espera sin gastar el arreglo del clon.
			name:    "origin/<rama> no llega al clon y GitHub no responde al volver a mirar la rama",
			want:    "mirar si la rama develop existe en GitHub",
			unready: devGoneBeforeTheFetch,
			ready:   pushDev,
		},
		{
			name: "sin lo que necesita agent-sandbox",
			want: "la máquina no está lista para los agentes: agent-sandbox setup --check: falta el login de Claude",
			unready: func(_ *testing.T, e *startEnv) {
				e.agents.Errs["CheckSetup"] = []error{errors.New("falta el login de Claude")}
			},
			ready: func(*testing.T, *startEnv) {}, // el error se gasta en el primer intento
		},
		{
			name: "sin do-software-factory-build en la rama de desarrollo",
			want: "faltan .claude/skills/do-software-factory-build/SKILL.md, .claude/skills/do-software-factory-build/proyecto.sh",
			unready: func(t *testing.T, e *startEnv) {
				setupGit(t, e.work, "rm", "-q", "-r", ".claude")
				commit(t, e.work, "sin do-software-factory-build", nil)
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
			unready: func(_ *testing.T, e *startEnv) { e.gh.Ambiguous = true },
			ready: func(_ *testing.T, e *startEnv) {
				e.gh.Mu.Lock()
				defer e.gh.Mu.Unlock()
				e.gh.Ambiguous = false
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
				if f.issues.Board().Number == 0 {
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
				if !errors.Is(err, infra.ErrWouldWait) || !strings.Contains(err.Error(), tc.want) {
					t.Fatalf("Start = %v; se esperaba infra.ErrWouldWait con el motivo %q", err, tc.want)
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

func TestStartPreparesTheLabelAndTheSkills(t *testing.T) {
	e := newStartEnv(t)
	// Lo que dejó un arranque anterior no sigue.
	old := filepath.Join(e.cfg.Dir, "brain", "skills", "viejo", "SKILL.md")
	if err := os.MkdirAll(filepath.Dir(old), 0o750); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(old, nil, 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := e.start(t); err != nil {
		t.Fatal(err)
	}
	if color := e.gh.Labels[issues.WorkingLabel]; color != issues.WorkingColor {
		t.Errorf("etiqueta %q con el color %q, se esperaba %q", issues.WorkingLabel, color, issues.WorkingColor)
	}
	if _, err := os.Stat(filepath.Join(e.cfg.Dir, "brain", "skills", "do-factory-siguiente-fase", "SKILL.md")); err != nil {
		t.Errorf("no están los skills del Brain: %v", err)
	}
	if _, err := os.Stat(old); err == nil {
		t.Error("siguen los skills de antes")
	}
}
