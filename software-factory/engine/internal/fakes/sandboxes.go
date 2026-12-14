package fakes

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/agentsandbox"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/sandboxes"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
)

// AgentFunc es el «agente» de una prueba: lo que pasa en la VM cuando factory lanza spec con Run.
// Trabaja sobre spec.Project, que es el worktree de verdad, con git de verdad, y lee su entrada de
// spec.Mounts. Devuelve cómo acaba la sesión; los commits que haya hecho los añade Run. Con ctx
// cancelado tiene que volver.
type AgentFunc func(ctx context.Context, spec sandboxes.RunSpec) sandboxes.RunResult

// Los códigos de salida de agent-sandbox.sh que dan los dobles.
const (
	exitFailed  = 1
	exitTimeout = 3
	exitQuota   = 7
)

// ClaudeOutput es cómo acaba una sesión que va bien con la salida estructurada structured, un
// objeto JSON.
func ClaudeOutput(structured string) sandboxes.RunResult {
	return sandboxes.RunResult{
		Status:           sandboxes.StatusCompleted,
		StructuredOutput: json.RawMessage(structured),
		ResultSubtype:    "success",
		FinalMessage:     "hecho",
		DurationMs:       1,
	}
}

// Failed es cómo acaba una sesión en la que agent-sandbox.sh sale con code, distinto de 0, sin
// salida estructurada.
func Failed(code int) sandboxes.RunResult {
	return sandboxes.RunResult{Status: sandboxes.StatusFailed, ExitCode: code, IsError: true, DurationMs: 1}
}

// TimedOut es cómo acaba una sesión a la que se le pasa el plazo.
func TimedOut() sandboxes.RunResult {
	return sandboxes.RunResult{
		Status: sandboxes.StatusTimeout, ExitCode: exitTimeout, Error: "El agente pasó --timeout.", DurationMs: 1,
	}
}

// Quota es cómo acaba una sesión que agota la cuota: Run da además sandboxes.ErrQuota.
func Quota() sandboxes.RunResult {
	return sandboxes.RunResult{
		Status: sandboxes.StatusQuota, ExitCode: exitQuota, IsError: true, ResultSubtype: "success",
		Error: "cuota agotada", FinalMessage: "You've hit your session limit", DurationMs: 1,
	}
}

// Sandboxes es el doble de agent-sandbox.sh (es sandboxes.Agents): no hay VM. El «agente» es Agent,
// que trabaja sobre el worktree de verdad, y la verificación del proyecto es el script Verify,
// ejecutado con sh en la carpeta que se verifica. Como el de verdad, deja su result.json en la
// carpeta de resultados, que tiene que no existir o estar vacía. Las pruebas preparan el estado con
// sus campos, con Mu cogido si el Engine está en marcha en otra goroutine.
type Sandboxes struct {
	Mu    sync.Mutex // protege el resto de los campos
	Agent AgentFunc  // lo que hace Run
	// Verify es lo que hace la verificación: lo que escribe es su salida y su código, cómo acaba: 0,
	// completed; 3, timeout; otro, failed. Vacío: pasa sin escribir nada.
	Verify string
	// Errs es, por método, lo que dan sus próximas llamadas, en orden; un nil deja pasar la llamada.
	// Con un error en VerifyCommand, la orden que da no llega a dejar result.json.
	Errs  map[string][]error
	Calls []string // cada llamada, en orden
}

var _ sandboxes.Agents = (*Sandboxes)(nil)

// NewSandboxes devuelve el doble, sin agente y con una verificación que pasa.
func NewSandboxes() *Sandboxes {
	return &Sandboxes{Errs: map[string][]error{}}
}

// take apunta la llamada y saca el error inyectado para ella. Se llama sin Mu cogido.
func (s *Sandboxes) take(method string, args ...string) error {
	s.Mu.Lock()
	defer s.Mu.Unlock()
	s.Calls = append(s.Calls, strings.Join(append([]string{method}, args...), " "))
	queue := s.Errs[method]
	if len(queue) == 0 {
		return nil
	}
	s.Errs[method] = queue[1:]
	return queue[0]
}

