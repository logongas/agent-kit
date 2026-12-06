package claude

import "github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/agentrunner"

// Runner es el agentrunner.Runner de claude -p.
type Runner struct{}

var _ agentrunner.Runner = Runner{}

// Command devuelve la orden que lanza claude -p con el skill skill sobre el fichero input, con el
// modelo model, sin pedir permisos, y con la salida en JSON validada contra el esquema schema.
func (Runner) Command(skill, input, model string, schema []byte) []string {
	return []string{
		"claude", "-p", "/" + skill + " " + input, "--model", model,
		"--dangerously-skip-permissions", "--output-format", "json", "--json-schema", string(schema),
	}
}
