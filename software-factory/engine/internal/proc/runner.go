package proc

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"strings"
	"syscall"
	"time"
)

// stderrLines es cuántas líneas del final de la salida de error lleva un ExitError.
const stderrLines = 20

// pipeWait es lo mínimo que se espera, después de que salga la orden, a que se cierren stdout y
// stderr.
const pipeWait = time.Second

type runner struct{}

var _ Runner = (*runner)(nil)

// New devuelve el Runner que lanza las órdenes en el host.
func New() Runner { return &runner{} }

// stopCause es por qué se ha matado el grupo de una orden.
type stopCause int

const (
	notStopped stopCause = iota
	byLimit
	byContext
)

func (*runner) Run(ctx context.Context, c Cmd) (Result, error) {
	var stdout, stderr bytes.Buffer
	// Sin la cancelación de ctx, que hace watch sobre el grupo (ver doc.go).
	cmd := exec.CommandContext(context.WithoutCancel(ctx), c.Name, c.Args...)
	cmd.Dir = c.Dir
	cmd.Env = append(os.Environ(), c.Env...)
	cmd.Stdin = c.Stdin
	cmd.Stdout, cmd.Stderr = c.Stdout, c.Stderr
	if c.Stdout == nil {
		cmd.Stdout = &stdout
	}
	if c.Stderr == nil {
		cmd.Stderr = &stderr
	}
	cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}
	// Con Grace, un hijo que limpia tras SIGTERM tiene el mismo tiempo que con el SIGKILL de watch.
	cmd.WaitDelay = max(c.Grace, pipeWait)

	// Lo que hace exec.Start con un ctx ya cancelado, y que WithoutCancel quita: la orden no llega
	// a lanzarse.
	if err := ctx.Err(); err != nil {
		return Result{}, fmt.Errorf("%s cortado: %w", c.Name, err)
	}
	start := time.Now()
	if err := cmd.Start(); err != nil {
		return Result{}, fmt.Errorf("lanzar %s: %w", c.Name, err)
	}
	exited := make(chan struct{})
	stopped := make(chan stopCause, 1)
	go func() { stopped <- watch(ctx, cmd.Process.Pid, c.Limit, c.Grace, exited) }()
	waitErr := cmd.Wait()
	close(exited)
	cause := <-stopped
	// Nada del grupo sobrevive a Run: lo que quiera seguir vivo tiene que salir de él (setsid).
	signalGroup(cmd.Process.Pid, syscall.SIGKILL)

	res := Result{ExitCode: exitCode(cmd.ProcessState), LimitHit: cause == byLimit, Elapsed: time.Since(start)}
	if c.Stdout == nil {
		res.Stdout = stdout.Bytes()
	}
	if c.Stderr == nil {
		res.Stderr = stderr.Bytes()
	}
	var exitErr *exec.ExitError
	switch {
	case cause == byContext:
		return res, fmt.Errorf("%s cortado: %w", c.Name, ctx.Err())
	case cause == byLimit:
		// Sin envolver nada: context.DeadlineExceeded es del ctx de quien llama, no de Limit.
		return res, fmt.Errorf("%s pasó el límite de %s", c.Name, c.Limit)
	case errors.Is(waitErr, exec.ErrWaitDelay):
		// La orden salió con 0 y su salida está entera; solo se ha dejado de esperar a un hijo que se
		// quedaba las tuberías.
		return res, nil
	case errors.As(waitErr, &exitErr):
		return res, &ExitError{Cmd: c.Name, Code: res.ExitCode, Stderr: lastLines(stderr.String(), stderrLines)}
	case waitErr != nil:
		return res, fmt.Errorf("esperar a %s: %w", c.Name, waitErr)
	}
	return res, nil
}

// watch mata el grupo pgid si vence limit (0: nunca) o se cancela ctx antes de que se cierre
// exited: SIGTERM y, si no se cierra exited antes de grace, SIGKILL. Si se cierra, el SIGKILL
// final lo manda Run. Devuelve por qué lo ha matado.
func watch(ctx context.Context, pgid int, limit, grace time.Duration, exited <-chan struct{}) stopCause {
	var expired <-chan time.Time
	if limit > 0 {
		timer := time.NewTimer(limit)
		defer timer.Stop()
		expired = timer.C
	}
	var cause stopCause
	select {
	case <-exited:
		return notStopped
	case <-expired:
		cause = byLimit
	case <-ctx.Done():
		cause = byContext
	}
	signalGroup(pgid, syscall.SIGTERM)
	timer := time.NewTimer(grace)
	defer timer.Stop()
	select {
	case <-exited:
	case <-timer.C:
		signalGroup(pgid, syscall.SIGKILL)
	}
	return cause
}

// signalGroup manda sig a todo el grupo. Si falla (ESRCH: no queda nadie; EPERM: solo quedan
// procesos de otro usuario), no hay nada más que hacer.
func signalGroup(pgid int, sig syscall.Signal) {
	_ = syscall.Kill(-pgid, sig)
}

func exitCode(state *os.ProcessState) int {
	if state == nil { // Wait no ha podido esperar al proceso
		return -1
	}
	if status, ok := state.Sys().(syscall.WaitStatus); ok && status.Signaled() {
		return 128 + int(status.Signal())
	}
	return state.ExitCode()
}

// lastLines devuelve las n últimas líneas de s, sin el salto de línea final.
func lastLines(s string, n int) string {
	lines := strings.Split(strings.TrimRight(s, "\n"), "\n")
	return strings.Join(lines[max(0, len(lines)-n):], "\n")
}

func (*runner) LookPath(name string) (string, error) {
	path, err := exec.LookPath(name)
	if err != nil {
		return "", fmt.Errorf("buscar %s en el PATH: %w", name, err)
	}
	return path, nil
}
