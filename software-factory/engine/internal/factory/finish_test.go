package factory

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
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
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/infra"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/issues"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/sandboxes"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/agent"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/comment"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/telemetry"
)

// finishedDecision es la salida de decidir-fase que da el issue por terminado.
const finishedDecision = `{"version":1,"fase":"Terminado","motivo":"está todo hecho","dudas":[]}`

// verifyArgs es la orden de la red de seguridad.
var verifyArgs = []string{"sh", ".claude/skills/do-software-factory-build/proyecto.sh", "verificar"}

// netDoing pone en e la verificación de una prueba, la red de seguridad: escribe out y sale con
// code. Cada vez que corre se apunta (ver netRuns), y al acabar la prueba se comprueba que lo que
// se ha pedido es verifyArgs.
func netDoing(t *testing.T, e *startEnv, out string, code int) {
	t.Helper()
	e.agents.Mu.Lock()
	defer e.agents.Mu.Unlock()
	e.agents.Verify = "echo red >>" + shQuote(e.netLog()) + "\nprintf '%s' " + shQuote(out) + "\nexit " + strconv.Itoa(code)
	t.Cleanup(func() {
		e.agents.Mu.Lock()
		defer e.agents.Mu.Unlock()
		for _, c := range e.agents.Calls {
			method, args, _ := strings.Cut(c, " ")
			if (method == "Exec" || method == "VerifyCommand") && args != strings.Join(verifyArgs, " ") {
				t.Errorf("orden de la red de seguridad = %q; se esperaba %q", args, verifyArgs)
			}
		}
	})
}

// shQuote deja s como una sola palabra de sh.
func shQuote(s string) string { return "'" + strings.ReplaceAll(s, "'", `'\''`) + "'" }

// netLog es el fichero en el que la verificación de netDoing apunta cada vez que corre.
func (e *testEnv) netLog() string { return filepath.Join(filepath.Dir(e.origin), "redes") }

// finishedAgents son los agentes de una vuelta en la que decidir-fase da el issue por terminado
// con un commit (si sha no es nil, se le pone en él su SHA).
func finishedAgents(t *testing.T, sha *string) fakes.AgentFunc {
	return byKind(t, map[agent.Kind]fakes.AgentFunc{
		agent.DecidePhase: agentDoing(t, fakes.ClaudeOutput(finishedDecision), func(ctx context.Context, t *testing.T, dir string) {
			head := fakes.AgentCommit(ctx, t, dir, "[Terminado] notas", testFolder+"/dudas.md")
			if sha != nil {
				*sha = head
			}
		}),
	})
}

// requireNoNetCopy falla si queda la copia de la rama de una red de seguridad del issue 1.
func requireNoNetCopy(t *testing.T, e *startEnv) {
	t.Helper()
	copies, err := filepath.Glob(filepath.Join(e.cfg.Dir, "issues", "1", "verificar-*-clon"))
	if err != nil || len(copies) != 0 {
		t.Errorf("copias de la red de seguridad = %q, %v; no se esperaba ninguna", copies, err)
	}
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
	e.agents.Agent = finishedAgents(t, &sha)
	netDoing(t, e, "todas las pruebas pasan\n", 0)
	runOnce(t, e, f, nil)

	label := "label #1 "
	want := []string{
		"status #1 Todo", label + "+" + issues.WorkingLabel, "push issue_1_un_issue", "push issue_1_un_issue",
		"comment #1: ### Fase: Terminado", "comment #1: ### Verificación", "comment #1: ### Terminado: falta tu revisión",
		"column #1 Humano", "status #1 In review", label + "-" + issues.WorkingLabel,
	}
	if !slices.Equal(e.gh.Writes, want) {
		t.Errorf("escrituras = %q\nse esperaban %q", e.gh.Writes, want)
	}
	if got := setupGit(t, e.origin, "rev-parse", issueBranch(n)); got != sha {
		t.Fatalf("issue_1_un_issue en origin = %s; se esperaba el commit de decidir-fase, %s", got, sha)
	}
	verification := commentWith(t, e, n, "### Verificación")
	requireText(t, "la verificación", verification, []string{"- **Rama**: issue_1_un_issue en " + sha[:7], "- **Resultado**: bien"}, nil)
	round := lastComment(e, n)
	if m, _, valid := comment.ParseMarker(round); !valid || m != (comment.Marker{Kind: comment.RoundClose, Issue: n, SHA: sha}) {
		t.Errorf("marca de la ronda = %+v (válida: %v); se esperaba la de cerrar con %s", m, valid, sha)
	}
	requireText(t, "la ronda cerrar", round, []string{
		"https://github.com/duena/repo/compare/develop...issue_1_un_issue",
		"- " + sha[:7] + " [Terminado] notas",
		testFolder + "/dudas.md | 1 +",
		"`feat(#1): un issue`",
	}, nil)
	requireWorktreeAt(t, e, n, sha)
	requireNoNetCopy(t, e)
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
		code int
		rc   int
		// shown y hidden son lo que lleva y lo que no la salida de la verificación.
		shown, hidden []string
	}{
		{"sale con 1", failing, 1, 1, []string{"línea 21", "línea 60"}, []string{"línea 20\n", "<!-- factory:humano"}},
		// El código de agent-sandbox exec con el plazo pasado.
		{"pasa el límite", "a medias\n", 3, 3, []string{"a medias"}, nil},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n := workEnv(t, Options{RunOnce: true})
			var sha string
			e.agents.Agent = finishedAgents(t, &sha)
			netDoing(t, e, tc.out, tc.code)
			runOnce(t, e, f, nil)

			verification := commentWith(t, e, n, "### Verificación")
			requireText(t, "la verificación", verification, append(tc.shown, "- **Resultado**: falla"), tc.hidden)
			if marks := strings.Count(verification, "<!--"); marks != 1 {
				t.Errorf("la verificación lleva %d «<!--»; se esperaba solo el de la fábrica:\n%s", marks, verification)
			}
			if written(e, "### Terminado") || written(e, "column") {
				t.Errorf("escrituras = %q; sin ronda cerrar y sin mover la tarjeta", e.gh.Writes)
			}
			// El issue sigue en el bucle: su worktree se queda.
			requireWorktreeAt(t, e, n, sha)
			requireNoNetCopy(t, e)
			requireNetLine(t, e, n, phaseFinished, telemetry.ResultBad, tc.rc)
			requireTurnEnd(t, e, n, telemetry.ResultOK, "")
			if log := mustRead(t, filepath.Join(e.cfg.Dir, "issues", "1", "verificar.log")); string(log) != tc.out {
				t.Errorf("verificar.log = %q; se esperaba toda la salida de la red", log)
			}
		})
	}
}

