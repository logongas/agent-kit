package sandboxes

import "github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/agentsandbox"

// Los tipos, constantes y errores de agent-sandbox que salen en las firmas del Manager, para quien
// no importa la herramienta (factory). Son los mismos tipos y los mismos errores: un errors.Is con
// los de aquí sirve con los de ella.

// Agents es agentsandbox.Client: lo que lanza las VM. Lo implementa también el doble de las pruebas.
type Agents = agentsandbox.Client

// RunSpec es agentsandbox.RunSpec: un agente que lanzar.
type RunSpec = agentsandbox.RunSpec

// RunResult es agentsandbox.RunResult: cómo ha acabado un agente.
type RunResult = agentsandbox.RunResult

// ExecSpec es agentsandbox.ExecSpec: una orden que ejecutar.
type ExecSpec = agentsandbox.ExecSpec

// ExecResult es agentsandbox.ExecResult: cómo ha acabado la orden de la verificación.
type ExecResult = agentsandbox.ExecResult

// Status es agentsandbox.Status.
type Status = agentsandbox.Status

// Commit es agentsandbox.Commit.
type Commit = agentsandbox.Commit

// Tokens es agentsandbox.Tokens.
type Tokens = agentsandbox.Tokens

// ModelUsage es agentsandbox.ModelUsage.
type ModelUsage = agentsandbox.ModelUsage

// Los estados de una ejecución (ver agentsandbox).
const (
	StatusCompleted  = agentsandbox.StatusCompleted
	StatusFailed     = agentsandbox.StatusFailed
	StatusTimeout    = agentsandbox.StatusTimeout
	StatusStopped    = agentsandbox.StatusStopped
	StatusInfraError = agentsandbox.StatusInfraError
	StatusQuota      = agentsandbox.StatusQuota
)

// Los errores de agent-sandbox (ver agentsandbox).
var (
	ErrUnavailable = agentsandbox.ErrUnavailable
	ErrQuota       = agentsandbox.ErrQuota
	ErrUsage       = agentsandbox.ErrUsage
)
