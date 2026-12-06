package infra

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/git"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/sbx"
)

// unavailable es un error de GitHub de infraestructura (un 502) al hacer what.
func unavailable(what string) error {
	return fmt.Errorf("%s: %w: 502", what, github.ErrUnavailable)
}

func TestClassifyAndAsFailure(t *testing.T) {
	timeout := fmt.Errorf("leer los issues: %w: %w", github.ErrUnavailable, context.DeadlineExceeded)
	for _, tc := range []struct {
		name  string
		err   error
		class Class
	}{
		{"GitHub no disponible", unavailable("leer el tablero"), ClassInfra},
		{"401", fmt.Errorf("x: %w, %w: 401", github.ErrUnavailable, github.ErrUnauthorized), ClassInfra},
		{"plazo vencido de una petición a GitHub", timeout, ClassInfra},
		{"cupo de GitHub", fmt.Errorf("x: %w", &github.RateLimitError{Reset: time.Now()}), ClassInfra},
		{"tablero borrado tras rehacerlo", fmt.Errorf("x: %w", &github.BoardGoneError{Msg: "NOT_FOUND"}), ClassInfra},
		{"git sin red", fmt.Errorf("x: %w", &git.RemoteError{Cmd: "git fetch", Err: errors.New("unable to access")}), ClassInfra},
		{"límite de git", fmt.Errorf("git fetch: %w de 5m", git.ErrLimit), ClassInfra},
		{"sbx sin responder", fmt.Errorf("sbx ls: %w", sbx.ErrUnavailable), ClassInfra},
		{"error del arranque", &StartupError{&github.PermanentError{Status: http.StatusUnprocessableEntity, Msg: "Validation Failed"}}, ClassInfra},
		{"ErrWouldWait", fmt.Errorf("%w: leer el tablero: %w", ErrWouldWait, unavailable("x")), ClassStop},
		{"ErrQuota", ErrQuota, ClassStop},
		{"la parada", fmt.Errorf("git fetch cortado: %w", context.Canceled), ClassStop},
		{"*github.PermanentError", &github.PermanentError{Status: http.StatusUnprocessableEntity, Msg: "Validation Failed"}, ClassIssue},
		{"*git.PushRefusedError", &git.PushRefusedError{Branch: "issue-3", Msg: "protegida"}, ClassIssue},
		{"sin clase", errors.New("ls-tree: exit status 128"), ClassIssue},
		{"*Failure", &Failure{Reason: "sin esquema"}, ClassIssue},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := Classify(tc.err); got != tc.class {
				t.Errorf("Classify = %d, se esperaba %d", got, tc.class)
			}
			got := AsFailure(tc.err)
			if tc.class != ClassIssue {
				if !errors.Is(got, tc.err) {
					t.Errorf("AsFailure = %v, se esperaba el error tal cual", got)
				}
				return
			}
			if fail, ok := errors.AsType[*Failure](got); !ok || fail.Reason != tc.err.Error() {
				t.Errorf("AsFailure = %#v, se esperaba un *Failure con %q", got, tc.err.Error())
			}
		})
	}
	if AsFailure(nil) != nil {
		t.Error("AsFailure(nil) no es nil")
	}
}
