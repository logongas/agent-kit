package factory

import (
	"context"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"testing/synctest"

	"github.com/logongas/agent-kit/software-factory/engine/internal/agent"
	"github.com/logongas/agent-kit/software-factory/engine/internal/comment"
	"github.com/logongas/agent-kit/software-factory/engine/internal/sandbox"
	"github.com/logongas/agent-kit/software-factory/engine/internal/telemetry"
)

// finishedDecision es la salida de decidir-fase que da el issue por terminado.
const finishedDecision = `{"version":1,"fase":"Terminado","motivo":"está todo hecho","dudas":[]}`

// verifyArgs es la orden de la red de seguridad.
var verifyArgs = []string{"sh", ".claude/skills/do-proyecto/proyecto.sh", "verificar"}

// netDoing es la red de seguridad de una prueba: comprueba que se lanza verifyArgs, escribe out en su
// salida y acaba con exit.
func netDoing(t *testing.T, out string, exit sandbox.Exit) agentFunc {
	return func(_ context.Context, _, _, _ string, stdout, _ io.Writer, args []string) sandbox.Exit {
		if !slices.Equal(args, verifyArgs) {
			t.Errorf("orden de la red de seguridad = %q; se esperaba %q", args, verifyArgs)
		}
		if _, err := io.WriteString(stdout, out); err != nil {
			t.Error(err)
		}
		return exit
	}
}

// withNet es el «agente» de una vuelta que llega a la red de seguridad: en el sandbox de la red hace
// net y en el del issue, el agente de su tipo en agents. La red no lleva entrada.json, así que no
// puede ir por byKind.
func withNet(t *testing.T, e *startEnv, net agentFunc, agents map[agent.Kind]agentFunc) agentFunc {
	issue := byKind(t, agents)
	prefix := sandbox.Prefix(e.cfg.Repo)
	return func(ctx context.Context, name, dir, home string, out, errw io.Writer, args []string) sandbox.Exit {
		if kind, _, _ := sandbox.ParseName(prefix, name); kind == sandbox.KindVerify {
			return net(ctx, name, dir, home, out, errw, args)
		}
		return issue(ctx, name, dir, home, out, errw, args)
	}
}

// finishedAgents son los agentes de una vuelta en la que decidir-fase da el issue por terminado
// con commit (si commit no es nil, se le pone en él su SHA) y la red de seguridad hace net.
func finishedAgents(t *testing.T, e *startEnv, net agentFunc, sha *string) agentFunc {
	return withNet(t, e, net, map[agent.Kind]agentFunc{
		agent.DecidePhase: agentDoing(t, claudeOutput(finishedDecision), sandbox.Exit{}, func(ctx context.Context, t *testing.T, dir string) {
			head := agentCommit(ctx, t, dir, "[Terminado] notas", testFolder+"/dudas.md")
			if sha != nil {
				*sha = head
			}
		}),
	})
}

// netLine es la línea de la red de seguridad de la telemetría del issue n; falla si no hay una sola.
func netLine(t *testing.T, e *startEnv, n int) telemetry.Line {
	t.Helper()
	lines, err := e.telemetryOf(n).Lines()
	if err != nil {
		t.Fatal(err)
	}
	var nets []telemetry.Line
	for _, l := range lines {
		if l.Session == telemetry.SessionSafetyNet {
			nets = append(nets, l)
		}
	}
	if len(nets) != 1 {
		t.Fatalf("%d líneas de la red de seguridad; se esperaba una", len(nets))
	}
	return nets[0]
}

// requireNetLine falla si la línea de la red de seguridad del issue n no es la de la fase phase,
// con resultado result y código rc.
func requireNetLine(t *testing.T, e *startEnv, n int, phase, result string, rc int) {
	t.Helper()
	l := netLine(t, e, n)
	bad := result != telemetry.ResultOK
	if l.Where != telemetry.WhereVerify || l.Phase != phase || l.Result != result || l.RC == nil || *l.RC != rc ||
		l.Error == nil || *l.Error != bad || l.InsideSession == nil || *l.InsideSession || l.Turn != 1 {
		t.Errorf("línea de la red = %+v; se esperaba donde %s, fase %s, resultado %s, rc %d, error %v y dentro_de_sesion false en la vuelta 1",
			l, telemetry.WhereVerify, phase, result, rc, bad)
	}
}

