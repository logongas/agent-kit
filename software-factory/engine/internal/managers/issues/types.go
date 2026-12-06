package issues

import "github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"

// Los tipos, constantes y errores de github que salen en las firmas del Manager, para quien no
// importa la herramienta (factory). Son los mismos tipos y los mismos errores: un errors.Is sobre
// ErrUnauthorized sirve con el de github.

// Issue es github.Issue.
type Issue = github.Issue

// Card es github.Card.
type Card = github.Card

// Comment es github.Comment.
type Comment = github.Comment

// Account es github.Account.
type Account = github.Account

// CloseReason es github.CloseReason.
type CloseReason = github.CloseReason

// Las razones con las que se cierra un issue.
const (
	CloseCompleted  = github.CloseCompleted
	CloseNotPlanned = github.CloseNotPlanned
)

// ErrUnauthorized es github.ErrUnauthorized: un 401, el token no es válido.
var ErrUnauthorized = github.ErrUnauthorized

// ErrAmbiguousBoard es github.ErrAmbiguousBoard: no se sabe cuál es el tablero del repositorio.
var ErrAmbiguousBoard = github.ErrAmbiguousBoard
