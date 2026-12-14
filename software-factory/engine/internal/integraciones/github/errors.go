package github

import (
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// RateLimitError es el cupo de GitHub agotado: hay que esperar hasta Reset.
type RateLimitError struct {
	Reset time.Time
	Msg   string
}

func (e *RateLimitError) Error() string {
	msg := "cupo de GitHub agotado hasta " + e.Reset.Format(time.DateTime)
	if e.Msg == "" {
		return msg
	}
	return msg + ": " + e.Msg
}

// PermanentError es un error de GitHub que repetir no arregla (un 422, un 404 de algo que debe
// existir, un error de uso de una orden): un fallo de la vuelta del issue, no infraestructura.
// Status es el estado HTTP equivalente, o 0 si no lo tiene.
type PermanentError struct {
	Status int
	Msg    string
}

func (e *PermanentError) Error() string {
	if e.Status == 0 {
		return "GitHub: " + e.Msg
	}
	return fmt.Sprintf("GitHub %d: %s", e.Status, e.Msg)
}

// BoardGoneError es que el tablero, su campo Status o una de sus columnas ya no existe. No es culpa
// del issue: managers/issues prepara otra vez el tablero y repite la operación una vez.
type BoardGoneError struct{ Msg string }

func (e *BoardGoneError) Error() string { return "el tablero ya no existe: " + e.Msg }

// ErrUnavailable marca los errores de infraestructura: GitHub no responde, responde con un 5xx o con
// un error que no se sabe clasificar, se ha pasado el plazo de una orden, falta una orden o algo que
// ella necesita, o hay un 401. factory los reintenta.
var ErrUnavailable = errors.New("GitHub no disponible")

// ErrAmbiguousBoard es que varios proyectos de la cuenta dueña se llaman como el repositorio y no
// hay uno solo enlazado a él: EnsureBoard no sabe cuál es el tablero. factory lo apunta y espera a
// que la persona lo arregle (en waitReady).
var ErrAmbiguousBoard = errors.New("tablero ambiguo")

// ErrUnauthorized es un 401: infraestructura (se reintenta), pero el log dice que el token no es
// válido.
var ErrUnauthorized = errors.New("token no válido")

// Los códigos de salida de github-issue.sh y github-kanban.sh. El 5 (falta un requisito) y los que
// no son suyos no necesitan nombre: son infraestructura.
const (
	exitError     = 1
	exitUsage     = 2
	exitNotFound  = 3
	exitAuth      = 4
	exitRateLimit = 6
)

// retryAfter es lo que se espera tras un corte que no dice cuánto.
const retryAfter = time.Minute

var (
	httpStatus = regexp.MustCompile(`\(HTTP ([0-9]{3})\)`)
	rateReset  = regexp.MustCompile(`rate limit; reset=([0-9]+)`)
	rateRetry  = regexp.MustCompile(`rate limit; retry-after=([0-9]+)`)
)

// classify da el error de Client de una orden que ha salido con exit y ha escrito stderr. kanban
// dice que es github-kanban.sh. El código no basta para todo: parte se distingue por el mensaje,
// que es parte del contrato de las órdenes.
func classify(exit int, stderr string, kanban bool) error {
	// La última línea es el error, "<orden>: error: <mensaje>"; antes puede haber avisos.
	lines := strings.Split(strings.TrimSpace(stderr), "\n")
	line := strings.TrimSpace(lines[len(lines)-1])
	if line == "" {
		line = fmt.Sprintf("la orden salió con %d sin decir nada", exit)
	}
	msg := line
	if _, after, ok := strings.Cut(line, ": error: "); ok {
		msg = after
	}
	switch exit {
	case exitRateLimit:
		return &RateLimitError{Reset: resetTime(stderr), Msg: msg}
	case exitNotFound:
		if kanban && boardGone(msg) {
			return &BoardGoneError{Msg: msg}
		}
		return &PermanentError{Status: http.StatusNotFound, Msg: msg}
	case exitAuth:
		if unauthorized(msg) {
			return fmt.Errorf("%w, %w: %s", ErrUnavailable, ErrUnauthorized, line)
		}
		return &PermanentError{Status: http.StatusForbidden, Msg: msg}
	case exitUsage:
		// Solo ensure lo dice así. Cualquier otro error de uso es un fallo del Engine, que
		// reintentar no arregla.
		if kanban && strings.Contains(msg, "several projects are called") {
			return fmt.Errorf("%w: %s", ErrAmbiguousBoard, line)
		}
		return &PermanentError{Msg: msg}
	case exitError:
		if status := status(msg); status >= 400 && status <= 499 && status != http.StatusTooManyRequests {
			return &PermanentError{Status: status, Msg: msg}
		}
	}
	return fmt.Errorf("%w: %s", ErrUnavailable, line)
}

// boardGone dice si msg, de un "no existe" de github-kanban.sh, es del tablero y no del issue.
func boardGone(msg string) bool {
	for _, prefix := range []string{"project not found", "field not found", "column not found"} {
		if strings.HasPrefix(msg, prefix) {
			return true
		}
	}
	return false
}

// unauthorized dice si msg, de un fallo de autenticación o de permisos, es que no hay un token
// válido: un 401 o ninguno.
func unauthorized(msg string) bool {
	msg = strings.ToLower(msg)
	return strings.Contains(msg, "(http 401)") || strings.Contains(msg, "bad credentials") ||
		strings.Contains(msg, "no github token")
}

// status es el estado HTTP que dice msg, o 0.
func status(msg string) int {
	m := httpStatus.FindStringSubmatch(msg)
	if m == nil {
		return 0
	}
	n, err := strconv.Atoi(m[1])
	if err != nil {
		return 0
	}
	return n
}

// resetTime es hasta cuándo hay que esperar, según el aviso que las órdenes escriben antes del
// error: "rate limit; reset=<epoch>" o "rate limit; retry-after=<segundos>".
func resetTime(stderr string) time.Time {
	if m := rateReset.FindStringSubmatch(stderr); m != nil {
		if epoch, err := strconv.ParseInt(m[1], 10, 64); err == nil {
			return time.Unix(epoch, 0)
		}
	}
	wait := retryAfter
	if m := rateRetry.FindStringSubmatch(stderr); m != nil {
		if seconds, err := strconv.Atoi(m[1]); err == nil {
			wait = time.Duration(seconds) * time.Second
		}
	}
	return time.Now().Add(wait)
}