func TestSafetyNetWhenTheVMFails(t *testing.T) {
	t.Run("con un fallo que no es de infraestructura", func(t *testing.T) {
		e, f, n := workEnv(t, Options{RunOnce: true})
		e.agents.Agent = finishedAgents(t, nil)
		e.agents.Errs["Exec"] = []error{fmt.Errorf("%w: la opción no vale", sandboxes.ErrUsage)}
		runOnce(t, e, f, nil)
		requireSpent(t, e)
		requireTurnEnd(t, e, n, telemetry.ResultFailed, "agent-sandbox exec: ")
		requireNoNetCopy(t, e)
		if written(e, "### Verificación") {
			t.Errorf("escrituras = %q; sin red no hay verificación", e.gh.Writes)
		}
	})
	t.Run("con agent-sandbox caído", func(t *testing.T) {
		synctest.Test(t, func(t *testing.T) {
			e, f, n := workEnv(t, Options{})
			e.agents.Agent = finishedAgents(t, nil)
			netDoing(t, e, "bien\n", 0)
			e.agents.Errs["Exec"] = []error{fmt.Errorf("%w: no queda sitio", sandboxes.ErrUnavailable)}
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

// La red del cierre verifica el squash en un worktree temporal de git-manager, antes de subirlo.
func TestSafetyNetOnTheSquashBeforeThePush(t *testing.T) {
	e, f, _, _ := closeEnv(t, nil, passingNet)
	seen := filepath.Join(t.TempDir(), "visto")
	e.agents.Verify = strings.Join([]string{
		"{",
		"git rev-parse HEAD",
		"git log -1 --format=%s",
		"git --git-dir=" + shQuote(e.origin) + " log -1 --format=%s refs/heads/develop",
		"} >" + shQuote(seen),
	}, "\n")
	runOnce(t, e, f, nil)

	squash := setupGit(t, e.origin, "rev-parse", "develop")
	want := squash + "\nfeat(#1): un issue\ninicio\n"
	if got := string(mustRead(t, seen)); got != want {
		t.Errorf("la red ha visto %q; se esperaba el squash sin subir, %q", got, want)
	}
}

// beforeRunner es el proc.Runner que llama a before con cada orden de git-manager antes de lanzarla:
// así una prueba cambia origin justo antes de una orden concreta, como haría otra persona a la vez
// que el Engine.
type beforeRunner struct {
	proc.Runner
	before func(c proc.Cmd)
}

func (r beforeRunner) Run(ctx context.Context, c proc.Cmd) (proc.Result, error) {
	if isGitManager(c) {
		r.before(c)
	}
	return r.Runner.Run(ctx, c)
}

// beforeGitManager hace que la factoría de e llame a before antes de cada orden de git-manager, sin
// dejar de apuntar los push en las escrituras de GitHub.
func beforeGitManager(e *startEnv, before func(c proc.Cmd)) {
	e.run.hook(func(r proc.Runner) proc.Runner {
		return pushesInWrites{Runner: beforeRunner{Runner: r, before: before}, gh: e.gh, origin: e.origin}
	})
}

// cloneHook pone en el clon del Engine el hook de git name, que hace script con sh, sin las
// variables que git le pone, para que pueda trabajar en otros repositorios. Lo lanzan las órdenes de
// git-manager, también en sus worktrees; el git de la factoría no lanza hooks.
func (e *testEnv) cloneHook(t *testing.T, name, script string) {
	t.Helper()
	writeHook(t, filepath.Join(e.clone, ".git", "hooks", name), "unset $(git rev-parse --local-env-vars)\n"+script)
}

// onPush pone en el clon del Engine un hook pre-push que hace script una vez por cada rama que
// git-manager va a subir o borrar en origin, con su ref en $ref y con $borrado si es un borrado.
// Un push sin nada que subir no cuenta.
func (e *testEnv) onPush(t *testing.T, script string) {
	t.Helper()
	e.cloneHook(t, "pre-push", `while read -r _ sha ref _; do
	borrado=
	case $sha in *[!0]*) ;; *) borrado=1 ;; esac
	(
`+script+`
	) </dev/null >&2 || exit 1
done
`)
}

// otherPush es la orden de sh con la que otra persona, en su clon work, sube a la rama branch de
// origin un commit msg que escribe content en file.
func (e *testEnv) otherPush(branch, msg, file, content string) string {
	return strings.Join([]string{
		"cd " + shQuote(e.work),
		"git fetch -q origin",
		"git checkout -q --detach " + shQuote("origin/"+branch),
		"printf '%s\\n' " + shQuote(content) + " >" + shQuote(file),
		"git add -A",
		"git -c user.name=Otra -c user.email=otra@example.com commit -q -m " + shQuote(msg),
		"git push -q origin " + shQuote("HEAD:refs/heads/"+branch),
	}, " && ")
}

// issueFiles son los ficheros del commit de issue_1_un_issue de las pruebas del cierre.
var issueFiles = map[string]string{testFolder + "/plan.md": "plan\n", "README.md": "del issue\n"}

// closeAgents son los agentes de la respuesta a la ronda cerrar: respuestas-cerrar responde Cerrar.
func closeAgents(t *testing.T) fakes.AgentFunc {
	return byKind(t, map[agent.Kind]fakes.AgentFunc{agent.AnswersClose: agentDoing(t, fakes.ClaudeOutput(closeAnswer), nil)})
}

// passingNet es una red de seguridad que pasa.
func passingNet(t *testing.T, e *startEnv) {
	t.Helper()
	netDoing(t, e, "todas las pruebas pasan\n", 0)
}

// closeEnv prepara la respuesta Cerrar a la ronda cerrar del issue 1, en Respondido: prepare (si no
// es nil) deja antes origin y los comentarios como los pide la prueba; después issue_1_un_issue sale
// de la rama de desarrollo con un commit con issueFiles y la ronda lleva su SHA, que devuelve. La
// factoría arranca con --run-once y apunta en las escrituras de GitHub los push y los borrados de
// ramas. net pone la red.
func closeEnv(t *testing.T, prepare func(e *startEnv, n int), net func(t *testing.T, e *startEnv)) (e *startEnv, f *factory, n int, sha string) {
	t.Helper()
	e = newStartEnv(t)
	n = e.issueIn(colAnswered)
	if prepare != nil {
		prepare(e, n)
	}
	sha = e.pushOn(t, e.cfg.DevBranch, issueBranch(n), "plan", issueFiles)
	e.gh.AddComment(n, "fabrica", roundBody(comment.RoundClose, n, sha))
	f = e.started(t, Options{RunOnce: true})
	e.run.hook(func(r proc.Runner) proc.Runner { return pushesInWrites{Runner: r, gh: e.gh, origin: e.origin} })
	e.agents.Agent = closeAgents(t)
	net(t, e)
	return e, f, n, sha
}

// netRuns cuenta las veces que ha corrido la verificación de netDoing.
func netRuns(t *testing.T, e *startEnv) int {
	t.Helper()
	data, err := os.ReadFile(e.netLog())
	if errors.Is(err, fs.ErrNotExist) {
		return 0
	}
	if err != nil {
		t.Fatal(err)
	}
	return strings.Count(string(data), "\n")
}

// devSubjects son los asuntos de los commits de la rama de desarrollo en origin, del más nuevo al más
// viejo.
func devSubjects(t *testing.T, e *startEnv) []string {
	t.Helper()
	return strings.Split(setupGit(t, e.origin, "log", "--format=%s", e.cfg.DevBranch), "\n")
}

// requireCloneClean falla si el clon del Engine no está en la rama de desarrollo, sin cambios ni
// commits sin subir en ella (un squash sin subir), o si le queda otro worktree que los de los issues
// (el temporal de close) o una rama local que no sea de uno de ellos.
func requireCloneClean(t *testing.T, e *startEnv) {
	t.Helper()
	if head := setupGit(t, e.clone, "branch", "--show-current"); head != e.cfg.DevBranch {
		t.Errorf("el clon está en %q; se esperaba %s", head, e.cfg.DevBranch)
	}
	if changes := setupGit(t, e.clone, "status", "--porcelain", "--untracked-files=no"); changes != "" {
		t.Errorf("el clon tiene cambios sin commitear: %q", changes)
	}
	if unpushed := setupGit(t, e.clone, "log", "--format=%s", "origin/"+e.cfg.DevBranch+".."+e.cfg.DevBranch); unpushed != "" {
		t.Errorf("%s del clon tiene commits sin subir: %q", e.cfg.DevBranch, unpushed)
	}
	used := []string{e.cfg.DevBranch}
	for line := range strings.Lines(setupGit(t, e.clone, "worktree", "list", "--porcelain")) {
		line = strings.TrimSpace(line)
		if dir, ok := strings.CutPrefix(line, "worktree "); ok && dir != e.clone && !strings.HasPrefix(dir, e.clone+"-wt-") {
			t.Errorf("al clon le queda el worktree %s", dir)
		}
		if branch, ok := strings.CutPrefix(line, "branch refs/heads/"); ok {
			used = append(used, branch)
		}
	}
	for branch := range strings.SplitSeq(setupGit(t, e.clone, "branch", "--format=%(refname:short)"), "\n") {
		if !slices.Contains(used, branch) {
			t.Errorf("al clon le queda la rama %s, sin worktree", branch)
		}
	}
}

// requireNoWorktree falla si queda el worktree del issue n o su rama local.
func requireNoWorktree(t *testing.T, e *startEnv, n int) {
	t.Helper()
	if _, err := os.Stat(e.worktree(n)); !errors.Is(err, fs.ErrNotExist) {
		t.Errorf("queda el worktree del issue: %v", err)
	}
	if branches := setupGit(t, e.clone, "branch", "--list", issueBranch(n)); branches != "" {
		t.Errorf("queda la rama local del issue: %q", branches)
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

// requireClosedAs falla si el issue n no está cerrado con reason y en Hecho, sin su worktree ni su
// rama local, y si se cerró antes de la última de las escrituras de la vuelta, la de quitar la
// etiqueta.
func requireClosedAs(t *testing.T, e *startEnv, n int, reason github.CloseReason) {
	t.Helper()
	if open, col := e.gh.Issues[n-1].Open, e.gh.CardOf(n).Column; open || col != colDone {
		t.Errorf("issue abierto %v en %s; se esperaba cerrado en Hecho", open, col)
	}
	w := e.gh.Writes
	if len(w) < 2 || w[len(w)-2] != fmt.Sprintf("close #%d %s", n, reason) {
		t.Errorf("escrituras = %q; se esperaba cerrar el issue como %s lo último", w, reason)
	}
	requireNoWorktree(t, e, n)
}

func TestCloseIssue(t *testing.T) {
	e, f, n, _ := closeEnv(t, nil, passingNet)
	runOnce(t, e, f, nil)

	want := answerWrites("push develop", "delete issue_1_un_issue", "comment #1: ### Cerrado", "column #1 Hecho", "close #1 completed")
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
		"- **Rama**: `issue_1_un_issue` borrada.",
		"| " + string(agent.AnswersClose) + " |",
		"| " + telemetry.SessionSafetyNet + " |",
	}, nil)
	if _, err := fakes.RunGit(t.Context(), e.origin, "rev-parse", "--verify", "refs/heads/issue_1_un_issue"); err == nil {
		t.Error("issue_1_un_issue sigue en origin")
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

// race hace que otra persona suba a la rama del issue o a la de desarrollo justo antes de un push
// del Engine a ellas, mientras le queden issue y dev. Sus commits en la rama de desarrollo son
// «de otro 1», «de otro 2»... La función que devuelve da los push que le quedan por adelantar y los
// commits que ha subido a la rama de desarrollo, del más nuevo al más viejo.
func race(t *testing.T, e *startEnv, issue, dev int) func() (issueLeft, devLeft int, others []string) {
	t.Helper()
	state := t.TempDir()
	for name, n := range map[string]int{"issue": issue, "dev": dev, "others": 0} {
		content := strconv.Itoa(n) + "\n"
		if err := os.WriteFile(filepath.Join(state, name), []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	e.onPush(t, `[ -z "$borrado" ] || exit 0
case $ref in
refs/heads/issue_1_un_issue) who=issue ;;
refs/heads/develop) who=dev ;;
*) exit 0 ;;
esac
state=`+shQuote(state)+`
left=$(cat "$state/$who")
[ "$left" -gt 0 ] || exit 0
echo $((left - 1)) >"$state/$who"
if [ $who = issue ]; then
	`+e.otherPush("issue_1_un_issue", "de la persona", "persona.md", "suyo")+`
else
	n=$(($(cat "$state/others") + 1))
	echo $n >"$state/others"
	cd `+shQuote(e.work)+` && git fetch -q origin && git checkout -q --detach origin/develop &&
		echo otro >"de otro $n.md" && git add -A &&
		git -c user.name=Otra -c user.email=otra@example.com commit -q -m "de otro $n" &&
		git push -q origin HEAD:refs/heads/develop
fi`)
	read := func(name string) int {
		n, err := strconv.Atoi(strings.TrimSpace(string(mustRead(t, filepath.Join(state, name)))))
		if err != nil {
			t.Fatal(err)
		}
		return n
	}
	return func() (int, int, []string) {
		var others []string
		for i := read("others"); i > 0; i-- {
			others = append(others, fmt.Sprintf("de otro %d", i))
		}
		return read("issue"), read("dev"), others
	}
}

func TestCloseIssueRetriesRejectedPushes(t *testing.T) {
	for _, tc := range []struct {
		name       string
		issue, dev int // los push a issue_1_un_issue y a la rama de desarrollo a los que se adelanta otro
		closed     bool
	}{
		{"issue_1_un_issue rechazado una vez", 1, 0, true},
		{"develop rechazado dos veces", 0, 2, true},
		{"develop rechazado tres veces", 0, 3, false},
		{"issue_1_un_issue una vez y develop dos", 1, 2, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n, _ := closeEnv(t, nil, passingNet)
			// Con la rama de desarrollo por delante, el primer intento ya sube un merge a issue_1_un_issue.
			e.pushOn(t, "develop", "develop", "en desarrollo", map[string]string{"desarrollo.md": "nuevo\n"})
			raced := race(t, e, tc.issue, tc.dev)
			runOnce(t, e, f, nil)

			issueLeft, devLeft, others := raced()
			others = append(others, "en desarrollo")
			if issueLeft != 0 || devLeft != 0 {
				t.Fatalf("quedan %d push a issue_1_un_issue y %d a develop sin adelantar", issueLeft, devLeft)
			}
			requireCloneClean(t, e)
			if tc.closed {
				requireClosedAfterRaces(t, e, n, others, tc.issue > 0)
				if netRuns(t, e) != tc.dev+1 {
					t.Errorf("%d redes de seguridad; se esperaba una por squash, %d", netRuns(t, e), tc.dev+1)
				}
				return
			}
			requireTurnEnd(t, e, n, telemetry.ResultFailed, "push rechazado 3 veces")
			requireNotClosed(t, e, n, others)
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
// issue_1_un_issue.
func requireClosedAfterRaces(t *testing.T, e *startEnv, n int, others []string, fromIssue bool) {
	t.Helper()
	if got, want := devSubjects(t, e), slices.Concat([]string{"feat(#1): un issue"}, others, []string{"inicio"}); !slices.Equal(got, want) {
		t.Errorf("commits de develop = %q; se esperaba un solo squash encima de los de otros, %q", got, want)
	}
	if fromIssue {
		if got := setupGit(t, e.origin, "show", "develop:persona.md"); got != "suyo" {
			t.Errorf("persona.md en develop = %q; el squash no trae lo que la persona subió a issue_1_un_issue", got)
		}
	}
	requireClosedAs(t, e, n, github.CloseCompleted)
}

// Un push que GitHub rehúsa por un hook o una protección de rama no se reintenta: no se sube nada y
// es un fallo con su mensaje.
func TestCloseIssueWithAPushRefused(t *testing.T) {
	for _, tc := range []struct {
		name string
		// others son los commits de otros en la rama de desarrollo. Con ellos va por delante, y el
		// primer push es el del merge a issue_1_un_issue.
		others []string
		nets   int
	}{
		{"develop", nil, 1},
		{"issue_1_un_issue al traer la rama de desarrollo", []string{"en desarrollo"}, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n, sha := closeEnv(t, nil, passingNet)
			for _, msg := range tc.others {
				e.pushOn(t, "develop", "develop", msg, map[string]string{"desarrollo.md": "nuevo\n"})
			}
			e.refusePushes(t, "rama protegida por la prueba")
			pushes := filepath.Join(t.TempDir(), "pushes")
			e.onPush(t, `echo "$ref" >>`+shQuote(pushes))
			runOnce(t, e, f, nil)

			requireTurnEnd(t, e, n, telemetry.ResultFailed, "push rechazado por GitHub: ")
			requireText(t, "el motivo del fallo", lastLine(t, e, n).Reason, []string{"rama protegida por la prueba"}, nil)
			requireNotClosed(t, e, n, tc.others)
			requireRemote(t, f, n, sha)
			requireCloneClean(t, e)
			if netRuns(t, e) != tc.nets {
				t.Errorf("%d redes de seguridad; se esperaban %d", netRuns(t, e), tc.nets)
			}
			if got := strings.Count(string(mustRead(t, pushes)), "\n"); got != 1 {
				t.Errorf("%d pushes; un push rehusado no se reintenta", got)
			}
		})
	}
}

// lastLine es la última línea de la telemetría del issue n.
func lastLine(t *testing.T, e *startEnv, n int) telemetry.Line {
	t.Helper()
	lines, err := e.telemetryOf(n).Lines()
	if err != nil {
		t.Fatal(err)
	}
	return lines[len(lines)-1]
}

// Alguien sube a la rama de desarrollo entre update y close: close la encuentra fuera de la rama del
// issue, así que es otro intento, que fusiona también ese commit.
func TestCloseIssueWhenTheDevBranchMovesDuringTheMerge(t *testing.T) {
	for _, ahead := range []bool{false, true} {
		t.Run(map[bool]string{false: "con develop sin cambios", true: "con un merge ya subido"}[ahead], func(t *testing.T) {
			e, f, n, _ := closeEnv(t, nil, passingNet)
			others := []string{"durante la fusión"}
			if ahead {
				e.pushOn(t, "develop", "develop", "en desarrollo", map[string]string{"desarrollo.md": "nuevo\n"})
				others = append(others, "en desarrollo")
			}
			closes := 0
			beforeGitManager(e, func(c proc.Cmd) {
				if !gitManagerDoes(c, "close") {
					return
				}
				if closes++; closes == 1 {
					e.pushOn(t, "develop", "develop", "durante la fusión", map[string]string{"durante.md": "otro\n"})
				}
			})
			runOnce(t, e, f, nil)

			if closes != 2 {
				t.Errorf("%d close; se esperaban dos, el que encuentra develop movida y el que cierra", closes)
			}
			requireClosedAfterRaces(t, e, n, others, false)
			requireCloneClean(t, e)
			if netRuns(t, e) != 1 {
				t.Errorf("%d redes de seguridad; el primer intento no llega al squash", netRuns(t, e))
			}
		})
	}
}

func TestCloseIssueWithNothingToMerge(t *testing.T) {
	e := newStartEnv(t)
	n := e.issueIn(colAnswered)
	sha := setupGit(t, e.origin, "rev-parse", e.cfg.DevBranch)
	setupGit(t, e.origin, "branch", issueBranch(n), e.cfg.DevBranch)
	e.gh.AddComment(n, "fabrica", roundBody(comment.RoundClose, n, sha))
	f := e.started(t, Options{RunOnce: true})
	e.agents.Agent = closeAgents(t)
	passingNet(t, e)
	runOnce(t, e, f, nil)

	requireTurnEnd(t, e, n, telemetry.ResultFailed, "nada que fusionar")
	requireNotClosed(t, e, n, nil)
	requireCloneClean(t, e)
	if netRuns(t, e) != 0 {
		t.Errorf("%d redes de seguridad; sin squash no hay red", netRuns(t, e))
	}
}

// answerTurn es la vuelta de respuesta del issue n, ya empezada y con su worktree, como lo deja el
// agente de la respuesta, para llamar directamente a lo que la vuelta haría después de la sesión.
func answerTurn(t *testing.T, e *startEnv, f *factory, n int) *turnCtx {
	t.Helper()
	if err := os.MkdirAll(filepath.Join(e.cfg.Dir, "issues", strconv.Itoa(n)), 0o700); err != nil {
		t.Fatal(err)
	}
	tc := &turnCtx{
		issue:  e.gh.Issues[n-1].Issue,
		number: 1,
		kind:   telemetry.KindAnswer,
		folder: testFolder,
		log:    f.log,
		tel:    e.telemetryOf(n),
	}
	if err := tc.tel.Append(telemetry.Started(n, 1, telemetry.KindAnswer, time.Now())); err != nil {
		t.Fatal(err)
	}
	if _, err := f.ws.Start(t.Context(), n, tc.issue.Title); err != nil {
		t.Fatal(err)
	}
	return tc
}

func TestCloseAReopenedIssueWithNothingNew(t *testing.T) {
	for _, direct := range []bool{false, true} {
		t.Run(map[bool]string{false: "vuelta", true: "closeIssue"}[direct], func(t *testing.T) {
			e := newStartEnv(t)
			n := e.issueIn(colAnswered)
			e.gh.AddComment(n, "fabrica", factoryComment("### Cerrado"))
			e.pushOn(t, "develop", "develop", "feat(#1): un issue", map[string]string{"viejo.md": "viejo\n"})
			sha := setupGit(t, e.origin, "rev-parse", e.cfg.DevBranch)
			setupGit(t, e.origin, "branch", issueBranch(n), e.cfg.DevBranch)
			e.gh.AddComment(n, "fabrica", roundBody(comment.RoundClose, n, sha))
			f := e.started(t, Options{RunOnce: true})
			e.agents.Agent = closeAgents(t)
			passingNet(t, e)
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

func TestCloseIssueAfterTheMergeWasPushed(t *testing.T) {
	e, f, n, sha := closeEnv(t, nil, passingNet)
	setupGit(t, e.work, "fetch", "-q", "origin")
	setupGit(t, e.work, "switch", "-q", "--detach", "origin/develop")
	setupGit(t, e.work, "merge", "-q", "--squash", "origin/issue_1_un_issue")
	setupGit(t, e.work, "commit", "-q", "-m", "feat(#1): un issue")
	setupGit(t, e.work, "push", "-q", "origin", "HEAD:refs/heads/develop")
	squash := setupGit(t, e.work, "rev-parse", "HEAD")
	if err := f.ws.Fetch(t.Context()); err != nil {
		t.Fatal(err)
	}
	tc := answerTurn(t, e, f, n)
	if err := f.closeIssue(t.Context(), tc, sha); err != nil {
		t.Fatalf("closeIssue = %v", err)
	}
	// La fusión no está dentro de issue_1_un_issue, así que antes del squash se trae con un merge.
	want := []string{"push issue_1_un_issue", "delete issue_1_un_issue", "comment #1: ### Cerrado", "column #1 Hecho", "close #1 completed"}
	if !slices.Equal(e.gh.Writes, want) {
		t.Errorf("escrituras = %q\nse esperaban %q", e.gh.Writes, want)
	}
	requireText(t, "«Cerrado»", commentWith(t, e, n, "### Cerrado"), []string{"- **Fusionado en `develop`**: " + squash[:7] + " feat(#1): un issue"}, nil)
	if netRuns(t, e) != 0 {
		t.Errorf("%d redes de seguridad; sin squash no hay red", netRuns(t, e))
	}
	requireNoWorktree(t, e, n)
	requireCloneClean(t, e)
}

// El cierre se corta tras subir la fusión, al publicar «Cerrado»: la vuelta siguiente solo termina
// el final del cierre (finishClose), sin agente ni otro squash.
func TestCloseCutAfterThePush(t *testing.T) {
	e, f, n, _ := closeEnv(t, nil, passingNet)
	e.gh.Errs["Comment"] = []fakes.Injected{{Err: &github.PermanentError{Status: http.StatusUnprocessableEntity, Msg: "Validation Failed"}}}
	runOnce(t, e, f, nil)
	requireSpent(t, e)
	requireTurnEnd(t, e, n, telemetry.ResultFailed, "GitHub 422")
	squash := setupGit(t, e.origin, "rev-parse", "develop")

	e.gh.Writes, e.agents.Calls = nil, nil
	runOnce(t, e, f, nil)
	want := []string{"label #1 +" + issues.WorkingLabel, "comment #1: ### Cerrado", "column #1 Hecho", "close #1 completed", "label #1 -" + issues.WorkingLabel}
	if !slices.Equal(e.gh.Writes, want) {
		t.Errorf("escrituras = %q\nse esperaban %q", e.gh.Writes, want)
	}
	if runs := countCalls(e.agents.Calls, "Run"); runs != 0 {
		t.Errorf("%d Run; la vuelta que termina el cierre no lanza nada", runs)
	}
	if got := devSubjects(t, e); !slices.Equal(got, []string{"feat(#1): un issue", "inicio"}) {
		t.Errorf("commits de develop = %q; se esperaba solo el primer squash", got)
	}
	requireText(t, "«Cerrado»", commentWith(t, e, n, "### Cerrado"), []string{"- **Fusionado en `develop`**: " + squash[:7] + " feat(#1): un issue", "`issue_1_un_issue` borrada"}, nil)
	requireClosedAs(t, e, n, github.CloseCompleted)
	requireCloneClean(t, e)
}

// Si GitHub rehúsa borrar la rama del issue, por una protección de rama, el cierre no falla: se
// conserva, «Cerrado» lo dice y el aviso de git-manager queda en verificar.log.
func TestCloseWithARefusedBranchDelete(t *testing.T) {
	e, f, n, sha := closeEnv(t, nil, passingNet)
	e.refuseDeletes(t)
	runOnce(t, e, f, nil)

	requireTurnEnd(t, e, n, telemetry.ResultOK, "")
	requireRemote(t, f, n, sha)
	want := answerWrites("push develop", "comment #1: ### Cerrado", "column #1 Hecho", "close #1 completed")
	if !slices.Equal(e.gh.Writes, want) {
		t.Errorf("escrituras = %q\nse esperaban %q", e.gh.Writes, want)
	}
	requireText(t, "«Cerrado»", commentWith(t, e, n, "### Cerrado"), []string{"- **Rama**: `issue_1_un_issue` se conserva en GitHub", "(en " + sha[:7] + ")"}, nil)
	requireText(t, "verificar.log", string(mustRead(t, filepath.Join(e.cfg.Dir, "issues", "1", "verificar.log"))),
		[]string{"issue_1_un_issue is not deleted in origin", "no se borra"}, nil)
	requireClosedAs(t, e, n, github.CloseCompleted)
}

// El cierre se corta en cada punto de su final: la vuelta siguiente, o la limpieza si ya está en
// Hecho, lo termina sin duplicar «Cerrado» y cierra el issue lo último.
func TestCloseCutInTheFinish(t *testing.T) {
	permanent := []fakes.Injected{{Err: &github.PermanentError{Status: http.StatusUnprocessableEntity, Msg: "Validation Failed"}}}
	for _, tc := range []struct {
		name string
		// method es la llamada a GitHub que falla.
		method string
		// next son las escrituras de la vuelta siguiente; sin etiqueta, lo cierra la limpieza.
		next []string
	}{
		{
			name:   "tras «Cerrado»",
			method: "Move",
			next:   []string{"label #1 +" + issues.WorkingLabel, "column #1 Hecho", "close #1 completed", "label #1 -" + issues.WorkingLabel},
		},
		{name: "tras Hecho", method: "Close", next: []string{"close #1 completed"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n, _ := closeEnv(t, nil, passingNet)
			e.gh.Errs[tc.method] = slices.Clone(permanent)
			runOnce(t, e, f, nil)
			requireSpent(t, e)
			requireTurnEnd(t, e, n, telemetry.ResultFailed, "GitHub 422")

			e.gh.Writes = nil
			runOnce(t, e, f, nil)
			if !slices.Equal(e.gh.Writes, tc.next) {
				t.Errorf("escrituras de la vuelta siguiente = %q\nse esperaban %q", e.gh.Writes, tc.next)
			}
			requireCutFinished(t, e, n)
		})
	}
}

// Un cierre cortado tras «Cerrado» con alguien que sube después a issue_1_un_issue: la vuelta
// siguiente termina el cierre sin tocar esa rama.
func TestCloseCutAfterTheClosedCommentWithAChangedBranch(t *testing.T) {
	e, f, n, _ := closeEnv(t, nil, passingNet)
	e.gh.Errs["Move"] = []fakes.Injected{{Err: &github.PermanentError{Status: http.StatusUnprocessableEntity, Msg: "Validation Failed"}}}
	runOnce(t, e, f, nil)
	requireTurnEnd(t, e, n, telemetry.ResultFailed, "GitHub 422")
	changed := e.pushOn(t, "develop", "issue_1_un_issue", "de la persona", map[string]string{"persona.md": "suyo\n"})

	e.gh.Writes = nil
	runOnce(t, e, f, nil)
	want := []string{"label #1 +" + issues.WorkingLabel, "column #1 Hecho", "close #1 completed", "label #1 -" + issues.WorkingLabel}
	if !slices.Equal(e.gh.Writes, want) {
		t.Errorf("escrituras de la vuelta siguiente = %q\nse esperaban %q", e.gh.Writes, want)
	}
	if got := setupGit(t, e.origin, "rev-parse", "issue_1_un_issue"); got != changed {
		t.Errorf("issue_1_un_issue en origin = %s; se esperaba que se conservara en %s", got, changed)
	}
	if got := titled(e, n, "### Cerrado"); got != 1 {
		t.Errorf("%d comentarios «Cerrado»; se esperaba uno", got)
	}
	requireClosedAs(t, e, n, github.CloseCompleted)
}

// requireCutFinished falla si el cierre del issue n no está terminado del todo con un solo «Cerrado»:
// el issue cerrado en Hecho, sin issue_1_un_issue ni su worktree.
func requireCutFinished(t *testing.T, e *startEnv, n int) {
	t.Helper()
	if got := titled(e, n, "### Cerrado"); got != 1 {
		t.Errorf("%d comentarios «Cerrado»; se esperaba uno", got)
	}
	if open, col := e.gh.Issues[n-1].Open, e.gh.CardOf(n).Column; open || col != colDone {
		t.Errorf("issue abierto %v en %s; se esperaba cerrado en Hecho", open, col)
	}
	if _, err := fakes.RunGit(t.Context(), e.origin, "rev-parse", "--verify", "refs/heads/issue_1_un_issue"); err == nil {
		t.Error("issue_1_un_issue sigue en origin")
	}
	requireNoWorktree(t, e, n)
}

// Un issue reabierto lleva un «Cerrado» y un feat(#1) de un cierre anterior: no cuentan, y el cierre
// nuevo se hace entero.
func TestCloseAReopenedIssue(t *testing.T) {
	e, f, n, _ := closeEnv(t, func(e *startEnv, n int) {
		old := setupGit(t, e.origin, "rev-parse", "develop")
		e.gh.AddComment(n, "fabrica", roundBody(comment.RoundClose, n, old))
		e.pushOn(t, "develop", "develop", "feat(#1): un issue", map[string]string{"viejo.md": "viejo\n"})
		e.gh.AddComment(n, "fabrica", factoryComment("### Cerrado"))
	}, passingNet)
	runOnce(t, e, f, nil)

	if got, want := devSubjects(t, e), []string{"feat(#1): un issue", "feat(#1): un issue", "inicio"}; !slices.Equal(got, want) {
		t.Errorf("commits de develop = %q; se esperaba el squash nuevo encima del viejo, %q", got, want)
	}
	if got := titled(e, n, "### Cerrado"); got != 2 {
		t.Errorf("%d comentarios «Cerrado»; se esperaba el viejo y el nuevo", got)
	}
	if netRuns(t, e) != 1 {
		t.Errorf("%d redes de seguridad; se esperaba una", netRuns(t, e))
	}
	requireClosedAs(t, e, n, github.CloseCompleted)
}

// Si issue_1_un_issue cambia después de la comprobación, se conserva y «Cerrado» lo dice, cambie
// antes de que git-manager mire la rama en GitHub o justo antes de borrarla.
func TestCloseKeepsAChangedIssueBranch(t *testing.T) {
	for _, tc := range []struct {
		name string
		// on es la condición del hook pre-push con la que la persona sube a la rama.
		on   string
		says string // el aviso de git-manager
	}{
		{"antes de mirar la rama", `[ -z "$borrado" ] && [ "$ref" = refs/heads/develop ]`, "issue_1_un_issue has moved in origin"},
		{"entre mirarla y borrarla", `[ -n "$borrado" ]`, "issue_1_un_issue is not deleted in origin"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n, _ := closeEnv(t, nil, passingNet)
			e.onPush(t, tc.on+" || exit 0\n"+e.otherPush("issue_1_un_issue", "tarde", "tarde.md", "tarde"))
			runOnce(t, e, f, nil)

			late := setupGit(t, e.work, "rev-parse", "HEAD")
			requireRemote(t, f, n, late)
			if written(e, "delete") {
				t.Errorf("escrituras = %q; issue_1_un_issue no se borra", e.gh.Writes)
			}
			kept := "- **Rama**: `issue_1_un_issue` se conserva en GitHub: ha cambiado después de la comprobación (en " + late[:7] + ")."
			requireText(t, "«Cerrado»", commentWith(t, e, n, "### Cerrado"), []string{kept}, nil)
			requireText(t, "verificar.log", string(mustRead(t, filepath.Join(e.cfg.Dir, "issues", "1", "verificar.log"))), []string{tc.says}, nil)
			requireClosedAs(t, e, n, github.CloseCompleted)
		})
	}
}

// Si alguien sube a develop justo después del push de la fusión, la fusión sigue en la historia de
// develop e igual que issue_1_un_issue: cuadra, y el cierre termina sin ronda.
func TestCloseWithTheDevBranchAheadAfterThePush(t *testing.T) {
	e, f, n, _ := closeEnv(t, nil, passingNet)
	// Antes del borrado de la rama, el primer push después del de la fusión.
	e.onPush(t, `[ -n "$borrado" ] || exit 0`+"\n"+e.otherPush("develop", "tarde", "tarde.md", "tarde"))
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

// Si la fusión ya subida no cuadra con la rama del issue, se abre al momento la ronda fallos con lo
// que no cuadra, sin deshacer nada ni cerrar: la vuelta acaba bien y la cuenta de fallos empieza de
// cero.
func TestCloseWithAMergeThatDoesNotMatch(t *testing.T) {
	for _, tc := range []struct {
		name string
		// hook es el hook pre-commit del clon, que corre al hacer el squash.
		hook func(e *startEnv) string
		file string // el fichero en el que se diferencian
	}{
		{
			name: "la fusión con un cambio más",
			hook: func(*startEnv) string { return "echo de-un-hook >hook.md\ngit add hook.md\n" },
			file: "hook.md",
		},
		{
			name: "issue_1_un_issue con un commit durante el cierre",
			hook: func(e *startEnv) string {
				return "cd " + shQuote(e.worktree(1)) + " && echo tarde >tarde.md && git add tarde.md && " +
					"git -c user.name=Otra -c user.email=otra@example.com commit -q --no-verify -m tarde\n"
			},
			file: "tarde.md",
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n, _ := closeEnv(t, func(e *startEnv, n int) { pastFailures(t, e, n) }, passingNet)
			e.cloneHook(t, "pre-commit", tc.hook(e))
			runOnce(t, e, f, nil)

			want := answerWrites("push develop", "comment #1: ### Fallos: falta tu ayuda", "column #1 Humano", "status #1 In review")
			if !slices.Equal(e.gh.Writes, want) {
				t.Errorf("escrituras = %q\nse esperaban %q", e.gh.Writes, want)
			}
			squash := setupGit(t, e.origin, "rev-parse", "refs/heads/develop")
			if subject := setupGit(t, e.origin, "log", "-1", "--format=%s", squash); subject != "feat(#1): un issue" {
				t.Errorf("develop en %q; el squash no se deshace", subject)
			}
			round := lastComment(e, n)
			issue := setupGit(t, e.origin, "rev-parse", "issue_1_un_issue")
			if m, _, valid := comment.ParseMarker(round); !valid || m != (comment.Marker{Kind: comment.RoundFailures, Issue: n, SHA: issue}) {
				t.Errorf("marca de la ronda = %+v (válida: %v); se esperaba la de fallos con %s", m, valid, issue)
			}
			requireText(t, "la ronda fallos", round, []string{
				"he subido la fusión de este issue a `develop` (" + squash[:7] + " feat(#1): un issue)",
				"la fusión e `issue_1_un_issue` se diferencian en `" + tc.file + "`",
			}, []string{"| Vuelta |"})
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

// La red del cierre falla: no se sube nada, se publica la Verificación y el issue va a Pendiente. La
// ronda queda aplicada: si la persona vuelve a mover la tarjeta a Respondido, no se recoge.
func TestCloseWhenTheSafetyNetFails(t *testing.T) {
	e, f, n, sha := closeEnv(t, nil, func(t *testing.T, e *startEnv) { netDoing(t, e, "falla una prueba\n", 1) })
	runOnce(t, e, f, nil)

	want := answerWrites("comment #1: ### Verificación", "column #1 Pendiente", "status #1 Todo")
	if !slices.Equal(e.gh.Writes, want) {
		t.Errorf("escrituras = %q\nse esperaban %q", e.gh.Writes, want)
	}
	requireText(t, "la verificación", commentWith(t, e, n, "### Verificación"), []string{"- **Rama**: `develop` con el squash", "- **Resultado**: falla", "falla una prueba"}, nil)
	requireCloneClean(t, e)
	requireRemote(t, f, n, sha)
	if got := devSubjects(t, e); !slices.Equal(got, []string{"inicio"}) {
		t.Errorf("commits de develop = %q; no se esperaba ninguno nuevo", got)
	}
	requireNetLine(t, e, n, colAnswered, telemetry.ResultBad, 1)
	requireTurnEnd(t, e, n, telemetry.ResultOK, "")

	e.gh.PutCard(n, colAnswered)
	e.gh.Writes, e.agents.Calls = nil, nil
	runOnce(t, e, f, nil)
	requireNotCollected(t, e, n, "la última ronda ya se aplicó")
	if got := devSubjects(t, e); !slices.Equal(got, []string{"inicio"}) {
		t.Errorf("commits de develop = %q; no se esperaba ninguno nuevo", got)
	}
}

// Un merge de la rama de desarrollo que falla sin conflictos al cerrar (aquí, un hook del clon) es un
// fallo de la vuelta: no sube nada y no deja el merge a medias.
func TestCloseWhenTheMergeFails(t *testing.T) {
	e, f, n, sha := closeEnv(t, nil, passingNet)
	dev := e.pushOn(t, e.cfg.DevBranch, e.cfg.DevBranch, "de otro issue", map[string]string{"otro.md": "otro\n"})
	writeHook(t, filepath.Join(e.clone, ".git", "hooks", "pre-merge-commit"), "exit 1\n")
	runOnce(t, e, f, nil)

	requireTurnEnd(t, e, n, telemetry.ResultFailed, "git-manager update 1: ")
	requireNoMerge(t, e, n)
	requireRemote(t, f, n, sha)
	if got := setupGit(t, e.origin, "rev-parse", e.cfg.DevBranch); got != dev {
		t.Errorf("develop = %s; se esperaba sin tocar, %s", got, dev)
	}
	requireOpenIn(t, e, n, colAnswered)
}

// Una red del cierre que no llega a decir nada del proyecto, sin result.json o con la VM rota, es
// infraestructura: no es una ronda ni una Verificación, y con --run-once no se espera.
func TestCloseWhenTheSafetyNetDoesNotRun(t *testing.T) {
	e, f, n, sha := closeEnv(t, nil, passingNet)
	// Sin result.json.
	e.agents.Errs["VerifyCommand"] = []error{errors.New("no queda sitio")}
	err := f.Run(t.Context())
	if !errors.Is(err, infra.ErrWouldWait) || !errors.Is(err, sandboxes.ErrUnavailable) {
		t.Errorf("Run = %v; se esperaba infra.ErrWouldWait por agent-sandbox", err)
	}
	requireSpent(t, e)
	requireTurnEnd(t, e, n, telemetry.ResultCut, "")
	if written(e, "comment") || written(e, "column") || written(e, "push") {
		t.Errorf("escrituras = %q; no se esperaba nada", e.gh.Writes)
	}
	requireRemote(t, f, n, sha)
	requireCloneClean(t, e)
}

// Si la rama de desarrollo choca con issue_1_un_issue al cerrar, se abre la ronda conflictos «al
// cerrar» con los ficheros en conflicto, sin squash ni red.
func TestCloseWithAConflict(t *testing.T) {
	e, f, n, sha := closeEnv(t, nil, passingNet)
	dev := e.pushOn(t, "develop", "develop", "en desarrollo", map[string]string{"README.md": "de desarrollo\n"})
	runOnce(t, e, f, nil)

	want := answerWrites("comment #1: ### Conflicto: falta tu ayuda", "column #1 Humano", "status #1 In review")
	if !slices.Equal(e.gh.Writes, want) {
		t.Errorf("escrituras = %q\nse esperaban %q", e.gh.Writes, want)
	}
	round := lastComment(e, n)
	if m, _, valid := comment.ParseMarker(round); !valid || m != (comment.Marker{Kind: comment.RoundConflicts, Issue: n, SHA: sha, DevSHA: dev}) {
		t.Errorf("marca de la ronda = %+v (válida: %v); se esperaba la de conflictos con %s y %s", m, valid, sha, dev)
	}
	requireText(t, "la ronda conflictos", round, []string{"`README.md`"}, []string{"notas.md"})
	if netRuns(t, e) != 0 {
		t.Errorf("%d redes de seguridad; con conflicto no hay squash", netRuns(t, e))
	}
	// El merge a medias se cancela: el worktree queda como la rama.
	requireWorktreeAt(t, e, n, sha)
	requireCloneClean(t, e)
	requireTurnEnd(t, e, n, telemetry.ResultOK, "")
}

// discardEnv prepara la respuesta Cerrar a una ronda dudas del issue 1: el descarte. Devuelve el
// commit de issue_1_un_issue.
func discardEnv(t *testing.T) (e *startEnv, f *factory, n int, sha string) {
	t.Helper()
	e, f, n, sha = answerEnv(t, Options{RunOnce: true}, comment.RoundDoubts)
	e.agents.Agent = answering(t, agent.AnswersDoubts, fakes.ClaudeOutput(closeAnswer), nil)
	return e, f, n, sha
}

func TestDiscard(t *testing.T) {
	e, f, n, sha := discardEnv(t)
	runOnce(t, e, f, nil)

	want := answerWrites("comment #1: ### Cerrado sin fusionar", "column #1 Hecho", "close #1 not_planned")
	if !slices.Equal(e.gh.Writes, want) {
		t.Errorf("escrituras = %q\nse esperaban %q", e.gh.Writes, want)
	}
	url := e.gh.Issues[n-1].Comments[0].URL
	requireText(t, "«Cerrado sin fusionar»", lastComment(e, n), []string{
		"- **Motivo**: lo has pedido en " + url + ".",
		"- **Rama**: `issue_1_un_issue` se conserva en GitHub, en " + sha[:7] + ".",
		"| " + string(agent.AnswersDoubts) + " |",
	}, nil)
	requireRemote(t, f, n, sha)
	requireClosedAs(t, e, n, github.CloseNotPlanned)
	requireCloneClean(t, e)
}

// El descarte se corta tras «Cerrado sin fusionar»: la vuelta siguiente lo termina sin duplicarlo.
func TestDiscardCut(t *testing.T) {
	e, f, n, sha := discardEnv(t)
	e.gh.Errs["Move"] = []fakes.Injected{{Err: &github.PermanentError{Status: http.StatusUnprocessableEntity, Msg: "Validation Failed"}}}
	runOnce(t, e, f, nil)
	requireSpent(t, e)
	requireTurnEnd(t, e, n, telemetry.ResultFailed, "GitHub 422")
	requireNoWorktree(t, e, n)

	e.gh.Writes = nil
	runOnce(t, e, f, nil)
	want := []string{"label #1 +" + issues.WorkingLabel, "column #1 Hecho", "close #1 not_planned", "label #1 -" + issues.WorkingLabel}
	if !slices.Equal(e.gh.Writes, want) {
		t.Errorf("escrituras de la vuelta siguiente = %q\nse esperaban %q", e.gh.Writes, want)
	}
	if got := titled(e, n, "### Cerrado sin fusionar"); got != 1 {
		t.Errorf("%d comentarios «Cerrado sin fusionar»; se esperaba uno", got)
	}
	requireRemote(t, f, n, sha)
	requireClosedAs(t, e, n, github.CloseNotPlanned)
}
