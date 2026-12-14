package factory

import (
	"context"
	"io/fs"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	softwarefactory "github.com/logongas/agent-kit/software-factory"
	"github.com/logongas/agent-kit/software-factory/engine/internal/fakes"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/git"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/infra"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/issues"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/sandboxes"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/workspace"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/brain"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/comment"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/config"
)

// wiring es lo que una prueba pone en una factoría: las herramientas (run, gh, agents), de dónde se
// clona, el log y las opciones. Arma los managers como main (newManagers de cmd/software-factory) y
// llama a New, así que una prueba que quiere otro log u otras opciones las pone aquí y no cambia la
// factoría después.
type wiring struct {
	cfg        config.Config
	brain      brain.Brain
	texts      comment.Texts
	run        proc.Runner // con lo que se lanza git y git-manager y se busca lo instalado
	gh         github.Client
	agents     sandboxes.Agents
	gitManager string // la ruta de git-manager.sh
	url        string // de donde se clona
	log        *slog.Logger
	opts       Options
}

// factory devuelve la factoría de w, con los managers armados como main.
func (w wiring) factory() *factory {
	retrier := infra.NewRetrier(w.log, w.opts.RunOnce)
	m := Managers{
		Infra: retrier,
		Boxes: sandboxes.NewManager(w.agents, w.log, retrier.Do),
		Workspace: workspace.New(w.run, workspace.Config{
			Dir:           w.cfg.Dir,
			URL:           w.url,
			DevBranch:     w.cfg.DevBranch,
			Plans:         w.cfg.Plans,
			Token:         w.cfg.Token,
			GitManager:    w.gitManager,
			VerifyTimeout: w.brain.VerifyTimeout(),
		}, w.log, retrier.Do),
		Issues:  issues.New(w.gh, issues.Config{Repo: w.cfg.Repo, Brain: w.brain}, w.log, retrier.Do),
		Machine: func() error { return sandboxes.CheckMachine(w.run.LookPath) },
	}
	return New(w.cfg, w.brain, m, w.texts, w.log, w.opts).(*factory)
}

// issueBranch es la rama del issue n de las pruebas, cuyo título es «un issue».
func issueBranch(n int) string {
	return workspace.BranchName(n, "un issue")
}

// setupGit lanza git args en dir para preparar o mirar una prueba y devuelve su salida.
func setupGit(t *testing.T, dir string, args ...string) string {
	t.Helper()
	out, err := fakes.RunGit(t.Context(), dir, args...)
	if err != nil {
		t.Fatal(err)
	}
	return out
}

