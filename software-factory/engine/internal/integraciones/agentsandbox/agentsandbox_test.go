package agentsandbox_test

import (
	"bytes"
	"context"
	"errors"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/agentsandbox"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
)

// fakeRunner es un agent-sandbox.sh de mentira: deja result en la carpeta de --output, escribe
// stdout y stderr y sale con code.
type fakeRunner struct {
	proc.Runner
	code           int
	result         string // vacío: no deja result.json
	execLog        string // vacío: no deja exec.log
	stdout, stderr string
	err            error // si no es nil, se devuelve en lugar del de code
	limitHit       bool
	cancel         context.CancelFunc // se llama antes de volver
	cmds           []proc.Cmd
}

func (f *fakeRunner) Run(_ context.Context, c proc.Cmd) (proc.Result, error) {
	f.cmds = append(f.cmds, c)
	if i := slices.Index(c.Args, "--output"); i >= 0 && f.result != "" {
		dir := c.Args[i+1]
		if err := os.MkdirAll(dir, 0o750); err != nil {
			return proc.Result{}, err
		}
		if err := os.WriteFile(filepath.Join(dir, "result.json"), []byte(f.result), 0o600); err != nil {
			return proc.Result{}, err
		}
	}
	if i := slices.Index(c.Args, "--output"); i >= 0 && f.execLog != "" {
		if err := os.WriteFile(filepath.Join(c.Args[i+1], "exec.log"), []byte(f.execLog), 0o600); err != nil {
			return proc.Result{}, err
		}
	}
	res := proc.Result{ExitCode: f.code, LimitHit: f.limitHit}
	for _, w := range []struct {
		to   func([]byte)
		text string
	}{
		{writerOr(c.Stdout, &res.Stdout), f.stdout},
		{writerOr(c.Stderr, &res.Stderr), f.stderr},
	} {
		w.to([]byte(w.text))
	}
	if f.cancel != nil {
		f.cancel()
	}
	switch {
	case f.err != nil:
		return res, f.err
	case f.code != 0:
		return res, &proc.ExitError{Cmd: c.Name, Code: f.code}
	}
	return res, nil
}

func writerOr(w io.Writer, buf *[]byte) func([]byte) {
	return func(p []byte) {
		if w == nil {
			*buf = append(*buf, p...)
			return
		}
		_, _ = w.Write(p)
	}
}

const completed = `{
  "schema_version": 1, "status": "completed", "exit_code": 0, "agent_exit_code": 0, "error": null,
  "duration_ms": 26000, "duration_api_ms": 9000, "final_message": "He creado el fichero.",
  "structured_output": {"resumen": "hecho"}, "result_subtype": "success", "is_error": false,
  "agent_duration_ms": 24000, "permission_denials": 1,
  "tokens": {"input": 10, "output": 120, "cache_read": 4000, "cache_write": 8000, "reasoning": 5},
  "cost_usd": 0.0071,
  "models": {"claude-haiku": {"tokens": {"input": 10, "output": 120, "cache_read": 4000,
    "cache_write": 8000, "reasoning": null}, "cost_usd": 0.0071}},
  "turns": 3, "agent_subagents": 2, "git_commit": "aaa", "git_commit_end": "ccc",
  "commits": [{"sha": "bbb", "subject": "uno"}, {"sha": "ccc", "subject": "dos"}],
  "session_id": "1e7d"
}`

// nulls es un result.json de una sesión de la que no se sabe casi nada.
const nulls = `{
  "schema_version": 1, "status": "timeout", "exit_code": 3, "error": "El agente pasó --timeout (60 s).",
  "duration_ms": 61000, "duration_api_ms": null, "final_message": null, "structured_output": null,
  "result_subtype": null, "is_error": null, "agent_duration_ms": null, "permission_denials": null,
  "tokens": null, "cost_usd": null, "models": null, "turns": null, "agent_subagents": null,
  "git_commit": "aaa", "git_commit_end": "aaa", "commits": [], "session_id": null
}`

func spec(t *testing.T) agentsandbox.RunSpec {
	t.Helper()
	return agentsandbox.RunSpec{
		Project: "/w/clon-wt-issue_1_login",
		Output:  filepath.Join(t.TempDir(), "salida"),
		Prompt:  "/do-factory-fase /w/entrada/entrada.json",
		Model:   "haiku",
		Timeout: 90 * time.Minute,
	}
}

