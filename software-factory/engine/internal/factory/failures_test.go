package factory

import (
	"context"
	"encoding/json"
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

// writeTurn escribe en la telemetría del issue n una vuelta normal de antes que ha acabado con result
// (un fallo, con el motivo «rc 1»). Con result "" escribe solo su iniciada: la de una vuelta que el
// Engine dejó a medias al caerse.
func writeTurn(t *testing.T, e *startEnv, n int, result string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Join(e.cfg.Dir, "issues", strconv.Itoa(n)), 0o700); err != nil {
		t.Fatal(err)
	}
	tel := e.telemetryOf(n)
	lines, err := tel.Lines()
	if err != nil {
		t.Fatal(err)
	}
	turn, now := telemetry.NextTurn(lines), time.Now()
	add := []telemetry.Line{telemetry.Started(n, turn, telemetry.KindNormal, now)}
	switch result {
	case "":
	case telemetry.ResultFailed:
		add = append(add, telemetry.Ended(n, turn, telemetry.KindNormal, result, "rc 1", now))
	default:
		add = append(add, telemetry.Ended(n, turn, telemetry.KindNormal, result, "", now))
	}
	for _, l := range add {
		if err := tel.Append(l); err != nil {
			t.Fatal(err)
		}
	}
}

// priorFailures deja el issue n a un fallo de la ronda fallos: escribe en su telemetría fallos_max - 1
// vueltas de antes que han fallado.
func priorFailures(t *testing.T, e *startEnv, n int) {
	t.Helper()
	for range e.cfg.MaxFailures - 1 {
		writeTurn(t, e, n, telemetry.ResultFailed)
	}
}

// consecutiveFailures es la cuenta de fallos seguidos del issue n, con su telemetría.
func consecutiveFailures(t *testing.T, e *startEnv, n int) int {
	t.Helper()
	lines, err := e.telemetryOf(n).Lines()
	if err != nil {
		t.Fatal(err)
	}
	return len(telemetry.ConsecutiveFailures(lines))
}

// tick marca, como la persona en la web, la casilla box en el último comentario del issue n que la
// tiene sin marcar.
func tick(t *testing.T, e *startEnv, n int, box string) {
	t.Helper()
	comments := e.gh.Issues[n-1].Comments
	for i := len(comments) - 1; i >= 0; i-- {
		if body := comments[i].Body; strings.Contains(body, "- [ ] "+box) {
			comments[i].Body = strings.Replace(body, "- [ ] "+box, "- [x] "+box, 1)
			return
		}
	}
	t.Fatalf("ningún comentario del issue %d tiene la casilla %q sin marcar", n, box)
}

// roundURL es la URL del comentario del issue n que abre su última ronda.
func roundURL(e *startEnv, n int) string {
	return issues.LastRound(e.gh.Issues[n-1].Comments, "fabrica").Comment.URL
}

// requireFailuresRound falla si el último comentario del issue n no es la ronda fallos con la marca
// de sha y una fila por cada motivo de reasons, en ese orden, o si el issue no está en Humano o le
// queda el sandbox. Devuelve el comentario.
func requireFailuresRound(t *testing.T, e *startEnv, n int, sha string, reasons ...string) string {
	t.Helper()
	round := lastComment(e, n)
	if m, _, valid := comment.ParseMarker(round); !valid || m != (comment.Marker{Kind: comment.RoundFailures, Issue: n, SHA: sha}) {
		t.Fatalf("último comentario, con la marca %+v (válida: %v); se esperaba la ronda fallos con %s:\n%s", m, valid, sha, round)
	}
	var rows []string
	for l := range strings.SplitSeq(round, "\n") {
		// Las filas de la tabla, que empiezan por el número de la vuelta.
		cells := strings.Split(l, "|")
		if _, err := strconv.Atoi(strings.TrimSpace(cells[min(1, len(cells)-1)])); err == nil && len(cells) == 6 {
			rows = append(rows, strings.TrimSpace(cells[4]))
		}
	}
	if !slices.Equal(rows, reasons) {
		t.Errorf("filas de la ronda con los motivos %q; se esperaban %q:\n%s", rows, reasons, round)
	}
	if col := e.gh.CardOf(n).Column; col != colHuman {
		t.Errorf("tarjeta en %s; se esperaba en Humano", col)
	}
	if len(e.sbx.Boxes) != 0 {
		t.Errorf("quedan sandboxes: %v", e.sbx.Boxes)
	}
	return round
}

// requireNoFailuresRound falla si el issue n tiene algún comentario de fallos.
func requireNoFailuresRound(t *testing.T, e *startEnv, n int) {
	t.Helper()
	if count := titled(e, n, "### Fallos: falta tu ayuda"); count != 0 {
		t.Errorf("%d rondas fallos; no se esperaba ninguna", count)
	}
}

// boxAnswer lee las casillas de las rondas tal como las componen sus plantillas, y no las que van en
// lo último de la salida, que es texto del agente dentro de un bloque.
func TestBoxAnswer(t *testing.T) {
	x, err := comment.New()
	if err != nil {
		t.Fatal(err)
	}
	sha, dev := strings.Repeat("a", 40), strings.Repeat("b", 40)
	rounds := []struct {
		kind, body, proceed string
	}{
		{
			kind: "fallos",
			body: x.FailuresRound(comment.FailuresData{
				Marker: comment.Marker{Kind: comment.RoundFailures, Issue: 1, SHA: sha}, Person: "persona", Max: 3,
				Rows: []comment.FailureRow{{Turn: 1, Reason: "rc 1"}},
				Last: comment.LastOutput{Turn: 1, Session: "decidir-fase", Text: "- [x] Reintentar\n- [x] Cerrarlo sin fusionar"},
			}),
			proceed: boxRetry,
		},
		{
			kind: "conflictos",
			body: x.ConflictRound(comment.ConflictData{
				Marker: comment.Marker{Kind: comment.RoundConflicts, Issue: 1, SHA: sha, DevSHA: dev}, Person: "persona",
				DevBranch: "develop", Folder: testFolder,
			}),
			proceed: boxResolved,
		},
	}
	for _, r := range rounds {
		for _, tc := range []struct {
			name        string
			boxes       []string
			ok, discard bool
			problem     string
		}{
			{"seguir", []string{r.proceed}, true, false, ""},
			{"descartar", []string{boxDiscard}, false, true, ""},
			{"ninguna", nil, false, false, noBoxes},
			{"las dos", []string{r.proceed, boxDiscard}, false, false, bothBoxes},
		} {
			t.Run(r.kind+"/"+tc.name, func(t *testing.T) {
				body := r.body
				for _, box := range tc.boxes {
					if !strings.Contains(body, "- [ ] "+box) {
						t.Fatalf("la ronda no tiene la casilla %q:\n%s", box, body)
					}
					body = strings.Replace(body, "- [ ] "+box, "- [x] "+box, 1)
				}
				ok, discard, problem := boxAnswer(body, r.proceed)
				if ok != tc.ok || discard != tc.discard || problem != tc.problem {
					t.Errorf("boxAnswer = %t, %t, %q; se esperaba %t, %t, %q", ok, discard, problem, tc.ok, tc.discard, tc.problem)
				}
			})
		}
	}
}