// commit escribe files (ruta → contenido) en el árbol de dir y hace un commit msg, aunque no
// cambie nada.
func commit(t *testing.T, dir, msg string, files map[string]string) {
	t.Helper()
	for name, content := range files {
		p := filepath.Join(dir, name)
		if err := os.MkdirAll(filepath.Dir(p), 0o750); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	setupGit(t, dir, "add", "-A")
	setupGit(t, dir, "commit", "-q", "--allow-empty", "-m", msg)
}

// testEnv es lo que hay en git de una prueba de factory, en t.TempDir(): origin, un bare que hace de
// GitHub, con main (su rama por defecto) y develop, que llevan el skill do-software-factory-build;
// work, un clon de la persona desde el que se sube a origin; y el clon del Engine, hecho con
// workspace.Prepare en <cfg.Dir>/clon, con develop como única rama local.
type testEnv struct {
	cfg    config.Config
	origin string
	work   string
	clone  string
	// gitManager es la ruta del git-manager.sh del kit.
	gitManager string
	// run es con lo que lanza git la factoría de la prueba (ver runner).
	run *runner
}

// runner es el proc.Runner de la factoría de una prueba, que ve todo lo que la factoría lanza, con
// el clon ya abierto: un proc.Runner de verdad al que la prueba puede poner algo encima.
type runner struct {
	proc.Runner
	base proc.Runner
}

// wrap hace que la factoría lance sus órdenes con wrapper, que recibe el proc.Runner de ahora; se
// apila con los wrap anteriores.
func (r *runner) wrap(wrapper func(proc.Runner) proc.Runner) {
	r.base = wrapper(r.base)
	r.Runner = r.base
}

// hook hace que la factoría lance sus órdenes con wrapper, que recibe el proc.Runner de antes de los
// hook: sustituye al hook anterior, como la prueba que cambiaba el clon abierto de la factoría.
func (r *runner) hook(wrapper func(proc.Runner) proc.Runner) {
	r.Runner = wrapper(r.base)
}

// newTestEnv prepara los repositorios y la configuración de una prueba.
func newTestEnv(t *testing.T) *testEnv {
	t.Helper()
	root := t.TempDir()
	e := &testEnv{
		cfg: config.Config{
			Repo:        github.Repo{Owner: "duena", Name: "repo"},
			Token:       "ghp_secreto123",
			Brain:       "java-angular",
			DevBranch:   "develop",
			Wiki:        "agents_wiki",
			Plans:       "agents_plans",
			Dir:         filepath.Join(root, "factoria"),
			Wait:        time.Minute,
			MaxTurns:    30,
			MaxFailures: 3,
			Person:      "persona",
			GitAuthor:   &git.Author{Name: "Fábrica de pruebas", Email: "fabrica@example.com"},
		},
		origin: filepath.Join(root, "origin.git"),
		work:   filepath.Join(root, "work"),
		run:    newRunner(),
	}
	e.clone = filepath.Join(e.cfg.Dir, "clon")
	setupGit(t, root, "init", "-q", "--bare", "-b", "main", e.origin)
	setupGit(t, root, "clone", "-q", e.origin, e.work)
	commit(t, e.work, "inicio", map[string]string{
		"README.md": "hola\n",
		".claude/skills/do-software-factory-build/SKILL.md":    "---\nname: do-software-factory-build\n---\n",
		".claude/skills/do-software-factory-build/proyecto.sh": "#!/bin/sh\n",
	})
	setupGit(t, e.work, "push", "-q", "origin", "HEAD:refs/heads/main", "HEAD:refs/heads/"+e.cfg.DevBranch)
	e.gitManager = fakes.GitManagerPath(t)
	log := slog.New(slog.DiscardHandler)
	ws := workspace.New(proc.New(), workspace.Config{
		Dir: e.cfg.Dir, URL: e.origin, DevBranch: e.cfg.DevBranch, Plans: e.cfg.Plans, Token: e.cfg.Token, GitManager: e.gitManager,
	}, log, infra.NewRetrier(log, true).Do)
	// Start crea la carpeta de trabajo antes de preparar el clon.
	if err := os.MkdirAll(e.cfg.Dir, 0o700); err != nil {
		t.Fatal(err)
	}
	if err := ws.Prepare(t.Context(), *e.cfg.GitAuthor, func(context.Context) error { return nil }); err != nil {
		t.Fatal(err)
	}
	return e
}

// refusePushes pone en origin un hook pre-receive que rehúsa todo push con el mensaje msg, como una
// protección de rama de GitHub.
func (e *testEnv) refusePushes(t *testing.T, msg string) {
	t.Helper()
	writeHook(t, filepath.Join(e.origin, "hooks", "pre-receive"), "cat >&2 <<'EOF'\n"+msg+"\nEOF\nexit 1\n")
}

// refuseDeletes pone en origin un hook pre-receive que rehúsa borrar cualquier rama.
func (e *testEnv) refuseDeletes(t *testing.T) {
	t.Helper()
	writeHook(t, filepath.Join(e.origin, "hooks", "pre-receive"), `while read -r _ sha _; do
	case $sha in *[!0]*) ;; *) echo 'no se borra' >&2; exit 1 ;; esac
done
`)
}

// writeHook escribe en path un hook de git, ejecutable, que hace script con sh.
func writeHook(t *testing.T, path, script string) {
	t.Helper()
	if err := os.WriteFile(path, []byte("#!/bin/sh\n"+script), 0o600); err != nil {
		t.Fatal(err)
	}
	info, err := os.Stat(path)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.Chmod(path, info.Mode()|0o100); err != nil {
		t.Fatal(err)
	}
}

// javaAngular es el Brain java-angular embebido en el binario.
func javaAngular(t *testing.T) brain.Brain {
	t.Helper()
	fsys, err := fs.Sub(softwarefactory.Brains, "brain/java-angular")
	if err != nil {
		t.Fatal(err)
	}
	b, err := brain.Load(fsys)
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func TestRefusePushes(t *testing.T) {
	env := newTestEnv(t)
	env.refusePushes(t, "rama protegida")
	_, err := fakes.RunGit(t.Context(), env.work, "push", "-q", "origin", "HEAD:refs/heads/otra")
	if err == nil || !strings.Contains(err.Error(), "rama protegida") {
		t.Errorf("push = %v; quiere el rechazo con el mensaje del hook", err)
	}
}

// newRunner es el runner de verdad, sin nada encima.
func newRunner() *runner {
	run := proc.New()
	return &runner{Runner: run, base: run}
}
