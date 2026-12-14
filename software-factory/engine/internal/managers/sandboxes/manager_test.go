package sandboxes_test

import (
	"bytes"
	"context"
	"errors"
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"slices"
	"testing"
	"testing/synctest"
	"time"

	"github.com/google/go-cmp/cmp"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/agentsandbox"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/infra"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/sandboxes"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
)

// attempt es cómo acaba una ejecución del agent-sandbox.sh de mentira: el result.json que deja (vacío:
// ninguno), lo que escribe, su código y lo que hace antes de volver.
type attempt struct {
	code   int
	result string
	says   string
	before func()
}

// fakeRunner es un agent-sandbox.sh de mentira: cada ejecución acaba como dice el siguiente de
// attempts. Como la orden, falla con 2 si la carpeta de --output no es nueva ni está vacía.
type fakeRunner struct {
	proc.Runner
	attempts []attempt
	ran      int
}

func (f *fakeRunner) Run(_ context.Context, c proc.Cmd) (proc.Result, error) {
	a := f.attempts[f.ran]
	f.ran++
	output := c.Args[slices.Index(c.Args, "--output")+1]
	if entries, err := os.ReadDir(output); err == nil && len(entries) > 0 {
		a = attempt{code: 2, says: "la carpeta de --output no está vacía"}
	}
	if a.result != "" {
		if err := os.MkdirAll(output, 0o750); err != nil {
			return proc.Result{}, err
		}
		if err := os.WriteFile(filepath.Join(output, "result.json"), []byte(a.result), 0o600); err != nil {
			return proc.Result{}, err
		}
	}
	if _, err := io.WriteString(c.Stdout, a.says+"\n"); err != nil {
		return proc.Result{}, err
	}
	if a.before != nil {
		a.before()
	}
	if a.code != 0 {
		return proc.Result{ExitCode: a.code}, &proc.ExitError{Cmd: c.Name, Code: a.code}
	}
	return proc.Result{}, nil
}

// Una VM que se cae a media sesión, tras un commit, y la sesión que la repite.
const (
	broken = `{"status": "infra_error", "exit_code": 5, "error": "se ha caído la VM", "duration_ms": 1000,
  "agent_duration_ms": 800, "duration_api_ms": 500, "turns": 2, "cost_usd": 0.5, "permission_denials": 1,
  "agent_subagents": 1, "tokens": {"input": 1, "output": 2, "cache_read": 3, "cache_write": 4, "reasoning": null},
  "models": {"haiku": {"tokens": {"input": 1, "output": 2}, "cost_usd": 0.5}},
  "git_commit": "aaa", "git_commit_end": "bbb", "commits": [{"sha": "bbb", "subject": "uno"}], "session_id": "1"}`
	done = `{"status": "completed", "exit_code": 0, "duration_ms": 2000, "agent_duration_ms": 1800,
  "duration_api_ms": null, "turns": 3, "cost_usd": 0.25, "permission_denials": 0, "agent_subagents": null,
  "structured_output": {"ok": true}, "tokens": {"input": 10, "output": 20, "cache_read": 30, "cache_write": 40,
  "reasoning": 5}, "models": {"haiku": {"tokens": {"input": 10}, "cost_usd": 0.2}, "opus": {"cost_usd": 0.05}},
  "git_commit": "bbb", "git_commit_end": "ccc", "commits": [{"sha": "ccc", "subject": "dos"}], "session_id": "2"}`
)

// manager es un Manager sobre el adaptador de verdad y runner, con infra.Retrier de retry: con
// runOnce no espera.
func manager(runner proc.Runner, runOnce bool) *sandboxes.Manager {
	log := slog.New(slog.DiscardHandler)
	return sandboxes.NewManager(agentsandbox.New(runner, agentsandbox.Config{}), log,
		infra.NewRetrier(log, runOnce).Do)
}

func spec(t *testing.T) sandboxes.RunSpec {
	t.Helper()
	return sandboxes.RunSpec{
		Project: "/w/clon-wt-issue_1_login",
		Output:  filepath.Join(t.TempDir(), "salida"),
		Prompt:  "/do-factory-fase /w/entrada/entrada.json",
		Timeout: time.Hour,
	}
}