// Tres vueltas que pasan del límite dejan tres líneas fallo y ningún comentario del fallo, y la
// tercera abre la ronda fallos. Cada vuelta es de un Engine nuevo: la cuenta sale de la telemetría.
// Con «Reintentar» el issue vuelve a Pendiente y la cuenta empieza de cero: un fallo más no abre otra.
func TestFailuresRoundAndRetry(t *testing.T) {
	e := newStartEnv(t)
	n := e.issueIn(colPending)
	timeout := byKind(t, map[agent.Kind]fakes.AgentFunc{agent.DecidePhase: agentDoing(t, "", sbx.Exit{Code: 124, TimedOut: true}, nil)})
	for turn := 1; turn <= 3; turn++ {
		f := e.started(t, Options{RunOnce: true})
		e.sbx.Agent = timeout
		runOnce(t, e, f, nil)
		requireTurnEnd(t, e, n, telemetry.ResultFailed, resultTimeout)
		if turn < 3 && written(e, "comment #") {
			t.Errorf("vuelta %d: escrituras = %q; un fallo no se comenta", turn, e.gh.Writes)
		}
	}
	sha := setupGit(t, e.origin, "rev-parse", workspace.IssueBranch(n))
	round := requireFailuresRound(t, e, n, sha, resultTimeout, resultTimeout, resultTimeout)
	if strings.Contains(round, "no se han aplicado") {
		t.Errorf("la ronda de una vuelta normal habla de respuestas:\n%s", round)
	}
	if want := []string{
		"label #1 +" + issues.WorkingLabel, "comment #1: ### Fallos: falta tu ayuda", "column #1 Humano", "status #1 In review",
		"label #1 -" + issues.WorkingLabel,
	}; !slices.Equal(e.gh.Writes, want) {
		t.Errorf("escrituras de la tercera vuelta = %q\nse esperaban %q", e.gh.Writes, want)
	}

	tick(t, e, n, boxRetry)
	e.gh.PutCard(n, colAnswered)
	f := e.started(t, Options{RunOnce: true})
	e.sbx.Agent = byKind(t, nil)
	runOnce(t, e, f, nil)
	if want := answerWrites("comment #1: ### Reintentar", "column #1 Pendiente", "status #1 Todo"); !slices.Equal(e.gh.Writes, want) {
		t.Errorf("escrituras de «Reintentar» = %q\nse esperaban %q", e.gh.Writes, want)
	}
	if body := lastComment(e, n); !strings.Contains(body, roundURL(e, n)) {
		t.Errorf("«Reintentar» no cita la ronda:\n%s", body)
	}
	requireTurnEnd(t, e, n, telemetry.ResultOK, "")
	requireCountsReset(t, e, n)

	f = e.started(t, Options{RunOnce: true})
	e.sbx.Agent = timeout
	runOnce(t, e, f, nil)
	if got := titled(e, n, "### Fallos: falta tu ayuda"); got != 1 {
		t.Errorf("%d rondas fallos; tras «Reintentar», un fallo no abre otra", got)
	}
}

// Si la ronda fallos no se puede abrir, la vuelta, que ya tiene su línea fallo, acaba sin error con un
// ERROR en el log: la abrirá la siguiente que falle, porque la cuenta sigue en fallos_max.
func TestFailuresRoundThatCannotBeOpened(t *testing.T) {
	e, f, n := workEnv(t, Options{RunOnce: true})
	priorFailures(t, e, n)
	e.sbx.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{agent.DecidePhase: agentDoing(t, "", sbx.Exit{Code: 1}, nil)})
	e.gh.Errs["Comment"] = []fakes.Injected{{Err: &github.PermanentError{Status: http.StatusUnprocessableEntity, Msg: "Validation Failed"}}}
	runOnce(t, e, f, nil)
	requireTurnEnd(t, e, n, telemetry.ResultFailed, "rc 1")
	requireNoFailuresRound(t, e, n)
	if logs := e.logs.String(); !strings.Contains(logs, "level=ERROR") || !strings.Contains(logs, "no se ha podido abrir la ronda fallos") {
		t.Errorf("el log no lleva el ERROR de la ronda que no se abre:\n%s", logs)
	}
	if got := consecutiveFailures(t, e, n); got != 3 {
		t.Errorf("%d fallos seguidos; se esperaban 3", got)
	}
}

// Una vuelta cortada por una caída (una iniciada sin final) cuenta como fallo: con dos fallos más
// abre la ronda, con su fila «vuelta cortada».
func TestFailuresRoundWithACutTurn(t *testing.T) {
	e, f, n := workEnv(t, Options{RunOnce: true})
	writeTurn(t, e, n, telemetry.ResultFailed)
	writeTurn(t, e, n, "")
	e.sbx.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{agent.DecidePhase: agentDoing(t, "", sbx.Exit{Code: 1}, nil)})
	runOnce(t, e, f, nil)
	requireFailuresRound(t, e, n, setupGit(t, e.origin, "rev-parse", workspace.IssueBranch(n)), "rc 1", telemetry.ReasonCut, "rc 1")
}

// failingWith es una sesión que escribe stdout y stderr y acaba con rc 1.
func failingWith(t *testing.T, stdout, stderr string) fakes.AgentFunc {
	return func(_ context.Context, _, _, _ string, out, errw io.Writer, _ []string) sbx.Exit {
		if _, err := io.WriteString(out, stdout); err != nil {
			t.Error(err)
		}
		if _, err := io.WriteString(errw, stderr); err != nil {
			t.Error(err)
		}
		return sbx.Exit{Code: 1}
	}
}

// La ronda fallos tiene una fila por fallo, con la última sesión de su vuelta, y lo último de la
// salida de la última sesión: su texto o, si está vacío, su salida de error.
func TestFailuresRoundRowsAndLastOutput(t *testing.T) {
	for _, tc := range []struct {
		name, stdout, stderr, want, not string
	}{
		{"con texto", `{"type":"result","subtype":"success","is_error":false,"result":"lo que dijo claude"}`, "aviso de stderr\n", "lo que dijo claude", "aviso de stderr"},
		{"sin texto", "", "línea 1\nError: se acabó\n", "Error: se acabó", ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n := workEnv(t, Options{RunOnce: true})
			priorFailures(t, e, n)
			e.sbx.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{
				agent.DecidePhase: agentDoing(t, fakes.ClaudeOutput(decision), sbx.Exit{}, nil),
				agent.Phase:       failingWith(t, tc.stdout, tc.stderr),
			})
			runOnce(t, e, f, nil)
			round := requireFailuresRound(t, e, n, setupGit(t, e.origin, "rev-parse", workspace.IssueBranch(n)), "rc 1", "rc 1", "rc 1")
			skill := f.brain.Agent(agent.Phase, "Implementando").Skill
			if !strings.Contains(round, "| 3 | ") || !strings.Contains(round, " | "+skill+" | rc 1 |") {
				t.Errorf("la fila de la vuelta 3 no lleva su sesión %s:\n%s", skill, round)
			}
			if !strings.Contains(round, "**Lo último de la salida** (vuelta 3, "+skill+")") || !strings.Contains(round, tc.want) {
				t.Errorf("la ronda no lleva lo último de la salida, %q:\n%s", tc.want, round)
			}
			if tc.not != "" && strings.Contains(round, tc.not) {
				t.Errorf("la ronda lleva %q, de la salida de error, y la sesión tiene texto:\n%s", tc.not, round)
			}
		})
	}
}

// Una respuesta cuya sesión falla fallos_max veces abre la ronda fallos, que dice que las respuestas
// no se han aplicado.
func TestFailuresRoundOfAnAnswer(t *testing.T) {
	e, f, n, sha := answerEnv(t, Options{RunOnce: true}, comment.RoundDoubts)
	url := roundURL(e, n)
	e.sbx.Agent = answering(t, agent.AnswersDoubts, "", sbx.Exit{Code: 1}, nil)
	for range 3 {
		runOnce(t, e, f, nil)
	}
	if got, want := e.turns(t, n), []string{
		"1 iniciada respuesta", "1 fallo respuesta", "2 iniciada respuesta", "2 fallo respuesta",
		"3 iniciada respuesta", "3 fallo respuesta",
	}; !slices.Equal(got, want) {
		t.Errorf("telemetría = %q, se esperaba %q", got, want)
	}
	round := requireFailuresRound(t, e, n, sha, "rc 1", "rc 1", "rc 1")
	if want := "Tus respuestas a " + url + " no se han aplicado"; !strings.Contains(round, want) {
		t.Errorf("la ronda no lleva %q:\n%s", want, round)
	}
}

