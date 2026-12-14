package agentsandbox

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
)

// Los ficheros de la carpeta de resultados que se leen.
const (
	resultFile = "result.json" // cómo ha acabado la ejecución
	execLog    = "exec.log"    // la salida de la orden de un exec
)

// Status es cómo ha acabado una ejecución.
type Status string

// Los estados de result.json.
const (
	StatusCompleted  Status = "completed"
	StatusFailed     Status = "failed"
	StatusTimeout    Status = "timeout"
	StatusStopped    Status = "stopped"
	StatusInfraError Status = "infra_error"
	StatusQuota      Status = "quota_exhausted"
)

// RunResult es el result.json de un run. Lo que la orden no sabe (un timeout, una parada) es nil o
// vacío.
type RunResult struct {
	Status   Status `json:"status"`
	ExitCode int    `json:"exit_code"` // el de la orden
	Error    string `json:"error"`     // qué ha pasado, para la persona
	// StructuredOutput es la salida estructurada tal como la da el agente, sin validar contra el
	// esquema; nil si no la da, aunque Status sea StatusCompleted.
	StructuredOutput json.RawMessage `json:"structured_output"`
	ResultSubtype    string          `json:"result_subtype"`
	IsError          bool            `json:"is_error"`
	FinalMessage     string          `json:"final_message"`

	GitCommit    string   `json:"git_commit"`     // HEAD al empezar
	GitCommitEnd string   `json:"git_commit_end"` // HEAD al acabar
	Commits      []Commit `json:"commits"`        // los de GitCommit..GitCommitEnd, del más antiguo al más nuevo

	DurationMs        int64                 `json:"duration_ms"`       // toda la ejecución, con la VM
	AgentDurationMs   *int64                `json:"agent_duration_ms"` // lo que dice el agente
	DurationAPIMs     *int64                `json:"duration_api_ms"`
	Turns             *int                  `json:"turns"`
	CostUSD           *float64              `json:"cost_usd"`
	Tokens            *Tokens               `json:"tokens"`
	Models            map[string]ModelUsage `json:"models"`
	PermissionDenials *int                  `json:"permission_denials"`
	AgentSubagents    *int                  `json:"agent_subagents"`
	SessionID         string                `json:"session_id"`
}

// Commit es un commit que ha hecho el agente.
type Commit struct {
	SHA     string `json:"sha"`
	Subject string `json:"subject"`
}

// Tokens son unos tokens. Reasoning es nil si el agente no lo dice.
type Tokens struct {
	Input      int64  `json:"input"`
	Output     int64  `json:"output"`
	CacheRead  int64  `json:"cache_read"`
	CacheWrite int64  `json:"cache_write"`
	Reasoning  *int64 `json:"reasoning"`
}

// ModelUsage es lo que ha gastado un modelo en la sesión, subagentes incluidos.
type ModelUsage struct {
	Tokens  Tokens   `json:"tokens"`
	CostUSD *float64 `json:"cost_usd"`
}

// ExecResult es el result.json de un exec.
type ExecResult struct {
	Status          Status `json:"status"`
	ExitCode        int    `json:"exit_code"`         // el de agent-sandbox
	CommandExitCode *int   `json:"command_exit_code"` // el de la orden; nil si no se sabe
	Error           string `json:"error"`
	DurationMs      int64  `json:"duration_ms"`
	Output          string `json:"-"` // lo que ha escrito la orden (exec.log); vacío si nada
}

// readRun lee el result.json de un run en la carpeta output.
func readRun(output string) (RunResult, error) {
	var r RunResult
	if err := readResult(output, &r); err != nil {
		return RunResult{}, err
	}
	// El null de JSON llega como los bytes «null».
	if bytes.Equal(r.StructuredOutput, []byte("null")) {
		r.StructuredOutput = nil
	}
	return r, nil
}

func readResult(output string, v any) error {
	data, err := os.ReadFile(filepath.Clean(filepath.Join(output, resultFile)))
	if err != nil {
		return fmt.Errorf("leer %s: %w", resultFile, err)
	}
	if err := json.Unmarshal(data, v); err != nil {
		return fmt.Errorf("entender %s: %w", resultFile, err)
	}
	return nil
}

// readExec lee el result.json y el exec.log de un exec en la carpeta output.
func readExec(output string) (ExecResult, error) {
	var r ExecResult
	if err := readResult(output, &r); err != nil {
		return ExecResult{}, err
	}
	data, err := os.ReadFile(filepath.Clean(filepath.Join(output, execLog)))
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return ExecResult{}, fmt.Errorf("leer %s: %w", execLog, err)
	}
	r.Output = string(data)
	return r, nil
}

func (c *client) ReadExecResult(output string) (ExecResult, error) {
	r, err := readExec(output)
	if err != nil {
		return ExecResult{}, fmt.Errorf("%w: %w", ErrUnavailable, err)
	}
	return r, nil
}
