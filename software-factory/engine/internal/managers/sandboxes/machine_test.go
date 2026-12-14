package sandboxes_test

import (
	"errors"
	"strings"
	"testing"

	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/sandboxes"
)

func TestCheckMachine(t *testing.T) {
	lookPath := func(missing string) func(string) (string, error) {
		return func(name string) (string, error) {
			if name == missing {
				return "", errors.New("no está en el PATH")
			}
			return "/usr/bin/" + name, nil
		}
	}
	if err := sandboxes.CheckMachine(lookPath("")); err != nil {
		t.Errorf("CheckMachine con todo = %v; se esperaba nil", err)
	}
	for _, missing := range []string{
		"git", "gh", "github-issue.sh", "github-kanban.sh", "git-manager.sh", "agent-sandbox.sh",
	} {
		want := missing + " no está instalado: lanza agent-kit-install.sh"
		if err := sandboxes.CheckMachine(lookPath(missing)); err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("CheckMachine sin %s = %v; se esperaba %q", missing, err, want)
		}
	}
}
