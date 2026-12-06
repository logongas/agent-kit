package fakes

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
)

// gitEnv es el entorno de git de las pruebas fuera de git.Repo: el de git.Repo sin el token
// (ADR-02 de agents_wiki/software-factory/integraciones/git/ADR.md), con la identidad que el Engine pone dentro de los sandboxes.
var gitEnv = []string{
	"LC_ALL=C",
	"GIT_CONFIG_GLOBAL=/dev/null",
	"GIT_CONFIG_NOSYSTEM=1",
	"GIT_CONFIG_PARAMETERS=",
	"GIT_CONFIG_COUNT=2",
	"GIT_CONFIG_KEY_0=core.excludesFile",
	"GIT_CONFIG_VALUE_0=/dev/null",
	"GIT_CONFIG_KEY_1=core.attributesFile",
	"GIT_CONFIG_VALUE_1=/dev/null",
	"GIT_TERMINAL_PROMPT=0",
	"GIT_ASKPASS=",
	"GIT_AUTHOR_NAME=factory",
	"GIT_AUTHOR_EMAIL=factory@localhost",
	"GIT_COMMITTER_NAME=factory",
	"GIT_COMMITTER_EMAIL=factory@localhost",
}

// RunGit lanza git args en dir y devuelve su salida sin el salto de línea final. Si sale con un
// código distinto de 0, el error envuelve el *proc.ExitError.
func RunGit(ctx context.Context, dir string, args ...string) (string, error) {
	res, err := proc.New().Run(ctx, proc.Cmd{Name: "git", Args: args, Dir: dir, Env: gitEnv})
	if err != nil {
		return "", fmt.Errorf("git %s: %w", strings.Join(args, " "), err)
	}
	return strings.TrimSuffix(string(res.Stdout), "\n"), nil
}

// AgentCommit hace como el agente, en el clon dir del sandbox, un commit msg que crea o cambia file
// (con sus carpetas), y devuelve su SHA.
func AgentCommit(ctx context.Context, t *testing.T, dir, msg, file string) string {
	t.Helper()
	p := filepath.Join(dir, file)
	if err := os.MkdirAll(filepath.Dir(p), 0o750); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, []byte(msg+"\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	for _, args := range [][]string{{"add", "-A"}, {"commit", "-q", "-m", msg}} {
		if _, err := RunGit(ctx, dir, args...); err != nil {
			t.Fatal(err)
		}
	}
	head, err := RunGit(ctx, dir, "rev-parse", "HEAD")
	if err != nil {
		t.Fatal(err)
	}
	return head
}

// ClaudeOutput es el stdout de claude -p --output-format json de una sesión que acaba bien con el
// resultado structured, un objeto JSON: lo que escribe el «agente» de una prueba.
func ClaudeOutput(structured string) string {
	return `{"type":"result","subtype":"success","is_error":false,"result":"hecho","structured_output":` + structured + `}`
}