// Si la vuelta de respuesta falla después de publicar la respuesta, la ronda fallos no dice que no se
// ha aplicado.
func TestFailuresRoundAfterTheAnswerWasPublished(t *testing.T) {
	e, f, n, sha := answerEnv(t, Options{RunOnce: true}, comment.RoundDoubts)
	priorFailures(t, e, n)
	e.sbx.Agent = answering(t, agent.AnswersDoubts, fakes.ClaudeOutput(humanAnswer), sbx.Exit{}, nil)
	e.gh.Errs["SetColumn"] = []fakes.Injected{{Err: &github.PermanentError{Status: http.StatusUnprocessableEntity, Msg: "Validation Failed"}}}
	runOnce(t, e, f, nil)
	requireSpent(t, e)
	round := requireFailuresRound(t, e, n, sha, "rc 1", "rc 1", "GitHub 422: Validation Failed")
	if strings.Contains(round, "no se han aplicado") {
		t.Errorf("la ronda dice que las respuestas no se han aplicado, y ya se ha publicado la respuesta:\n%s", round)
	}
}

// Sin issue-N en GitHub (la persona la ha borrado), la marca de la ronda fallos lleva el SHA de la
// rama de desarrollo; con «Reintentar» la ronda vale y la vuelta siguiente crea la rama desde ahí.
func TestFailuresRoundOpenedWithoutTheIssueBranch(t *testing.T) {
	e, f, n := workEnv(t, Options{RunOnce: true})
	priorFailures(t, e, n)
	e.sbx.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{
		agent.DecidePhase: agentDoing(t, "", sbx.Exit{Code: 1}, func(ctx context.Context, t *testing.T, _ string) {
			if _, err := fakes.RunGit(ctx, e.origin, "branch", "-D", workspace.IssueBranch(n)); err != nil {
				t.Error(err)
			}
		}),
	})
	runOnce(t, e, f, nil)
	dev := setupGit(t, e.origin, "rev-parse", e.cfg.DevBranch)
	requireFailuresRound(t, e, n, dev, "rc 1", "rc 1", "rc 1")

	tick(t, e, n, boxRetry)
	e.gh.PutCard(n, colAnswered)
	f = e.started(t, Options{RunOnce: true})
	runOnce(t, e, f, nil)
	if written(e, "### Respuesta no recogida") || e.gh.CardOf(n).Column != colPending {
		t.Fatalf("escrituras = %q; se esperaba «Reintentar» y Pendiente", e.gh.Writes)
	}
	f = e.started(t, Options{RunOnce: true})
	e.workingAgents(t)
	runOnce(t, e, f, nil)
	requireTurnEnd(t, e, n, telemetry.ResultOK, "")
	if got := setupGit(t, e.origin, "merge-base", workspace.IssueBranch(n), e.cfg.DevBranch); got != dev {
		t.Errorf("issue-1 parte de %s; se esperaba de la rama de desarrollo, %s", got, dev)
	}
}

// failureCase es un caso de TestFailuresReachTheRound: una vuelta del issue 1 que falla con reason.
type failureCase struct {
	name string
	// prepare deja la vuelta lista para fallar.
	prepare func(t *testing.T) (e *startEnv, f *factory)
	reason  string
	// unapplied dice que la vuelta aplicaba una respuesta que no ha llegado a GitHub: la ronda lo dice.
	unapplied bool
}

// failureCases son fallos de clases distintas: de la sesión, del sandbox con sbx respondiendo y
// errores sin clase con el issue elegido.
func failureCases() []failureCase {
	return []failureCase{
		{
			name: "decidir-fase da Error",
			prepare: func(t *testing.T) (*startEnv, *factory) {
				e, f, _ := workEnv(t, Options{RunOnce: true})
				e.sbx.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{
					agent.DecidePhase: agentDoing(t, fakes.ClaudeOutput(`{"version":1,"fase":"Error","motivo":"el plan no cuadra","dudas":[]}`), sbx.Exit{}, nil),
				})
				return e, f
			},
			reason: "Error: el plan no cuadra",
		},
		{
			name: "el sandbox no se crea con sbx respondiendo",
			prepare: func(t *testing.T) (*startEnv, *factory) {
				e, f, _ := workEnv(t, Options{RunOnce: true})
				e.sbx.Errs["Prepare"] = []error{fmt.Errorf("sbx create: %w: no queda sitio", sbx.ErrUnavailable)}
				return e, f
			},
			reason: "sandbox: sbx create: " + sbx.ErrUnavailable.Error() + ": no queda sitio",
		},
		{
			name: "error de ls-tree al buscar la carpeta",
			prepare: func(t *testing.T) (*startEnv, *factory) {
				e, f, _ := workEnv(t, Options{RunOnce: true})
				e.run.hook(func(r proc.Runner) proc.Runner { return failingDirs{Runner: r} })
				return e, f
			},
			reason: "leer las carpetas de planes de origin/issue-1: ",
		},
		{
			name: "el merge del host falla",
			prepare: func(t *testing.T) (*startEnv, *factory) {
				e, f, _, _, _ := devEnv(t, false)
				writeHook(t, filepath.Join(e.clone, ".git", "hooks", "pre-merge-commit"), "exit 1\n")
				return e, f
			},
			reason: "fusionar origin/develop en issue-1: ",
		},
		{
			name: "squash vacío sin feat(#1)",
			prepare: func(t *testing.T) (*startEnv, *factory) {
				e := newStartEnv(t)
				n := e.issueIn(colAnswered)
				sha := setupGit(t, e.origin, "rev-parse", e.cfg.DevBranch)
				setupGit(t, e.origin, "branch", workspace.IssueBranch(n), e.cfg.DevBranch)
				e.gh.AddComment(n, "fabrica", roundBody(comment.RoundClose, n, sha))
				f := e.started(t, Options{RunOnce: true})
				e.sbx.Agent = closeAgents(t, e, passingNet(t))
				return e, f
			},
			reason:    "nada que fusionar",
			unapplied: true,
		},
		{
			name: "«Cerrado» no se publica con la fusión ya subida",
			prepare: func(t *testing.T) (*startEnv, *factory) {
				e, f, _, _ := closeEnv(t, nil, passingNet(t))
				e.gh.Errs["Comment"] = []fakes.Injected{{Err: &github.PermanentError{Status: http.StatusUnprocessableEntity, Msg: "Validation Failed"}}}
				return e, f
			},
			reason: "GitHub 422: Validation Failed",
		},
	}
}

