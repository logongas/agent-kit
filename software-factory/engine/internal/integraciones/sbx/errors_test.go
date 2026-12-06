package sbx

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/google/go-cmp/cmp"

	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
)

// exitCase es lo que devuelve proc al lanzar la orden de Run y lo que tiene que dar exitOf.
type exitCase struct {
	name        string
	res         proc.Result
	err         error
	want        Exit
	unavailable bool // el error envuelve ErrUnavailable; si no, no hay error
}

// exited es lo que da proc con una orden que acaba con code sin pasar el límite.
func exited(code int) (proc.Result, error) {
	res := proc.Result{ExitCode: code, Elapsed: 3 * time.Second}
	if code == 0 {
		return res, nil
	}
	return res, &proc.ExitError{Cmd: "sbx", Code: code, Stderr: "algo"}
}

// exitCases son los casos de exitOf con ctx vivo.
func exitCases() []exitCase {
	elapsed := 3 * time.Second
	limit := errors.New("sbx pasó el límite de 5m0s")
	cases := []exitCase{{name: "no se puede lanzar", err: errors.New("lanzar sbx: no existe"), unavailable: true}}
	// Con el límite del host, sbx puede salir con cualquier código: proc da su error sin tipo.
	for _, code := range []int{0, 143, 1} {
		cases = append(cases, exitCase{
			name: fmt.Sprintf("límite con %d", code),
			res:  proc.Result{ExitCode: code, LimitHit: true, Elapsed: elapsed}, err: limit,
			want: Exit{Code: code, TimedOut: true, Elapsed: elapsed},
		})
	}
	for _, c := range []struct {
		code        int
		timedOut    bool
		unavailable bool
	}{{0, false, false}, {1, false, false}, {124, true, false}, {137, false, false}, {125, false, true}} {
		res, err := exited(c.code)
		cases = append(cases, exitCase{
			name: fmt.Sprintf("sale con %d", c.code), res: res, err: err,
			want:        Exit{Code: c.code, TimedOut: c.timedOut, Elapsed: elapsed},
			unavailable: c.unavailable,
		})
	}
	return cases
}

func TestExitOf(t *testing.T) {
	for _, c := range exitCases() {
		t.Run(c.name, func(t *testing.T) {
			got, err := exitOf(t.Context(), "sbx exec s", c.res, c.err)
			if c.unavailable {
				if !errors.Is(err, ErrUnavailable) {
					t.Errorf("error %v, quiere ErrUnavailable", err)
				}
				if !errors.Is(err, c.err) {
					t.Errorf("error %v, quiere que envuelva %v", err, c.err)
				}
				return
			}
			if err != nil {
				t.Errorf("error %v, quiere ninguno", err)
			}
			if diff := cmp.Diff(c.want, got); diff != "" {
				t.Errorf("Exit (-quiere +hay):\n%s", diff)
			}
		})
	}
}

// Con ctx cancelado, proc da un error que envuelve el de ctx: es una parada, no infraestructura.
func TestExitOfCanceled(t *testing.T) {
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	cut := fmt.Errorf("sbx cortado: %w", context.Canceled)
	_, err := exitOf(ctx, "sbx exec s", proc.Result{ExitCode: 143, Elapsed: time.Second}, cut)
	if err == nil || errors.Is(err, ErrUnavailable) {
		t.Errorf("error %v, quiere uno sin ErrUnavailable", err)
	}
	if !errors.Is(err, context.Canceled) {
		t.Errorf("error %v, quiere que envuelva context.Canceled", err)
	}
}

func TestCliError(t *testing.T) {
	base := errors.New("sbx salió con 1")
	err := cliError(t.Context(), "sbx ls --json", base)
	if !errors.Is(err, ErrUnavailable) || !errors.Is(err, base) {
		t.Errorf("con ctx vivo: %v, quiere ErrUnavailable y el error de la orden", err)
	}
	if !strings.Contains(err.Error(), "sbx ls --json") {
		t.Errorf("error %q sin la orden", err)
	}

	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	err = cliError(ctx, "sbx ls --json", base)
	if errors.Is(err, ErrUnavailable) || !errors.Is(err, base) {
		t.Errorf("con ctx cancelado: %v, quiere el error de la orden sin ErrUnavailable", err)
	}
}
