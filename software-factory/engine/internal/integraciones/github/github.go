package github

import (
	"context"
	"time"
)

// Client es todo lo que el Engine hace en GitHub, con el token y sobre el repositorio de la
// factoría. Lo usa managers/issues.
//
// Sus errores quedan en tres clases: *RateLimitError, cupo agotado, se espera
// hasta Reset; *PermanentError, repetir no lo arregla, es un fallo de la vuelta del issue; y la
// infraestructura (5xx, red, plazo vencido, 401, una orden que falta), envuelta con ErrUnavailable
// y un 401 además con ErrUnauthorized. EnsureBoard, Cards y Move dan además *BoardGoneError: el
// tablero, su campo Status o una columna ya no existe; managers/issues rehace el tablero y repite.
// Con el ctx cancelado, el error de ctx. Ninguno lleva el token.
type Client interface {
	// Account devuelve la cuenta del token y sus scopes. Scopes es nil si el token no es clásico.
	Account(ctx context.Context) (Account, error)

	// OpenIssues devuelve los issues abiertos, sin las pull requests, del más antiguo al más nuevo:
	// el orden en que se eligen. Body llega vacío: el cuerpo se lee con Issue.
	OpenIssues(ctx context.Context) ([]Issue, error)

	// Issue devuelve el issue n, abierto o cerrado. Si no existe, *PermanentError.
	Issue(ctx context.Context, n int) (Issue, error)

	// Comments devuelve todos los comentarios del issue n, del más antiguo al más nuevo. Si el issue
	// no existe, *PermanentError.
	Comments(ctx context.Context, n int) ([]Comment, error)

	// Permission devuelve el permiso de la cuenta login en el repositorio: admin, write, read o none.
	// Una cuenta que no existe da none sin error. En un repositorio público, una cuenta sin relación
	// con él (como ghost) da read.
	Permission(ctx context.Context, login string) (string, error)

	// EnsureLabel crea la etiqueta name con el color color (hexadecimal sin #), y si ya existe le
	// pone ese color.
	EnsureLabel(ctx context.Context, name, color string) error

	// AddLabel pone la etiqueta name al issue n. Si el issue no existe, *PermanentError.
	AddLabel(ctx context.Context, n int, name string) error

	// RemoveLabel quita la etiqueta name del issue n. Que el issue no la tenga, o que no exista, no
	// es error.
	RemoveLabel(ctx context.Context, n int, name string) error

	// RemoveLabelEverywhere quita la etiqueta name de todos los issues que la tienen, abiertos y
	// cerrados.
	RemoveLabelEverywhere(ctx context.Context, name string) error

	// Comment publica body como comentario del issue n y devuelve la URL del comentario. Si el
	// issue no existe o body no vale (demasiado largo), *PermanentError.
	Comment(ctx context.Context, n int, body string) (string, error)

	// Close cierra el issue n con el motivo reason. Si el issue no existe, *PermanentError.
	Close(ctx context.Context, n int, reason CloseReason) error

	// EnsureBoard deja listo el tablero y lo devuelve: el proyecto de la cuenta dueña que se llama
	// title, sin distinguir mayúsculas (lo crea si no hay ninguno), enlazado al repositorio, con una
	// opción del campo Status por columna en el orden de columns y una vista de tablero que se llama
	// view. Las opciones que ya existen conservan su id y sus tarjetas; las que sobran se borran si
	// ninguna tarjeta las usa y si no se quedan al final. Solo escribe lo que cambia. Una columna
	// que ya estaba con otras mayúsculas conserva su nombre en GitHub, pero Board.Columns y
	// Card.Column usan el pedido. Si varios proyectos se llaman title y no hay uno solo enlazado,
	// ErrAmbiguousBoard sin escribir nada.
	EnsureBoard(ctx context.Context, title, view string, columns []Column) (Board, error)

	// Cards devuelve las tarjetas del tablero b que son issues de este repositorio, abiertos y
	// cerrados.
	Cards(ctx context.Context, b Board) ([]Card, error)

	// Move pone el issue n en la columna column del tablero b, añadiéndolo si no está, y devuelve el
	// id de su item. Repetirlo no duplica la tarjeta. Una columna que no está en b.Columns es
	// *PermanentError, sin llamar a GitHub. Si el issue no existe, *PermanentError.
	Move(ctx context.Context, b Board, n int, column string) (itemID string, err error)

	// Editors devuelve las cuentas que han editado el comentario de node id commentNodeID, cada una
	// una vez y en el orden de GitHub. Una cuenta borrada es ghost.
	Editors(ctx context.Context, commentNodeID string) ([]string, error)

	// SetIssueStatus pone al issue n el issue status status. Si el issue está cerrado o ya lo tiene,
	// no hace nada; un status que el repositorio no tiene es *PermanentError.
	SetIssueStatus(ctx context.Context, n int, status string) error
}

// Account es la cuenta del token: la de la fábrica.
type Account struct {
	Login  string
	ID     int64
	Name   string
	Scopes []string
}

// Issue es un issue del repositorio de la factoría.
type Issue struct {
	Number                           int
	NodeID, Title, Body, URL, Author string
	Open                             bool
	Created                          time.Time
	// BlockedBy son los issues abiertos que lo bloquean, sin contar los cerrados.
	BlockedBy int
}

// Comment es un comentario de un issue.
type Comment struct {
	ID                        int64
	NodeID, Author, Body, URL string
	Created                   time.Time
}

// CloseReason es el motivo con el que se cierra un issue (state_reason de GitHub).
type CloseReason string

// Los dos motivos de cierre: hecho, o no se va a hacer.
const (
	CloseCompleted  CloseReason = "completed"
	CloseNotPlanned CloseReason = "not_planned"
)

// Column es una columna del tablero: una opción del campo Status, con su color (GRAY, BLUE, GREEN,
// YELLOW, ORANGE, RED, PINK o PURPLE).
type Column struct{ Name, Color string }

// Board es el tablero (Project v2) de la factoría: su número y sus columnas. Columns va del nombre
// de cada columna al id de su opción en el campo Status.
type Board struct {
	Number  int
	Columns map[string]string
}

// Card es la tarjeta de un issue del repositorio en el tablero. Column es "" si la tarjeta no
// tiene columna, e IssueStatus es "" si el issue no tiene issue status.
type Card struct {
	ItemID      string
	Issue       int
	Column      string
	IssueStatus string
	Closed      bool
}