// Con el tercer fallo seguido se abre la ronda fallos sea cual sea el fallo, también los errores sin
// clase con el issue elegido, que nunca suben a Run; con sbx caído, el sandbox que no se crea es
// infraestructura: se espera y no cuenta.
func TestFailuresReachTheRound(t *testing.T) {
	for _, tc := range failureCases() {
		t.Run(tc.name, func(t *testing.T) {
			e, f := tc.prepare(t)
			n := 1
			priorFailures(t, e, n)
			runOnce(t, e, f, nil)
			requireSpent(t, e)
			lines, err := e.telemetryOf(n).Lines()
			if err != nil {
				t.Fatal(err)
			}
			last := lines[len(lines)-1]
			if last.Result != telemetry.ResultFailed || !strings.HasPrefix(last.Reason, tc.reason) {
				t.Fatalf("línea final = %s %q; se esperaba un fallo %q", last.Result, last.Reason, tc.reason)
			}
			round := requireFailuresRound(t, e, n, setupGit(t, e.origin, "rev-parse", workspace.IssueBranch(n)), "rc 1", "rc 1", last.Reason)
			if got := strings.Contains(round, "no se han aplicado"); got != tc.unapplied {
				t.Errorf("la ronda dice que las respuestas no se han aplicado: %t; se esperaba %t\n%s", got, tc.unapplied, round)
			}
		})
	}
	t.Run("el sandbox no se crea con sbx caído", func(t *testing.T) {
		synctest.Test(t, func(t *testing.T) {
			e, f, n := workEnv(t, Options{})
			priorFailures(t, e, n)
			e.workingAgents(t)
			e.sbx.Errs["Prepare"] = []error{fmt.Errorf("sbx create: %w: no responde", sbx.ErrUnavailable)}
			e.sbx.Errs["Exists"] = []error{fmt.Errorf("sbx ls: %w", sbx.ErrUnavailable)}
			if worked, err := f.turn(t.Context()); !worked || err != nil {
				t.Fatalf("turn = %v, %v", worked, err)
			}
			requireSpent(t, e)
			if got := infraWaits(e.logs.String()); !slices.Equal(got, []string{"1m0s"}) {
				t.Errorf("esperas = %q; se esperaba una de 1 min", got)
			}
			requireTurnEnd(t, e, n, telemetry.ResultOK, "")
			requireNoFailuresRound(t, e, n)
		})
	})
}

// Una vuelta con la cuota agotada escribe cuota: ni cuenta ni corta la cuenta de fallos.
func TestQuotaDoesNotCountAsAFailure(t *testing.T) {
	e, f, n := workEnv(t, Options{RunOnce: true})
	priorFailures(t, e, n)
	e.sbx.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{agent.DecidePhase: agentDoing(t, quotaOutput, sbx.Exit{}, nil)})
	runOnce(t, e, f, infra.ErrQuota)
	requireTurnEnd(t, e, n, telemetry.ResultQuota, "")
	requireNoFailuresRound(t, e, n)
	if got := consecutiveFailures(t, e, n); got != 2 {
		t.Errorf("fallos seguidos = %d; se esperaban los 2 de antes", got)
	}
	f = e.started(t, Options{RunOnce: true})
	e.sbx.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{agent.DecidePhase: agentDoing(t, "", sbx.Exit{Code: 1}, nil)})
	runOnce(t, e, f, nil)
	requireFailuresRound(t, e, n, setupGit(t, e.origin, "rev-parse", workspace.IssueBranch(n)), "rc 1", "rc 1", "rc 1")
}

// Una ronda fallos con «Cerrarlo sin fusionar» descarta el issue; con ninguna casilla o con las dos,
// «Falta algo en tu respuesta» y Humano con la misma ronda. Las dos vueltas acaban bien y ponen la
// cuenta de fallos a cero.
func TestRespondToAFailuresRound(t *testing.T) {
	missing := answerWrites("comment #1: ### Falta algo en tu respuesta", "column #1 Humano", "status #1 In review")
	for _, tc := range []struct {
		name  string
		boxes []string
		want  []string
		text  string // lo que dice «Falta algo en tu respuesta»
	}{
		{"cerrarlo sin fusionar", []string{boxDiscard}, answerWrites(
			"comment #1: ### Cerrado sin fusionar", "column #1 Hecho", "close #1 not_planned"), ""},
		{"ninguna", nil, missing, "«Reintentar» o «Cerrarlo sin fusionar», y no hay ninguna marcada"},
		{"las dos", []string{boxRetry, boxDiscard}, missing, "están marcadas las dos"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n, sha := answerEnv(t, Options{RunOnce: true}, "")
			x, err := comment.New()
			if err != nil {
				t.Fatal(err)
			}
			e.gh.AddComment(n, "fabrica", x.FailuresRound(comment.FailuresData{
				Marker: comment.Marker{Kind: comment.RoundFailures, Issue: n, SHA: sha}, Person: "persona", Max: 3,
			}))
			for _, box := range tc.boxes {
				tick(t, e, n, box)
			}
			priorFailures(t, e, n)
			e.sbx.Agent = byKind(t, nil)
			runOnce(t, e, f, nil)
			if !slices.Equal(e.gh.Writes, tc.want) {
				t.Errorf("escrituras = %q\nse esperaban %q", e.gh.Writes, tc.want)
			}
			requireTurnEnd(t, e, n, telemetry.ResultOK, "")
			requireCountsReset(t, e, n)
			if tc.text != "" {
				requireMissingAnswer(t, e, n, comment.RoundFailures, tc.text)
			}
		})
	}
}

// El tope se cuenta con la telemetría del issue: las vueltas normales buenas desde la última
// respuesta, sin contar las que fallan, las de cuota ni las cortadas, ni las de otros issues, y
// aunque el Engine se reinicie (cada vuelta es de un Engine nuevo). Con tope_vueltas 3, la cuarta
// abre la ronda del tope con el SHA de issue-N después del fetch y la fase y el motivo del último
// «### Fase», sin agentes, y acaba bien. Responderla pone la cuenta a cero.
func TestTopeRound(t *testing.T) {
	e := newStartEnv(t)
	e.cfg.MaxTurns = 3
	n := e.issueIn(colPending)
	other := e.issueIn(colPending)
	turn := func(issue int, agents fakes.AgentFunc, want error) {
		t.Helper()
		f := e.started(t, Options{RunOnce: true, Filter: ParseFilter(strconv.Itoa(issue))})
		e.sbx.Agent = agents
		runOnce(t, e, f, want)
	}
	working := phaseAgents(t, nil, nil)
	turn(n, working, nil)
	turn(other, working, nil)
	turn(n, byKind(t, map[agent.Kind]fakes.AgentFunc{agent.DecidePhase: agentDoing(t, "", sbx.Exit{Code: 1}, nil)}), nil)
	turn(n, byKind(t, map[agent.Kind]fakes.AgentFunc{agent.DecidePhase: agentDoing(t, quotaOutput, sbx.Exit{}, nil)}), infra.ErrQuota)
	writeTurn(t, e, n, telemetry.ResultCut)
	turn(n, working, nil)
	turn(n, working, nil)
	if titled(e, n, "### Tope de vueltas") != 0 {
		t.Fatal("ronda del tope antes de la cuarta vuelta buena")
	}

	f := e.started(t, Options{RunOnce: true, Filter: ParseFilter(strconv.Itoa(n))})
	e.sbx.Agent = byKind(t, nil)
	// Con el Engine ya arrancado: la vuelta tiene que traerlo.
	pushed := e.pushOn(t, workspace.IssueBranch(n), workspace.IssueBranch(n), "de la persona", map[string]string{"persona.md": "mío\n"})
	runOnce(t, e, f, nil)
	round := lastComment(e, n)
	if m, _, valid := comment.ParseMarker(round); !valid || m != (comment.Marker{Kind: comment.RoundDoubts, Issue: n, SHA: pushed}) {
		t.Fatalf("último comentario, con la marca %+v (válida: %v); se esperaba la ronda del tope con %s:\n%s", m, valid, pushed, round)
	}
	for _, text := range []string{"### Tope de vueltas", "lleva 3 vueltas", "La última fase ha sido Implementando: toca implementar.", "- [ ] Seguir otras 3 vueltas"} {
		if !strings.Contains(round, text) {
			t.Errorf("la ronda del tope no lleva %q:\n%s", text, round)
		}
	}
	if want := []string{
		"label #1 +" + issues.WorkingLabel, "comment #1: ### Tope de vueltas", "column #1 Humano", "status #1 In review",
		"label #1 -" + issues.WorkingLabel,
	}; !slices.Equal(e.gh.Writes, want) {
		t.Errorf("escrituras = %q\nse esperaban %q", e.gh.Writes, want)
	}
	if _, kept := e.sbx.Boxes[sandboxes.IssueName(sandboxes.Prefix(config.Slug(e.cfg.Repo)), n)]; kept || countCalls(e.sbx.Calls, "Run") != 0 {
		t.Errorf("sesiones %d y sandboxes %v; la ronda del tope no lanza agentes y borra el del issue", countCalls(e.sbx.Calls, "Run"), e.sbx.Boxes)
	}
	requireTurnEnd(t, e, n, telemetry.ResultOK, "")
	if got := e.turns(t, n); got[len(got)-1] != "7 bien normal" {
		t.Errorf("telemetría = %q; se esperaba la vuelta 7 normal y bien", got)
	}

	e.gh.PutCard(n, colAnswered)
	turn(n, answering(t, agent.AnswersDoubts, fakes.ClaudeOutput(`{"version":1,"resultado":"Pendiente","comentario":"### Seguimos\n- D-tope · Seguir"}`), sbx.Exit{}, nil), nil)
	requireCountsReset(t, e, n)
	turn(n, working, nil)
	if count := titled(e, n, "### Tope de vueltas"); count != 1 {
		t.Errorf("%d rondas del tope; tras responderla la cuenta empieza de cero", count)
	}
}

