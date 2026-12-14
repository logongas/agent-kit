package agentsandbox

import (
	"context"
	"errors"
	"fmt"
	"io"
	"strconv"
	"strings"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
)

// Command es el nombre de la orden, que se busca en el PATH si Config.Command no dice otra cosa.
const Command = "agent-sandbox.sh"

const (
	// runMargin es lo que se espera a run además del Timeout del agente: crear la VM, recoger la
	// conversación y borrarla.
	runMargin = 5 * time.Minute
	// grace es lo que tiene la orden, tras SIGTERM, para parar y borrar su VM.
	grace = time.Minute
	// checkLimit es el plazo de setup --check: solo está para que un sbx colgado no pare la
	// factoría.
	checkLimit = 5 * time.Minute
	// tailBytes es lo que se guarda del final de la salida de run, para el mensaje de error.
	tailBytes       = 64 << 10
	maxMessageLines = 20
)

// Los códigos de salida de agent-sandbox.sh que se distinguen. Los demás (4, parado; 5,
// infraestructura; 6, proyecto ocupado; y los que no son de la orden) son ErrUnavailable.
const (
	exitCompleted = 0
	exitFailed    = 1
	exitUsage     = 2
	exitTimeout   = 3
	exitBusy      = 6
	exitQuota     = 7
)

var (
	// ErrUnavailable es infraestructura: falta la orden o algo que ella necesita, falla sbx o la
	// VM, el proyecto está ocupado, la han parado desde fuera, ha pasado su plazo o no ha dejado su
	// result.json.
	ErrUnavailable = errors.New("agent-sandbox no disponible")
	// ErrQuota es que el agente ha agotado la cuota de la cuenta.
	ErrQuota = errors.New("cuota del agente agotada")
	// ErrUsage es una orden mal lanzada: un fallo del Engine, que repetir no arregla.
	ErrUsage = errors.New("uso incorrecto de agent-sandbox")
)

// Client es lo que el Engine hace con agent-sandbox.sh.
//
// Sus errores son ErrUnavailable, ErrQuota y ErrUsage. Con el ctx cancelado, el error de ctx.
type Client interface {
	// Exec ejecuta s.Cmd en una VM nueva sobre s.Project y espera a que acabe. Sin error, la orden
	// ha acabado y ExecResult.Status dice cómo: StatusCompleted, StatusFailed o StatusTimeout. Con
	// error, el ExecResult lleva lo que diga el result.json, si lo hay.
	Exec(ctx context.Context, s ExecSpec) (ExecResult, error)

	// Run lanza un agente en una VM nueva sobre s.Project y espera a que acabe. Sin error, la
	// sesión ha acabado y RunResult.Status dice cómo: StatusCompleted, StatusFailed o
	// StatusTimeout. Con error, el RunResult lleva lo que diga el result.json, si lo hay (con la
	// cuota agotada, la telemetría de la sesión); sin él, su Status es vacío.
	Run(ctx context.Context, s RunSpec) (RunResult, error)

	// VerifyCommand da la orden de shell que ejecuta cmd en una VM nueva sobre la carpeta
	// $GIT_MANAGER_WORKTREE, con la carpeta de resultados output (ruta absoluta, sin usar) y el
	// plazo timeout. Es para la verificación de git-manager.sh close.
	VerifyCommand(output string, timeout time.Duration, cmd []string) string

	// ReadExecResult lee cómo ha ido la orden de VerifyCommand en su carpeta de resultados. Si no
	// hay result.json (no ha llegado a lanzarse), el error es ErrUnavailable y fs.ErrNotExist.
	ReadExecResult(output string) (ExecResult, error)

	// CheckSetup comprueba, sin cambiar nada, que la máquina está lista para Run. Si no lo está, el
	// error dice, línea a línea, qué falta.
	CheckSetup(ctx context.Context) error
}

// Config es con qué se lanza la orden.
type Config struct {
	Command string // un nombre que se busca en el PATH o una ruta; vacía, Command
}

// RunSpec es un agente que lanzar. Las rutas son absolutas.
type RunSpec struct {
	Project string    // la raíz del worktree en el que trabaja
	Output  string    // la carpeta de resultados: no existe o está vacía
	Log     io.Writer // recibe stdout y stderr de la orden; nil: se descartan
	Prompt  string
	Model   string        // vacío: el del agente
	Timeout time.Duration // al menos 1 s; cuenta desde que se crea la VM
	Skills  []string      // carpetas de skills que el agente ve como suyos
	Mounts  []string      // carpetas que el agente ve de solo lectura, en la misma ruta
	// JSONSchema es el fichero con el esquema de la salida estructurada; vacío: no se pide.
	JSONSchema string
	Env        []string // se añade al entorno de la orden: la identidad de git del agente
}