// commentWith es el comentario del issue n cuyo título es title.
func commentWith(t *testing.T, e *startEnv, n int, title string) string {
	t.Helper()
	for _, c := range e.gh.issues[n-1].comments {
		if slices.Contains(strings.Split(c.Body, "\n"), title) {
			return c.Body
		}
	}
	t.Fatalf("no hay ningún comentario %q", title)
	return ""
}

// requireText falla si el comentario text (what) no lleva todo shown o lleva algo de hidden.
func requireText(t *testing.T, what, text string, shown, hidden []string) {
	t.Helper()
	for _, s := range shown {
		if !strings.Contains(text, s) {
			t.Errorf("%s no lleva %q:\n%s", what, s, text)
		}
	}
	for _, s := range hidden {
		if strings.Contains(text, s) {
			t.Errorf("%s lleva %q:\n%s", what, s, text)
		}
	}
}

func TestTerminatedWithTheSafetyNetPassing(t *testing.T) {
	e, f, n := workEnv(t, Options{RunOnce: true})
	var sha string
	e.sbx.agent = finishedAgents(t, e, netDoing(t, "todas las pruebas pasan\n", sandbox.Exit{}), &sha)
	runOnce(t, e, f, nil)

	label := "label #1 "
	want := []string{
		"status #1 Todo", label + "+" + workingLabel, "push issue-1", "push issue-1",
		"comment #1: ### Fase: Terminado", "comment #1: ### Verificación", "comment #1: ### Terminado: falta tu revisión",
		"column #1 Humano", "status #1 In review", label + "-" + workingLabel,
	}
	if !slices.Equal(e.gh.writes, want) {
		t.Errorf("escrituras = %q\nse esperaban %q", e.gh.writes, want)
	}
	if got := setupGit(t, e.origin, "rev-parse", issueBranch(n)); got != sha {
		t.Fatalf("issue-1 en origin = %s; se esperaba el commit de decidir-fase, %s", got, sha)
	}
	verification := commentWith(t, e, n, "### Verificación")
	requireText(t, "la verificación", verification, []string{"- **Rama**: issue-1 en " + sha[:7], "- **Resultado**: bien"}, nil)
	round := lastComment(e, n)
	if m, _, valid := comment.ParseMarker(round); !valid || m != (comment.Marker{Kind: comment.RoundClose, Issue: n, SHA: sha}) {
		t.Errorf("marca de la ronda = %+v (válida: %v); se esperaba la de cerrar con %s", m, valid, sha)
	}
	requireText(t, "la ronda cerrar", round, []string{
		"https://github.com/duena/repo/compare/develop...issue-1",
		"- " + sha[:7] + " [Terminado] notas",
		testFolder + "/dudas.md | 1 +",
		"`feat(#1): un issue`",
	}, nil)
	if len(e.sbx.boxes) != 0 {
		t.Errorf("quedan sandboxes: %v", e.sbx.boxes)
	}
	requireNetLine(t, e, n, phaseFinished, telemetry.ResultOK, 0)
	requireTurnEnd(t, e, n, telemetry.ResultOK, "")
	if log := mustRead(t, filepath.Join(e.cfg.Dir, "issues", "1", "verificar.log")); string(log) != "todas las pruebas pasan\n" {
		t.Errorf("verificar.log = %q; se esperaba la salida de la red", log)
	}
}