func TestRunRepeatsAndAddsUpTheAttempts(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		runner := &fakeRunner{attempts: []attempt{
			{code: 5, result: broken, says: "primero"},
			{code: 6, says: "ocupado"}, // sin result.json: no aporta nada
			{result: done, says: "segundo"},
		}}
		s := spec(t)
		var log bytes.Buffer
		s.Log = &log
		begin := time.Now()
		got, err := manager(runner, false).Run(t.Context(), s)
		if err != nil {
			t.Fatal(err)
		}
		if runner.ran != 3 || time.Since(begin) != 3*time.Minute {
			t.Errorf("%d ejecuciones tras %s; se esperaban 3 tras 1 y 2 min", runner.ran, time.Since(begin))
		}
		want := sandboxes.RunResult{
			Status: sandboxes.StatusCompleted, StructuredOutput: []byte(`{"ok": true}`), SessionID: "2",
			GitCommit: "aaa", GitCommitEnd: "ccc",
			Commits:    []sandboxes.Commit{{SHA: "bbb", Subject: "uno"}, {SHA: "ccc", Subject: "dos"}},
			DurationMs: 3000, AgentDurationMs: new(int64(2600)), DurationAPIMs: new(int64(500)),
			Turns: new(5), CostUSD: new(0.75), PermissionDenials: new(1), AgentSubagents: new(1),
			Tokens: &sandboxes.Tokens{Input: 11, Output: 22, CacheRead: 33, CacheWrite: 44, Reasoning: new(int64(5))},
			Models: map[string]sandboxes.ModelUsage{
				"haiku": {Tokens: sandboxes.Tokens{Input: 11, Output: 2}, CostUSD: new(0.7)},
				"opus":  {CostUSD: new(0.05)},
			},
		}
		if diff := cmp.Diff(want, got); diff != "" {
			t.Errorf("RunResult (-quiere +hay):\n%s", diff)
		}
		if got, want := log.String(), "primero\nocupado\nsegundo\n"; got != want {
			t.Errorf("Log = %q, se esperaba %q", got, want)
		}
		requireFile(t, s.Output+"-intento-1/result.json", broken)
		requireFile(t, s.Output+"/result.json", done)
	})
}

// Exec repite como Run, y el resultado es el del último intento.
func TestExecRepeats(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		runner := &fakeRunner{attempts: []attempt{
			{code: 5, result: `{"status": "infra_error", "duration_ms": 1000}`, says: "primero"},
			{code: 1, result: `{"status": "failed", "command_exit_code": 3, "duration_ms": 2000}`, says: "segundo"},
		}}
		s := sandboxes.ExecSpec{
			Project: "/w/copia", Output: filepath.Join(t.TempDir(), "salida"), Timeout: time.Hour, Cmd: []string{"true"},
		}
		var log bytes.Buffer
		s.Log = &log
		got, err := manager(runner, false).Exec(t.Context(), s)
		if err != nil {
			t.Fatal(err)
		}
		if runner.ran != 2 || got.Status != sandboxes.StatusFailed || *got.CommandExitCode != 3 || got.DurationMs != 2000 {
			t.Errorf("tras %d ejecuciones, ExecResult = %+v", runner.ran, got)
		}
		if got, want := log.String(), "primero\nsegundo\n"; got != want {
			t.Errorf("Log = %q, se esperaba %q", got, want)
		}
	})
}

// Cada carpeta que se aparta tiene su número.
func TestRunKeepsEveryAttempt(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		runner := &fakeRunner{attempts: []attempt{{code: 5, result: broken}, {code: 4, result: broken}, {result: done}}}
		s := spec(t)
		if _, err := manager(runner, false).Run(t.Context(), s); err != nil {
			t.Fatal(err)
		}
		for _, dir := range []string{"-intento-1", "-intento-2"} {
			requireFile(t, s.Output+dir+"/result.json", broken)
		}
	})
}

func TestRunDoesNotRepeat(t *testing.T) {
	for _, tc := range []struct {
		name    string
		attempt attempt
		runOnce bool
		err     error
		status  sandboxes.Status
	}{
		{"la cuota", attempt{code: 7, result: broken}, false, infra.ErrQuota, sandboxes.StatusInfraError},
		{"un uso incorrecto", attempt{code: 2}, false, sandboxes.ErrUsage, ""},
		{"con --run-once", attempt{code: 5, result: broken}, true, infra.ErrWouldWait, sandboxes.StatusInfraError},
		{"un timeout del agente", attempt{code: 3, result: `{"status": "timeout"}`}, false, nil, sandboxes.StatusTimeout},
	} {
		t.Run(tc.name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				runner := &fakeRunner{attempts: []attempt{tc.attempt}}
				begin := time.Now()
				got, err := manager(runner, tc.runOnce).Run(t.Context(), spec(t))
				if !errors.Is(err, tc.err) {
					t.Errorf("Run = %v, se esperaba %v", err, tc.err)
				}
				if runner.ran != 1 || time.Since(begin) != 0 {
					t.Errorf("%d ejecuciones tras %s; se esperaba una, sin esperar", runner.ran, time.Since(begin))
				}
				if got.Status != tc.status {
					t.Errorf("Status = %q, se esperaba %q", got.Status, tc.status)
				}
			})
		})
	}
}

// Con la parada no se repite y sale lo que la orden haya dejado.
func TestRunStops(t *testing.T) {
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	runner := &fakeRunner{attempts: []attempt{{code: 4, result: broken, before: cancel}}}
	got, err := manager(runner, false).Run(ctx, spec(t))
	if !errors.Is(err, context.Canceled) || errors.Is(err, sandboxes.ErrUnavailable) || runner.ran != 1 {
		t.Errorf("Run = %v tras %d ejecuciones; se esperaba la parada tras una", err, runner.ran)
	}
	if len(got.Commits) != 1 {
		t.Errorf("Commits = %v; se esperaba el del result.json", got.Commits)
	}
}

func requireFile(t *testing.T, name, want string) {
	t.Helper()
	data, err := os.ReadFile(filepath.Clean(name))
	if err != nil {
		t.Error(err)
		return
	}
	if string(data) != want {
		t.Errorf("%s = %q, se esperaba %q", name, data, want)
	}
}