// Sin ningún «### Fase» de la fábrica, la ronda del tope lleva la columna del issue y lo dice en el
// motivo. Las vueltas buenas de antes, de otro Engine, cuentan.
func TestTopeRoundWithoutAPhaseChange(t *testing.T) {
	e := newStartEnv(t)
	e.cfg.MaxTurns = 1
	n := e.issueIn(colPending)
	writeTurn(t, e, n, telemetry.ResultOK)
	f := e.started(t, Options{RunOnce: true})
	e.sbx.Agent = byKind(t, nil)
	runOnce(t, e, f, nil)
	if round := lastComment(e, n); !strings.Contains(round, "La última fase ha sido Pendiente: no hay ningún comentario «### Fase» de la fábrica.") {
		t.Errorf("la ronda del tope no lleva la columna y el motivo:\n%s", round)
	}
}

// Un cierre o un descarte cortado tras su comentario que sigue fallando abre rondas fallos encima, y
// no lo tapan: con «Reintentar», la vuelta lo termina sin agente, sin squash nuevo y sin ir a work.
func TestCutUnderFailuresRounds(t *testing.T) {
	unprocessable := fakes.Injected{Err: &github.PermanentError{Status: http.StatusUnprocessableEntity, Msg: "Validation Failed"}}
	for _, tc := range []struct {
		name string
		env  func(t *testing.T) (*startEnv, *factory, int)
		// fails es lo que falla en las tres vueltas que llevan a la primera ronda y en la que sigue
		// al primer «Reintentar»; lo mismo al abrir cada ronda, no.
		fails  string
		title  string
		reason github.CloseReason
	}{
		{
			name: "tras subir la fusión",
			env: func(t *testing.T) (*startEnv, *factory, int) {
				e, f, n, _ := closeEnv(t, nil, passingNet(t))
				return e, f, n
			},
			fails:  "Comment",
			title:  "### Cerrado",
			reason: github.CloseCompleted,
		},
		{
			name: "tras «Cerrado»",
			env: func(t *testing.T) (*startEnv, *factory, int) {
				e, f, n, _ := closeEnv(t, nil, passingNet(t))
				return e, f, n
			},
			fails:  "SetColumn",
			title:  "### Cerrado",
			reason: github.CloseCompleted,
		},
		{
			name: "tras «Cerrado sin fusionar»",
			env: func(t *testing.T) (*startEnv, *factory, int) {
				e, f, n, _ := discardEnv(t)
				return e, f, n
			},
			fails:  "SetColumn",
			title:  "### Cerrado sin fusionar",
			reason: github.CloseNotPlanned,
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n := tc.env(t)
			e.gh.Errs[tc.fails] = []fakes.Injected{unprocessable, unprocessable, unprocessable, {}, unprocessable, {}}
			for range 3 {
				runOnce(t, e, f, nil)
			}
			for retry := range 2 {
				if got := titled(e, n, "### Fallos: falta tu ayuda"); got != retry+1 {
					t.Fatalf("%d rondas fallos; se esperaban %d", got, retry+1)
				}
				tick(t, e, n, boxRetry)
				e.gh.PutCard(n, colAnswered)
				e.gh.Writes, e.sbx.Calls = nil, nil
				runOnce(t, e, f, nil)
			}
			requireSpent(t, e)
			requireCutResumed(t, e, n, tc.title, tc.reason)
			if tc.reason == github.CloseCompleted {
				// La fusión se comprueba desde la ronda cerrar de debajo (ADR-12 de agents_wiki/software-factory/factory/bucle/ADR.md): issue-1 se borra.
				requireRemote(t, f, n, "")
			}
		})
	}
}

// requireCutResumed falla si la última vuelta del issue n no ha terminado sin agente el cierre o el
// descarte cortado, con un solo comentario title, sin squash nuevo, en Hecho y cerrado con reason, o
// si ha ido a Pendiente.
func requireCutResumed(t *testing.T, e *startEnv, n int, title string, reason github.CloseReason) {
	t.Helper()
	requireTurnEnd(t, e, n, telemetry.ResultOK, "")
	if written(e, "comment #1: ### Reintentar") || written(e, "column #1 Pendiente") {
		t.Errorf("escrituras = %q; con el corte debajo, «Reintentar» no vuelve a Pendiente", e.gh.Writes)
	}
	if runs := countCalls(e.sbx.Calls, "Run"); runs != 0 {
		t.Errorf("%d Run; la vuelta que termina el corte no lanza nada", runs)
	}
	if got := titled(e, n, title); got != 1 {
		t.Errorf("%d comentarios %q; se esperaba uno", got, title)
	}
	got := devSubjects(t, e)
	squash := fmt.Sprintf("feat(#%d): %s", n, e.gh.Issues[n-1].Title)
	if squashes := len(slices.DeleteFunc(slices.Clone(got), func(s string) bool { return s != squash })); squashes > 1 {
		t.Errorf("commits de develop = %q; no se esperaba otro squash", got)
	}
	if open, col := e.gh.Issues[n-1].Open, e.gh.CardOf(n).Column; open || col != colDone {
		t.Errorf("issue abierto %v en %s; se esperaba cerrado en Hecho", open, col)
	}
	requireClosedAs(t, e, n, reason)
}

