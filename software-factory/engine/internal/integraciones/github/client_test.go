package github

import (
	"context"
	"errors"
	"io"
	"io/fs"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
)

const fakeGH = "ghp_de_prueba"

// reply es lo que contesta fakeRunner a una orden.
type reply struct {
	stdout, stderr string
	exit           int
	limit          bool  // vence el límite
	err            error // la orden no se llega a lanzar
}

// call es una orden que ha recibido fakeRunner, con lo que ha leído de su entrada.
type call struct {
	cmd   proc.Cmd
	stdin string
}

// fakeRunner contesta a cada orden con la siguiente de replies y no lanza nada.
type fakeRunner struct {
	t       *testing.T
	replies []reply
	calls   []call
}

var _ proc.Runner = (*fakeRunner)(nil)

func (f *fakeRunner) Run(ctx context.Context, c proc.Cmd) (proc.Result, error) {
	f.t.Helper()
	got := call{cmd: c}
	if c.Stdin != nil {
		data, err := io.ReadAll(c.Stdin)
		if err != nil {
			f.t.Fatal(err)
		}
		got.stdin = string(data)
	}
	f.calls = append(f.calls, got)
	if err := ctx.Err(); err != nil {
		return proc.Result{}, errors.Join(errors.New(c.Name+" cortado"), err)
	}
	if len(f.replies) == 0 {
		f.t.Fatalf("orden no esperada: %s %q", c.Name, c.Args)
	}
	r := f.replies[0]
	f.replies = f.replies[1:]
	res := proc.Result{ExitCode: r.exit, Stdout: []byte(r.stdout), Stderr: []byte(r.stderr), LimitHit: r.limit}
	switch {
	case r.err != nil:
		return proc.Result{}, r.err
	case r.limit:
		return res, errors.New(c.Name + " pasó el límite de 5m0s")
	case r.exit != 0:
		return res, &proc.ExitError{Cmd: c.Name, Code: r.exit, Stderr: r.stderr}
	}
	return res, nil
}

func (*fakeRunner) LookPath(name string) (string, error) { return name, nil }

// newTestClient devuelve un cliente de o/r cuyas órdenes contesta un fakeRunner con replies.
func newTestClient(t *testing.T, replies ...reply) (Client, *fakeRunner) {
	t.Helper()
	run := &fakeRunner{t: t, replies: replies}
	return New(run, fakeGH, Repo{Owner: "o", Name: "r"}, Commands{}), run
}

func ok(stdout string) reply { return reply{stdout: stdout} }

// failed es la salida exit de una orden con el mensaje msg.
func failed(exit int, msg string) reply {
	return reply{exit: exit, stderr: "github-issue.sh: error: " + msg + "\n"}
}

// wantArgs comprueba la orden y los argumentos de cada llamada, sin --repo o/r --json, que van al
// final de todas.
func wantArgs(t *testing.T, run *fakeRunner, want ...[]string) {
	t.Helper()
	got := make([][]string, 0, len(run.calls))
	for _, c := range run.calls {
		got = append(got, append([]string{c.cmd.Name}, c.cmd.Args...))
	}
	full := make([][]string, 0, len(want))
	for _, w := range want {
		full = append(full, append(slices.Clone(w), "--repo", "o/r", "--json"))
	}
	if !slices.EqualFunc(got, full, slices.Equal) {
		t.Errorf("órdenes = %q, quiere %q", got, full)
	}
}

func issueArgs(args ...string) []string { return append([]string{IssueCommand}, args...) }

func kanbanArgs(args ...string) []string { return append([]string{KanbanCommand}, args...) }

func TestCommandEnvAndLimits(t *testing.T) {
	c, run := newTestClient(t, ok(`{"permission":"admin"}`), ok(`[]`))
	if _, err := c.Permission(t.Context(), "a"); err != nil {
		t.Fatal(err)
	}
	if _, err := c.Cards(t.Context(), Board{Number: 3}); err != nil {
		t.Fatal(err)
	}
	for _, got := range run.calls {
		env := []string{"GH_TOKEN=" + fakeGH, "GITHUB_TOKEN=", "GH_REPO="}
		if !slices.Equal(got.cmd.Env, env) {
			t.Errorf("Env = %q, quiere %q", got.cmd.Env, env)
		}
		if got.cmd.Limit != 5*time.Minute || got.cmd.Grace != 10*time.Second {
			t.Errorf("Limit, Grace = %v, %v; quiere 5m y 10s", got.cmd.Limit, got.cmd.Grace)
		}
		if strings.Contains(strings.Join(got.cmd.Args, " "), fakeGH) {
			t.Errorf("el token va en argv: %q", got.cmd.Args)
		}
		if got.cmd.Stdin != nil || got.cmd.Stdout != nil || got.cmd.Stderr != nil {
			t.Errorf("la orden %q lleva entrada o salidas propias", got.cmd.Args)
		}
	}
}

func TestCommandsGiven(t *testing.T) {
	run := &fakeRunner{t: t, replies: []reply{ok(`{}`), ok(`[]`)}}
	c := New(run, fakeGH, Repo{Owner: "o", Name: "r"}, Commands{Issue: "/x/issue", Kanban: "/x/kanban"})
	if _, err := c.Account(t.Context()); err != nil {
		t.Fatal(err)
	}
	if _, err := c.Cards(t.Context(), Board{Number: 3}); err != nil {
		t.Fatal(err)
	}
	wantArgs(t, run,
		[]string{"/x/issue", "whoami"},
		[]string{"/x/kanban", "items", "--state", "all", "--project", "3", "--owner", "o"})
}

func TestRunErrors(t *testing.T) {
	for name, tc := range map[string]struct {
		reply reply
		want  []string
	}{
		"orden que no está": {
			reply{err: &fs.PathError{Op: "fork/exec", Path: IssueCommand, Err: fs.ErrNotExist}},
			[]string{IssueCommand, "agent-kit-install.sh"},
		},
		"límite vencido":     {reply{limit: true, exit: 143}, []string{"pasó el límite"}},
		"falta un requisito": {failed(5, "gh (the GitHub CLI) is not installed"), []string{"gh (the GitHub CLI) is not installed"}},
		"muerta por señal":   {reply{exit: 137}, []string{"137"}},
		"JSON que no vale":   {ok("esto no es JSON"), []string{IssueCommand, "JSON"}},
	} {
		t.Run(name, func(t *testing.T) {
			c, _ := newTestClient(t, tc.reply)
			_, err := c.Account(t.Context())
			if !errors.Is(err, ErrUnavailable) {
				t.Fatalf("err = %v, quiere ErrUnavailable", err)
			}
			for _, w := range tc.want {
				if !strings.Contains(err.Error(), w) {
					t.Errorf("el error no lleva %q: %v", w, err)
				}
			}
		})
	}
}

func TestCanceledIsNotUnavailable(t *testing.T) {
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	c, _ := newTestClient(t)
	_, err := c.Account(ctx)
	if !errors.Is(err, context.Canceled) || errors.Is(err, ErrUnavailable) {
		t.Errorf("err = %v, quiere context.Canceled sin ErrUnavailable", err)
	}
}

func TestErrorWithoutToken(t *testing.T) {
	for _, exit := range []int{1, 2, 3, 4, 5, 6} {
		c, _ := newTestClient(t, failed(exit, "algo con "+fakeGH+" dentro"))
		_, err := c.Account(t.Context())
		if err == nil || strings.Contains(err.Error(), fakeGH) || !strings.Contains(err.Error(), "algo con *** dentro") {
			t.Errorf("salida %d: err = %v", exit, err)
		}
	}
}
