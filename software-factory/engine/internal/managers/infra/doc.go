// Package infra es el manager de la infraestructura: qué hacer con los errores de las máquinas y de
// los servicios de fuera (GitHub, git, agent-sandbox), que no son culpa de ningún issue. Clasifica los errores
// (Classify), repite una operación hasta que sale esperando entre intentos (Retrier.Do, Backoff) y
// da los errores con los que la vuelta de la factoría se entera de qué ha pasado: Failure, el fallo
// del issue; ErrWouldWait, lo que con --run-once tendría que esperar, y ErrQuota, la cuota de Claude
// agotada.
package infra