func TestRunArgs(t *testing.T) {
	f := &fakeRunner{result: completed, stdout: "progreso\n", stderr: "aviso\n"}
	s := spec(t)
	var log bytes.Buffer
	s.Log = &log
	s.Skills = []string{"/b/skills", "/c/skills"}
	s.Mounts = []string{"/w/entrada"}
	s.JSONSchema = "/w/entrada/esquemas/fase.v1.json"
	s.Env = []string{"GIT_AUTHOR_NAME=Fábrica"}
	if _, err := agentsandbox.New(f, agentsandbox.Config{}).Run(t.Context(), s); err != nil {
		t.Fatal(err)
	}
	c := f.cmds[0]
	want := []string{
		"run", "--output", s.Output, "--project", s.Project, "--prompt", s.Prompt, "--model", "haiku",
		"--timeout", "5400", "--git", "rw", "--no-user-config", "--skills", "/b/skills", "--skills", "/c/skills",
		"--mount", "/w/entrada", "--json-schema", s.JSONSchema, "--no-ask",
	}
	if c.Name != "agent-sandbox.sh" || !slices.Equal(c.Args, want) {
		t.Errorf("orden = %s %q; quiere %q", c.Name, c.Args, want)
	}
	if c.Limit != 95*time.Minute || c.Grace != time.Minute {
		t.Errorf("Limit = %s, Grace = %s", c.Limit, c.Grace)
	}
	if !slices.Equal(c.Env, s.Env) {
		t.Errorf("Env = %q", c.Env)
	}
	if got := log.String(); got != "progreso\naviso\n" {
		t.Errorf("Log = %q", got)
	}
}

// Sin modelo, skills, montajes ni esquema, sus opciones no van.
func TestRunArgsMinimal(t *testing.T) {
	f := &fakeRunner{result: completed}
	s := spec(t)
	s.Model, s.Timeout = "", 1500*time.Millisecond
	if _, err := agentsandbox.New(f, agentsandbox.Config{Command: "/kit/as.sh"}).Run(t.Context(), s); err != nil {
		t.Fatal(err)
	}
	want := []string{
		"run", "--output", s.Output, "--project", s.Project, "--prompt", s.Prompt,
		"--timeout", "2", "--git", "rw", "--no-user-config", "--no-ask",
	}
	if c := f.cmds[0]; c.Name != "/kit/as.sh" || !slices.Equal(c.Args, want) {
		t.Errorf("orden = %s %q; quiere %q", c.Name, c.Args, want)
	}

	s.Timeout = 0
	_, err := agentsandbox.New(f, agentsandbox.Config{}).Run(t.Context(), s)
	if !errors.Is(err, agentsandbox.ErrUsage) || len(f.cmds) != 1 {
		t.Errorf("sin plazo: err = %v, órdenes = %d", err, len(f.cmds))
	}
}

func TestRunResult(t *testing.T) {
	got, err := agentsandbox.New(&fakeRunner{result: completed}, agentsandbox.Config{}).Run(t.Context(), spec(t))
	if err != nil {
		t.Fatal(err)
	}
	if got.Status != agentsandbox.StatusCompleted || got.ExitCode != 0 || got.ResultSubtype != "success" ||
		got.IsError || got.FinalMessage != "He creado el fichero." || string(got.StructuredOutput) != `{"resumen": "hecho"}` {
		t.Errorf("sesión = %+v", got)
	}
	commits := []agentsandbox.Commit{{SHA: "bbb", Subject: "uno"}, {SHA: "ccc", Subject: "dos"}}
	if got.GitCommit != "aaa" || got.GitCommitEnd != "ccc" || !slices.Equal(got.Commits, commits) {
		t.Errorf("git = %s..%s %v", got.GitCommit, got.GitCommitEnd, got.Commits)
	}
	if got.DurationMs != 26000 || *got.AgentDurationMs != 24000 || *got.DurationAPIMs != 9000 || *got.Turns != 3 ||
		*got.CostUSD != 0.0071 || *got.PermissionDenials != 1 || *got.AgentSubagents != 2 || got.SessionID != "1e7d" {
		t.Errorf("telemetría = %+v", got)
	}
	if u := got.Tokens; u.Input != 10 || u.Output != 120 || u.CacheRead != 4000 || u.CacheWrite != 8000 || *u.Reasoning != 5 {
		t.Errorf("Tokens = %+v", u)
	}
	m, ok := got.Models["claude-haiku"]
	if !ok || m.Tokens.CacheWrite != 8000 || m.Tokens.Reasoning != nil || *m.CostUSD != 0.0071 {
		t.Errorf("Models = %+v", got.Models)
	}
}