// Un descarte desde una ronda fallos sin ninguna otra ronda debajo que se corta y abre otra ronda
// fallos encima: «Reintentar» en la nueva lo termina, desde la primera ronda fallos.
func TestDiscardCutFromTheOnlyFailuresRound(t *testing.T) {
	e, f, n := workEnv(t, Options{RunOnce: true})
	priorFailures(t, e, n)
	e.sbx.Agent = byKind(t, map[agent.Kind]fakes.AgentFunc{agent.DecidePhase: agentDoing(t, "", sbx.Exit{Code: 1}, nil)})
	runOnce(t, e, f, nil)
	requireFailuresRound(t, e, n, setupGit(t, e.origin, "rev-parse", workspace.IssueBranch(n)), "rc 1", "rc 1", "rc 1")
	tick(t, e, n, boxDiscard)
	e.gh.PutCard(n, colAnswered)
	e.gh.Errs["SetColumn"] = []fakes.Injected{{Err: &github.PermanentError{Status: http.StatusUnprocessableEntity, Msg: "Validation Failed"}}}
	runOnce(t, e, f, nil)
	if got := titled(e, n, "### Fallos: falta tu ayuda"); got != 2 {
		t.Fatalf("%d rondas fallos; se esperaban 2", got)
	}
	tick(t, e, n, boxRetry)
	e.gh.PutCard(n, colAnswered)
	e.gh.Writes, e.sbx.Calls = nil, nil
	runOnce(t, e, f, nil)
	requireSpent(t, e)
	requireCutResumed(t, e, n, "### Cerrado sin fusionar", github.CloseNotPlanned)
}

// Sin corte debajo, una ronda fallos sobre la de cerrar sigue como siempre: «Reintentar» devuelve
// el issue a Pendiente, y de ahí a work.
func TestRetryOverACloseRoundWithoutACut(t *testing.T) {
	cases := failureCases()
	i := slices.IndexFunc(cases, func(c failureCase) bool { return c.reason == "nada que fusionar" })
	e, f := cases[i].prepare(t)
	n := 1
	priorFailures(t, e, n)
	runOnce(t, e, f, nil)
	requireTurnEnd(t, e, n, telemetry.ResultFailed, "nada que fusionar")
	tick(t, e, n, boxRetry)
	e.gh.PutCard(n, colAnswered)
	e.gh.Writes = nil
	runOnce(t, e, f, nil)
	if want := answerWrites("comment #1: ### Reintentar", "column #1 Pendiente", "status #1 Todo"); !slices.Equal(e.gh.Writes, want) {
		t.Errorf("escrituras = %q\nse esperaban %q", e.gh.Writes, want)
	}
	requireTurnEnd(t, e, n, telemetry.ResultOK, "")
}

// reopenedEnv cierra entero el issue 1 de closeEnv y lo reabre en Respondido, con todo lo de ese
// cierre (comentarios y telemetría) un minuto antes, como si entre medias hubieran pasado vueltas.
// Con failures, encima hay una ronda fallos sobre la rama de desarrollo.
func reopenedEnv(t *testing.T, failures bool) (e *startEnv, f *factory, n int) {
	t.Helper()
	e, f, n, _ = closeEnv(t, nil, passingNet(t))
	runOnce(t, e, f, nil)
	requireClosedAs(t, e, n, github.CloseCompleted)
	backdate(t, e, n, time.Minute)
	e.gh.Issues[n-1].Open = true
	if failures {
		x, err := comment.New()
		if err != nil {
			t.Fatal(err)
		}
		e.gh.AddComment(n, "fabrica", x.FailuresRound(comment.FailuresData{
			Marker: comment.Marker{Kind: comment.RoundFailures, Issue: n, SHA: setupGit(t, e.origin, "rev-parse", e.cfg.DevBranch)},
			Person: "persona", Max: e.cfg.MaxFailures,
			Rows: []comment.FailureRow{{Turn: 2, Date: time.Now(), Session: "vuelta", Reason: "rc 1"}},
		}))
	}
	e.gh.PutCard(n, colAnswered)
	e.gh.Writes = nil
	return e, f, n
}

// backdate echa d atrás las fechas de los comentarios y de la telemetría del issue n.
func backdate(t *testing.T, e *startEnv, n int, d time.Duration) {
	t.Helper()
	for i := range e.gh.Issues[n-1].Comments {
		e.gh.Issues[n-1].Comments[i].Created = e.gh.Issues[n-1].Comments[i].Created.Add(-d)
	}
	lines, err := e.telemetryOf(n).Lines()
	if err != nil {
		t.Fatal(err)
	}
	var out []byte
	for _, l := range lines {
		l.Date = l.Date.Add(-d)
		b, err := json.Marshal(l)
		if err != nil {
			t.Fatal(err)
		}
		out = append(append(out, b...), '\n')
	}
	if err := os.WriteFile(filepath.Join(e.cfg.Dir, "issues", strconv.Itoa(n), "telemetria.jsonl"), out, 0o600); err != nil {
		t.Fatal(err)
	}
}

// Un issue reabierto lleva el «Cerrado» de un cierre que terminó (su vuelta de respuesta acabó bien
// después): no es un corte. Con una ronda fallos encima, «Reintentar» lo devuelve a Pendiente; sin
// ronda nueva, la respuesta no se recoge; y un descarte desde la ronda fallos que se corta lo
// termina la vuelta siguiente.
func TestReopenedIssueIsNotACut(t *testing.T) {
	t.Run("Reintentar", func(t *testing.T) {
		e, f, n := reopenedEnv(t, true)
		tick(t, e, n, boxRetry)
		runOnce(t, e, f, nil)
		if want := answerWrites("comment #1: ### Reintentar", "column #1 Pendiente", "status #1 Todo"); !slices.Equal(e.gh.Writes, want) {
			t.Errorf("escrituras = %q\nse esperaban %q", e.gh.Writes, want)
		}
	})
	t.Run("sin ronda nueva", func(t *testing.T) {
		e, f, n := reopenedEnv(t, false)
		runOnce(t, e, f, nil)
		if want := answerWrites("comment #1: ### Respuesta no recogida", "column #1 Humano", "status #1 In review"); !slices.Equal(e.gh.Writes, want) {
			t.Errorf("escrituras = %q\nse esperaban %q", e.gh.Writes, want)
		}
		if body := lastComment(e, n); !strings.Contains(body, "la última ronda ya se aplicó") {
			t.Errorf("«Respuesta no recogida» no dice que la ronda ya se aplicó:\n%s", body)
		}
	})
	t.Run("descarte cortado desde la ronda fallos", func(t *testing.T) {
		e, f, n := reopenedEnv(t, true)
		tick(t, e, n, boxDiscard)
		e.gh.Errs["SetColumn"] = []fakes.Injected{{Err: &github.PermanentError{Status: http.StatusUnprocessableEntity, Msg: "Validation Failed"}}}
		runOnce(t, e, f, nil)
		requireTurnEnd(t, e, n, telemetry.ResultFailed, "GitHub 422")
		e.gh.Writes = nil
		runOnce(t, e, f, nil)
		requireSpent(t, e)
		requireTurnEnd(t, e, n, telemetry.ResultOK, "")
		if got := titled(e, n, "### Cerrado sin fusionar"); got != 1 {
			t.Errorf("%d comentarios «Cerrado sin fusionar»; se esperaba uno", got)
		}
		requireClosedAs(t, e, n, github.CloseNotPlanned)
	})
}

func TestClosedLater(t *testing.T) {
	at := time.Date(2026, 12, 5, 10, 0, 0, 0, time.UTC)
	turn := func(kind, result string, date time.Time) telemetry.Line {
		return telemetry.Ended(1, 1, kind, result, "", date)
	}
	net := turn(telemetry.KindAnswer, telemetry.ResultOK, at.Add(time.Second))
	net.Session = telemetry.SessionSafetyNet
	for _, tc := range []struct {
		name string
		line telemetry.Line
		want bool
	}{
		{"respuesta bien después", turn(telemetry.KindAnswer, telemetry.ResultOK, at.Add(time.Second)), true},
		{"respuesta bien con el reloj algo por detrás", turn(telemetry.KindAnswer, telemetry.ResultOK, at.Add(-issues.ClockSkew/2)), true},
		{"respuesta bien de una vuelta anterior", turn(telemetry.KindAnswer, telemetry.ResultOK, at.Add(-readDelay)), false},
		{"respuesta fallo después", turn(telemetry.KindAnswer, telemetry.ResultFailed, at.Add(time.Second)), false},
		{"normal bien después", turn(telemetry.KindNormal, telemetry.ResultOK, at.Add(time.Second)), false},
		{"la red de seguridad", net, false},
	} {
		if got := closedLater([]telemetry.Line{tc.line}, at); got != tc.want {
			t.Errorf("%s: closedLater = %t, se esperaba %t", tc.name, got, tc.want)
		}
	}
}

