package sbx

import (
	"context"
	"fmt"
	"io"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
)

// Límites. Todas las órdenes salvo Run y docker build (las de sbx, Copy, los
// guiones de git y docker image save) tienen el de todas las órdenes cortas, en el host: si vence,
// lo de dentro puede seguir vivo, pero esas órdenes no esperan nada de fuera. En Run el límite va
// dentro del sandbox (ver doc.go); el del host, con margen, es por si sbx se cuelga. docker build
// tiene 60 min.
const (
	cmdLimit   = 5 * time.Minute
	cmdGrace   = 10 * time.Second
	runMargin  = 300 * time.Second
	runGrace   = 60 * time.Second
	buildLimit = 60 * time.Minute
)

type client struct {
	run       proc.Runner
	workspace string // el clon del Engine
}

var _ Client = (*client)(nil)

// Exit es cómo ha acabado una orden de Run.
type Exit struct {
	Code     int
	TimedOut bool
	Elapsed  time.Duration
}

// New devuelve el cliente de sbx y de docker, que lanza sus órdenes con run. Los sandboxes
// trabajan sobre el clon workspace.
func New(run proc.Runner, workspace string) Client {
	return &client{run: run, workspace: workspace}
}

func (s *client) List(ctx context.Context) ([]Info, error) {
	data, err := s.sbx(ctx, "ls", "--json")
	if err != nil {
		return nil, err
	}
	return parseList(data)
}

func (s *client) Exists(ctx context.Context, name string) (bool, error) {
	all, err := s.List(ctx)
	if err != nil {
		return false, err
	}
	return slices.ContainsFunc(all, func(info Info) bool { return info.Name == name }), nil
}

func (s *client) Create(ctx context.Context, name, template string) error {
	// --skills off: sbx monta por defecto en ~/.claude/skills un almacén de skills compartido de solo
	// lectura, donde Copy no podría poner los del Brain y se verían los de la persona.
	_, err := s.sbx(ctx, "create", "--clone", "--skills", "off", "--name", name, "-t", template,
		"--pull", "never", "--no-progress", "claude", s.workspace)
	return err
}

func (s *client) NetworkRules(ctx context.Context, name string) ([]Rule, error) {
	data, err := s.sbx(ctx, "policy", "ls", name, "--json")
	if err != nil {
		return nil, err
	}
	return networkRules(data, name)
}

func (s *client) Allow(ctx context.Context, name, host string) error {
	_, err := s.sbx(ctx, "policy", "allow", "network", "--sandbox", name, host)
	return err
}

func (s *client) Deny(ctx context.Context, name, host string) error {
	_, err := s.sbx(ctx, "policy", "deny", "network", "--sandbox", name, host)
	return err
}

func (s *client) Run(ctx context.Context, name string, limit time.Duration, out, errw io.Writer, args ...string) (Exit, error) {
	// Hacia arriba y al menos 1: timeout 0 no pone límite.
	secs := max(1, int64((limit+time.Second-1)/time.Second))
	cmd := "sbx exec " + name
	res, err := s.run.Run(ctx, proc.Cmd{
		Name:   "sbx",
		Args:   append([]string{"--no-input", "exec", "-w", s.workspace, name, "timeout", strconv.FormatInt(secs, 10)}, args...),
		Limit:  time.Duration(secs)*time.Second + runMargin,
		Grace:  runGrace,
		Stdout: out,
		Stderr: errw,
	})
	exit, err := exitOf(ctx, cmd, res, err)
	if err != nil || !exit.TimedOut {
		return exit, err
	}
	if err := s.Stop(ctx, name); err != nil {
		return exit, fmt.Errorf("parar %s tras pasar el límite: %w", name, err)
	}
	return exit, nil
}

// copyScript vacía las carpetas de "$@" del home y extrae en él el tar de la entrada.
const copyScript = `cd ~ && rm -rf "$@" && tar -xf -`

func (s *client) Copy(ctx context.Context, name string, tar io.Reader, clean []string) error {
	_, err := s.exec(ctx, name, tar, append([]string{"-i", name, "sh", "-c", copyScript, "sh"}, clean...)...)
	return err
}

func (s *client) Wake(ctx context.Context, name string) error {
	_, err := s.sbx(ctx, "exec", name, "true")
	return err
}

func (s *client) Stop(ctx context.Context, name string) error {
	// sbx stop falla con 1 si el sandbox no existe, igual que si falla de verdad.
	exists, err := s.Exists(ctx, name)
	if err != nil || !exists {
		return err
	}
	_, err = s.sbx(ctx, "stop", name)
	return err
}

func (s *client) Remove(ctx context.Context, name string) error {
	// El listado global y no policy ls <name>, que falla si el sandbox ya no existe y dejaría sus
	// reglas sin quitar.
	data, err := s.sbx(ctx, "policy", "ls", "--json")
	if err != nil {
		return err
	}
	rules, err := networkRules(data, name)
	if err != nil {
		return err
	}
	for _, r := range rules {
		// --force solo quita la pregunta de confirmación de sbx; sin él, con --no-input, falla.
		if _, err := s.sbx(ctx, "policy", "rm", "network", "--force", "--sandbox", name, "--id", r.ID); err != nil {
			return err
		}
	}
	exists, err := s.Exists(ctx, name)
	if err != nil || !exists {
		return err
	}
	_, err = s.sbx(ctx, "rm", "--force", name)
	return err
}

// sbx lanza la orden corta sbx args y devuelve su salida.
func (s *client) sbx(ctx context.Context, args ...string) ([]byte, error) {
	res, err := s.short(ctx, "sbx "+strings.Join(args, " "), nil, args...)
	return res.Stdout, err
}

// exec lanza en el sandbox name, con sbx exec y stdin como entrada, una orden corta del Engine
// (sbx exec args) y devuelve su salida. Un código distinto de 0 de la orden de dentro también
// envuelve ErrUnavailable: sbx sale con 1 por errores suyos, así que el código no dice de quién es
// el fallo y factory lo pregunta a Exists.
func (s *client) exec(ctx context.Context, name string, stdin io.Reader, args ...string) ([]byte, error) {
	res, err := s.short(ctx, "sbx exec "+name, stdin, append([]string{"exec"}, args...)...)
	return res.Stdout, err
}

// short lanza sbx args con el límite de las órdenes cortas y devuelve su Result, que proc rellena
// también si la orden falla. cmd nombra la orden en el error.
func (s *client) short(ctx context.Context, cmd string, stdin io.Reader, args ...string) (proc.Result, error) {
	res, err := s.run.Run(ctx, proc.Cmd{
		Name:  "sbx",
		Args:  append([]string{"--no-input"}, args...),
		Stdin: stdin,
		Limit: cmdLimit,
		Grace: cmdGrace,
	})
	if err != nil {
		return res, cliError(ctx, cmd, err)
	}
	return res, nil
}
