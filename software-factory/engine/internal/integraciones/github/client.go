package github

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/secret"
)

// Los nombres de las órdenes del kit, que se buscan en el PATH si Commands no dice otra cosa.
const (
	IssueCommand  = "github-issue.sh"
	KanbanCommand = "github-kanban.sh"
)

// Commands son las órdenes que lanza el adaptador: cada una, un nombre que se busca en el PATH o
// una ruta. Vacía, IssueCommand y KanbanCommand.
type Commands struct{ Issue, Kanban string }

const (
	// limit es el plazo de cada orden. Es amplio porque una orden puede hacer muchas peticiones
	// (las que paginan): solo está para que una conexión colgada no pare la factoría.
	limit = 5 * time.Minute
	grace = 10 * time.Second
)

type client struct {
	run   proc.Runner
	token secret.Secret
	repo  Repo
	cmds  Commands
}

var _ Client = (*client)(nil)

// New devuelve el cliente de GitHub de la factoría del repositorio repo, con el token, que lanza
// las órdenes cmds con run.
func New(run proc.Runner, token secret.Secret, repo Repo, cmds Commands) Client {
	if cmds.Issue == "" {
		cmds.Issue = IssueCommand
	}
	if cmds.Kanban == "" {
		cmds.Kanban = KanbanCommand
	}
	return &client{run: run, token: token, repo: repo, cmds: cmds}
}

// issue lanza github-issue.sh con args y decodifica en out su JSON (nil: no se lee).
func (c *client) issue(ctx context.Context, out any, args ...string) error {
	return c.call(ctx, proc.Cmd{Name: c.cmds.Issue, Args: args}, false, out)
}

// kanban es issue para github-kanban.sh, con la cuenta dueña del repositorio.
func (c *client) kanban(ctx context.Context, out any, args ...string) error {
	args = append(args, "--owner", c.repo.Owner)
	return c.call(ctx, proc.Cmd{Name: c.cmds.Kanban, Args: args}, true, out)
}

// call lanza la orden de cmd (nombre, argumentos y entrada) sobre el repositorio y con --json, y
// deja en out lo que escribe. Sus errores son los de Client.
func (c *client) call(ctx context.Context, cmd proc.Cmd, kanban bool, out any) error {
	cmd.Args = append(cmd.Args, "--repo", c.repo.String(), "--json")
	// El token va por el entorno y nunca en argv. Las otras dos se vacían para que lo heredado no
	// cambie el token ni el repositorio.
	cmd.Env = []string{"GH_TOKEN=" + c.token.Reveal(), "GITHUB_TOKEN=", "GH_REPO="}
	cmd.Limit, cmd.Grace = limit, grace
	res, err := c.run.Run(ctx, cmd)
	if err != nil {
		return c.runError(ctx, cmd.Name, kanban, res, err)
	}
	if out == nil {
		return nil
	}
	if err := json.Unmarshal(res.Stdout, out); err != nil {
		return fmt.Errorf("%w: %s no ha escrito el JSON que se esperaba: %w", ErrUnavailable, cmd.Name, err)
	}
	return nil
}

// runError traduce el error de run.Run de la orden name a los de Client.
func (c *client) runError(ctx context.Context, name string, kanban bool, res proc.Result, err error) error {
	// La parada no es un fallo de GitHub.
	if stop := ctx.Err(); stop != nil {
		if errors.Is(err, stop) {
			return err
		}
		return fmt.Errorf("%w: %w", stop, err)
	}
	if res.LimitHit {
		return fmt.Errorf("%w: %w", ErrUnavailable, err)
	}
	if exit, ok := errors.AsType[*proc.ExitError](err); ok {
		stderr := string(res.Stderr)
		// Las órdenes ya lo tapan; esto es por si algo de lo que lanzan lo escribe.
		if token := c.token.Reveal(); token != "" {
			stderr = strings.ReplaceAll(stderr, token, "***")
		}
		return classify(exit.Code, stderr, kanban)
	}
	return fmt.Errorf("%w: no se ha podido lanzar %s (lo instala agent-kit-install.sh): %w",
		ErrUnavailable, name, err)
}