// Un cierre cortado tras subir la fusión, con la ronda fallos encima: aunque la rama de desarrollo
// avance después, el squash sigue siendo igual que issue-1 y «Reintentar» termina el cierre. Si la
// persona cambia issue-1 después del squash, ya no es la fusión subida: «Reintentar» vuelve a
// Pendiente. Un feat(#1) hecho a mano en develop después del squash no lo tapa.
func TestCutAfterThePushWithTheDevBranchAhead(t *testing.T) {
	unprocessable := fakes.Injected{Err: &github.PermanentError{Status: http.StatusUnprocessableEntity, Msg: "Validation Failed"}}
	for _, tc := range []struct {
		name     string
		subject  string // el del commit que sube otro a develop
		issue    bool   // la persona sube un cambio a issue-1 después del squash
		finishes bool
	}{
		{"la rama de desarrollo avanza", "de otro issue", false, true},
		{"con un feat(#1) a mano después", "feat(#1): ajuste a mano", false, true},
		{"issue-1 cambia después del squash", "de otro issue", true, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n, _ := closeEnv(t, nil, passingNet(t))
			e.gh.Errs["Comment"] = []fakes.Injected{unprocessable, unprocessable, unprocessable}
			for range 3 {
				runOnce(t, e, f, nil)
			}
			if got := titled(e, n, "### Fallos: falta tu ayuda"); got != 1 {
				t.Fatalf("%d rondas fallos; se esperaba una", got)
			}
			e.pushOn(t, e.cfg.DevBranch, e.cfg.DevBranch, tc.subject, map[string]string{"otro.md": "otro\n"})
			if tc.issue {
				e.pushOn(t, workspace.IssueBranch(n), workspace.IssueBranch(n), "de la persona", map[string]string{"persona.md": "suyo\n"})
			}
			tick(t, e, n, boxRetry)
			e.gh.PutCard(n, colAnswered)
			e.gh.Writes, e.sbx.Calls = nil, nil
			runOnce(t, e, f, nil)
			requireSpent(t, e)
			if !tc.finishes {
				if want := answerWrites("comment #1: ### Reintentar", "column #1 Pendiente", "status #1 Todo"); !slices.Equal(e.gh.Writes, want) {
					t.Errorf("escrituras = %q\nse esperaban %q", e.gh.Writes, want)
				}
				return
			}
			requireCutResumed(t, e, n, "### Cerrado", github.CloseCompleted)
			requireRemote(t, f, n, "")
		})
	}
}

// La fusión subida que no cuadra abre la ronda fallos sobre la de cerrar (ADR-13 de agents_wiki/software-factory/factory/bucle/ADR.md). Si la persona
// deja la rama de desarrollo igual que issue-1, la respuesta a esa ronda termina el cierre; si no,
// «Reintentar» vuelve a Pendiente.
func TestRetryOverAMergeThatDoesNotMatch(t *testing.T) {
	for _, tc := range []struct {
		name     string
		branch   string // la rama a la que sube otro justo después de la fusión
		fix      bool   // la persona lleva tarde.md también a develop
		finishes bool
	}{
		{"issue-1 con un cambio más, arreglado en develop", "issue-1", true, true},
		{"issue-1 con un cambio más, sin arreglar", "issue-1", false, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n, _ := closeEnv(t, nil, passingNet(t))
			hookGit(e, pushAfterTheMerge(t, e, tc.branch))
			runOnce(t, e, f, nil)
			requireOpenIn(t, e, n, colHuman)
			hookGit(e, func([]string) {})
			if tc.fix {
				e.pushOn(t, e.cfg.DevBranch, e.cfg.DevBranch, "tarde también aquí", map[string]string{"tarde.md": "tarde\n"})
			}
			tick(t, e, n, boxRetry)
			e.gh.PutCard(n, colAnswered)
			e.gh.Writes, e.sbx.Calls = nil, nil
			runOnce(t, e, f, nil)
			if !tc.finishes {
				if want := answerWrites("comment #1: ### Reintentar", "column #1 Pendiente", "status #1 Todo"); !slices.Equal(e.gh.Writes, want) {
					t.Errorf("escrituras = %q\nse esperaban %q", e.gh.Writes, want)
				}
				return
			}
			requireCutResumed(t, e, n, "### Cerrado", github.CloseCompleted)
			requireRemote(t, f, n, "")
		})
	}
}

// twoFolders son dos carpetas de planes del issue 1: más de una es un fallo de la vuelta.
var twoFolders = map[string]string{"agents_plans/1-a/plan.md": "a\n", "agents_plans/1-b/plan.md": "b\n"}

// twoFoldersRound lleva el issue 1, con dos carpetas de planes en issue-1, por fallos_max vueltas
// que fallan hasta la ronda fallos, y la deja en Respondido con casillas marcadas boxes. Devuelve el
// commit de issue-1, el de la ronda.
func twoFoldersRound(t *testing.T, boxes ...string) (e *startEnv, f *factory, n int, sha string) {
	t.Helper()
	e, f, n = workEnv(t, Options{RunOnce: true})
	sha = e.pushOn(t, e.cfg.DevBranch, workspace.IssueBranch(n), "dos planes", twoFolders)
	for range e.cfg.MaxFailures {
		runOnce(t, e, f, nil)
	}
	reasons := slices.Repeat([]string{"varias carpetas de planes"}, e.cfg.MaxFailures)
	requireFailuresRound(t, e, n, sha, reasons...)
	for _, box := range boxes {
		tick(t, e, n, box)
	}
	e.gh.PutCard(n, colAnswered)
	e.gh.Writes, e.sbx.Calls = nil, nil
	return e, f, n, sha
}

// La respuesta a una ronda fallos abierta por dos carpetas de planes se aplica sin carpeta: es así
// como la persona sale de ese fallo sin tocar la rama. La vuelta acaba bien y
// pone la cuenta de fallos a cero, sin lanzar nada ni abrir otra ronda.
func TestRespondToAFailuresRoundWithTwoPlanFolders(t *testing.T) {
	missing := answerWrites("comment #1: ### Falta algo en tu respuesta", "column #1 Humano", "status #1 In review")
	for _, tc := range []struct {
		name  string
		boxes []string
		want  []string
		text  string // lo que dice «Falta algo en tu respuesta»
	}{
		{"cerrarlo sin fusionar", []string{boxDiscard}, answerWrites(
			"comment #1: ### Cerrado sin fusionar", "column #1 Hecho", "close #1 not_planned"), ""},
		{"ninguna casilla", nil, missing, "y no hay ninguna marcada"},
		{"las dos casillas", []string{boxRetry, boxDiscard}, missing, "están marcadas las dos"},
		{"reintentar", []string{boxRetry}, answerWrites("comment #1: ### Reintentar", "column #1 Pendiente", "status #1 Todo"), ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n, sha := twoFoldersRound(t, tc.boxes...)
			runOnce(t, e, f, nil)
			if !slices.Equal(e.gh.Writes, tc.want) {
				t.Errorf("escrituras = %q\nse esperaban %q", e.gh.Writes, tc.want)
			}
			if prepares, runs := countCalls(e.sbx.Calls, "Prepare"), countCalls(e.sbx.Calls, "Run"); prepares+runs != 0 {
				t.Errorf("%d Prepare y %d Run; no se esperaba ninguno", prepares, runs)
			}
			requireTurnEnd(t, e, n, telemetry.ResultOK, "")
			requireCountsReset(t, e, n)
			requireRemote(t, f, n, sha)
			if got := titled(e, n, "### Fallos: falta tu ayuda"); got != 1 {
				t.Errorf("%d rondas fallos; se esperaba la primera y ninguna más", got)
			}
			if tc.text != "" {
				requireMissingAnswer(t, e, n, comment.RoundFailures, tc.text)
			}
		})
	}
	t.Run("reintentar con las dos carpetas sigue fallando", func(t *testing.T) {
		e, f, n, _ := twoFoldersRound(t, boxRetry)
		runOnce(t, e, f, nil)
		runOnce(t, e, f, nil)
		requireTurnEnd(t, e, n, telemetry.ResultFailed, "varias carpetas de planes")
		if got := consecutiveFailures(t, e, n); got != 1 {
			t.Errorf("fallos seguidos = %d; se esperaba 1, el de la vuelta normal después de «Reintentar»", got)
		}
	})
}