// Run implementa sandboxes.Agents.
func (s *Sandboxes) Run(ctx context.Context, spec sandboxes.RunSpec) (sandboxes.RunResult, error) {
	var none sandboxes.RunResult
	if err := s.take("Run", spec.Prompt); err != nil {
		return none, fmt.Errorf("agent-sandbox run: %w", err)
	}
	if err := requireUnused(spec.Output); err != nil {
		return none, err
	}
	s.Mu.Lock()
	agent := s.Agent
	s.Mu.Unlock()
	if agent == nil {
		return none, fmt.Errorf("agent-sandbox run: %w: la prueba no ha puesto el agente", sandboxes.ErrUsage)
	}
	before, _ := RunGit(ctx, spec.Project, "rev-parse", "HEAD")
	// Sin Mu: el agente es de la prueba, que puede mirar el doble mientras tanto.
	result := agent(ctx, spec)
	if stop := ctx.Err(); stop != nil {
		result.Status = sandboxes.StatusStopped
		return result, errors.Join(fmt.Errorf("agent-sandbox run: %w", stop), writeResult(spec.Output, result))
	}
	if result.Status == "" {
		return none, fmt.Errorf("agent-sandbox run: %w: no ha dejado result.json", sandboxes.ErrUnavailable)
	}
	addCommits(ctx, spec.Project, before, &result)
	if err := writeResult(spec.Output, result); err != nil {
		return none, err
	}
	switch result.Status {
	case sandboxes.StatusQuota:
		return result, fmt.Errorf("agent-sandbox run: %w: %s", sandboxes.ErrQuota, result.Error)
	case sandboxes.StatusStopped, sandboxes.StatusInfraError:
		return result, fmt.Errorf("agent-sandbox run: %w: %s", sandboxes.ErrUnavailable, result.Error)
	}
	return result, nil
}

// addCommits pone en result el HEAD de antes, before, el de ahora y los commits que hay entre los
// dos, como agent-sandbox, si no los trae. Con git roto en project los deja vacíos.
func addCommits(ctx context.Context, project, before string, result *sandboxes.RunResult) {
	if result.GitCommit == "" {
		result.GitCommit = before
	}
	if result.GitCommitEnd != "" || before == "" {
		return
	}
	result.GitCommitEnd, _ = RunGit(ctx, project, "rev-parse", "HEAD")
	log, err := RunGit(ctx, project, "log", "--reverse", "--format=%H %s", before+"..HEAD")
	if err != nil || log == "" {
		return
	}
	for line := range strings.SplitSeq(log, "\n") {
		sha, subject, _ := strings.Cut(line, " ")
		result.Commits = append(result.Commits, sandboxes.Commit{SHA: sha, Subject: subject})
	}
}

// requireUnused falla, como agent-sandbox, si la carpeta de resultados output tiene algo.
func requireUnused(output string) error {
	entries, err := os.ReadDir(output)
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return fmt.Errorf("mirar la carpeta de resultados: %w", err)
	}
	if len(entries) > 0 {
		return fmt.Errorf("%w: la carpeta de resultados %s no está vacía", sandboxes.ErrUsage, output)
	}
	return nil
}

// writeResult deja result en el result.json de la carpeta output.
func writeResult(output string, result any) error {
	data, err := json.Marshal(result)
	if err != nil {
		return fmt.Errorf("componer result.json: %w", err)
	}
	if err := os.MkdirAll(output, 0o700); err != nil {
		return fmt.Errorf("crear la carpeta de resultados: %w", err)
	}
	if err := os.WriteFile(filepath.Join(output, "result.json"), data, 0o600); err != nil {
		return fmt.Errorf("escribir result.json: %w", err)
	}
	return nil
}