func TestRunResultNulls(t *testing.T) {
	f := &fakeRunner{code: 3, result: nulls}
	got, err := agentsandbox.New(f, agentsandbox.Config{}).Run(t.Context(), spec(t))
	if err != nil {
		t.Fatal(err)
	}
	if got.Status != agentsandbox.StatusTimeout || got.ExitCode != 3 || got.StructuredOutput != nil ||
		got.ResultSubtype != "" || got.IsError || got.SessionID != "" || len(got.Commits) != 0 {
		t.Errorf("sesión = %+v", got)
	}
	if got.AgentDurationMs != nil || got.DurationAPIMs != nil || got.Turns != nil || got.CostUSD != nil ||
		got.Tokens != nil || got.Models != nil || got.PermissionDenials != nil || got.AgentSubagents != nil {
		t.Errorf("telemetría = %+v", got)
	}
}

// state es el result.json mínimo de una ejecución que acaba en status.
func state(status string) string {
	return `{"status": "` + status + `", "exit_code": 0, "error": "el motivo de ` + status + `"}`
}

func TestRunCodes(t *testing.T) {
	cases := []struct {
		name   string
		code   int
		result string
		want   error               // nil: sin error
		status agentsandbox.Status // el del RunResult
		msg    string
	}{
		{name: "completada", code: 0, result: state("completed"), status: agentsandbox.StatusCompleted},
		{name: "fallida", code: 1, result: state("failed"), status: agentsandbox.StatusFailed},
		{name: "plazo", code: 3, result: state("timeout"), status: agentsandbox.StatusTimeout},
		{name: "completada sin result", code: 0, want: agentsandbox.ErrUnavailable, msg: "result.json"},
		{name: "fallida sin result", code: 1, want: agentsandbox.ErrUnavailable, msg: "traza"},
		{name: "plazo sin result", code: 3, want: agentsandbox.ErrUnavailable},
		{name: "result roto", code: 0, result: "{", want: agentsandbox.ErrUnavailable, msg: "entender"},
		{name: "uso", code: 2, result: state("completed"), want: agentsandbox.ErrUsage, msg: "traza"},
		{
			name: "parada desde fuera", code: 4, result: state("stopped"), want: agentsandbox.ErrUnavailable,
			status: agentsandbox.StatusStopped, msg: "el motivo de stopped",
		},
		{
			name: "infraestructura", code: 5, result: state("infra_error"), want: agentsandbox.ErrUnavailable,
			status: agentsandbox.StatusInfraError, msg: "el motivo de infra_error",
		},
		{name: "infraestructura sin result", code: 5, want: agentsandbox.ErrUnavailable, msg: "traza"},
		{name: "ocupado", code: 6, result: state("completed"), want: agentsandbox.ErrUnavailable, msg: "traza"},
		{
			name: "cuota", code: 7, result: state("quota_exhausted"), want: agentsandbox.ErrQuota,
			status: agentsandbox.StatusQuota, msg: "el motivo de quota_exhausted",
		},
		{name: "matada", code: 137, want: agentsandbox.ErrUnavailable, msg: "137"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			f := &fakeRunner{code: tc.code, result: tc.result, stderr: "traza\n"}
			got, err := agentsandbox.New(f, agentsandbox.Config{}).Run(t.Context(), spec(t))
			if !errors.Is(err, tc.want) {
				t.Fatalf("err = %v; quiere %v", err, tc.want)
			}
			if got.Status != tc.status {
				t.Errorf("Status = %q; quiere %q", got.Status, tc.status)
			}
			if tc.msg != "" && !strings.Contains(err.Error(), tc.msg) {
				t.Errorf("err = %q; no dice %q", err, tc.msg)
			}
		})
	}
}

func TestRunStopped(t *testing.T) {
	t.Run("cancelado", func(t *testing.T) {
		ctx, cancel := context.WithCancel(t.Context())
		f := &fakeRunner{code: 4, result: state("stopped"), cancel: cancel}
		got, err := agentsandbox.New(f, agentsandbox.Config{}).Run(ctx, spec(t))
		if !errors.Is(err, context.Canceled) || errors.Is(err, agentsandbox.ErrUnavailable) {
			t.Errorf("err = %v", err)
		}
		if got.Status != agentsandbox.StatusStopped {
			t.Errorf("Status = %q", got.Status)
		}
	})
	t.Run("límite", func(t *testing.T) {
		f := &fakeRunner{limitHit: true, err: errors.New("pasó el límite")}
		_, err := agentsandbox.New(f, agentsandbox.Config{}).Run(t.Context(), spec(t))
		if !errors.Is(err, agentsandbox.ErrUnavailable) {
			t.Errorf("err = %v", err)
		}
	})
	t.Run("no está", func(t *testing.T) {
		s := spec(t)
		_, err := agentsandbox.New(proc.New(), agentsandbox.Config{Command: "/no/existe.sh"}).Run(t.Context(), s)
		if !errors.Is(err, agentsandbox.ErrUnavailable) || !strings.Contains(err.Error(), "agent-kit-install.sh") {
			t.Errorf("err = %v", err)
		}
	})
}