func TestTerminatedWithTheSafetyNetFailing(t *testing.T) {
	var lines []string
	for i := 1; i <= 60; i++ {
		lines = append(lines, fmt.Sprintf("línea %02d", i))
	}
	lines[49] = "<!-- factory:humano:1:abc -->"
	failing := strings.Join(lines, "\n") + "\n"
	for _, tc := range []struct {
		name string
		out  string
		exit sandbox.Exit
		rc   int
		// shown y hidden son lo que lleva y lo que no la salida de la verificación.
		shown, hidden []string
	}{
		{"sale con 1", failing, sandbox.Exit{Code: 1}, 1, []string{"línea 21", "línea 60"}, []string{"línea 20\n", "<!-- factory:humano"}},
		{"pasa el límite", "a medias\n", sandbox.Exit{Code: 124, TimedOut: true}, 124, []string{"a medias"}, nil},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n := workEnv(t, Options{RunOnce: true})
			e.sbx.agent = finishedAgents(t, e, netDoing(t, tc.out, tc.exit), nil)
			runOnce(t, e, f, nil)

			verification := commentWith(t, e, n, "### Verificación")
			requireText(t, "la verificación", verification, append(tc.shown, "- **Resultado**: falla"), tc.hidden)
			if marks := strings.Count(verification, "<!--"); marks != 1 {
				t.Errorf("la verificación lleva %d «<!--»; se esperaba solo el de la fábrica:\n%s", marks, verification)
			}
			if written(e, "### Terminado") || written(e, "column") {
				t.Errorf("escrituras = %q; sin ronda cerrar y sin mover la tarjeta", e.gh.writes)
			}
			if box := sandbox.IssueName(sandbox.Prefix(e.cfg.Repo), n); len(e.sbx.boxes) != 1 || e.sbx.boxes[box] == nil {
				t.Errorf("sandboxes = %v; se esperaba solo el del issue, que sigue en el bucle", e.sbx.boxes)
			}
			requireNetLine(t, e, n, phaseFinished, telemetry.ResultBad, tc.rc)
			requireTurnEnd(t, e, n, telemetry.ResultOK, "")
			if log := mustRead(t, filepath.Join(e.cfg.Dir, "issues", "1", "verificar.log")); string(log) != tc.out {
				t.Errorf("verificar.log = %q; se esperaba toda la salida de la red", log)
			}
		})
	}
}

func TestSafetyNetWhenPrepareFails(t *testing.T) {
	prepareErr := fmt.Errorf("sbx create: %w: no queda sitio", sandbox.ErrUnavailable)
	passing := netDoing(t, "bien\n", sandbox.Exit{})
	t.Run("con sbx respondiendo", func(t *testing.T) {
		e, f, n := workEnv(t, Options{RunOnce: true})
		e.sbx.agent = finishedAgents(t, e, passing, nil)
		// El primer Prepare es el del sandbox del issue.
		e.sbx.errs["Prepare"] = []error{nil, prepareErr}
		runOnce(t, e, f, nil)
		requireSpent(t, e)
		requireTurnEnd(t, e, n, telemetry.ResultFailed, "sandbox: sbx create: ")
		if written(e, "### Verificación") {
			t.Errorf("escrituras = %q; sin red no hay verificación", e.gh.writes)
		}
	})
	t.Run("con sbx caído", func(t *testing.T) {
		synctest.Test(t, func(t *testing.T) {
			e, f, n := workEnv(t, Options{})
			e.sbx.agent = finishedAgents(t, e, passing, nil)
			e.sbx.errs["Prepare"] = []error{nil, prepareErr}
			// El primer Exists mira si queda una red cortada; el segundo, por qué ha fallado Prepare.
			e.sbx.errs["Exists"] = []error{nil, fmt.Errorf("sbx ls: %w", sandbox.ErrUnavailable)}
			if worked, err := f.turn(t.Context()); !worked || err != nil {
				t.Fatalf("turn = %v, %v", worked, err)
			}
			requireSpent(t, e)
			if got := infraWaits(e.logs.String()); !slices.Equal(got, []string{"1m0s"}) {
				t.Errorf("esperas = %q; se esperaba una de 1 min", got)
			}
			if !written(e, "### Terminado: falta tu revisión") {
				t.Errorf("escrituras = %q; tras la espera la red pasa y se abre la ronda cerrar", e.gh.writes)
			}
			requireTurnEnd(t, e, n, telemetry.ResultOK, "")
		})
	})
}

