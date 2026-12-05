package factory

import (
	"errors"

	"github.com/logongas/agent-kit/software-factory/engine/internal/telemetry"
)

// failure es el fallo de una vuelta en un issue (arquitectura §7, clase 1): lo que es culpa del issue
// y no de la máquina. Cuenta para fallos_max y no se reintenta en la vuelta.
type failure struct {
	reason string // el motivo de la línea de vuelta
}

func (e *failure) Error() string { return e.reason }

// asFailure hace de err un *failure si no es infraestructura conocida, errQuota, errWouldWait ni la
// parada: con el issue elegido, todo error sin clase es un fallo de la vuelta, y así ninguno deja el
// issue repitiéndose para siempre fuera de la cuenta de fallos (especificación §6.9, decisión 41).
func asFailure(err error) error {
	if err == nil || classify(err) != classIssue || errors.As(err, new(*failure)) {
		return err
	}
	return &failure{reason: err.Error()}
}

// recordTurn escribe la línea final de la vuelta t, que ha acabado con err, ya pasado por asFailure
// (especificación §6.2 paso 12, §6.9), y devuelve lo que ve Run: bien y nil si ha ido bien; fallo
// con su motivo y nil con un *failure, porque para el bucle la vuelta ha terminado; cuota y errQuota
// con la cuota agotada. Con la parada o errWouldWait no escribe nada y devuelve err: abandon escribe
// cortada.
func recordTurn(t *turnCtx, err error) error {
	if err == nil {
		return t.end(telemetry.ResultOK, "")
	}
	if errors.Is(err, errQuota) {
		if err := t.end(telemetry.ResultQuota, ""); err != nil {
			return err
		}
		return errQuota
	}
	fail, ok := errors.AsType[*failure](err)
	if !ok || classify(err) != classIssue {
		return err
	}
	t.log.Warn("vuelta fallida", "motivo", fail.reason)
	return t.end(telemetry.ResultFailed, fail.reason)
}
