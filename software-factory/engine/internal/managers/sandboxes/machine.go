package sandboxes

import (
	"fmt"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/agentsandbox"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/gitmanager"
)

// CheckMachine comprueba, con lookPath (proc.Runner.LookPath), que están instaladas las órdenes que
// la factoría lanza: git, gh (de la que tiran las de GitHub) y las del kit. Devuelve el primer
// error, que para el Engine: no es de ningún issue. Lo que además necesita agent-sandbox (sbx,
// docker, KVM, el login...) lo comprueba CheckSetup.
func CheckMachine(lookPath func(name string) (string, error)) error {
	for _, name := range []string{
		"git", "gh", github.IssueCommand, github.KanbanCommand, gitmanager.Command, agentsandbox.Command,
	} {
		if _, err := lookPath(name); err != nil {
			return fmt.Errorf("%s no está instalado: lanza agent-kit-install.sh: %w", name, err)
		}
	}
	return nil
}
