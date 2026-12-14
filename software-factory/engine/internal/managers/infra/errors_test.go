package infra

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/agentsandbox"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/git"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/gitmanager"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
)

// unavailable es un error de GitHub de infraestructura (un 502) al hacer what.
func unavailable(what string) error {
	return fmt.Errorf("%s: %w: 502", what, github.ErrUnavailable)
}

func TestClassifyAndAsFailure(t *testing.T) {
	for _, tc := range []struct {
		name  string
		err   error
		class Class
	}{
		{"GitHub no disponible", unavailable("leer el tablero"), ClassInfra},
		{"401", fmt.Errorf("x: %w, %w: 401", github.ErrUnavailable, github.ErrUnauthorized), ClassInfra},
		{"cupo de GitHub", fmt.Errorf("x: %w", &github.RateLimitError{Reset: time.Now()}), ClassInfra},
		{"tablero borrado tras rehacerlo", fmt.Errorf("x: %w", &github.BoardGoneError{Msg: "project not found: 4"}), ClassInfra},
		{"git sin red", fmt.Errorf("x: %w", &git.RemoteError{Cmd: "git fetch", Err: errors.New("unable to access")}), ClassInfra},
		{"límite de git", fmt.Errorf("git fetch: %w de 5m", git.ErrLimit), ClassInfra},
		{"git-manager sin origin", fmt.Errorf("git-manager push 3: %w: no se llega", gitmanager.ErrUnavailable), ClassInfra},
		{"*gitmanager.PushRefusedError", &gitmanager.PushRefusedError{Lines: []string{"remote: protegida"}}, ClassIssue},
		{"*gitmanager.ConflictError", &gitmanager.ConflictError{Files: []string{"a"}}, ClassIssue},
		{"origin movido", fmt.Errorf("git-manager push 3: %w", gitmanager.ErrOriginMoved), ClassIssue},
		{"agent-sandbox sin responder", fmt.Errorf("agent-sandbox run: %w: ocupado", agentsandbox.ErrUnavailable), ClassInfra},
		{"cuota del agente", fmt.Errorf("agent-sandbox run: %w", agentsandbox.ErrQuota), ClassStop},
		{"agent-sandbox mal lanzado", fmt.Errorf("agent-sandbox run: %w", agentsandbox.ErrUsage), ClassIssue},
		{"error del arranque", &StartupError{&github.PermanentError{Status: http.StatusUnprocessableEntity, Msg: "Validation Failed"}}, ClassInfra},
		{"ErrWouldWait", fmt.Errorf("%w: leer el tablero: %w", ErrWouldWait, unavailable("x")), ClassStop},
		{"ErrQuota", ErrQuota, ClassStop},
		{"la parada", fmt.Errorf("git fetch cortado: %w", context.Canceled), ClassStop},
		{"*github.PermanentError", &github.PermanentError{Status: http.StatusUnprocessableEntity, Msg: "Validation Failed"}, ClassIssue},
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

// ghRun es el proc.Runner de una orden de GitHub que acaba como dicen result y err.
type ghRun struct {
	result proc.Result
	err    error
}

func (r ghRun) Run(context.Context, proc.Cmd) (proc.Result, error) { return r.result, r.err }

func (ghRun) LookPath(name string) (string, error) { return name, nil }

// exited es una orden que sale con code tras decir que ha fallado por msg.
func exited(code int, msg string) ghRun {
	return ghRun{
		result: proc.Result{ExitCode: code, Stderr: []byte("github: error: " + msg + "\n")},
		err:    &proc.ExitError{Cmd: "github", Code: code},
	}
}

// adapterCases es un fallo de una orden por cada regla con la que el adaptador de GitHub da sus
// errores: kanban dice que es github-kanban.sh, says es algo del error que dice de qué tipo es y
// class, lo que hace con él Classify.
var adapterCases = []struct {
	name   string
	run    ghRun
	kanban bool
	says   string
	class  Class
}{
	{"cupo", exited(6, "API rate limit exceeded"), false, "cupo de GitHub agotado", ClassInfra},
	{"tablero borrado", exited(3, "project not found: 4"), true, "el tablero ya no existe", ClassInfra},
	{"issue que no existe", exited(3, "issue not found: #9"), true, "GitHub 404:", ClassIssue},
	{"401", exited(4, "Bad credentials (HTTP 401)"), false, "token no válido", ClassInfra},
	{"403", exited(4, "Resource not accessible (HTTP 403)"), false, "GitHub 403:", ClassIssue},
	// Al arrancar y al preparar el tablero la trata factory antes de clasificarla.
	{"tablero ambiguo", exited(2, "several projects are called 'r'"), true, "tablero ambiguo", ClassIssue},
	{"error de uso", exited(2, "unknown option: --x"), false, "GitHub: unknown option", ClassIssue},
	{"4xx", exited(1, "Validation Failed (HTTP 422)"), false, "GitHub 422:", ClassIssue},
	{"429", exited(1, "Too many requests (HTTP 429)"), false, "GitHub no disponible", ClassInfra},
	{"5xx", exited(1, "Bad Gateway (HTTP 502)"), false, "GitHub no disponible", ClassInfra},
	{"sin estado HTTP", exited(1, "error connecting to api.github.com"), false, "GitHub no disponible", ClassInfra},
	{"falta un requisito", exited(5, "gh is not installed"), false, "GitHub no disponible", ClassInfra},
	{"la orden no está", ghRun{err: errors.New("lanzar github-issue.sh: no está en el PATH")}, false, "no se ha podido lanzar", ClassInfra},
	{
		"límite de la orden",
		ghRun{result: proc.Result{LimitHit: true}, err: errors.New("github-issue.sh pasó el límite de 5m0s")},
		false, "GitHub no disponible", ClassInfra,
	},
}

// ghError es el error que da el adaptador de GitHub cuando su orden la lanza run.
func ghError(ctx context.Context, run ghRun, kanban bool) error {
	gh := github.New(run, "", github.Repo{Owner: "o", Name: "r"}, github.Commands{})
	if kanban {
		_, err := gh.EnsureBoard(ctx, "r", "Tablero", nil)
		return err
	}
	_, err := gh.Issue(ctx, 9)
	return err
}

func TestClassifyAdapterErrors(t *testing.T) {
	for _, tc := range adapterCases {
		t.Run(tc.name, func(t *testing.T) {
			err := ghError(t.Context(), tc.run, tc.kanban)
			if err == nil || !strings.Contains(err.Error(), tc.says) {
				t.Fatalf("el adaptador da %v, se esperaba que dijera %q", err, tc.says)
			}
			if got := Classify(err); got != tc.class {
				t.Errorf("Classify(%v) = %d, se esperaba %d", err, got, tc.class)
			}
		})
	}
}

// Con la parada, el adaptador da el ctx.Err(), que no es infraestructura.
func TestClassifyAdapterStop(t *testing.T) {
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	run := ghRun{err: fmt.Errorf("github-issue.sh cortado: %w", context.Canceled)}
	if err := ghError(ctx, run, false); Classify(err) != ClassStop {
		t.Errorf("Classify(%v) = %d, se esperaba la parada", err, Classify(err))
	}
}
