package github

import "context"

// Client es todo lo que el Engine hace en GitHub, por REST y GraphQL, con el token y sobre el
// repositorio de la factoría. Lo usan main y factory.
//
// Sus errores quedan en tres clases (arquitectura §7): *RateLimitError, cupo agotado, se espera
// hasta Reset; *PermanentError, repetir no lo arregla, es un fallo de la vuelta del issue; y la
// infraestructura (5xx, red, plazo vencido, 401), envuelta con ErrUnavailable y un 401 además con
// ErrUnauthorized. EnsureBoard, Cards, AddCard y SetColumn dan además *BoardGoneError: el tablero,
// su campo Status o una opción ya no existe; factory rehace el tablero y repite. Con el ctx
// cancelado, el error de ctx. Ninguno lleva el token.
type Client interface {
	// Account devuelve la cuenta del token y sus scopes (cabecera X-OAuth-Scopes de GET /user).
	// Scopes es nil si GitHub no manda la cabecera: el token no es clásico.
	Account(ctx context.Context) (Account, error)

	// OpenIssues devuelve los issues abiertos, sin las pull requests, del más antiguo al más nuevo:
	// el orden en que se eligen (especificación §6.2 paso 5).
	OpenIssues(ctx context.Context) ([]Issue, error)

	// Issue devuelve el issue n, abierto o cerrado. Si no existe, *PermanentError.
	Issue(ctx context.Context, n int) (Issue, error)

	// Comments devuelve todos los comentarios del issue n, del más antiguo al más nuevo. Si el issue
	// no existe, *PermanentError.
	Comments(ctx context.Context, n int) ([]Comment, error)

	// Permission devuelve el permiso de la cuenta login en el repositorio: admin, write, read o none.
	// Una cuenta que no existe (404) da none sin error. La cuenta ghost, en un repositorio público,
	// da read.
	Permission(ctx context.Context, login string) (string, error)

	// EnsureLabel crea la etiqueta name con el color color (hexadecimal sin #) si no existe, y si
	// existe con otro color, se lo cambia.
	EnsureLabel(ctx context.Context, name, color string) error

	// AddLabel pone la etiqueta name al issue n. Si el issue no existe, *PermanentError.
	AddLabel(ctx context.Context, n int, name string) error

	// RemoveLabel quita la etiqueta name del issue n. Que el issue no la tenga (404) no es error.
	RemoveLabel(ctx context.Context, n int, name string) error

	// RemoveLabelEverywhere quita la etiqueta name de todos los issues que la tienen, abiertos y
	// cerrados (especificación §6.1.10).
	RemoveLabelEverywhere(ctx context.Context, name string) error

	// Comment publica body como comentario del issue n y devuelve la URL del comentario. Si el
	// issue no existe o body no vale (demasiado largo), *PermanentError.
	Comment(ctx context.Context, n int, body string) (string, error)

	// Close cierra el issue n con el motivo reason. Si el issue no existe, *PermanentError.
	Close(ctx context.Context, n int, reason CloseReason) error

	// BranchExists dice si la rama branch existe en el repositorio. Que no exista (404) no es error.
	BranchExists(ctx context.Context, branch string) (bool, error)

	// EnsureBoard deja listo el tablero y lo devuelve (especificación §6.1, paso 7): el proyecto de
	// la cuenta dueña que se llama como el repositorio (lo crea si no hay ninguno), enlazado al
	// repositorio, con una opción del campo Status por columna en el orden de columns y la vista de
	// tablero Kanban. Las opciones que ya existen conservan su id y su color; las que sobran se
	// borran si ninguna tarjeta las usa y si no se quedan al final. Solo escribe lo que cambia. No
	// toca la sincronización del proyecto con el issue status: la API no deja cambiarla. Si varios
	// proyectos se llaman como el repositorio y no hay uno solo enlazado, ErrAmbiguousBoard sin
	// escribir nada. Si el proyecto no tiene campo Status, desaparece después de encontrarlo o GitHub
	// rechaza una de sus escrituras con un 404 o un 422 (NOT_FOUND, UNPROCESSABLE, VALIDATION),
	// *BoardGoneError.
	EnsureBoard(ctx context.Context, columns []Column) (Board, error)

	// Cards devuelve las tarjetas del tablero b que son issues de este repositorio, con una consulta
	// GraphQL de bajo coste por cada 100 items (arquitectura §3.10).
	Cards(ctx context.Context, b Board) ([]Card, error)

	// AddCard añade al tablero b el issue de node id issueNodeID y devuelve el id del item. Si ya
	// está, GitHub devuelve el item que había: repetirlo no duplica la tarjeta.
	AddCard(ctx context.Context, b Board, issueNodeID string) (string, error)

	// SetColumn pone el item itemID del tablero b en la columna column. Una columna que no está en
	// b.Options es *PermanentError, sin llamar a GitHub.
	SetColumn(ctx context.Context, b Board, itemID, column string) error

	// Editors devuelve las cuentas que han editado el comentario de node id commentNodeID
	// (userContentEdits), cada una una vez y en el orden de GitHub. Una cuenta borrada es ghost.
	Editors(ctx context.Context, commentNodeID string) ([]string, error)

	// SetIssueStatus pone al issue n el issue status status. Si el issue está cerrado o ya lo tiene,
	// no hace nada; un status que el repositorio no tiene es *PermanentError.
	SetIssueStatus(ctx context.Context, n int, status string) error
}