func execSpec(t *testing.T) agentsandbox.ExecSpec {
	t.Helper()
	return agentsandbox.ExecSpec{
		Project: "/w/copia",
		Output:  filepath.Join(t.TempDir(), "salida"),
		Timeout: 15 * time.Minute,
		Cmd:     []string{"sh", "proyecto.sh", "verificar"},
	}
}

// Log recibe solo la salida de la orden, no lo que dice agent-sandbox.
func TestExec(t *testing.T) {
	f := &fakeRunner{
		result:  `{"status": "completed", "exit_code": 0, "command_exit_code": 0, "duration_ms": 26000}`,
		execLog: "todo pasa\n", stdout: "todo pasa\n", stderr: "creando la VM\n",
	}
	s := execSpec(t)
	var log bytes.Buffer
	s.Log = &log
	got, err := agentsandbox.New(f, agentsandbox.Config{}).Exec(t.Context(), s)
	if err != nil {
		t.Fatal(err)
	}
	c := f.cmds[0]
	want := []string{
		"exec", "--output", s.Output, "--project", s.Project, "--timeout", "900", "--", "sh", "proyecto.sh", "verificar",
	}
	if c.Name != "agent-sandbox.sh" || !slices.Equal(c.Args, want) {
		t.Errorf("orden = %s %q; quiere %q", c.Name, c.Args, want)
	}
	if c.Limit != 20*time.Minute || c.Grace != time.Minute {
		t.Errorf("Limit = %s, Grace = %s", c.Limit, c.Grace)
	}
	if got.Status != agentsandbox.StatusCompleted || *got.CommandExitCode != 0 || got.DurationMs != 26000 ||
		got.Output != "todo pasa\n" {
		t.Errorf("ExecResult = %+v", got)
	}
	if log.String() != "todo pasa\n" {
		t.Errorf("Log = %q", log.String())
	}

	s.Timeout = 0
	_, err = agentsandbox.New(f, agentsandbox.Config{}).Exec(t.Context(), s)
	if !errors.Is(err, agentsandbox.ErrUsage) || len(f.cmds) != 1 {
		t.Errorf("sin plazo: err = %v, órdenes = %d", err, len(f.cmds))
	}
}

func TestExecCodes(t *testing.T) {
	cases := []struct {
		name   string
		code   int
		result string
		want   error               // nil: sin error
		status agentsandbox.Status // el del ExecResult
		msg    string
	}{
		{name: "pasa", code: 0, result: state("completed"), status: agentsandbox.StatusCompleted},
		{name: "falla", code: 1, result: state("failed"), status: agentsandbox.StatusFailed},
		{name: "plazo", code: 3, result: state("timeout"), status: agentsandbox.StatusTimeout},
		{name: "falla sin result", code: 1, want: agentsandbox.ErrUnavailable, msg: "traza"},
		{name: "uso", code: 2, want: agentsandbox.ErrUsage, msg: "traza"},
		{
			name: "parada desde fuera", code: 4, result: state("stopped"), want: agentsandbox.ErrUnavailable,
			status: agentsandbox.StatusStopped, msg: "el motivo de stopped",
		},
		{
			name: "infraestructura", code: 5, result: state("infra_error"), want: agentsandbox.ErrUnavailable,
			status: agentsandbox.StatusInfraError, msg: "el motivo de infra_error",
		},
		{name: "ocupado", code: 6, want: agentsandbox.ErrUnavailable, msg: "traza"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			f := &fakeRunner{code: tc.code, result: tc.result, stderr: "traza\n"}
			got, err := agentsandbox.New(f, agentsandbox.Config{}).Exec(t.Context(), execSpec(t))
			if !errors.Is(err, tc.want) {
				t.Fatalf("err = %v; quiere %v", err, tc.want)
			}
			if got.Status != tc.status {
				t.Errorf("Status = %q; quiere %q", got.Status, tc.status)
			}
			if tc.msg != "" && !strings.Contains(err.Error(), tc.msg) {
				t.Errorf("err = %q; no dice %q", err, tc.msg)
			}
		})
	}
}