// ExecSpec es una orden que ejecutar, sin agente. Las rutas son absolutas.
type ExecSpec struct {
	Project string        // la carpeta en la que se ejecuta
	Output  string        // la carpeta de resultados: no existe o está vacía
	Log     io.Writer     // recibe la salida de la orden, stdout y stderr juntos; nil: se descarta
	Timeout time.Duration // al menos 1 s; cuenta desde que se crea la VM
	Cmd     []string
}

type client struct {
	run proc.Runner
	cfg Config
}

var _ Client = (*client)(nil)

// New devuelve un Client que lanza la orden de cfg con run.
func New(run proc.Runner, cfg Config) Client {
	if cfg.Command == "" {
		cfg.Command = Command
	}
	return &client{run: run, cfg: cfg}
}

func (c *client) Run(ctx context.Context, s RunSpec) (RunResult, error) {
	if s.Timeout < time.Second {
		return RunResult{}, fmt.Errorf("agent-sandbox run: %w: el plazo es de %s", ErrUsage, s.Timeout)
	}
	// El mismo escritor en los dos: proc los junta en una sola tubería.
	output := &tailWriter{out: s.Log}
	res, err := c.run.Run(ctx, proc.Cmd{
		Name: c.cfg.Command, Args: runArgs(s), Env: s.Env, Stdout: output, Stderr: output,
		Limit: s.Timeout + runMargin, Grace: grace,
	})
	read := func() (RunResult, string, error) {
		r, err := readRun(s.Output)
		return r, r.Error, err
	}
	out, err := outcome(ctx, c, read, output.tail, res, err)
	if err != nil {
		err = fmt.Errorf("agent-sandbox run: %w", err)
	}
	return out, err
}

// runArgs son los argumentos de run para s.
func runArgs(s RunSpec) []string {
	args := []string{"run", "--output", s.Output, "--project", s.Project, "--prompt", s.Prompt}
	if s.Model != "" {
		args = append(args, "--model", s.Model)
	}
	args = append(args, "--timeout", seconds(s.Timeout), "--git", "rw", "--no-user-config")
	for _, dir := range s.Skills {
		args = append(args, "--skills", dir)
	}
	for _, dir := range s.Mounts {
		args = append(args, "--mount", dir)
	}
	if s.JSONSchema != "" {
		args = append(args, "--json-schema", s.JSONSchema)
	}
	return append(args, "--no-ask")
}

func (c *client) Exec(ctx context.Context, s ExecSpec) (ExecResult, error) {
	if s.Timeout < time.Second {
		return ExecResult{}, fmt.Errorf("agent-sandbox exec: %w: el plazo es de %s", ErrUsage, s.Timeout)
	}
	args := append([]string{
		"exec", "--output", s.Output, "--project", s.Project, "--timeout", seconds(s.Timeout), "--",
	}, s.Cmd...)
	// La orden escribe en stdout la salida de s.Cmd, y en stderr lo que dice ella.
	said := &tailWriter{}
	res, err := c.run.Run(ctx, proc.Cmd{
		Name: c.cfg.Command, Args: args, Stdout: &tailWriter{out: s.Log}, Stderr: said,
		Limit: s.Timeout + runMargin, Grace: grace,
	})
	read := func() (ExecResult, string, error) {
		r, err := readExec(s.Output)
		return r, r.Error, err
	}
	out, err := outcome(ctx, c, read, said.tail, res, err)
	if err != nil {
		err = fmt.Errorf("agent-sandbox exec: %w", err)
	}
	return out, err
}

