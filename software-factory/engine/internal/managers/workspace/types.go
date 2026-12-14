package workspace

import (
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/git"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/gitmanager"
)

// Los tipos y errores de git y de git-manager que salen en las firmas del Manager, para quien no
// importa las herramientas (factory). Son los mismos tipos y los mismos errores: un errors.Is o un
// errors.As con los de aquí sirve con los de ellas.

// Commit es git.Commit.
type Commit = git.Commit

// Author es git.Author.
type Author = git.Author

// Local es git.Local, el git del worktree de un issue (ver Worktree): lee y escribe solo en local.
type Local = git.Local

// Branch es gitmanager.Branch.
type Branch = gitmanager.Branch

// Status es gitmanager.Status.
type Status = gitmanager.Status

// Pulled es gitmanager.Pulled.
type Pulled = gitmanager.Pulled

// Updated es gitmanager.Updated.
type Updated = gitmanager.Updated

// Pushed es gitmanager.Pushed.
type Pushed = gitmanager.Pushed

// Closed es gitmanager.Closed.
type Closed = gitmanager.Closed

// Removed es gitmanager.Removed.
type Removed = gitmanager.Removed

// ConflictError es gitmanager.ConflictError: hay conflictos y el merge queda a medias.
type ConflictError = gitmanager.ConflictError

// DirtyError es gitmanager.DirtyError: el worktree no está limpio.
type DirtyError = gitmanager.DirtyError

// MismatchError es gitmanager.MismatchError: el squash publicado no es igual que el issue.
type MismatchError = gitmanager.MismatchError

// PushRefusedError es gitmanager.PushRefusedError. De una operación repetida por la
// infraestructura sale además como *infra.Failure, sin el tipo.
type PushRefusedError = gitmanager.PushRefusedError

// Los errores de git-manager y de git (ver gitmanager y git).
var (
	ErrBaseOutside     = gitmanager.ErrBaseOutside
	ErrOriginMoved     = gitmanager.ErrOriginMoved
	ErrVerifyFailed    = gitmanager.ErrVerifyFailed
	ErrNothingToMerge  = gitmanager.ErrNothingToMerge
	ErrNotFound        = gitmanager.ErrNotFound
	ErrUsage           = gitmanager.ErrUsage
	ErrUnavailable     = gitmanager.ErrUnavailable
	ErrSeveralBranches = git.ErrSeveralBranches
)