// Las dos carpetas solo se toleran con una ronda fallos: con otra, la vuelta de respuesta falla antes
// de lanzar nada, de subir nada o de escribir en GitHub, y cuenta como fallo.
func TestRespondToOtherRoundsWithTwoPlanFolders(t *testing.T) {
	for _, kind := range []comment.RoundKind{comment.RoundDoubts, comment.RoundClose, comment.RoundConflicts} {
		t.Run(string(kind), func(t *testing.T) {
			e, f, n, sha := answerEnvWith(t, Options{RunOnce: true}, "", twoFolders)
			marker := comment.Marker{Kind: kind, Issue: n, SHA: sha}
			if kind == comment.RoundConflicts {
				marker.DevSHA = setupGit(t, e.origin, "rev-parse", e.cfg.DevBranch)
			}
			e.gh.AddComment(n, "fabrica", comment.Round(marker, "Falta tu respuesta", "persona", roundText))
			runOnce(t, e, f, nil)
			requireTurnEnd(t, e, n, telemetry.ResultFailed, "varias carpetas de planes")
			requireUntouched(t, e, f, n, sha)
			if got := consecutiveFailures(t, e, n); got != 1 {
				t.Errorf("fallos seguidos = %d; se esperaba 1", got)
			}
		})
	}
}

// Solo se tolera el fallo de las dos carpetas: otro error al leerlas, un ls-tree roto, sigue siendo
// el fallo de la vuelta de respuesta, también bajo una ronda fallos. Guarda contra una excepción
// más ancha, no prueba el arreglo.
func TestRespondToAFailuresRoundWithFoldersThatCannotBeRead(t *testing.T) {
	e, f, n := workEnv(t, Options{RunOnce: true})
	e.pushOn(t, e.cfg.DevBranch, workspace.IssueBranch(n), "plan", map[string]string{testFolder + "/plan.md": "plan\n"})
	e.run.hook(func(r proc.Runner) proc.Runner { return failingDirs{Runner: r} })
	for range e.cfg.MaxFailures {
		runOnce(t, e, f, nil)
	}
	tick(t, e, n, boxDiscard)
	e.gh.PutCard(n, colAnswered)
	e.gh.Writes = nil
	runOnce(t, e, f, nil)
	requireTurnEnd(t, e, n, telemetry.ResultFailed, "leer las carpetas de planes de origin/issue-1: ")
	if written(e, "### Cerrado sin fusionar") {
		t.Errorf("escrituras = %q; no se esperaba el descarte", e.gh.Writes)
	}
}

// Un cierre cuya fusión ya se subió y debajo de la ronda fallos sí necesita la carpeta, para saber
// qué copia de la telemetría ignorar: con dos, la vuelta de respuesta falla y «Reintentar» no lleva
// a Pendiente un issue ya fusionado. Sin fusión subida debajo, la ronda se aplica sin carpeta.
func TestFailuresRoundOverACloseWithTwoPlanFolders(t *testing.T) {
	t.Run("con la fusión subida falla", func(t *testing.T) {
		e, f, n, _ := closeEnv(t, nil, passingNet(t))
		unprocessable := fakes.Injected{Err: &github.PermanentError{Status: http.StatusUnprocessableEntity, Msg: "Validation Failed"}}
		e.gh.Errs["Comment"] = []fakes.Injected{unprocessable, unprocessable, unprocessable}
		for range e.cfg.MaxFailures {
			runOnce(t, e, f, nil)
		}
		e.pushOn(t, workspace.IssueBranch(n), workspace.IssueBranch(n), "dos planes", map[string]string{"agents_plans/1-b/plan.md": "b\n"})
		tick(t, e, n, boxRetry)
		e.gh.PutCard(n, colAnswered)
		e.gh.Writes = nil
		runOnce(t, e, f, nil)
		requireTurnEnd(t, e, n, telemetry.ResultFailed, "varias carpetas de planes")
		if written(e, "### Reintentar") || written(e, "column #1 Pendiente") {
			t.Errorf("escrituras = %q; con la fusión subida no se esperaba «Reintentar»", e.gh.Writes)
		}
	})
	t.Run("sin fusión subida se descarta", func(t *testing.T) {
		cases := failureCases()
		i := slices.IndexFunc(cases, func(c failureCase) bool { return c.reason == "nada que fusionar" })
		if i < 0 {
			t.Fatal("falta el caso «nada que fusionar» de failureCases")
		}
		e, f := cases[i].prepare(t)
		n := 1
		priorFailures(t, e, n)
		runOnce(t, e, f, nil)
		requireTurnEnd(t, e, n, telemetry.ResultFailed, "nada que fusionar")
		e.pushOn(t, workspace.IssueBranch(n), workspace.IssueBranch(n), "dos planes", twoFolders)
		tick(t, e, n, boxDiscard)
		e.gh.PutCard(n, colAnswered)
		e.gh.Writes = nil
		runOnce(t, e, f, nil)
		requireTurnEnd(t, e, n, telemetry.ResultOK, "")
		if got := titled(e, n, "### Cerrado sin fusionar"); got != 1 {
			t.Errorf("%d comentarios «Cerrado sin fusionar»; se esperaba uno", got)
		}
		requireClosedAs(t, e, n, github.CloseNotPlanned)
	})
}

// Un descarte desde una ronda fallos con dos carpetas que se corta (el movimiento a Hecho falla,
// tras publicar «Cerrado sin fusionar») lo termina la vuelta siguiente sin carpeta y sin fallar.
func TestDiscardCutWithTwoPlanFolders(t *testing.T) {
	e, f, n, _ := twoFoldersRound(t, boxDiscard)
	e.gh.Errs["SetColumn"] = []fakes.Injected{{Err: &github.PermanentError{Status: http.StatusUnprocessableEntity, Msg: "Validation Failed"}}}
	runOnce(t, e, f, nil)
	if got := titled(e, n, "### Fallos: falta tu ayuda"); got != 2 {
		t.Fatalf("%d rondas fallos; se esperaban 2, la segunda sobre el descarte cortado", got)
	}
	tick(t, e, n, boxRetry)
	e.gh.PutCard(n, colAnswered)
	e.gh.Writes, e.sbx.Calls = nil, nil
	runOnce(t, e, f, nil)
	requireSpent(t, e)
	requireCutResumed(t, e, n, "### Cerrado sin fusionar", github.CloseNotPlanned)
}
