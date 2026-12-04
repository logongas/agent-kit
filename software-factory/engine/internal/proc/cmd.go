package proc

import (
	"fmt"
	"io"
	"time"
)

// Cmd es una orden del host.
type Cmd struct {
	Name   string
	Args   []string
	Dir    string
	Env    []string      // se añade a os.Environ()
	Stdin  io.Reader     // nil: /dev/null, nunca la terminal; si no, su Read no puede bloquearse sin fin: Run lo espera
	Stdout io.Writer     // nil: se guarda y vuelve en Result
	Stderr io.Writer     // nil: se guarda y vuelve en Result
	Limit  time.Duration // 0: sin límite propio (solo ctx)
	Grace  time.Duration // tras SIGTERM al grupo, SIGKILL al grupo
}

// Result es cómo ha acabado una orden.
type Result struct {
	// ExitCode es el código de salida o, si la orden muere por una señal, 128 más la señal, como
	// en la shell: 137 es SIGKILL.
	ExitCode int
	Stdout   []byte // solo si Cmd.Stdout es nil
	Stderr   []byte // solo si Cmd.Stderr es nil
	LimitHit bool   // venció Limit (no ctx)
	Elapsed  time.Duration
}

// ExitError es una orden que ha acabado con un código distinto de 0.
type ExitError struct {
	Cmd  string
	Code int
	// Stderr son las últimas líneas de la salida de error, o nada si Cmd.Stderr no era nil.
	Stderr string
}

// Error no lleva los argumentos ni el entorno de la orden: pueden llevar el token.
func (e *ExitError) Error() string {
	msg := fmt.Sprintf("%s salió con %d", e.Cmd, e.Code)
	if e.Stderr == "" {
		return msg
	}
	return msg + ": " + e.Stderr
}