// La orden de VerifyCommand se lanza con sh: cada argumento tiene que llegar entero.
func TestVerifyCommand(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "con espacios y 'comillas'")
	if err := os.MkdirAll(dir, 0o750); err != nil {
		t.Fatal(err)
	}
	// Una orden que escribe sus argumentos, separados por nulos.
	command := filepath.Join(dir, "agent sandbox.sh")
	if err := os.WriteFile(command, []byte("#!/bin/sh\nprintf '%s\\0' \"$@\"\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	info, err := os.Stat(command)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.Chmod(command, info.Mode()|0o100); err != nil {
		t.Fatal(err)
	}
	output := filepath.Join(dir, `salida "uno" $HOME`)
	worktree := filepath.Join(dir, "wt con 'comilla' y $x")
	cmd := []string{"sh", ".claude/x y.sh", "it's", `"$(exit 1)"`, "", "a\nb", "--", "*"}

	line := agentsandbox.New(proc.New(), agentsandbox.Config{Command: command}).VerifyCommand(output, 15*time.Minute, cmd)
	res, err := proc.New().Run(t.Context(), proc.Cmd{
		Name: "sh", Args: []string{"-c", line}, Env: []string{"GIT_MANAGER_WORKTREE=" + worktree},
	})
	if err != nil {
		t.Fatalf("%s: %v", line, err)
	}
	got := strings.Split(strings.TrimSuffix(string(res.Stdout), "\x00"), "\x00")
	want := append([]string{"exec", "--output", output, "--project", worktree, "--timeout", "900", "--"}, cmd...)
	if !slices.Equal(got, want) {
		t.Errorf("argumentos = %q; quiere %q (%s)", got, want, line)
	}
}

func TestReadExecResult(t *testing.T) {
	c := agentsandbox.New(proc.New(), agentsandbox.Config{})
	dir := t.TempDir()
	_, err := c.ReadExecResult(dir)
	if !errors.Is(err, agentsandbox.ErrUnavailable) || !errors.Is(err, fs.ErrNotExist) {
		t.Errorf("sin result.json: err = %v", err)
	}
	result := `{"schema_version": 1, "status": "failed", "exit_code": 1, "command_exit_code": 3,
		"error": "La orden acabó con el código 3.", "duration_ms": 26000}`
	if err := os.WriteFile(filepath.Join(dir, "result.json"), []byte(result), 0o600); err != nil {
		t.Fatal(err)
	}
	got, err := c.ReadExecResult(dir)
	if err != nil {
		t.Fatal(err)
	}
	if got.Status != agentsandbox.StatusFailed || got.ExitCode != 1 || *got.CommandExitCode != 3 ||
		got.DurationMs != 26000 || got.Error == "" || got.Output != "" {
		t.Errorf("ReadExecResult = %+v", got)
	}
	if err := os.WriteFile(filepath.Join(dir, "exec.log"), []byte("falla una prueba\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	if got, err := c.ReadExecResult(dir); err != nil || got.Output != "falla una prueba\n" {
		t.Errorf("con exec.log: ReadExecResult = %+v, %v", got, err)
	}
}

func TestCheckSetup(t *testing.T) {
	f := &fakeRunner{}
	if err := agentsandbox.New(f, agentsandbox.Config{}).CheckSetup(t.Context()); err != nil {
		t.Fatal(err)
	}
	if c := f.cmds[0]; !slices.Equal(c.Args, []string{"setup", "--check"}) || c.Limit == 0 {
		t.Errorf("orden = %q, Limit = %s", c.Args, c.Limit)
	}
	for _, tc := range []struct {
		code int
		want error
	}{{1, agentsandbox.ErrUnavailable}, {2, agentsandbox.ErrUsage}, {5, agentsandbox.ErrUnavailable}} {
		f := &fakeRunner{code: tc.code, stdout: "✗ kvm\n", stderr: "falta kvm\nfalta sbx\n"}
		err := agentsandbox.New(f, agentsandbox.Config{}).CheckSetup(t.Context())
		if !errors.Is(err, tc.want) || !strings.Contains(err.Error(), "falta kvm\nfalta sbx") {
			t.Errorf("código %d: err = %v; quiere %v con el stderr", tc.code, err, tc.want)
		}
	}
}
