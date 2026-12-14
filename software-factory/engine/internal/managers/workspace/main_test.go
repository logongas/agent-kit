package workspace_test

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/google/go-cmp/cmp"

	"github.com/logongas/agent-kit/software-factory/engine/internal/fakes"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/git"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/workspace"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
)

// Las pruebas lanzan git real: sin quitar antes las variables heredadas, un go test lanzado desde
// un gancho de git haría commits en ese repositorio.
func TestMain(m *testing.M) {
	if _, err := git.ClearInheritedRepo(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	os.Exit(m.Run())
}

var author = workspace.Author{Name: "Fábrica de pruebas", Email: "fabrica@example.com"}

// env es un origin desnudo con la rama develop, work, el clon de la persona, y la carpeta de
// trabajo del Manager, ya preparado.
type env struct {
	origin, work, folder, clone string
	command                     string
	ws                          *workspace.Manager
	// times son las veces que Retry lanza cada operación que ha ido bien: con 2, como si la
	// respuesta de la primera se hubiera perdido.
	times int
}

// newEnv es el env sin preparar el clon.
func newEnv(t *testing.T) *env {
	t.Helper()
	command := fakes.GitManagerPath(t)
	// git da las rutas de los worktrees sin enlaces simbólicos.
	root, err := filepath.EvalSymlinks(t.TempDir())
	must(t, err)
	e := &env{
		origin:  filepath.Join(root, "origin.git"),
		work:    filepath.Join(root, "work"),
		folder:  filepath.Join(root, "factoria"),
		command: command,
		times:   1,
	}
	e.clone = filepath.Join(e.folder, "clon")
	gitRun(t, root, "init", "-q", "--bare", "-b", "develop", e.origin)
	gitRun(t, root, "clone", "-q", e.origin, e.work)
	commit(t, e.work, "inicio", map[string]string{"README.md": "hola\n", ".gitignore": "*.log\n"})
	gitRun(t, e.work, "push", "-q", "origin", "HEAD:refs/heads/develop")
	must(t, os.Mkdir(e.folder, 0o700))
	e.ws = e.manager()
	return e
}

// prepared es newEnv con el clon preparado.
func prepared(t *testing.T) *env {
	t.Helper()
	e := newEnv(t)
	must(t, e.prepare(t, e.ws))
	return e
}

// manager es un Manager nuevo de la carpeta de trabajo, como el de otro arranque.
func (e *env) manager() *workspace.Manager {
	retry := func(ctx context.Context, _ string, op func(context.Context) error) error {
		var err error
		for range e.times {
			if err = op(ctx); err != nil {
				return err
			}
		}
		return err
	}
	return workspace.New(proc.New(), workspace.Config{
		Dir: e.folder, URL: e.origin, DevBranch: "develop", Plans: "agents_plans",
		Token: "ghp_secreto123", GitManager: e.command, VerifyTimeout: time.Hour,
	}, slog.New(slog.DiscardHandler), retry)
}

func (e *env) prepare(t *testing.T, ws *workspace.Manager) error {
	t.Helper()
	return ws.Prepare(t.Context(), author, func(context.Context) error { return nil })
}

// start crea la rama y el worktree del issue 1 y devuelve la rama y el git del worktree.
func (e *env) start(t *testing.T) (workspace.Branch, *workspace.Local) {
	t.Helper()
	b, err := e.ws.Start(t.Context(), 1, "Añadir el login")
	must(t, err)
	wt, err := e.ws.Worktree(t.Context(), 1)
	must(t, err)
	return b, wt
}

// pushDevelop hace un commit en develop desde work y lo sube.
func (e *env) pushDevelop(t *testing.T, files map[string]string) string {
	t.Helper()
	commit(t, e.work, "en develop", files)
	gitRun(t, e.work, "push", "-q", "origin", "develop")
	return gitRun(t, e.work, "rev-parse", "HEAD")
}

// pushBranch hace desde work, como la persona, un commit sobre base y lo sube a branch.
func (e *env) pushBranch(t *testing.T, base, branch string, files map[string]string) string {
	t.Helper()
	gitRun(t, e.work, "fetch", "-q", "origin")
	gitRun(t, e.work, "switch", "-q", "--detach", "origin/"+base)
	commit(t, e.work, "de la persona", files)
	gitRun(t, e.work, "push", "-q", "origin", "HEAD:refs/heads/"+branch)
	sha := gitRun(t, e.work, "rev-parse", "HEAD")
	gitRun(t, e.work, "switch", "-q", "develop")
	return sha
}

func (e *env) originSHA(t *testing.T, branch string) string {
	t.Helper()
	return gitRun(t, e.origin, "rev-parse", "refs/heads/"+branch)
}

func gitRun(t *testing.T, dir string, args ...string) string {
	t.Helper()
	out, err := fakes.RunGit(t.Context(), dir, args...)
	must(t, err)
	return out
}

func write(t *testing.T, dir, name, content string) {
	t.Helper()
	p := filepath.Join(dir, name)
	must(t, os.MkdirAll(filepath.Dir(p), 0o750))
	must(t, os.WriteFile(p, []byte(content), 0o600))
}

// commit escribe files (ruta → contenido) en dir y hace un commit msg.
func commit(t *testing.T, dir, msg string, files map[string]string) {
	t.Helper()
	for name, content := range files {
		write(t, dir, name, content)
	}
	gitRun(t, dir, "add", "-A")
	gitRun(t, dir, "commit", "-q", "-m", msg)
}

// worktreeDir es la carpeta del worktree del issue 1.
func (e *env) worktreeDir() string {
	return e.clone + "-wt-" + branch
}

func must(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}

// ok es el valor de una llamada que no puede fallar.
func ok[T any](v T, err error) func(t *testing.T) T {
	return func(t *testing.T) T {
		t.Helper()
		must(t, err)
		return v
	}
}

func wantIs(t *testing.T, err, want error) {
	t.Helper()
	if !errors.Is(err, want) {
		t.Fatalf("error = %v; quiere %v", err, want)
	}
}

func wantAs[E error](t *testing.T, err error) E {
	t.Helper()
	got, ok := errors.AsType[E](err)
	if !ok {
		t.Fatalf("error = %v (%T); quiere %T", err, err, got)
	}
	return got
}

func wantEqual[T any](t *testing.T, got, want T) {
	t.Helper()
	if diff := cmp.Diff(want, got); diff != "" {
		t.Errorf("(-quiere +hay):\n%s", diff)
	}
}

func wantNoDir(t *testing.T, dir string) {
	t.Helper()
	if _, err := os.Lstat(dir); !errors.Is(err, os.ErrNotExist) {
		t.Errorf("%s sigue ahí (%v)", dir, err)
	}
}

var discard = io.Discard
