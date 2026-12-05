package factory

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

	"github.com/logongas/agent-kit/software-factory/engine/internal/git"
	"github.com/logongas/agent-kit/software-factory/engine/internal/sandbox"
)

// preparedSandbox devuelve los sandboxes de env con el del issue 3 preparado en issue-3, en
// origin/develop del clon del Engine, y su nombre.
func preparedSandbox(t *testing.T, env *testEnv) (*fakeSandboxes, string) {
	t.Helper()
	sbx := newFakeSandboxes(t, env.cfg.Repo, env.clone)
	sbx.SetTemplate("software-factory-java-angular:0123456789ab")
	name := sandbox.IssueName(sandbox.Prefix(env.cfg.Repo), 3)
	if err := sbx.Prepare(t.Context(), name, "issue-3", "refs/remotes/origin/develop"); err != nil {
		t.Fatal(err)
	}
	return sbx, name
}

// agentCommit hace como el agente, en el clon dir del sandbox, un commit msg que crea o cambia file
// (con sus carpetas), y devuelve su SHA.
func agentCommit(ctx context.Context, t *testing.T, dir, msg, file string) string {
	t.Helper()
	p := filepath.Join(dir, file)
	if err := os.MkdirAll(filepath.Dir(p), 0o750); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, []byte(msg+"\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	for _, args := range [][]string{{"add", "-A"}, {"commit", "-q", "-m", msg}} {
		if _, err := runGit(ctx, dir, args...); err != nil {
			t.Fatal(err)
		}
	}
	head, err := runGit(ctx, dir, "rev-parse", "HEAD")
	if err != nil {
		t.Fatal(err)
	}
	return head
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
	env := newTestEnv(t)
	sbx, name := preparedSandbox(t, env)
	const input = `{"issue":3}`
	if err := sbx.Copy(t.Context(), name, tarOf(t, map[string]string{"factory/entrada.json": input}), []string{"factory"}); err != nil {
		t.Fatal(err)
	}
	result := claudeOutput(`{"fase":"Planeando"}`)
	var head string
	sbx.agent = func(ctx context.Context, _, dir, home string, out, _ io.Writer, _ []string) sandbox.Exit {
		if got, err := os.ReadFile(filepath.Clean(filepath.Join(home, "factory", "entrada.json"))); err != nil || string(got) != input {
			t.Errorf("entrada.json en el home = %q, %v; quiere lo copiado, %q", got, err, input)
		}
		head = agentCommit(ctx, t, dir, "[Planeando] plan", "plan.md")
		if _, err := io.WriteString(out, result); err != nil {
			t.Error(err)
		}
		return sandbox.Exit{}
	}

	var out, errw bytes.Buffer
	exit, err := sbx.Run(t.Context(), name, time.Minute, &out, &errw, "claude", "-p")
	if err != nil || exit.Code != 0 {
		t.Fatalf("Run = %+v, %v", exit, err)
	}
	if out.String() != result {
		t.Errorf("stdout = %q; quiere %q", out.String(), result)
	}

	got, err := env.repo.FetchSandbox(t.Context(), name, "issue-3")
	if err != nil {
		t.Fatal(err)
	}
	if got != head {
		t.Errorf("FetchSandbox = %s; quiere el commit del agente, %s", got, head)
	}
	for ref := range strings.Lines(setupGit(t, env.clone, "for-each-ref", "--format=%(refname)", "refs/remotes/")) {
		if strings.HasPrefix(ref, "refs/remotes/sandbox-") {
			t.Errorf("FetchSandbox ha creado %s", strings.TrimSpace(ref))
		}
	}
}

func TestFakeSandboxesRebaseAndGone(t *testing.T) {
	env := newTestEnv(t)
	sbx, name := preparedSandbox(t, env)
	sbx.agent = func(ctx context.Context, _, dir, _ string, _, _ io.Writer, _ []string) sandbox.Exit {
		agentCommit(ctx, t, dir, "uno", "uno.md")
		if _, err := runGit(ctx, dir, "rebase", "--exec", "false", "HEAD~1"); err == nil {
			t.Error("el rebase con un exec que falla ha acabado")
		}
		return sandbox.Exit{}
	}
	if _, err := sbx.Run(t.Context(), name, time.Minute, io.Discard, io.Discard, "claude", "-p"); err != nil {
		t.Fatal(err)
	}

	state, err := sbx.GitState(t.Context(), name)
	if err != nil {
		t.Fatal(err)
	}
	if want := (sandbox.GitState{InProgress: "rebase"}); state != want {
		t.Errorf("GitState = %+v; quiere %+v", state, want)
	}

	sbx.removeByHand(t, name)
	if _, err := sbx.Run(t.Context(), name, time.Minute, io.Discard, io.Discard, "claude", "-p"); !errors.Is(err, sandbox.ErrUnavailable) {
		t.Errorf("Run tras borrarlo = %v; quiere sandbox.ErrUnavailable", err)
	}
	if exists, err := sbx.Exists(t.Context(), name); err != nil || exists {
		t.Errorf("Exists tras borrarlo = %v, %v; quiere false, nil", exists, err)
	}
}

func TestRefusePushes(t *testing.T) {
	env := newTestEnv(t)
	env.refusePushes(t, "rama protegida")
	err := env.repo.Push(t.Context(), "HEAD", "issue-1")
	refused, ok := errors.AsType[*git.PushRefusedError](err)
	if !ok {
		t.Fatalf("Push = %v; quiere *git.PushRefusedError", err)
	}
	if !strings.Contains(refused.Msg, "rama protegida") {
		t.Errorf("Msg = %q; quiere el mensaje del hook", refused.Msg)
	}
}
