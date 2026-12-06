package fakes

import (
	"archive/tar"
	"bytes"
	"context"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/git"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/sbx"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/sandboxes"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/config"
)

// gitEnvTest es lo que hay en git de una prueba de los fakes, en t.TempDir(): origin, un bare con
// main y develop; y el clon del Engine, hecho con git.Clone, con develop como única rama local.
type gitEnvTest struct {
	repo  github.Repo
	clone string
	git   git.Repo
}

// newGitEnv prepara el origin y el clon del Engine de una prueba.
func newGitEnv(t *testing.T) *gitEnvTest {
	t.Helper()
	root := t.TempDir()
	origin := filepath.Join(root, "origin.git")
	work := filepath.Join(root, "work")
	clone := filepath.Join(root, "factoria", "clon")
	setup := func(dir string, args ...string) {
		t.Helper()
		if _, err := RunGit(t.Context(), dir, args...); err != nil {
			t.Fatal(err)
		}
	}
	setup(root, "init", "-q", "--bare", "-b", "main", origin)
	setup(root, "clone", "-q", origin, work)
	if err := os.WriteFile(filepath.Join(work, "README.md"), []byte("hola\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	setup(work, "add", "-A")
	setup(work, "commit", "-q", "-m", "inicio")
	setup(work, "push", "-q", "origin", "HEAD:refs/heads/main", "HEAD:refs/heads/develop")
	author := git.Author{Name: "Fábrica de pruebas", Email: "fabrica@example.com"}
	repo, err := git.Clone(t.Context(), proc.New(), origin, clone, "develop", "ghp_secreto123", author)
	if err != nil {
		t.Fatal(err)
	}
	return &gitEnvTest{repo: github.Repo{Owner: "duena", Name: "repo"}, clone: clone, git: repo}
}

// preparedSandbox devuelve los sandboxes de env con el del issue 3 preparado en issue-3, en
// origin/develop del clon del Engine, y su nombre.
func preparedSandbox(t *testing.T, env *gitEnvTest) (*Sandboxes, string) {
	t.Helper()
	fake := NewSandboxes(t, env.repo, env.clone)
	fake.SetTemplate("software-factory-java-angular:0123456789ab")
	name := sandboxes.IssueName(sandboxes.Prefix(config.Slug(env.repo)), 3)
	if err := fake.Prepare(t.Context(), name, "issue-3", "refs/remotes/origin/develop"); err != nil {
		t.Fatal(err)
	}
	return fake, name
}

// tarOf es un tar con los ficheros files (ruta → contenido), como el que factory pasa a Copy.
func tarOf(t *testing.T, files map[string]string) io.Reader {
	t.Helper()
	var buf bytes.Buffer
	tw := tar.NewWriter(&buf)
	for name, content := range files {
		if err := tw.WriteHeader(&tar.Header{Name: name, Mode: 0o600, Size: int64(len(content))}); err != nil {
			t.Fatal(err)
		}
		if _, err := io.WriteString(tw, content); err != nil {
			t.Fatal(err)
		}
	}
	if err := tw.Close(); err != nil {
		t.Fatal(err)
	}
	return &buf
}

func TestFakeSandboxesFetch(t *testing.T) {
	env := newGitEnv(t)
	fake, name := preparedSandbox(t, env)
	const input = `{"issue":3}`
	if err := fake.Copy(t.Context(), name, tarOf(t, map[string]string{"factory/entrada.json": input}), []string{"factory"}); err != nil {
		t.Fatal(err)
	}
	result := ClaudeOutput(`{"fase":"Planeando"}`)
	var head string
	fake.Agent = func(ctx context.Context, _, dir, home string, out, _ io.Writer, _ []string) sbx.Exit {
		if got, err := os.ReadFile(filepath.Clean(filepath.Join(home, "factory", "entrada.json"))); err != nil || string(got) != input {
			t.Errorf("entrada.json en el home = %q, %v; quiere lo copiado, %q", got, err, input)
		}
		head = AgentCommit(ctx, t, dir, "[Planeando] plan", "plan.md")
		if _, err := io.WriteString(out, result); err != nil {
			t.Error(err)
		}
		return sbx.Exit{}
	}

	var out, errw bytes.Buffer
	exit, err := fake.Run(t.Context(), name, time.Minute, &out, &errw, "claude", "-p")
	if err != nil || exit.Code != 0 {
		t.Fatalf("Run = %+v, %v", exit, err)
	}
	if out.String() != result {
		t.Errorf("stdout = %q; quiere %q", out.String(), result)
	}

	got, err := env.git.FetchSandbox(t.Context(), name, "issue-3")
	if err != nil {
		t.Fatal(err)
	}
	if got != head {
		t.Errorf("FetchSandbox = %s; quiere el commit del agente, %s", got, head)
	}
	for ref := range strings.Lines(mustGit(t, env.clone, "for-each-ref", "--format=%(refname)", "refs/remotes/")) {
		if strings.HasPrefix(ref, "refs/remotes/sandbox-") {
			t.Errorf("FetchSandbox ha creado %s", strings.TrimSpace(ref))
		}
	}
}

func TestFakeSandboxesRebaseAndGone(t *testing.T) {
	env := newGitEnv(t)
	fake, name := preparedSandbox(t, env)
	fake.Agent = func(ctx context.Context, _, dir, _ string, _, _ io.Writer, _ []string) sbx.Exit {
		AgentCommit(ctx, t, dir, "uno", "uno.md")
		if _, err := RunGit(ctx, dir, "rebase", "--exec", "false", "HEAD~1"); err == nil {
			t.Error("el rebase con un exec que falla ha acabado")
		}
		return sbx.Exit{}
	}
	if _, err := fake.Run(t.Context(), name, time.Minute, io.Discard, io.Discard, "claude", "-p"); err != nil {
		t.Fatal(err)
	}

	state, err := fake.GitState(t.Context(), name)
	if err != nil {
		t.Fatal(err)
	}
	if want := (sbx.GitState{InProgress: "rebase"}); state != want {
		t.Errorf("GitState = %+v; quiere %+v", state, want)
	}

	fake.RemoveByHand(t, name)
	if _, err := fake.Run(t.Context(), name, time.Minute, io.Discard, io.Discard, "claude", "-p"); !errors.Is(err, sbx.ErrUnavailable) {
		t.Errorf("Run tras borrarlo = %v; quiere sbx.ErrUnavailable", err)
	}
	if exists, err := fake.Exists(t.Context(), name); err != nil || exists {
		t.Errorf("Exists tras borrarlo = %v, %v; quiere false, nil", exists, err)
	}
}

// mustGit lanza git args en dir y devuelve su salida; si falla, la prueba acaba.
func mustGit(t *testing.T, dir string, args ...string) string {
	t.Helper()
	out, err := RunGit(t.Context(), dir, args...)
	if err != nil {
		t.Fatal(err)
	}
	return out
}
