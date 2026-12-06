package workspace

import "github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/git"

// Los tipos y errores de git que salen en las firmas del Manager, para quien no importa la
// herramienta (factory). Son los mismos tipos y los mismos errores: un errors.Is sobre
// ErrEmptySquash sirve con el de git.

// Commit es git.Commit.
type Commit = git.Commit

// Author es git.Author.
type Author = git.Author

// ErrEmptySquash es git.ErrEmptySquash: el squash no deja nada que fusionar.
var ErrEmptySquash = git.ErrEmptySquash
