package factory

import "errors"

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
