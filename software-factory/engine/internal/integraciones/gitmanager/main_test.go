package gitmanager_test

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/fakes"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/git"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/gitmanager"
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

const token = "ghp_secreto123"

// recorder es un proc.Runner de verdad que apunta lo que se lanza.
type recorder struct {
	proc.Runner
	cmds []proc.Cmd
}

func (r *recorder) Run(ctx context.Context, c proc.Cmd) (proc.Result, error) {
	r.cmds = append(r.cmds, c)
	return r.Runner.Run(ctx, c)
}

func (r *recorder) last() proc.Cmd { return r.cmds[len(r.cmds)-1] }

// env es un origin desnudo con la rama develop, work, el clon de la persona, y el clon sobre el que
// trabaja la orden, en <folder>/clon.
type env struct {
	origin, work, folder, clone string
	run                         *recorder
	client                      gitmanager.Client
}

func newEnv(t *testing.T) *env {
	t.Helper()
	command := fakes.GitManagerPath(t)
	root := t.TempDir()
	// git da las rutas de los worktrees sin enlaces simbólicos.
	root, err := filepath.EvalSymlinks(root)
	if err != nil {
		t.Fatal(err)
	}
	e := &env{
		origin: filepath.Join(root, "origin.git"),
		work:   filepath.Join(root, "work"),
		folder: filepath.Join(root, "factoria"),
		run:    &recorder{Runner: proc.New()},
	}
	e.clone = filepath.Join(e.folder, "clon")
	gitRun(t, root, "init", "-q", "--bare", "-b", "develop", e.origin)
	gitRun(t, root, "clone", "-q", e.origin, e.work)
	commit(t, e.work, "inicio", map[string]string{"README.md": "hola\n", ".gitignore": "*.log\n"})
	gitRun(t, e.work, "push", "-q", "origin", "HEAD:refs/heads/develop")
	gitRun(t, root, "clone", "-q", "-b", "develop", e.origin, e.clone)
	e.client = gitmanager.New(e.run, gitmanager.Config{
		Command:       command,
		Repo:          e.clone,
		Base:          "develop",
		Token:         token,
		Author:        gitmanager.Author{Name: "Fábrica de pruebas", Email: "fabrica@example.com"},
		VerifyTimeout: time.Hour,
	})
	return e
}

// start crea la rama y el worktree del issue 1.
func (e *env) start(t *testing.T) gitmanager.Branch {
	t.Helper()
	b, err := e.client.Start(t.Context(), 1, "login", e.folder)
	must(t, err)
	return b
}

// pushDevelop hace un commit en develop desde work y lo sube.
func (e *env) pushDevelop(t *testing.T, files map[string]string) string {
	t.Helper()
	commit(t, e.work, "en develop", files)
	gitRun(t, e.work, "push", "-q", "origin", "develop")
	return gitRun(t, e.work, "rev-parse", "HEAD")
}

// pushIssue hace desde work, como la persona, un commit en la rama del issue y lo sube.
func (e *env) pushIssue(t *testing.T, branch string, files map[string]string) string {
	t.Helper()
	gitRun(t, e.work, "fetch", "-q", "origin")
	gitRun(t, e.work, "switch", "-q", "--detach", "origin/"+branch)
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

// script escribe en path un script de sh ejecutable.
func script(t *testing.T, path, body string) {
	t.Helper()
	write(t, filepath.Dir(path), filepath.Base(path), "#!/bin/sh\n"+body)
	info, err := os.Stat(path)
	must(t, err)
	must(t, os.Chmod(path, info.Mode()|0o100))
}

func must(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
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

func wantContains(t *testing.T, got string, want ...string) {
	t.Helper()
	for _, w := range want {
		if !strings.Contains(got, w) {
			t.Errorf("%q no contiene %q", got, w)
		}
	}
}

// closeIssue cierra el issue 1 sin ficheros ni verificación.
func (e *env) closeIssue(t *testing.T) error {
	t.Helper()
	_, err := e.client.Close(t.Context(), 1, "feat(#1):Login", nil, "", io.Discard)
	return err
}
