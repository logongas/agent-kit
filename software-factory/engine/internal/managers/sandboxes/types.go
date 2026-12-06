package sandboxes

import "github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/sbx"

// Los tipos de sbx que salen en las firmas del Manager, para quien no importa la herramienta
// (factory). Son los mismos tipos.

// Exit es sbx.Exit: cómo ha acabado una orden lanzada en un sandbox.
type Exit = sbx.Exit

// GitState es sbx.GitState: cómo está el clon de un sandbox.
type GitState = sbx.GitState