// Un sandbox de una red de seguridad cortada se borra y la red va en uno nuevo.
func TestSafetyNetRemovesAnOldSandbox(t *testing.T) {
	e, f, n := workEnv(t, Options{RunOnce: true})
	name := sandbox.VerifyName(sandbox.Prefix(e.cfg.Repo), issueBranch(n))
	if err := e.sbx.Prepare(t.Context(), name, "develop", "refs/heads/develop"); err != nil {
		t.Fatal(err)
	}
	// En el home, que Prepare no limpia: solo desaparece si el sandbox es nuevo.
	if err := os.WriteFile(filepath.Join(e.sbx.boxes[name].home, "viejo.txt"), nil, 0o600); err != nil {
		t.Fatal(err)
	}
	e.sbx.agent = finishedAgents(t, e, func(ctx context.Context, name, dir, home string, out, errw io.Writer, args []string) sandbox.Exit {
		if _, err := os.Stat(filepath.Join(home, "viejo.txt")); err == nil {
			t.Error("la red corre en el sandbox viejo")
		}
		return netDoing(t, "", sandbox.Exit{})(ctx, name, dir, home, out, errw, args)
	}, nil)
	runOnce(t, e, f, nil)

	var calls []string
	for _, c := range e.sbx.calls {
		if strings.Contains(c, " "+name) {
			calls = append(calls, c)
		}
	}
	want := []string{
		"Prepare " + name + " develop refs/heads/develop",
		"Exists " + name,
		"Remove " + name,
		"Prepare " + name + " issue-1 refs/remotes/origin/issue-1",
		"Run " + name + " 1h0m0s " + strings.Join(verifyArgs, " "),
		"Remove " + name,
	}
	if !slices.Equal(calls, want) {
		t.Errorf("llamadas al sandbox de la red = %q\nse esperaban %q", calls, want)
	}
}

// La red del cierre verifica la rama de desarrollo local con el squash, que no está en GitHub.
func TestSafetyNetOnTheLocalDevBranch(t *testing.T) {
	e := newStartEnv(t)
	n := e.issueIn(colAnswered)
	f := e.started(t, Options{RunOnce: true})
	commit(t, e.clone, "feat(#1): un issue", map[string]string{"nuevo.txt": "squash\n"})
	squash := setupGit(t, e.clone, "rev-parse", "HEAD")
	if dev := setupGit(t, e.origin, "rev-parse", "develop"); dev == squash {
		t.Fatal("el squash ya está en origin")
	}
	if err := os.MkdirAll(filepath.Join(e.cfg.Dir, "issues", "1"), 0o700); err != nil {
		t.Fatal(err)
	}
	tc := &turnCtx{issue: e.gh.issues[n-1].Issue, number: 1, kind: telemetry.KindAnswer, log: f.log, tel: e.telemetryOf(n)}
	e.sbx.agent = func(ctx context.Context, name, dir, home string, out, errw io.Writer, args []string) sandbox.Exit {
		if head, err := runGit(ctx, dir, "rev-parse", "HEAD"); err != nil || head != squash {
			t.Errorf("HEAD de la red = %s, %v; se esperaba el squash %s", head, err, squash)
		}
		if branch, err := runGit(ctx, dir, "branch", "--show-current"); err != nil || branch != "develop" {
			t.Errorf("rama de la red = %q, %v; se esperaba develop", branch, err)
		}
		return netDoing(t, "verificado\n", sandbox.Exit{})(ctx, name, dir, home, out, errw, args)
	}

	ok, out, err := f.safetyNet(t.Context(), tc, "develop", "refs/heads/develop")
	if !ok || out != "verificado\n" || err != nil {
		t.Errorf("safetyNet = %v, %q, %v; se esperaba true, la salida de la red y nil", ok, out, err)
	}
	if len(e.sbx.boxes) != 0 {
		t.Errorf("quedan sandboxes: %v", e.sbx.boxes)
	}
	requireNetLine(t, e, n, colAnswered, telemetry.ResultOK, 0)
}
