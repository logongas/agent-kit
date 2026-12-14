package gitmanager_test

import (
	"context"
	"errors"
	"path/filepath"
	"strings"
	"testing"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/gitmanager"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
)

// stub es un Client cuya orden es un script de sh que hace body.
func stub(t *testing.T, body string) gitmanager.Client {
	t.Helper()
	path := filepath.Join(t.TempDir(), "git-manager.sh")
	script(t, path, body)
	return gitmanager.New(proc.New(), gitmanager.Config{Command: path, Repo: "/no", Base: "develop", Token: token})
}

func TestUnavailable(t *testing.T) {
	cases := map[string]struct{ body, want string }{
		"falta un requisito": {
			"echo 'git-manager.sh: error: git 2.30 is too old' >&2\nexit 5\n",
			"git 2.30 is too old",
		},
		"sin permiso": {
			"printf 'git-manager.sh: error: git fetch failed: fatal: Authentication failed\\nmás\\n' >&2\nexit 4\n",
			"Authentication failed\nmás",
		},
		"no está el intérprete": {"exit 127\n", "salió con 127"},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			_, err := stub(t, c.body).Push(t.Context(), 1)
			wantIs(t, err, gitmanager.ErrUnavailable)
			wantContains(t, err.Error(), "git-manager push 1", c.want)
		})
	}
}

func TestCommandNotFound(t *testing.T) {
	client := gitmanager.New(proc.New(), gitmanager.Config{Command: "no-existe-git-manager.sh"})
	_, err := client.Push(t.Context(), 1)
	wantIs(t, err, gitmanager.ErrUnavailable)
	wantContains(t, err.Error(), "no-existe-git-manager.sh", "agent-kit-install.sh")
}

func TestUnclassified(t *testing.T) {
	client := stub(t, "echo 'git-manager.sh: warning: un aviso' >&2\n"+
		"echo 'git-manager.sh: error: git worktree add failed: detalle' >&2\n"+
		"echo \"última línea con $GIT_MANAGER_TOKEN\" >&2\nexit 1\n")
	_, err := client.Push(t.Context(), 1)
	if err == nil || errors.Is(err, gitmanager.ErrUnavailable) {
		t.Fatalf("error = %v; quiere uno sin clasificar", err)
	}
	if want := "git-manager push 1: última línea con ***"; err.Error() != want {
		t.Errorf("error = %q; quiere %q", err, want)
	}
	// Tampoco en los que llevan el mensaje entero, ni en los de close.
	client = stub(t, "echo \"$GIT_MANAGER_TOKEN\" >&2\nexit 13\n")
	_, err = client.Close(t.Context(), 1, "m", nil, "true", nil)
	wantIs(t, err, gitmanager.ErrVerifyFailed)
	if strings.Contains(err.Error(), token) {
		t.Errorf("el error lleva el token: %v", err)
	}
}

func TestBadJSON(t *testing.T) {
	_, err := stub(t, "echo no es JSON\n").Push(t.Context(), 1)
	wantIs(t, err, gitmanager.ErrUnavailable)
}

func TestCancelled(t *testing.T) {
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	_, err := stub(t, "exit 0\n").Push(ctx, 1)
	wantIs(t, err, context.Canceled)
	if errors.Is(err, gitmanager.ErrUnavailable) {
		t.Errorf("la parada no es un fallo de la orden: %v", err)
	}
}

func TestRealErrors(t *testing.T) {
	e := newEnv(t)
	_, err := e.client.Start(t.Context(), 1, "no-vale", e.folder)
	wantIs(t, err, gitmanager.ErrUsage)
	_, err = e.client.Update(t.Context(), 99)
	wantIs(t, err, gitmanager.ErrNotFound)
	gitRun(t, e.clone, "remote", "set-url", "origin", filepath.Join(e.folder, "no-existe"))
	_, err = e.client.Start(t.Context(), 1, "login", e.folder)
	wantIs(t, err, gitmanager.ErrUnavailable)
}
