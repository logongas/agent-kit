package github

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	gogithub "github.com/google/go-github/v93/github"
)

// RateLimitError es el cupo de GitHub agotado: hay que esperar hasta Reset.
type RateLimitError struct{ Reset time.Time }

func (e *RateLimitError) Error() string {
	return "cupo de GitHub agotado hasta " + e.Reset.Format(time.DateTime)
}

// PermanentError es un error de GitHub que repetir no arregla (un 422, un 404 de algo que debe
// existir): un fallo de la vuelta del issue, no infraestructura (especificación §6.9).
type PermanentError struct {
	Status int
	Msg    string
}

func (e *PermanentError) Error() string { return fmt.Sprintf("GitHub %d: %s", e.Status, e.Msg) }

// BoardGoneError es que el tablero, su campo Status o una de sus opciones ya no existe (NOT_FOUND
// de GraphQL del proyecto, o 422 por una opción desconocida). No es culpa del issue: factory
// prepara otra vez el tablero y repite la operación una vez (especificación §6.9).
type BoardGoneError struct{ Msg string }

func (e *BoardGoneError) Error() string { return "el tablero ya no existe: " + e.Msg }

// ErrUnavailable marca los errores de infraestructura: GitHub no responde, responde con un 5xx o con
// un error que no se sabe clasificar, se ha pasado el plazo de la petición o hay un 401. factory
// los reintenta.
var ErrUnavailable = errors.New("GitHub no disponible")

// ErrAmbiguousBoard es que varios proyectos de la cuenta dueña se llaman como el repositorio y no
// hay uno solo enlazado a él: EnsureBoard no sabe cuál es el tablero. factory lo apunta y espera a
// que la persona lo arregle (arquitectura §6, waitReady).
var ErrAmbiguousBoard = errors.New("tablero ambiguo")

// ErrUnauthorized es un 401: infraestructura (se reintenta), pero el log dice que el token no es
// válido.
var ErrUnauthorized = errors.New("token no válido")

// graphQLError es un error GraphQL que llega con HTTP 200, con su type ("NOT_FOUND"...).
type graphQLError struct{ Type, Msg string }

func (e *graphQLError) Error() string { return "GraphQL " + e.Type + ": " + e.Msg }

// graphQLStatus da el código HTTP equivalente de un type que repetir no arregla; con otro type, ok
// es false.
func graphQLStatus(typ string) (status int, ok bool) {
	switch typ {
	case "NOT_FOUND":
		return http.StatusNotFound, true
	case "FORBIDDEN":
		return http.StatusForbidden, true
	case "UNPROCESSABLE":
		return http.StatusUnprocessableEntity, true
	// Lo da updateProjectV2ItemFieldValue con un id de opción de Status que no es del campo o que se ha
	// borrado (medido en la tarea 19).
	case "VALIDATION":
		return http.StatusUnprocessableEntity, true
	}
	return 0, false
}

// classify deja err en una de las clases de Client: *RateLimitError, *PermanentError o
// infraestructura (envuelto con ErrUnavailable; un 401, también con ErrUnauthorized). El ctx
// cancelado, que es la parada, va tal cual. Con board, la petición es del tablero: un 404 o un 422
// es *BoardGoneError, porque lo que falta es el tablero, su campo Status o una opción, y no es
// culpa del issue (arquitectura decisión 32).
//
// Los límites secundarios de go-github (*AbuseRateLimitError) y su *RateLimitError, que solo sale si
// la respuesta no dice hasta cuándo esperar, no son *ErrorResponse: quedan como infraestructura.
func classify(err error, board bool) error {
	if err == nil {
		return nil
	}
	if _, ok := errors.AsType[*RateLimitError](err); ok || errors.Is(err, context.Canceled) {
		return err
	}
	status, msg, ok := apiError(err)
	switch {
	case !ok, status == http.StatusTooManyRequests, status < 400 || status > 499:
		return fmt.Errorf("%w: %w", ErrUnavailable, err)
	case status == http.StatusUnauthorized:
		return fmt.Errorf("%w, %w: %w", ErrUnavailable, ErrUnauthorized, err)
	case board && (status == http.StatusNotFound || status == http.StatusUnprocessableEntity):
		return &BoardGoneError{Msg: msg}
	}
	return &PermanentError{Status: status, Msg: msg}
}

// apiError saca el código HTTP y el mensaje de una respuesta de error de GitHub, REST o GraphQL.
func apiError(err error) (status int, msg string, ok bool) {
	if e, ok := errors.AsType[*gogithub.ErrorResponse](err); ok && e.Response != nil {
		return e.Response.StatusCode, restMessage(e), true
	}
	if e, ok := errors.AsType[*graphQLError](err); ok {
		status, ok := graphQLStatus(e.Type)
		return status, e.Msg, ok
	}
	return 0, "", false
}

// restMessage es el mensaje de GitHub con el detalle de cada error («Validation Failed: body is
// too long»).
func restMessage(e *gogithub.ErrorResponse) string {
	details := make([]string, 0, len(e.Errors))
	for _, d := range e.Errors {
		if d.Message != "" {
			details = append(details, d.Message)
		} else {
			details = append(details, d.Error())
		}
	}
	if len(details) == 0 {
		return e.Message
	}
	return e.Message + ": " + strings.Join(details, "; ")
}

// isNotFound dice si err es un 404 de REST, para los que no son error y se tratan antes de classify.
func isNotFound(err error) bool {
	e, ok := errors.AsType[*gogithub.ErrorResponse](err)
	return ok && e.Response != nil && e.Response.StatusCode == http.StatusNotFound
}
