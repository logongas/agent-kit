package sandbox

import (
	"context"
	"strings"
)

func (s *sandboxes) DaemonNeedsRestart(ctx context.Context) (bool, error) {
	res, err := s.short(ctx, "sbx ls --json", nil, "ls", "--json")
	if err == nil || ctx.Err() != nil {
		return false, err
	}
	// Con --no-input, la pregunta de reinicio no se puede contestar y la orden falla con el aviso.
	// No está medido en qué salida lo escribe sbx: se miran las dos, como la versión en bash
	// (2>&1). Con el límite vencido, lo que haya escrito no dice nada.
	if !res.LimitHit && (needsRestart(res.Stdout) || needsRestart(res.Stderr)) {
		return true, nil
	}
	return false, err
}

// needsRestart dice si la salida out de una orden de sbx que ha fallado pide reiniciar el daemon
// (especificación §8.6).
func needsRestart(out []byte) bool {
	text := strings.ToLower(string(out))
	return strings.Contains(text, "needs to restart") || strings.Contains(text, "sbx daemon restart")
}

func (s *sandboxes) RestartDaemon(ctx context.Context) error {
	// El daemon que arranca tiene su propia sesión y la entrada y las salidas en /dev/null (medido
	// en la tarea 04): sobrevive al SIGKILL que proc manda al grupo de la orden al volver.
	_, err := s.sbx(ctx, "daemon", "restart")
	return err
}

func (s *sandboxes) Secrets(ctx context.Context) ([]string, error) {
	data, err := s.sbx(ctx, "secret", "ls", "-g", "--json")
	if err != nil {
		return nil, err
	}
	return parseSecrets(data)
}