// Exec implementa sandboxes.Agents: ejecuta Verify en s.Project.
func (s *Sandboxes) Exec(ctx context.Context, spec sandboxes.ExecSpec) (sandboxes.ExecResult, error) {
	var none sandboxes.ExecResult
	if err := s.take("Exec", spec.Cmd...); err != nil {
		return none, fmt.Errorf("agent-sandbox exec: %w", err)
	}
	if err := requireUnused(spec.Output); err != nil {
		return none, err
	}
	// Los dos en la misma tubería, como en agent-sandbox exec.
	res, err := proc.New().Run(ctx, proc.Cmd{
		Name: "sh", Args: []string{"-c", "exec 2>&1\n" + s.script()}, Dir: spec.Project,
	})
	if stop := ctx.Err(); stop != nil {
		return none, fmt.Errorf("agent-sandbox exec: %w", stop)
	}
	if _, exited := errors.AsType[*proc.ExitError](err); err != nil && !exited {
		return none, fmt.Errorf("agent-sandbox exec: %w: %w", sandboxes.ErrUnavailable, err)
	}
	code := res.ExitCode
	result := sandboxes.ExecResult{Status: sandboxes.StatusCompleted, DurationMs: 1, Output: string(res.Stdout)}
	switch code {
	case 0:
		result.CommandExitCode = &code
	case exitTimeout:
		result.Status, result.ExitCode = sandboxes.StatusTimeout, exitTimeout
	default:
		result.Status, result.ExitCode, result.CommandExitCode = sandboxes.StatusFailed, exitFailed, &code
	}
	if spec.Log != nil {
		if _, err := spec.Log.Write(res.Stdout); err != nil {
			return none, fmt.Errorf("guardar la salida: %w", err)
		}
	}
	if err := writeResult(spec.Output, result); err != nil {
		return none, err
	}
	if err := os.WriteFile(filepath.Join(spec.Output, "exec.log"), res.Stdout, 0o600); err != nil {
		return none, fmt.Errorf("escribir exec.log: %w", err)
	}
	return result, nil
}

// script es Verify, o el que pasa sin escribir nada.
func (s *Sandboxes) script() string {
	s.Mu.Lock()
	defer s.Mu.Unlock()
	if s.Verify == "" {
		return "exit 0"
	}
	return s.Verify
}

// VerifyCommand implementa sandboxes.Agents: la orden de sh ejecuta Verify en
// $GIT_MANAGER_WORKTREE y deja en output el result.json y el exec.log de un exec.
func (s *Sandboxes) VerifyCommand(output string, _ time.Duration, cmd []string) string {
	if err := s.take("VerifyCommand", cmd...); err != nil {
		return "echo " + quote("agent-sandbox exec: "+err.Error()) + " >&2; exit 5"
	}
	out := quote(output)
	return strings.Join([]string{
		"mkdir -p " + out + " || exit 5",
		`(cd "$GIT_MANAGER_WORKTREE" && sh -c ` + quote(s.script()) + ") >" + out + "/exec.log 2>&1",
		"code=$?",
		"cat " + out + "/exec.log",
		"case $code in",
		"0) status=completed own=0 command=$code ;;",
		strconv.Itoa(exitTimeout) + ") status=timeout own=" + strconv.Itoa(exitTimeout) + " command=null ;;",
		"*) status=failed own=" + strconv.Itoa(exitFailed) + " command=$code ;;",
		"esac",
		`printf '{"status":"%s","exit_code":%s,"command_exit_code":%s,"duration_ms":1}' "$status" "$own" "$command" >` +
			out + "/result.json",
		"exit $own",
	}, "\n")
}

// quote deja s como una sola palabra de sh.
func quote(s string) string { return "'" + strings.ReplaceAll(s, "'", `'\''`) + "'" }

// ReadExecResult implementa sandboxes.Agents con el del adaptador de verdad, que solo lee la
// carpeta.
func (s *Sandboxes) ReadExecResult(output string) (sandboxes.ExecResult, error) {
	return agentsandbox.New(proc.New(), agentsandbox.Config{}).ReadExecResult(output)
}

// CheckSetup implementa sandboxes.Agents.
func (s *Sandboxes) CheckSetup(context.Context) error {
	if err := s.take("CheckSetup"); err != nil {
		return fmt.Errorf("agent-sandbox setup --check: %w", err)
	}
	return nil
}
