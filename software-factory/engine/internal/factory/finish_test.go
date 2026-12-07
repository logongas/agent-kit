package factory

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/fakes"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/config"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/sbx"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/infra"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/issues"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/sandboxes"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/workspace"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/agent"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/comment"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/telemetry"
)

// finishedDecision es la salida de decidir-fase que da el issue por terminado.
const finishedDecision = `{"version":1,"fase":"Terminado","motivo":"está todo hecho","dudas":[]}`

// verifyArgs es la orden de la red de seguridad.
var verifyArgs = []string{"sh", ".claude/skills/do-software-factory-build/proyecto.sh", "verificar"}

// netDoing es la red de seguridad de una prueba: comprueba que se lanza verifyArgs, escribe out en su
// salida y acaba con exit.
func netDoing(t *testing.T, out string, exit sbx.Exit) fakes.AgentFunc {
	return func(_ context.Context, _, _, _ string, stdout, _ io.Writer, args []string) sbx.Exit {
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
func withNet(t *testing.T, e *startEnv, net fakes.AgentFunc, agents map[agent.Kind]fakes.AgentFunc) fakes.AgentFunc {
	issue := byKind(t, agents)
	prefix := sandboxes.Prefix(config.Slug(e.cfg.Repo))
	return func(ctx context.Context, name, dir, home string, out, errw io.Writer, args []string) sbx.Exit {
		if kind, _, _ := sandboxes.ParseName(prefix, name); kind == sandboxes.KindVerify {
			return net(ctx, name, dir, home, out, errw, args)
		}
		return issue(ctx, name, dir, home, out, errw, args)
	}
}

// finishedAgents son los agentes de una vuelta en la que decidir-fase da el issue por terminado
// con commit (si commit no es nil, se le pone en él su SHA) y la red de seguridad hace net.
func finishedAgents(t *testing.T, e *startEnv, net fakes.AgentFunc, sha *string) fakes.AgentFunc {
	return withNet(t, e, net, map[agent.Kind]fakes.AgentFunc{
		agent.DecidePhase: agentDoing(t, fakes.ClaudeOutput(finishedDecision), sbx.Exit{}, func(ctx context.Context, t *testing.T, dir string) {
			head := fakes.AgentCommit(ctx, t, dir, "[Terminado] notas", testFolder+"/dudas.md")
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
	for _, c := range e.gh.Issues[n-1].Comments {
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
	e.sbx.Agent = finishedAgents(t, e, netDoing(t, "todas las pruebas pasan\n", sbx.Exit{}), &sha)
	runOnce(t, e, f, nil)

	label := "label #1 "
	want := []string{
		"status #1 Todo", label + "+" + issues.WorkingLabel, "push issue-1", "push issue-1",
		"comment #1: ### Fase: Terminado", "comment #1: ### Verificación", "comment #1: ### Terminado: falta tu revisión",
		"column #1 Humano", "status #1 In review", label + "-" + issues.WorkingLabel,
	}
	if !slices.Equal(e.gh.Writes, want) {
		t.Errorf("escrituras = %q\nse esperaban %q", e.gh.Writes, want)
	}
	if got := setupGit(t, e.origin, "rev-parse", workspace.IssueBranch(n)); got != sha {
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
	if len(e.sbx.Boxes) != 0 {
		t.Errorf("quedan sandboxes: %v", e.sbx.Boxes)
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
		exit sbx.Exit
		rc   int
		// shown y hidden son lo que lleva y lo que no la salida de la verificación.
		shown, hidden []string
	}{
		{"sale con 1", failing, sbx.Exit{Code: 1}, 1, []string{"línea 21", "línea 60"}, []string{"línea 20\n", "<!-- factory:humano"}},
		{"pasa el límite", "a medias\n", sbx.Exit{Code: 124, TimedOut: true}, 124, []string{"a medias"}, nil},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n := workEnv(t, Options{RunOnce: true})
			e.sbx.Agent = finishedAgents(t, e, netDoing(t, tc.out, tc.exit), nil)
			runOnce(t, e, f, nil)

			verification := commentWith(t, e, n, "### Verificación")
			requireText(t, "la verificación", verification, append(tc.shown, "- **Resultado**: falla"), tc.hidden)
			if marks := strings.Count(verification, "<!--"); marks != 1 {
				t.Errorf("la verificación lleva %d «<!--»; se esperaba solo el de la fábrica:\n%s", marks, verification)
			}
			if written(e, "### Terminado") || written(e, "column") {
				t.Errorf("escrituras = %q; sin ronda cerrar y sin mover la tarjeta", e.gh.Writes)
			}
			if box := sandboxes.IssueName(sandboxes.Prefix(config.Slug(e.cfg.Repo)), n); len(e.sbx.Boxes) != 1 || e.sbx.Boxes[box] == nil {
				t.Errorf("sandboxes = %v; se esperaba solo el del issue, que sigue en el bucle", e.sbx.Boxes)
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
	prepareErr := fmt.Errorf("sbx create: %w: no queda sitio", sbx.ErrUnavailable)
	passing := netDoing(t, "bien\n", sbx.Exit{})
	t.Run("con sbx respondiendo", func(t *testing.T) {
		e, f, n := workEnv(t, Options{RunOnce: true})
		e.sbx.Agent = finishedAgents(t, e, passing, nil)
		// El primer Prepare es el del sandbox del issue.
		e.sbx.Errs["Prepare"] = []error{nil, prepareErr}
		runOnce(t, e, f, nil)
		requireSpent(t, e)
		requireTurnEnd(t, e, n, telemetry.ResultFailed, "sandbox: sbx create: ")
		if written(e, "### Verificación") {
			t.Errorf("escrituras = %q; sin red no hay verificación", e.gh.Writes)
		}
	})
	t.Run("con sbx caído", func(t *testing.T) {
		synctest.Test(t, func(t *testing.T) {
			e, f, n := workEnv(t, Options{})
			e.sbx.Agent = finishedAgents(t, e, passing, nil)
			e.sbx.Errs["Prepare"] = []error{nil, prepareErr}
			// El primer Exists mira si queda una red cortada; el segundo, por qué ha fallado Prepare.
			e.sbx.Errs["Exists"] = []error{nil, fmt.Errorf("sbx ls: %w", sbx.ErrUnavailable)}
			if worked, err := f.turn(t.Context()); !worked || err != nil {
				t.Fatalf("turn = %v, %v", worked, err)
			}
			requireSpent(t, e)
			if got := infraWaits(e.logs.String()); !slices.Equal(got, []string{"1m0s"}) {
				t.Errorf("esperas = %q; se esperaba una de 1 min", got)
			}
			if !written(e, "### Terminado: falta tu revisión") {
				t.Errorf("escrituras = %q; tras la espera la red pasa y se abre la ronda cerrar", e.gh.Writes)
			}
			requireTurnEnd(t, e, n, telemetry.ResultOK, "")
		})
	})
}

// Un sandbox de una red de seguridad cortada se borra y la red va en uno nuevo.
func TestSafetyNetRemovesAnOldSandbox(t *testing.T) {
	e, f, n := workEnv(t, Options{RunOnce: true})
	name := sandboxes.VerifyName(sandboxes.Prefix(config.Slug(e.cfg.Repo)), workspace.IssueBranch(n))
	if err := e.sbx.Prepare(t.Context(), name, "develop", "refs/heads/develop"); err != nil {
		t.Fatal(err)
	}
	// En el home, que Prepare no limpia: solo desaparece si el sandbox es nuevo.
	if err := os.WriteFile(filepath.Join(e.sbx.Boxes[name].Home, "viejo.txt"), nil, 0o600); err != nil {
		t.Fatal(err)
	}
	e.sbx.Agent = finishedAgents(t, e, func(ctx context.Context, name, dir, home string, out, errw io.Writer, args []string) sbx.Exit {
		if _, err := os.Stat(filepath.Join(home, "viejo.txt")); err == nil {
			t.Error("la red corre en el sandbox viejo")
		}
		return netDoing(t, "", sbx.Exit{})(ctx, name, dir, home, out, errw, args)
	}, nil)
	runOnce(t, e, f, nil)

	var calls []string
	for _, c := range e.sbx.Calls {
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
	tc := &turnCtx{issue: e.gh.Issues[n-1].Issue, number: 1, kind: telemetry.KindAnswer, log: f.log, tel: e.telemetryOf(n)}
	e.sbx.Agent = func(ctx context.Context, name, dir, home string, out, errw io.Writer, args []string) sbx.Exit {
		if head, err := fakes.RunGit(ctx, dir, "rev-parse", "HEAD"); err != nil || head != squash {
			t.Errorf("HEAD de la red = %s, %v; se esperaba el squash %s", head, err, squash)
		}
		if branch, err := fakes.RunGit(ctx, dir, "branch", "--show-current"); err != nil || branch != "develop" {
			t.Errorf("rama de la red = %q, %v; se esperaba develop", branch, err)
		}
		return netDoing(t, "verificado\n", sbx.Exit{})(ctx, name, dir, home, out, errw, args)
	}

	ok, out, err := f.safetyNet(t.Context(), tc, "develop", "refs/heads/develop")
	if !ok || out != "verificado\n" || err != nil {
		t.Errorf("safetyNet = %v, %q, %v; se esperaba true, la salida de la red y nil", ok, out, err)
	}
	if len(e.sbx.Boxes) != 0 {
		t.Errorf("quedan sandboxes: %v", e.sbx.Boxes)
	}
	requireNetLine(t, e, n, colAnswered, telemetry.ResultOK, 0)
}

// removesInWrites son los sandboxes de una prueba, que apuntan en las escrituras de gh cada Remove que
// sale bien, como «remove <sandbox>»: así se ve cuándo se borra un sandbox entre los efectos en
// GitHub.
type removesInWrites struct {
	sandboxes.Sandboxes
	gh *fakes.GitHub
}

func (s removesInWrites) Remove(ctx context.Context, name string) error {
	if err := s.Sandboxes.Remove(ctx, name); err != nil {
		return err
	}
	s.gh.Mu.Lock()
	defer s.gh.Mu.Unlock()
	s.gh.Writes = append(s.gh.Writes, "remove "+name)
	return nil
}

// onGit es el proc.Runner del clon del Engine que llama a before con los argumentos de cada orden git
// antes de lanzarla: así una prueba cambia origin justo antes de una orden concreta, como haría otra
// persona a la vez que el Engine.
type onGit struct {
	proc.Runner
	before func(args []string)
}

func (r onGit) Run(ctx context.Context, c proc.Cmd) (proc.Result, error) {
	if c.Name == "git" {
		r.before(c.Args)
	}
	return r.Runner.Run(ctx, c)
}

// pushTo dice si args es un git push a la rama branch de origin (no su borrado).
func pushTo(args []string, branch string) bool {
	return len(args) == 3 && args[0] == "push" && strings.HasSuffix(args[2], ":refs/heads/"+branch)
}

// issueFiles son los ficheros del commit de issue-1 de las pruebas del cierre.
var issueFiles = map[string]string{testFolder + "/plan.md": "plan\n", "README.md": "del issue\n"}

// closeAgents son los agentes de la respuesta a la ronda cerrar: respuestas-cerrar responde Cerrar
// y la red de seguridad hace net.
func closeAgents(t *testing.T, e *startEnv, net fakes.AgentFunc) fakes.AgentFunc {
	return withNet(t, e, net, map[agent.Kind]fakes.AgentFunc{agent.AnswersClose: agentDoing(t, fakes.ClaudeOutput(closeAnswer), sbx.Exit{}, nil)})
}

// passingNet es una red de seguridad que pasa.
func passingNet(t *testing.T) fakes.AgentFunc {
	return netDoing(t, "todas las pruebas pasan\n", sbx.Exit{})
}

// closeEnv prepara la respuesta Cerrar a la ronda cerrar del issue 1, en Respondido: prepare (si no
// es nil) deja antes origin y los comentarios como los pide la prueba; después issue-1 sale de la
// rama de desarrollo con un commit con issueFiles y la ronda lleva su SHA, que devuelve. La factoría
// arranca con --run-once y apunta en las escrituras de GitHub los push y los borrados de ramas y de
// sandboxes. La red hace net.
func closeEnv(t *testing.T, prepare func(e *startEnv, n int), net fakes.AgentFunc) (e *startEnv, f *factory, n int, sha string) {
	t.Helper()
	e = newStartEnv(t)
	n = e.issueIn(colAnswered)
	if prepare != nil {
		prepare(e, n)
	}
	sha = e.pushOn(t, e.cfg.DevBranch, workspace.IssueBranch(n), "plan", issueFiles)
	e.gh.AddComment(n, "fabrica", roundBody(comment.RoundClose, n, sha))
	f = e.started(t, Options{RunOnce: true})
	e.run.hook(func(r proc.Runner) proc.Runner { return pushesInWrites{Runner: r, gh: e.gh} })
	e.boxes.hook(func(b sandboxes.Sandboxes) sandboxes.Sandboxes { return removesInWrites{Sandboxes: b, gh: e.gh} })
	e.sbx.Agent = closeAgents(t, e, net)
	return e, f, n, sha
}

// hookGit hace que el clon del Engine de la factoría de e llame a before antes de cada orden git, sin dejar de apuntar
// los push en las escrituras de GitHub.
func hookGit(e *startEnv, before func(args []string)) {
	e.run.hook(func(r proc.Runner) proc.Runner {
		return onGit{Runner: pushesInWrites{Runner: r, gh: e.gh}, before: before}
	})
}

// closeBoxes son los nombres del sandbox del issue n y del de la red de la rama de desarrollo.
func closeBoxes(e *startEnv, n int) (issue, net string) {
	prefix := sandboxes.Prefix(config.Slug(e.cfg.Repo))
	return sandboxes.IssueName(prefix, n), sandboxes.VerifyName(prefix, e.cfg.DevBranch)
}

// netRuns cuenta las redes de seguridad de la rama de desarrollo que se han lanzado.
func netRuns(e *startEnv) int {
	_, net := closeBoxes(e, 1)
	return countCalls(e.sbx.Calls, "Run "+net)
}

// devSubjects son los asuntos de los commits de la rama de desarrollo en origin, del más nuevo al más
// viejo.
func devSubjects(t *testing.T, e *startEnv) []string {
	t.Helper()
	return strings.Split(setupGit(t, e.origin, "log", "--format=%s", e.cfg.DevBranch), "\n")
}

// requireCloneClean falla si el clon del Engine tiene otra rama local que la de desarrollo o si esta
// tiene commits que no están en su origin/<rama>: un squash sin subir.
func requireCloneClean(t *testing.T, e *startEnv) {
	t.Helper()
	if branches := setupGit(t, e.clone, "branch", "--format=%(refname:short)"); branches != e.cfg.DevBranch {
		t.Errorf("ramas locales del clon = %q; solo se esperaba %s", branches, e.cfg.DevBranch)
	}
	if unpushed := setupGit(t, e.clone, "log", "--format=%s", "origin/"+e.cfg.DevBranch+".."+e.cfg.DevBranch); unpushed != "" {
		t.Errorf("%s del clon tiene commits sin subir: %q", e.cfg.DevBranch, unpushed)
	}
}

// titled cuenta los comentarios del issue n cuyo título es title.
func titled(e *startEnv, n int, title string) int {
	count := 0
	for _, c := range e.gh.Issues[n-1].Comments {
		if slices.Contains(strings.Split(c.Body, "\n"), title) {
			count++
		}
	}
	return count
}

// requireOpenIn falla si el issue n no sigue abierto con la tarjeta en column.
func requireOpenIn(t *testing.T, e *startEnv, n int, column string) {
	t.Helper()
	if open, col := e.gh.Issues[n-1].Open, e.gh.CardOf(n).Column; !open || col != column {
		t.Errorf("issue abierto %v en %s; se esperaba abierto en %s", open, col, column)
	}
}

// requireClosedAs falla si el issue n no está cerrado con reason y en Hecho, y si se cerró antes de la
// última de las escrituras de la vuelta, la de quitar la etiqueta.
func requireClosedAs(t *testing.T, e *startEnv, n int, reason github.CloseReason) {
	t.Helper()
	if open, col := e.gh.Issues[n-1].Open, e.gh.CardOf(n).Column; open || col != colDone {
		t.Errorf("issue abierto %v en %s; se esperaba cerrado en Hecho", open, col)
	}
	w := e.gh.Writes
	if len(w) < 2 || w[len(w)-2] != fmt.Sprintf("close #%d %s", n, reason) {
		t.Errorf("escrituras = %q; se esperaba cerrar el issue como %s lo último", w, reason)
	}
}

func TestCloseIssue(t *testing.T) {
	e, f, n, _ := closeEnv(t, nil, passingNet(t))
	runOnce(t, e, f, nil)

	box, net := closeBoxes(e, n)
	want := answerWrites("remove "+net, "push develop", "comment #1: ### Cerrado", "delete issue-1", "remove "+box, "column #1 Hecho", "close #1 completed")
	if !slices.Equal(e.gh.Writes, want) {
		t.Errorf("escrituras = %q\nse esperaban %q", e.gh.Writes, want)
	}
	if got, want := devSubjects(t, e), []string{"feat(#1): un issue", "inicio"}; !slices.Equal(got, want) {
		t.Errorf("commits de develop = %q; se esperaba un solo squash, %q", got, want)
	}
	for file, content := range issueFiles {
		if got := setupGit(t, e.origin, "show", "develop:"+file); got+"\n" != content {
			t.Errorf("%s en develop = %q; se esperaba %q", file, got, content)
		}
	}
	// La copia es la telemetría de antes de la red del cierre, que solo queda en issues/1/.
	cp := setupGit(t, e.origin, "show", "develop:"+testFolder+"/telemetria.jsonl")
	jsonl := string(mustRead(t, filepath.Join(e.cfg.Dir, "issues", "1", "telemetria.jsonl")))
	if !strings.HasPrefix(jsonl, cp) || !strings.Contains(cp, string(agent.AnswersClose)) || strings.Contains(cp, telemetry.SessionSafetyNet) {
		t.Errorf("copia de la telemetría en develop:\n%s\nse esperaba el principio de issues/1/telemetria.jsonl, con respuestas-cerrar y sin la red:\n%s", cp, jsonl)
	}
	squash := setupGit(t, e.origin, "rev-parse", "develop")
	requireText(t, "«Cerrado»", commentWith(t, e, n, "### Cerrado"), []string{
		"- **Fusionado en `develop`**: " + squash[:7] + " feat(#1): un issue",
		"- **Red de seguridad** (en un clon limpio, antes del push): bien.",
		"- **Rama**: `issue-1` borrada.",
		"| " + string(agent.AnswersClose) + " |",
		"| " + telemetry.SessionSafetyNet + " |",
	}, nil)
	if _, err := fakes.RunGit(t.Context(), e.origin, "rev-parse", "--verify", "refs/heads/issue-1"); err == nil {
		t.Error("issue-1 sigue en origin")
	}
	if len(e.sbx.Boxes) != 0 {
		t.Errorf("quedan sandboxes: %v", e.sbx.Boxes)
	}
	requireClosedAs(t, e, n, github.CloseCompleted)
	requireCloneClean(t, e)
	if got, want := sessionResults(t, e, n), []string{string(agent.AnswersClose) + " " + resultSuccess, telemetry.SessionSafetyNet + " " + telemetry.ResultOK}; !slices.Equal(got, want) {
		t.Errorf("sesiones = %q, se esperaba %q", got, want)
	}
	if got, want := e.turns(t, n), []string{"1 iniciada respuesta", "1 bien respuesta"}; !slices.Equal(got, want) {
		t.Errorf("telemetría = %q, se esperaba %q", got, want)
	}
	requireNetLine(t, e, n, colAnswered, telemetry.ResultOK, 0)
}

// racer es otra persona que sube a issue-1 o a la rama de desarrollo justo antes de un push del Engine
// a ellas, mientras le queden issue y dev.
type racer struct {
	t          *testing.T
	e          *startEnv
	issue, dev int
	others     []string // sus commits en develop, del más nuevo al más viejo
}

func (r *racer) before(args []string) {
	switch {
	case pushTo(args, "issue-1") && r.issue > 0:
		r.issue--
		r.e.pushOn(r.t, "issue-1", "issue-1", "de la persona", map[string]string{"persona.md": "suyo\n"})
	case pushTo(args, "develop") && r.dev > 0:
		r.dev--
		msg := fmt.Sprintf("de otro %d", len(r.others))
		r.e.pushOn(r.t, "develop", "develop", msg, map[string]string{msg + ".md": "otro\n"})
		r.others = append([]string{msg}, r.others...)
	}
}

// Alguien sube a issue-1 o a la rama de desarrollo justo antes de cada push del cierre: cada rechazo
// empieza otro intento, y tres seguidos son un fallo sin nada subido a la rama de desarrollo.
func TestCloseIssueRetriesRejectedPushes(t *testing.T) {
	for _, tc := range []struct {
		name       string
		issue, dev int // los push a issue-1 y a la rama de desarrollo a los que se adelanta otro
		closed     bool
	}{
		{"issue-1 rechazado una vez", 1, 0, true},
		{"develop rechazado dos veces", 0, 2, true},
		{"develop rechazado tres veces", 0, 3, false},
		{"issue-1 una vez y develop dos", 1, 2, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n, _ := closeEnv(t, nil, passingNet(t))
			// Con la rama de desarrollo por delante, el primer intento ya sube un merge a issue-1.
			e.pushOn(t, "develop", "develop", "en desarrollo", map[string]string{"desarrollo.md": "nuevo\n"})
			r := &racer{t: t, e: e, issue: tc.issue, dev: tc.dev, others: []string{"en desarrollo"}}
			hookGit(e, r.before)
			runOnce(t, e, f, nil)

			if r.issue != 0 || r.dev != 0 {
				t.Fatalf("quedan %d push a issue-1 y %d a develop sin adelantar", r.issue, r.dev)
			}
			requireCloneClean(t, e)
			if len(e.sbx.Boxes) != 0 {
				t.Errorf("quedan sandboxes: %v", e.sbx.Boxes)
			}
			if tc.closed {
				requireClosedAfterRaces(t, e, n, r.others, tc.issue > 0)
				if netRuns(e) != tc.dev+1 {
					t.Errorf("%d redes de seguridad; se esperaba una por squash, %d", netRuns(e), tc.dev+1)
				}
				return
			}
			requireTurnEnd(t, e, n, telemetry.ResultFailed, "push rechazado 3 veces")
			requireNotClosed(t, e, n, r.others)
		})
	}
}

// requireNotClosed falla si el issue n no sigue abierto en Respondido, sin «Cerrado» y sin squash
// encima de others, los commits de otros en la rama de desarrollo.
func requireNotClosed(t *testing.T, e *startEnv, n int, others []string) {
	t.Helper()
	requireOpenIn(t, e, n, colAnswered)
	if got := devSubjects(t, e); !slices.Equal(got, append(others, "inicio")) {
		t.Errorf("commits de develop = %q; no se esperaba ningún squash", got)
	}
	if written(e, "### Cerrado") {
		t.Errorf("escrituras = %q; sin «Cerrado»", e.gh.Writes)
	}
}

// requireClosedAfterRaces falla si el issue n no se ha cerrado con un solo squash encima de others,
// los commits de otros en la rama de desarrollo, y, con fromIssue, con lo que la persona subió a
// issue-1.
func requireClosedAfterRaces(t *testing.T, e *startEnv, n int, others []string, fromIssue bool) {
	t.Helper()
	if got, want := devSubjects(t, e), slices.Concat([]string{"feat(#1): un issue"}, others, []string{"inicio"}); !slices.Equal(got, want) {
		t.Errorf("commits de develop = %q; se esperaba un solo squash encima de los de otros, %q", got, want)
	}
	if fromIssue {
		if got := setupGit(t, e.origin, "show", "develop:persona.md"); got != "suyo" {
			t.Errorf("persona.md en develop = %q; el squash no trae lo que la persona subió a issue-1", got)
		}
	}
	requireClosedAs(t, e, n, github.CloseCompleted)
}

// Un push que GitHub rehúsa por un hook o una protección de rama no se reintenta: el squash se
// deshace y es un fallo con su mensaje.
func TestCloseIssueWithAPushRefused(t *testing.T) {
	for _, tc := range []struct {
		name string
		// others son los commits de otros en la rama de desarrollo. Con ellos va por delante, y el
		// primer push es el del merge a issue-1.
		others []string
		nets   int
	}{
		{"develop", nil, 1},
		{"issue-1 al traer la rama de desarrollo", []string{"en desarrollo"}, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n, sha := closeEnv(t, nil, passingNet(t))
			for _, msg := range tc.others {
				e.pushOn(t, "develop", "develop", msg, map[string]string{"desarrollo.md": "nuevo\n"})
			}
			e.refusePushes(t, "rama protegida por la prueba")
			pushes := 0
			hookGit(e, func(args []string) {
				if pushTo(args, "issue-1") || pushTo(args, "develop") {
					pushes++
				}
			})
			runOnce(t, e, f, nil)

			requireTurnEnd(t, e, n, telemetry.ResultFailed, "push rechazado por GitHub: rama protegida por la prueba")
			requireNotClosed(t, e, n, tc.others)
			requireRemote(t, f, n, sha)
			requireCloneClean(t, e)
			if netRuns(e) != tc.nets {
				t.Errorf("%d redes de seguridad; se esperaban %d", netRuns(e), tc.nets)
			}
			if pushes != 1 {
				t.Errorf("%d pushes; un push rehusado no se reintenta", pushes)
			}
			if len(e.sbx.Boxes) != 0 {
				t.Errorf("quedan sandboxes: %v", e.sbx.Boxes)
			}
		})
	}
}

// Alguien sube a la rama de desarrollo después de que el merge en el host se haya subido a issue-1,
// y el Fetch de después del push lo trae: el squash saldría de una rama de desarrollo que issue-1 no
// tiene dentro, así que es otro intento, que fusiona también ese commit.
func TestCloseIssueWhenTheDevBranchMovesDuringTheMerge(t *testing.T) {
	e, f, n, _ := closeEnv(t, nil, passingNet(t))
	e.pushOn(t, "develop", "develop", "en desarrollo", map[string]string{"desarrollo.md": "nuevo\n"})
	merged, raced := false, false
	hookGit(e, func(args []string) {
		switch {
		case pushTo(args, "issue-1"):
			merged = true
		case merged && !raced && args[0] == "fetch":
			raced = true
			e.pushOn(t, "develop", "develop", "durante la fusión", map[string]string{"durante.md": "otro\n"})
		}
	})
	runOnce(t, e, f, nil)

	if !raced {
		t.Fatal("nadie ha subido a develop durante la fusión")
	}
	requireClosedAfterRaces(t, e, n, []string{"durante la fusión", "en desarrollo"}, false)
	requireCloneClean(t, e)
	if netRuns(e) != 1 {
		t.Errorf("%d redes de seguridad; el primer intento no llega al squash", netRuns(e))
	}
}

// Si el squash no se puede deshacer tras un push rechazado, no hay otro intento: partiría de un clon
// a medio deshacer. Es un fallo de la vuelta.
func TestCloseIssueWhenTheUndoFails(t *testing.T) {
	e, f, n, _ := closeEnv(t, nil, passingNet(t))
	r := &racer{t: t, e: e, dev: 1}
	reset, retried := false, false
	hookGit(e, func(args []string) {
		r.before(args)
		retried = retried || reset && args[0] == "fetch"
		if args[0] == "reset" {
			reset = true
			// Con el índice bloqueado, git reset --hard falla.
			if err := os.WriteFile(filepath.Join(e.clone, ".git", "index.lock"), nil, 0o600); err != nil {
				t.Fatal(err)
			}
		}
	})
	runOnce(t, e, f, nil)

	if retried {
		t.Error("otro intento con el squash sin deshacer")
	}
	lines, err := e.telemetryOf(n).Lines()
	if err != nil {
		t.Fatal(err)
	}
	if last := lines[len(lines)-1]; last.Result != telemetry.ResultFailed || last.Reason != "push rechazado" {
		t.Errorf("línea final = %s %q; se esperaba un fallo «push rechazado»", last.Result, last.Reason)
	}
	requireNotClosed(t, e, n, r.others)
}

func TestCloseIssueWithNothingToMerge(t *testing.T) {
	e := newStartEnv(t)
	n := e.issueIn(colAnswered)
	sha := setupGit(t, e.origin, "rev-parse", e.cfg.DevBranch)
	setupGit(t, e.origin, "branch", workspace.IssueBranch(n), e.cfg.DevBranch)
	e.gh.AddComment(n, "fabrica", roundBody(comment.RoundClose, n, sha))
	f := e.started(t, Options{RunOnce: true})
	e.sbx.Agent = closeAgents(t, e, passingNet(t))
	runOnce(t, e, f, nil)

	requireTurnEnd(t, e, n, telemetry.ResultFailed, "nada que fusionar")
	requireNotClosed(t, e, n, nil)
	requireCloneClean(t, e)
	if netRuns(e) != 0 {
		t.Errorf("%d redes de seguridad; sin squash no hay red", netRuns(e))
	}
}

// answerTurn es la vuelta de respuesta del issue n, ya empezada, para llamar directamente a lo que
// la vuelta haría después de la sesión.
func answerTurn(t *testing.T, e *startEnv, f *factory, n int) *turnCtx {
	t.Helper()
	if err := os.MkdirAll(filepath.Join(e.cfg.Dir, "issues", strconv.Itoa(n)), 0o700); err != nil {
		t.Fatal(err)
	}
	tc := &turnCtx{
		issue:  e.gh.Issues[n-1].Issue,
		box:    sandboxes.IssueName(sandboxes.Prefix(config.Slug(e.cfg.Repo)), n),
		item:   e.gh.CardOf(n).Item,
		number: 1,
		kind:   telemetry.KindAnswer,
		folder: testFolder,
		log:    f.log,
		tel:    e.telemetryOf(n),
	}
	if err := tc.tel.Append(telemetry.Started(n, 1, telemetry.KindAnswer, time.Now())); err != nil {
		t.Fatal(err)
	}
	return tc
}

// Un issue reabierto con el feat(#1) de un cierre anterior a la ronda y issue-1 igual que la rama de
// desarrollo: ese feat(#1) no es una fusión ya subida, ni al empezar la vuelta (resumeCut) ni con el
// squash vacío (closeIssue, al que se llama directamente porque la vuelta no llega a él si resumeCut
// se equivoca). Es «nada que fusionar», sin cerrar nada.
func TestCloseAReopenedIssueWithNothingNew(t *testing.T) {
	for _, direct := range []bool{false, true} {
		t.Run(map[bool]string{false: "vuelta", true: "closeIssue"}[direct], func(t *testing.T) {
			e := newStartEnv(t)
			n := e.issueIn(colAnswered)
			e.gh.AddComment(n, "fabrica", factoryComment("### Cerrado"))
			e.pushOn(t, "develop", "develop", "feat(#1): un issue", map[string]string{"viejo.md": "viejo\n"})
			sha := setupGit(t, e.origin, "rev-parse", e.cfg.DevBranch)
			setupGit(t, e.origin, "branch", workspace.IssueBranch(n), e.cfg.DevBranch)
			e.gh.AddComment(n, "fabrica", roundBody(comment.RoundClose, n, sha))
			f := e.started(t, Options{RunOnce: true})
			e.sbx.Agent = closeAgents(t, e, passingNet(t))
			if direct {
				err := f.closeIssue(t.Context(), answerTurn(t, e, f, n), sha)
				if fail := (*infra.Failure)(nil); !errors.As(err, &fail) || fail.Reason != "nada que fusionar" {
					t.Errorf("closeIssue = %v; se esperaba el fallo «nada que fusionar»", err)
				}
			} else {
				runOnce(t, e, f, nil)
				requireTurnEnd(t, e, n, telemetry.ResultFailed, "nada que fusionar")
			}
			requireNotClosed(t, e, n, []string{"feat(#1): un issue"})
			if titled(e, n, "### Cerrado") != 1 {
				t.Errorf("escrituras = %q; sin otro «Cerrado»", e.gh.Writes)
			}
		})
	}
}

// Si el squash sale vacío porque la fusión ya está en la rama de desarrollo, con un feat(#1)
// posterior a la ronda, el cierre se cortó después del push: closeIssue solo lo termina. La vuelta de
// respuesta lo ve antes, así que closeIssue se llama directamente.
func TestCloseIssueAfterTheMergeWasPushed(t *testing.T) {
	e, f, n, sha := closeEnv(t, nil, passingNet(t))
	setupGit(t, e.work, "fetch", "-q", "origin")
	setupGit(t, e.work, "switch", "-q", "--detach", "origin/develop")
	setupGit(t, e.work, "merge", "-q", "--squash", "origin/issue-1")
	setupGit(t, e.work, "commit", "-q", "-m", "feat(#1): un issue")
	setupGit(t, e.work, "push", "-q", "origin", "HEAD:refs/heads/develop")
	squash := setupGit(t, e.work, "rev-parse", "HEAD")
	if err := e.repo.Fetch(t.Context(), "origin"); err != nil {
		t.Fatal(err)
	}
	tc := answerTurn(t, e, f, n)
	if err := f.closeIssue(t.Context(), tc, sha); err != nil {
		t.Fatalf("closeIssue = %v", err)
	}
	// La fusión no está dentro de issue-1, así que antes del squash se trae con un merge.
	want := []string{"push issue-1", "comment #1: ### Cerrado", "delete issue-1", "remove " + tc.box, "column #1 Hecho", "close #1 completed"}
	if !slices.Equal(e.gh.Writes, want) {
		t.Errorf("escrituras = %q\nse esperaban %q", e.gh.Writes, want)
	}
	requireText(t, "«Cerrado»", commentWith(t, e, n, "### Cerrado"), []string{"- **Fusionado en `develop`**: " + squash[:7] + " feat(#1): un issue"}, nil)
	if netRuns(e) != 0 {
		t.Errorf("%d redes de seguridad; sin squash no hay red", netRuns(e))
	}
	requireCloneClean(t, e)
}

// El cierre se corta tras subir la fusión, al publicar «Cerrado»: la vuelta siguiente solo termina
// el final del cierre (finishClose), sin agente ni otro squash.
func TestCloseCutAfterThePush(t *testing.T) {
	e, f, n, _ := closeEnv(t, nil, passingNet(t))
	e.gh.Errs["Comment"] = []fakes.Injected{{Err: &github.PermanentError{Status: http.StatusUnprocessableEntity, Msg: "Validation Failed"}}}
	runOnce(t, e, f, nil)
	requireSpent(t, e)
	requireTurnEnd(t, e, n, telemetry.ResultFailed, "GitHub 422")
	squash := setupGit(t, e.origin, "rev-parse", "develop")

	e.gh.Writes, e.sbx.Calls = nil, nil
	runOnce(t, e, f, nil)
	box, _ := closeBoxes(e, n)
	want := []string{"label #1 +" + issues.WorkingLabel, "comment #1: ### Cerrado", "delete issue-1", "remove " + box, "column #1 Hecho", "close #1 completed", "label #1 -" + issues.WorkingLabel}
	if !slices.Equal(e.gh.Writes, want) {
		t.Errorf("escrituras = %q\nse esperaban %q", e.gh.Writes, want)
	}
	if runs := countCalls(e.sbx.Calls, "Run"); runs != 0 {
		t.Errorf("%d Run; la vuelta que termina el cierre no lanza nada", runs)
	}
	if got := devSubjects(t, e); !slices.Equal(got, []string{"feat(#1): un issue", "inicio"}) {
		t.Errorf("commits de develop = %q; se esperaba solo el primer squash", got)
	}
	requireText(t, "«Cerrado»", commentWith(t, e, n, "### Cerrado"), []string{"- **Fusionado en `develop`**: " + squash[:7] + " feat(#1): un issue", "`issue-1` borrada"}, nil)
	requireClosedAs(t, e, n, github.CloseCompleted)
	requireCloneClean(t, e)
}

// refuseFirstDelete es el gancho de git que, antes del primer borrado de una rama en origin, pone
// en origin el hook que rehúsa los push.
func refuseFirstDelete(t *testing.T, e *startEnv) func(args []string) {
	refused := false
	return func(args []string) {
		if !refused && slices.Contains(args, "--delete") {
			refused = true
			e.refusePushes(t, "no se borra")
		}
	}
}

// El cierre se corta en cada punto de su final: la vuelta siguiente, o la limpieza si ya está en
// Hecho, lo termina sin duplicar «Cerrado» y cierra el issue lo último.
func TestCloseCutInTheFinish(t *testing.T) {
	for _, tc := range []struct {
		name   string
		cut    func(t *testing.T, e *startEnv, f *factory) // prepara el corte
		reason string                                      // el motivo del fallo de la primera vuelta
		// next son las escrituras de la vuelta siguiente; sin etiqueta, lo cierra la limpieza.
		next func(box string) []string
	}{
		{
			name:   "tras «Cerrado»",
			cut:    func(t *testing.T, e *startEnv, f *factory) { hookGit(e, refuseFirstDelete(t, e)) },
			reason: "git push origin --delete",
			next: func(box string) []string {
				return []string{"label #1 +" + issues.WorkingLabel, "delete issue-1", "remove " + box, "column #1 Hecho", "close #1 completed", "label #1 -" + issues.WorkingLabel}
			},
		},
		{
			name: "tras borrar la rama",
			cut: func(_ *testing.T, e *startEnv, _ *factory) {
				// El primero es el de la red; el segundo, el del sandbox del issue.
				e.sbx.Errs["Remove"] = []error{nil, fmt.Errorf("sbx rm: %w", sbx.ErrUnavailable)}
			},
			reason: "sandbox: sbx rm",
			next: func(box string) []string {
				return []string{"label #1 +" + issues.WorkingLabel, "remove " + box, "column #1 Hecho", "close #1 completed", "label #1 -" + issues.WorkingLabel}
			},
		},
		{
			name: "tras Hecho",
			cut: func(_ *testing.T, e *startEnv, _ *factory) {
				e.gh.Errs["Close"] = []fakes.Injected{{Err: &github.PermanentError{Status: http.StatusUnprocessableEntity, Msg: "Validation Failed"}}}
			},
			reason: "GitHub 422",
			next:   func(string) []string { return []string{"close #1 completed"} },
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n, _ := closeEnv(t, nil, passingNet(t))
			tc.cut(t, e, f)
			runOnce(t, e, f, nil)
			requireSpent(t, e)
			requireTurnEnd(t, e, n, telemetry.ResultFailed, tc.reason)
			if err := os.RemoveAll(filepath.Join(e.origin, "hooks", "pre-receive")); err != nil {
				t.Fatal(err)
			}

			e.gh.Writes = nil
			runOnce(t, e, f, nil)
			box, _ := closeBoxes(e, n)
			if want := tc.next(box); !slices.Equal(e.gh.Writes, want) {
				t.Errorf("escrituras de la vuelta siguiente = %q\nse esperaban %q", e.gh.Writes, want)
			}
			requireCutFinished(t, e, n)
		})
	}
}

// Un cierre cortado tras «Cerrado» con issue-1 cambiada después: la vuelta siguiente ya no puede
// comprobar la fusión con issue-1, así que la conserva y termina el cierre.
func TestCloseCutAfterTheClosedCommentWithAChangedBranch(t *testing.T) {
	e, f, n, _ := closeEnv(t, nil, passingNet(t))
	hookGit(e, refuseFirstDelete(t, e))
	runOnce(t, e, f, nil)
	requireTurnEnd(t, e, n, telemetry.ResultFailed, "git push origin --delete")
	if err := os.RemoveAll(filepath.Join(e.origin, "hooks", "pre-receive")); err != nil {
		t.Fatal(err)
	}
	changed := e.pushOn(t, "issue-1", "issue-1", "de la persona", map[string]string{"persona.md": "suyo\n"})

	e.gh.Writes = nil
	runOnce(t, e, f, nil)
	box, _ := closeBoxes(e, n)
	want := []string{"label #1 +" + issues.WorkingLabel, "remove " + box, "column #1 Hecho", "close #1 completed", "label #1 -" + issues.WorkingLabel}
	if !slices.Equal(e.gh.Writes, want) {
		t.Errorf("escrituras de la vuelta siguiente = %q\nse esperaban %q", e.gh.Writes, want)
	}
	if got := setupGit(t, e.origin, "rev-parse", "issue-1"); got != changed {
		t.Errorf("issue-1 en origin = %s; se esperaba que se conservara en %s", got, changed)
	}
	if got := titled(e, n, "### Cerrado"); got != 1 {
		t.Errorf("%d comentarios «Cerrado»; se esperaba uno", got)
	}
	requireClosedAs(t, e, n, github.CloseCompleted)
}

// requireCutFinished falla si el cierre del issue n no está terminado del todo con un solo «Cerrado»:
// el issue cerrado en Hecho, issue-1 borrada y ningún sandbox.
func requireCutFinished(t *testing.T, e *startEnv, n int) {
	t.Helper()
	if got := titled(e, n, "### Cerrado"); got != 1 {
		t.Errorf("%d comentarios «Cerrado»; se esperaba uno", got)
	}
	if open, col := e.gh.Issues[n-1].Open, e.gh.CardOf(n).Column; open || col != colDone {
		t.Errorf("issue abierto %v en %s; se esperaba cerrado en Hecho", open, col)
	}
	if _, err := fakes.RunGit(t.Context(), e.origin, "rev-parse", "--verify", "refs/heads/issue-1"); err == nil {
		t.Error("issue-1 sigue en origin")
	}
	if len(e.sbx.Boxes) != 0 {
		t.Errorf("quedan sandboxes: %v", e.sbx.Boxes)
	}
}

// Un issue reabierto lleva un «Cerrado» y un feat(#1) de un cierre anterior: no cuentan, y el cierre
// nuevo se hace entero.
func TestCloseAReopenedIssue(t *testing.T) {
	e, f, n, _ := closeEnv(t, func(e *startEnv, n int) {
		old := setupGit(t, e.origin, "rev-parse", "develop")
		e.gh.AddComment(n, "fabrica", roundBody(comment.RoundClose, n, old))
		e.pushOn(t, "develop", "develop", "feat(#1): un issue", map[string]string{"viejo.md": "viejo\n"})
		e.gh.AddComment(n, "fabrica", factoryComment("### Cerrado"))
	}, passingNet(t))
	runOnce(t, e, f, nil)

	if got, want := devSubjects(t, e), []string{"feat(#1): un issue", "feat(#1): un issue", "inicio"}; !slices.Equal(got, want) {
		t.Errorf("commits de develop = %q; se esperaba el squash nuevo encima del viejo, %q", got, want)
	}
	if got := titled(e, n, "### Cerrado"); got != 2 {
		t.Errorf("%d comentarios «Cerrado»; se esperaba el viejo y el nuevo", got)
	}
	if netRuns(e) != 1 {
		t.Errorf("%d redes de seguridad; se esperaba una", netRuns(e))
	}
	requireClosedAs(t, e, n, github.CloseCompleted)
}

// pushOnRead es el gancho de git que sube un commit a issue-1, como otra persona, justo antes de la
// lectura número read de issue-1 en GitHub, y apunta su SHA en late.
func pushOnRead(t *testing.T, e *startEnv, read int, late *string) func(args []string) {
	reads := 0
	return func(args []string) {
		if args[0] != "ls-remote" || !slices.Contains(args, "refs/heads/issue-1") {
			return
		}
		if reads++; reads == read {
			*late = e.pushOn(t, "issue-1", "issue-1", "tarde", map[string]string{"tarde.md": "tarde\n"})
		}
	}
}

// Si issue-1 cambia después de la comprobación, se conserva: «Cerrado» lo dice si ha cambiado antes
// de componerlo; si cambia entre el comentario y el borrado, solo el log.
func TestCloseKeepsAChangedIssueBranch(t *testing.T) {
	for _, tc := range []struct {
		name string
		read int // la lectura de issue-1 en GitHub antes de la que sube la persona
		said bool
	}{
		{"antes de «Cerrado»", 1, true},
		{"entre «Cerrado» y el borrado", 2, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n, _ := closeEnv(t, nil, passingNet(t))
			var late string
			hookGit(e, pushOnRead(t, e, tc.read, &late))
			runOnce(t, e, f, nil)

			requireRemote(t, f, n, late)
			if written(e, "delete") {
				t.Errorf("escrituras = %q; issue-1 no se borra", e.gh.Writes)
			}
			kept := "- **Rama**: `issue-1` se conserva en GitHub: ha cambiado después de la comprobación (en " + late[:7] + ")."
			if closed := commentWith(t, e, n, "### Cerrado"); strings.Contains(closed, kept) != tc.said {
				t.Errorf("«Cerrado» dice que se conserva: %v; se esperaba %v:\n%s", !tc.said, tc.said, closed)
			}
			if !strings.Contains(e.logs.String(), "la rama se conserva en GitHub") {
				t.Errorf("el log no dice que la rama se conserva:\n%s", e.logs.String())
			}
			requireClosedAs(t, e, n, github.CloseCompleted)
		})
	}
}

// pushAfterTheMerge es el gancho de git que sube un commit a branch, como otra persona, justo después
// del push de la fusión a la rama de desarrollo, antes del Fetch que la comprueba.
func pushAfterTheMerge(t *testing.T, e *startEnv, branch string) func(args []string) {
	pushed := false
	return func(args []string) {
		switch {
		case pushTo(args, "develop"):
			pushed = true
		case pushed && args[0] == "fetch":
			pushed = false
			e.pushOn(t, branch, branch, "tarde", map[string]string{"tarde.md": "tarde\n"})
		}
	}
}

// rewriteAfterTheMerge es el gancho de git que, justo después del push de la fusión a develop y antes
// del Fetch que la comprueba, devuelve develop en origin al commit de antes, como otra persona que la
// reescribe.
func rewriteAfterTheMerge(t *testing.T, e *startEnv) func(args []string) {
	pushed := false
	return func(args []string) {
		switch {
		case pushTo(args, "develop"):
			pushed = true
		case pushed && args[0] == "fetch":
			pushed = false
			setupGit(t, e.origin, "update-ref", "refs/heads/develop", "refs/heads/develop~1")
		}
	}
}

// Si alguien sube a develop justo después del push de la fusión, la fusión sigue en la historia de
// develop e igual que issue-1: cuadra, y el cierre termina sin ronda.
func TestCloseWithTheDevBranchAheadAfterThePush(t *testing.T) {
	e, f, n, _ := closeEnv(t, nil, passingNet(t))
	hookGit(e, pushAfterTheMerge(t, e, "develop"))
	runOnce(t, e, f, nil)
	if written(e, "comment #1: ### Fallos") || !written(e, "comment #1: ### Cerrado") {
		t.Errorf("escrituras = %q; se esperaba «Cerrado» sin ronda fallos", e.gh.Writes)
	}
	if got, want := devSubjects(t, e), []string{"tarde", "feat(#1): un issue", "inicio"}; !slices.Equal(got, want) {
		t.Errorf("commits de develop = %q, se esperaba %q", got, want)
	}
	requireTurnEnd(t, e, n, telemetry.ResultOK, "")
	requireRemote(t, f, n, "")
	requireClosedAs(t, e, n, github.CloseCompleted)
}

// Si la fusión ya subida no cuadra, se abre al momento la ronda fallos con lo que no cuadra, sin
// deshacer nada ni cerrar: la vuelta acaba bien y la cuenta de fallos empieza de cero.
func TestCloseWithAMergeThatDoesNotMatch(t *testing.T) {
	for _, tc := range []struct {
		name string
		hook func(t *testing.T, e *startEnv) func(args []string) // lo que hace otro justo después de la fusión
		says string
	}{
		{
			name: "issue-1 con un cambio más",
			hook: func(t *testing.T, e *startEnv) func([]string) { return pushAfterTheMerge(t, e, "issue-1") },
			says: "la fusión e `issue-1` se diferencian en `tarde.md`",
		},
		{"develop reescrita", rewriteAfterTheMerge, "la fusión ya no está en `origin/develop`"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n, _ := closeEnv(t, func(e *startEnv, n int) { pastFailures(t, e, n) }, passingNet(t))
			hookGit(e, tc.hook(t, e))
			runOnce(t, e, f, nil)

			box, net := closeBoxes(e, n)
			want := answerWrites("remove "+net, "push develop", "comment #1: ### Fallos: falta tu ayuda", "column #1 Humano", "status #1 In review", "remove "+box)
			if !slices.Equal(e.gh.Writes, want) {
				t.Errorf("escrituras = %q\nse esperaban %q", e.gh.Writes, want)
			}
			squash := setupGit(t, e.clone, "rev-parse", "refs/heads/develop")
			if subject := setupGit(t, e.clone, "log", "-1", "--format=%s", squash); subject != "feat(#1): un issue" {
				t.Errorf("develop del clon en %q; el squash no se deshace", subject)
			}
			round := lastComment(e, n)
			issue := setupGit(t, e.origin, "rev-parse", "issue-1")
			if m, _, valid := comment.ParseMarker(round); !valid || m != (comment.Marker{Kind: comment.RoundFailures, Issue: n, SHA: issue}) {
				t.Errorf("marca de la ronda = %+v (válida: %v); se esperaba la de fallos con %s", m, valid, issue)
			}
			requireText(t, "la ronda fallos", round, []string{"he subido la fusión de este issue a `develop` (" + squash[:7] + " feat(#1): un issue)", tc.says}, []string{"| Vuelta |"})
			requireOpenIn(t, e, n, colHuman)
			requireTurnEnd(t, e, n, telemetry.ResultOK, "")
			requireNoFailures(t, e, n)
		})
	}
}

// requireNoFailures falla si la telemetría del issue n tiene fallos seguidos.
func requireNoFailures(t *testing.T, e *startEnv, n int) {
	t.Helper()
	lines, err := e.telemetryOf(n).Lines()
	if err != nil {
		t.Fatal(err)
	}
	if failures := telemetry.ConsecutiveFailures(lines); len(failures) != 0 {
		t.Errorf("fallos seguidos = %d; se esperaba ninguno", len(failures))
	}
}

// pastFailures escribe en la telemetría del issue n dos vueltas de respuesta de antes que fallan.
func pastFailures(t *testing.T, e *startEnv, n int) {
	t.Helper()
	if err := os.MkdirAll(filepath.Join(e.cfg.Dir, "issues", strconv.Itoa(n)), 0o700); err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	for turn := 1; turn <= 2; turn++ {
		for _, l := range []telemetry.Line{
			telemetry.Started(n, turn, telemetry.KindAnswer, now),
			telemetry.Ended(n, turn, telemetry.KindAnswer, telemetry.ResultFailed, "push rechazado 3 veces", now),
		} {
			if err := e.telemetryOf(n).Append(l); err != nil {
				t.Fatal(err)
			}
		}
	}
}

// La red del cierre falla: no se sube nada, el squash se deshace, se publica la Verificación y el issue
// va a Pendiente sin sandbox. La ronda queda aplicada: si la persona vuelve a mover la tarjeta a
// Respondido, no se recoge.
func TestCloseWhenTheSafetyNetFails(t *testing.T) {
	e, f, n, sha := closeEnv(t, nil, netDoing(t, "falla una prueba\n", sbx.Exit{Code: 1}))
	runOnce(t, e, f, nil)

	box, net := closeBoxes(e, n)
	want := answerWrites("remove "+net, "comment #1: ### Verificación", "column #1 Pendiente", "status #1 Todo", "remove "+box)
	if !slices.Equal(e.gh.Writes, want) {
		t.Errorf("escrituras = %q\nse esperaban %q", e.gh.Writes, want)
	}
	requireText(t, "la verificación", commentWith(t, e, n, "### Verificación"), []string{"- **Rama**: `develop` con el squash", "- **Resultado**: falla", "falla una prueba"}, nil)
	requireCloneClean(t, e)
	requireRemote(t, f, n, sha)
	if got := devSubjects(t, e); !slices.Equal(got, []string{"inicio"}) {
		t.Errorf("commits de develop = %q; no se esperaba ninguno nuevo", got)
	}
	if len(e.sbx.Boxes) != 0 {
		t.Errorf("quedan sandboxes: %v", e.sbx.Boxes)
	}
	requireNetLine(t, e, n, colAnswered, telemetry.ResultBad, 1)
	requireTurnEnd(t, e, n, telemetry.ResultOK, "")

	e.gh.PutCard(n, colAnswered)
	e.gh.Writes, e.sbx.Calls = nil, nil
	runOnce(t, e, f, nil)
	requireNotCollected(t, e, n, "la última ronda ya se aplicó")
	if got := devSubjects(t, e); !slices.Equal(got, []string{"inicio"}) {
		t.Errorf("commits de develop = %q; no se esperaba ninguno nuevo", got)
	}
}

// Si la rama de desarrollo choca con issue-1 al cerrar, se abre la ronda conflictos «al cerrar» con
// los ficheros en conflicto, sin squash ni red.
func TestCloseWithAConflict(t *testing.T) {
	e, f, n, sha := closeEnv(t, nil, passingNet(t))
	dev := e.pushOn(t, "develop", "develop", "en desarrollo", map[string]string{"README.md": "de desarrollo\n"})
	runOnce(t, e, f, nil)

	box, _ := closeBoxes(e, n)
	want := answerWrites("comment #1: ### Conflicto: falta tu ayuda", "column #1 Humano", "status #1 In review", "remove "+box)
	if !slices.Equal(e.gh.Writes, want) {
		t.Errorf("escrituras = %q\nse esperaban %q", e.gh.Writes, want)
	}
	round := lastComment(e, n)
	if m, _, valid := comment.ParseMarker(round); !valid || m != (comment.Marker{Kind: comment.RoundConflicts, Issue: n, SHA: sha, DevSHA: dev}) {
		t.Errorf("marca de la ronda = %+v (válida: %v); se esperaba la de conflictos con %s y %s", m, valid, sha, dev)
	}
	requireText(t, "la ronda conflictos", round, []string{"`README.md`"}, []string{"notas.md"})
	if netRuns(e) != 0 {
		t.Errorf("%d redes de seguridad; con conflicto no hay squash", netRuns(e))
	}
	requireCloneClean(t, e)
	requireTurnEnd(t, e, n, telemetry.ResultOK, "")
}

// discardEnv prepara la respuesta Cerrar a una ronda dudas del issue 1: el descarte. Los borrados de
// sandboxes van en las escrituras de GitHub. Devuelve el commit de issue-1.
func discardEnv(t *testing.T) (e *startEnv, f *factory, n int, sha string) {
	t.Helper()
	e, f, n, sha = answerEnv(t, Options{RunOnce: true}, comment.RoundDoubts)
	e.boxes.hook(func(b sandboxes.Sandboxes) sandboxes.Sandboxes { return removesInWrites{Sandboxes: b, gh: e.gh} })
	e.sbx.Agent = answering(t, agent.AnswersDoubts, fakes.ClaudeOutput(closeAnswer), sbx.Exit{}, nil)
	return e, f, n, sha
}

func TestDiscard(t *testing.T) {
	e, f, n, sha := discardEnv(t)
	runOnce(t, e, f, nil)

	box, _ := closeBoxes(e, n)
	want := answerWrites("comment #1: ### Cerrado sin fusionar", "remove "+box, "column #1 Hecho", "close #1 not_planned")
	if !slices.Equal(e.gh.Writes, want) {
		t.Errorf("escrituras = %q\nse esperaban %q", e.gh.Writes, want)
	}
	url := e.gh.Issues[n-1].Comments[0].URL
	requireText(t, "«Cerrado sin fusionar»", lastComment(e, n), []string{
		"- **Motivo**: lo has pedido en " + url + ".",
		"- **Rama**: `issue-1` se conserva en GitHub, en " + sha[:7] + ".",
		"| " + string(agent.AnswersDoubts) + " |",
	}, nil)
	requireRemote(t, f, n, sha)
	requireClosedAs(t, e, n, github.CloseNotPlanned)
	requireCloneClean(t, e)
	if len(e.sbx.Boxes) != 0 {
		t.Errorf("quedan sandboxes: %v", e.sbx.Boxes)
	}
}

// El descarte se corta tras «Cerrado sin fusionar»: la vuelta siguiente lo termina sin duplicarlo.
func TestDiscardCut(t *testing.T) {
	e, f, n, sha := discardEnv(t)
	e.sbx.Errs["Remove"] = []error{fmt.Errorf("sbx rm: %w", sbx.ErrUnavailable)}
	runOnce(t, e, f, nil)
	requireSpent(t, e)
	requireTurnEnd(t, e, n, telemetry.ResultFailed, "sandbox: sbx rm")

	e.gh.Writes = nil
	runOnce(t, e, f, nil)
	box, _ := closeBoxes(e, n)
	want := []string{"label #1 +" + issues.WorkingLabel, "remove " + box, "column #1 Hecho", "close #1 not_planned", "label #1 -" + issues.WorkingLabel}
	if !slices.Equal(e.gh.Writes, want) {
		t.Errorf("escrituras de la vuelta siguiente = %q\nse esperaban %q", e.gh.Writes, want)
	}
	if got := titled(e, n, "### Cerrado sin fusionar"); got != 1 {
		t.Errorf("%d comentarios «Cerrado sin fusionar»; se esperaba uno", got)
	}
	requireRemote(t, f, n, sha)
	requireClosedAs(t, e, n, github.CloseNotPlanned)
}