// outcome es cómo ha acabado un run o un exec que ha escrito tail y del que run.Run ha dado res y
// err. read lee su result.json y da además lo que dice que ha pasado.
func outcome[T any](
	ctx context.Context, c *client, read func() (T, string, error), tail []byte, res proc.Result, err error,
) (T, error) {
	var none T
	code := exitCompleted
	if err != nil {
		exit, exited := errors.AsType[*proc.ExitError](err)
		switch stop := ctx.Err(); {
		case stop != nil:
			// La parada no es un fallo de la orden, que deja su result.json al parar.
			out, _, _ := read()
			if errors.Is(err, stop) {
				return out, err
			}
			return out, fmt.Errorf("%w: %w", stop, err)
		case res.LimitHit:
			out, _, _ := read()
			return out, fmt.Errorf("%w: %w", ErrUnavailable, err)
		case !exited:
			return none, c.notLaunched(err)
		}
		code = exit.Code
	}
	// Con estos dos códigos no hay ejecución: un result.json que hubiera sería de otra.
	switch code {
	case exitUsage:
		return none, fmt.Errorf("%w: %s", ErrUsage, message(tail, code))
	case exitBusy:
		return none, fmt.Errorf("%w: %s", ErrUnavailable, message(tail, code))
	}

	out, why, readErr := read()
	if why == "" {
		why = message(tail, code)
	}
	switch code {
	case exitCompleted, exitFailed, exitTimeout:
		if readErr != nil {
			return none, fmt.Errorf("%w: salió con %d: %w: %s", ErrUnavailable, code, readErr, why)
		}
		return out, nil
	case exitQuota:
		return out, fmt.Errorf("%w: %s", ErrQuota, why)
	}
	return out, fmt.Errorf("%w: salió con %d: %s", ErrUnavailable, code, why)
}

func (c *client) notLaunched(err error) error {
	return fmt.Errorf("%w: no se ha podido lanzar %s (lo instala agent-kit-install.sh): %w",
		ErrUnavailable, c.cfg.Command, err)
}

func (c *client) VerifyCommand(output string, timeout time.Duration, cmd []string) string {
	words := []string{
		quote(c.cfg.Command), "exec", "--output", quote(output), "--project", `"$GIT_MANAGER_WORKTREE"`,
		"--timeout", seconds(timeout), "--",
	}
	for _, arg := range cmd {
		words = append(words, quote(arg))
	}
	return strings.Join(words, " ")
}

func (c *client) CheckSetup(ctx context.Context) error {
	res, err := c.run.Run(ctx, proc.Cmd{
		Name: c.cfg.Command, Args: []string{"setup", "--check"}, Limit: checkLimit, Grace: grace,
	})
	if err == nil {
		return nil
	}
	if stop := ctx.Err(); stop != nil {
		return fmt.Errorf("agent-sandbox setup --check: %w: %w", stop, err)
	}
	exit, exited := errors.AsType[*proc.ExitError](err)
	switch {
	case res.LimitHit:
		err = fmt.Errorf("%w: %w", ErrUnavailable, err)
	case !exited:
		err = c.notLaunched(err)
	case exit.Code == exitUsage:
		err = fmt.Errorf("%w: %s", ErrUsage, message(res.Stderr, exit.Code))
	default:
		// Entero: son las cosas que faltan, una por línea.
		missing := strings.TrimRight(string(res.Stderr), "\n")
		if missing == "" {
			missing = message(nil, exit.Code)
		}
		err = fmt.Errorf("%w: %s", ErrUnavailable, missing)
	}
	return fmt.Errorf("agent-sandbox setup --check: %w", err)
}

// message son las últimas líneas de lo que ha escrito la orden, que ha salido con code.
func message(written []byte, code int) string {
	text := strings.TrimRight(string(written), "\n")
	if text == "" {
		return fmt.Sprintf("la orden salió con %d sin decir nada", code)
	}
	lines := strings.Split(text, "\n")
	return strings.Join(lines[max(0, len(lines)-maxMessageLines):], "\n")
}

// seconds es d en segundos enteros, hacia arriba.
func seconds(d time.Duration) string {
	return strconv.FormatInt(int64((d+time.Second-1)/time.Second), 10)
}

// quote deja s como una sola palabra de sh.
func quote(s string) string { return "'" + strings.ReplaceAll(s, "'", `'\''`) + "'" }

// tailWriter pasa lo que recibe a out (nil: a ningún sitio) y guarda el final. Un fallo de out no
// corta la orden, que moriría al no poder escribir.
type tailWriter struct {
	out  io.Writer
	tail []byte
}

func (w *tailWriter) Write(p []byte) (int, error) {
	if w.out != nil {
		_, _ = w.out.Write(p)
	}
	w.tail = append(w.tail, p...)
	if extra := len(w.tail) - tailBytes; extra > 0 {
		w.tail = w.tail[extra:]
	}
	return len(p), nil
}
