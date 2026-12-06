package factory

import (
	"context"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/agent"
	"github.com/logongas/agent-kit/software-factory/engine/internal/comment"
	"github.com/logongas/agent-kit/software-factory/engine/internal/git"
	"github.com/logongas/agent-kit/software-factory/engine/internal/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/proc"
	"github.com/logongas/agent-kit/software-factory/engine/internal/sandbox"
	"github.com/logongas/agent-kit/software-factory/engine/internal/telemetry"
)

// humanAnswer es una respuesta Humano válida de respuestas-*.
const humanAnswer = `{"version":1,"resultado":"Humano","comentario":"### Falta algo en tu respuesta\n- D-02 está sin responder"}`

// roundText es el texto de las rondas de las pruebas de respond, con una casilla marcada.
const roundText = "responde a las dudas.\n\n- [x] D-01 · Archivar\n- [ ] D-01 · Borrar"

// roundBody es el comentario de la fábrica que abre la ronda kind del issue n con el commit sha.
func roundBody(kind comment.RoundKind, n int, sha string) string {
	return comment.Round(comment.Marker{Kind: kind, Issue: n, SHA: sha}, "Dudas: falta tu respuesta", "persona", roundText)
}

// answerEnv prepara una vuelta de respuesta: el issue 1 de persona en Respondido, issue-1 en GitHub
// con un commit encima de la rama de desarrollo y, si kind no es "", la ronda kind de la fábrica con
// ese commit; y la factoría arrancada con opts y con los push de su clon en las escrituras de
// GitHub. Devuelve el commit de issue-1.
func answerEnv(t *testing.T, opts Options, kind comment.RoundKind) (e *startEnv, f *factory, n int, sha string) {
	t.Helper()
	return answerEnvWith(t, opts, kind, map[string]string{testFolder + "/plan.md": "plan\n"})
}

// answerEnvWith es answerEnv con files, y no el plan de testFolder, en el commit de issue-1.
func answerEnvWith(t *testing.T, opts Options, kind comment.RoundKind, files map[string]string) (e *startEnv, f *factory, n int, sha string) {
	t.Helper()
	e = newStartEnv(t)
	n = e.issueIn(colAnswered)
	sha = e.pushOn(t, e.cfg.DevBranch, issueBranch(n), "plan", files)
	if kind != "" {
		e.gh.addComment(n, "fabrica", roundBody(kind, n, sha))
	}
	f = e.started(t, opts)
	f.repo = git.Open(pushesInWrites{Runner: f.run, gh: e.gh}, e.clone, e.cfg.DevBranch, e.cfg.Token, *e.cfg.GitAuthor)
	return e, f, n, sha
}

// answering es el «agente» de una vuelta de respuesta: solo hace sesiones de kind, que escriben out
// tras hacer work, si no es nil.
func answering(t *testing.T, kind agent.Kind, out string, exit sandbox.Exit, work func(ctx context.Context, t *testing.T, dir string)) agentFunc {
	return byKind(t, map[agent.Kind]agentFunc{kind: agentDoing(t, out, exit, work)})
}

// answerCommit es el trabajo de un agente respuestas-* que hace un commit en la carpeta del issue.
func answerCommit(ctx context.Context, t *testing.T, dir string) {
	agentCommit(ctx, t, dir, "[Humano] Dudas resueltas", testFolder+"/dudas.md")
}

// answerWrites son las escrituras de una vuelta de respuesta del issue 1, que estaba en Respondido,
// con las de work o respond entre la etiqueta puesta y quitada.
func answerWrites(work ...string) []string {
	return slices.Concat([]string{"status #1 In progress", "label #1 +" + workingLabel}, work, []string{"label #1 -" + workingLabel})
}

// sessionResults da «sesión resultado» de cada línea de sesión de la telemetría del issue n, sin las
// de vuelta.
func sessionResults(t *testing.T, e *startEnv, n int) []string {
	t.Helper()
	lines, err := e.telemetryOf(n).Lines()
	if err != nil {
		t.Fatal(err)
	}
	var out []string
	for _, l := range lines {
		if l.Session != telemetry.SessionTurn {
			out = append(out, l.Session+" "+l.Result)
		}
	}
	return out
}

// requireUntouched falla si la vuelta de respuesta del issue n ha subido algo a issue-1 (que estaba
// en sha), ha comentado o movido el issue, o ha dejado su sandbox.
func requireUntouched(t *testing.T, e *startEnv, f *factory, n int, sha string) {
	t.Helper()
	requireRemote(t, f, n, sha)
	if want := answerWrites(); !slices.Equal(e.gh.writes, want) {
		t.Errorf("escrituras = %q\nse esperaban %q", e.gh.writes, want)
	}
	if col := e.gh.cardOf(n).column; col != colAnswered {
		t.Errorf("el issue está en %s; se esperaba en Respondido", col)
	}
	if len(e.sbx.boxes) != 0 {
		t.Errorf("quedan sandboxes: %v", e.sbx.boxes)
	}
}

// lastRoundCase es un caso de TestLastRound: los comentarios del issue, en orden, y lo que da
// lastRound.
type lastRoundCase struct {
	name     string
	comments []struct{ author, body string }
	want     int64 // el ID del comentario de la ronda, el puesto en comments contando desde 1; 0 sin ronda
	marker   comment.Marker
	valid    bool
	open     bool
	closed   string
}

func lastRoundCases() []lastRoundCase {
	sha := strings.Repeat("a", 40)
	doubts := comment.Marker{Kind: comment.RoundDoubts, Issue: 1, SHA: sha}
	closing := comment.Marker{Kind: comment.RoundClose, Issue: 1, SHA: sha}
	round := comment.Round(doubts, "Dudas: falta tu respuesta", "persona", "responde")
	closeRound := comment.Round(closing, "Listo para cerrar", "persona", "responde")
	type c = struct{ author, body string }
	return []lastRoundCase{
		{name: "sin comentarios"},
		{name: "sin ronda", comments: []c{{"fabrica", factoryComment("### Fase: Planeando")}, {"persona", "hola"}}},
		{
			name:     "marca mal formada",
			comments: []c{{"fabrica", comment.Mark + "\n<!-- factory:humano:dudas:1:abc1234 -->\n### Dudas"}},
			want:     1, open: true,
		},
		{
			name:     "marca citada fuera de la segunda línea",
			comments: []c{{"fabrica", comment.Mark + "\n### Dudas: falta tu respuesta\n" + doubts.String()}},
		},
		{name: "ronda de otra cuenta con las marcas", comments: []c{{"persona", round}}},
		{name: "ronda", comments: []c{{"fabrica", factoryComment("### Fase: Humano")}, {"fabrica", round}}, want: 2, marker: doubts, valid: true, open: true},
		{name: "ronda de la cuenta del token con otras mayúsculas", comments: []c{{"Fabrica", round}}, want: 1, marker: doubts, valid: true, open: true},
		{
			name: "ronda seguida de «Falta algo en tu respuesta»",
			comments: []c{
				{"fabrica", round},
				{"persona", "D-01: Archivar"},
				{"fabrica", factoryComment("### Falta algo en tu respuesta")},
				{"fabrica", factoryComment("### Respuesta no recogida")},
				{"fabrica", factoryComment("### Falta algo en tu conflicto")},
			},
			want: 1, marker: doubts, valid: true, open: true,
		},
		{
			name:     "ronda seguida de la respuesta aplicada",
			comments: []c{{"fabrica", round}, {"fabrica", factoryComment("### Dudas resueltas")}},
			want:     1, marker: doubts, valid: true,
		},
		{
			name:     "ronda seguida de «Cerrado»",
			comments: []c{{"fabrica", closeRound}, {"fabrica", factoryComment("### Cerrado")}},
			want:     1, marker: closing, valid: true, closed: closedMerged,
		},
		{
			name:     "ronda seguida de «Cerrado sin fusionar»",
			comments: []c{{"fabrica", round}, {"fabrica", factoryComment("### Cerrado sin fusionar")}},
			want:     1, marker: doubts, valid: true, closed: closedUnmerged,
		},
		{
			name: "comentarios de la cuenta del token sin la marca",
			comments: []c{
				{"fabrica", round},
				{"fabrica", "### Cerrado\nlo cierro yo"},
				{"fabrica", "### Dudas resueltas\nD-01: Archivar"},
			},
			want: 1, marker: doubts, valid: true, open: true,
		},
		{
			name:     "la última de dos rondas",
			comments: []c{{"fabrica", round}, {"fabrica", factoryComment("### Dudas resueltas")}, {"fabrica", closeRound}},
			want:     3, marker: closing, valid: true, open: true,
		},
	}
}

func TestLastRound(t *testing.T) {
	for _, tc := range lastRoundCases() {
		t.Run(tc.name, func(t *testing.T) {
			comments := make([]github.Comment, len(tc.comments))
			for i, c := range tc.comments {
				comments[i] = github.Comment{ID: int64(i + 1), Author: c.author, Body: c.body}
			}
			r := lastRound(comments, "fabrica")
			var got int64
			if r.comment != nil {
				got = r.comment.ID
			}
			if got != tc.want || r.marker != tc.marker || r.valid != tc.valid || r.open != tc.open || r.closed != tc.closed {
				t.Errorf("lastRound = comentario %d, %+v, válida %v, abierta %v, cerrada %q; se esperaba %d, %+v, %v, %v, %q",
					got, r.marker, r.valid, r.open, r.closed, tc.want, tc.marker, tc.valid, tc.open, tc.closed)
			}
		})
	}
}

func TestRoundProblem(t *testing.T) {
	sha, head := strings.Repeat("a", 40), strings.Repeat("b", 40)
	c := &github.Comment{ID: 1}
	open := func(kind comment.RoundKind) roundInfo {
		return roundInfo{comment: c, marker: comment.Marker{Kind: kind, Issue: 1, SHA: sha}, valid: true, open: true}
	}
	applied := open(comment.RoundDoubts)
	applied.open = false
	other := open(comment.RoundDoubts)
	other.marker.Issue = 2
	conflicts := open(comment.RoundConflicts)
	conflicts.marker.DevSHA = head
	moved := "`issue-1` ya no parte de " + sha + ", el commit de la ronda"
	for _, tc := range []struct {
		name      string
		r         roundInfo
		head      string
		descends  bool
		badEditor string
		want      string
	}{
		{name: "sin ronda", head: sha, want: "no hay ningún comentario de la fábrica que abra una ronda"},
		{name: "marca mal formada", r: roundInfo{comment: c, open: true}, head: sha, want: "la marca de la última ronda está mal formada"},
		{name: "ronda ya aplicada", r: applied, head: sha, want: "la última ronda ya se aplicó"},
		{name: "ronda de otro issue", r: other, head: sha, want: "la última ronda es del issue 2, no de este"},
		{
			name: "editor sin permiso", r: open(comment.RoundDoubts), head: sha, badEditor: "ghost",
			want: "el comentario de la ronda lo ha editado @ghost, que no tiene permiso de escritura",
		},
		{name: "dudas", r: open(comment.RoundDoubts), head: sha},
		{
			name: "dudas con otro HEAD", r: open(comment.RoundDoubts), head: head,
			want: "`issue-1` ha cambiado desde la ronda (la ronda es de " + sha + " y la rama está en " + head + ")",
		},
		{
			name: "dudas con un descendiente", r: open(comment.RoundDoubts), head: head, descends: true,
			want: "`issue-1` ha cambiado desde la ronda (la ronda es de " + sha + " y la rama está en " + head + ")",
		},
		{name: "dudas sin issue-1", r: open(comment.RoundDoubts), want: moved},
		{name: "cerrar", r: open(comment.RoundClose), head: sha},
		{name: "cerrar con un descendiente", r: open(comment.RoundClose), head: head, descends: true},
		{name: "cerrar con otro HEAD", r: open(comment.RoundClose), head: head, want: moved},
		{name: "cerrar sin issue-1", r: open(comment.RoundClose), want: moved},
		{name: "fallos con un descendiente", r: open(comment.RoundFailures), head: head, descends: true},
		{name: "fallos con otro HEAD", r: open(comment.RoundFailures), head: head, want: moved},
		{name: "conflictos con otro HEAD", r: conflicts, head: head},
		{name: "conflictos sin issue-1", r: conflicts, want: moved},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := roundProblem(tc.r, 1, tc.head, tc.descends, tc.badEditor); got != tc.want {
				t.Errorf("roundProblem = %q; se esperaba %q", got, tc.want)
			}
		})
	}
}

func TestAfterAnswer(t *testing.T) {
	for _, tc := range []struct {
		kind   comment.RoundKind
		result string
		want   next
	}{
		{comment.RoundDoubts, answerPending, nextPending},
		{comment.RoundClose, answerPending, nextPending},
		{comment.RoundDoubts, answerHuman, nextHuman},
		{comment.RoundClose, answerHuman, nextHuman},
		{comment.RoundClose, answerClose, nextClose},
		{comment.RoundDoubts, answerClose, nextDiscard},
		{comment.RoundFailures, answerClose, nextNoSchema},
		{comment.RoundDoubts, "Otro", nextNoSchema},
	} {
		if got := afterAnswer(tc.kind, agent.Answer{Result: tc.result}); got != tc.want {
			t.Errorf("afterAnswer(%s, %s) = %d; se esperaba %d", tc.kind, tc.result, got, tc.want)
		}
	}
}

// pastTurns escribe en la telemetría del issue n dos vueltas normales de antes: una bien y otra que
// falla.
func pastTurns(t *testing.T, e *startEnv, n int) {
	t.Helper()
	if err := os.MkdirAll(filepath.Join(e.cfg.Dir, "issues", strconv.Itoa(n)), 0o700); err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	for _, l := range []telemetry.Line{
		telemetry.Started(n, 1, telemetry.KindNormal, now),
		telemetry.Ended(n, 1, telemetry.KindNormal, telemetry.ResultOK, "", now),
		telemetry.Started(n, 2, telemetry.KindNormal, now),
		telemetry.Ended(n, 2, telemetry.KindNormal, telemetry.ResultFailed, "rc 1", now),
	} {
		if err := e.telemetryOf(n).Append(l); err != nil {
			t.Fatal(err)
		}
	}
}

// requireNotCollected falla si la vuelta de respuesta del issue n no ha publicado, sin marca de ronda,
// «Respuesta no recogida» con el motivo reason y movido el issue a Humano, o si ha preparado algún
// sandbox o lanzado algún agente.
func requireNotCollected(t *testing.T, e *startEnv, n int, reason string) {
	t.Helper()
	want := answerWrites("comment #1: ### Respuesta no recogida", "column #1 Humano", "status #1 In review")
	if !slices.Equal(e.gh.writes, want) {
		t.Errorf("escrituras = %q\nse esperaban %q", e.gh.writes, want)
	}
	body := lastComment(e, n)
	if !strings.Contains(body, "@persona, no he recogido tus respuestas: "+reason+".") {
		t.Errorf("«Respuesta no recogida» no lleva el motivo %q:\n%s", reason, body)
	}
	if _, found, _ := comment.ParseMarker(body); found {
		t.Errorf("«Respuesta no recogida» lleva marca de ronda:\n%s", body)
	}
	if prepares, runs := countCalls(e.sbx.calls, "Prepare"), countCalls(e.sbx.calls, "Run"); prepares+runs != 0 {
		t.Errorf("%d Prepare y %d Run; no se esperaba ninguno", prepares, runs)
	}
}

// requireCountsReset falla si, con la telemetría del issue n, la cuenta del tope de vueltas o la de
// fallos seguidos no están a cero.
func requireCountsReset(t *testing.T, e *startEnv, n int) {
	t.Helper()
	lines, err := e.telemetryOf(n).Lines()
	if err != nil {
		t.Fatal(err)
	}
	if turns, failures := telemetry.TurnsSinceAnswer(lines), telemetry.ConsecutiveFailures(lines); turns != 0 || len(failures) != 0 {
		t.Errorf("tope = %d y fallos seguidos = %d; se esperaban los dos a cero", turns, len(failures))
	}
}

// Una ronda que no vale se dice con «Respuesta no recogida», sin marca y sin agente, y el issue pasa a
// Humano. La vuelta acaba bien: no cuenta como fallo y pone a cero el tope.
func TestRespondDoesNotCollectTheAnswer(t *testing.T) {
	// edited pone como editores del último comentario del issue n a logins.
	edited := func(e *startEnv, n int, logins ...string) {
		comments := e.gh.issues[n-1].comments
		e.gh.editors[comments[len(comments)-1].NodeID] = logins
	}
	for _, tc := range []struct {
		name string
		// prepare deja el issue n, con issue-1 en sha, como lo pide la prueba y devuelve el motivo.
		prepare func(t *testing.T, e *startEnv, n int, sha string) string
	}{
		{"sin ronda", func(_ *testing.T, e *startEnv, n int, _ string) string {
			e.gh.addComment(n, "fabrica", factoryComment("### Fase: Planeando"))
			return "no hay ningún comentario de la fábrica que abra una ronda"
		}},
		{"marca mal formada", func(_ *testing.T, e *startEnv, n int, sha string) string {
			e.gh.addComment(n, "fabrica", comment.Mark+"\n<!-- factory:humano:dudas:1:"+sha[:7]+" -->\n### Dudas: falta tu respuesta")
			return "la marca de la última ronda está mal formada"
		}},
		{"editada por una cuenta sin permiso", func(_ *testing.T, e *startEnv, n int, sha string) string {
			e.gh.addComment(n, "fabrica", roundBody(comment.RoundDoubts, n, sha))
			edited(e, n, "persona", "intrusa")
			return "el comentario de la ronda lo ha editado @intrusa, que no tiene permiso de escritura"
		}},
		{"editada por ghost", func(_ *testing.T, e *startEnv, n int, sha string) string {
			e.gh.addComment(n, "fabrica", roundBody(comment.RoundDoubts, n, sha))
			edited(e, n, "ghost")
			return "el comentario de la ronda lo ha editado @ghost, que no tiene permiso de escritura"
		}},
		{"ronda de otro issue", func(_ *testing.T, e *startEnv, n int, sha string) string {
			e.gh.addComment(n, "fabrica", roundBody(comment.RoundDoubts, 2, sha))
			return "la última ronda es del issue 2, no de este"
		}},
		{"issue-1 cambiada", func(t *testing.T, e *startEnv, n int, sha string) string {
			e.gh.addComment(n, "fabrica", roundBody(comment.RoundDoubts, n, sha))
			head := e.pushOn(t, issueBranch(n), issueBranch(n), "de la persona", map[string]string{"README.md": "otro\n"})
			return "`issue-1` ha cambiado desde la ronda (la ronda es de " + sha + " y la rama está en " + head + ")"
		}},
		{"issue-1 borrada", func(t *testing.T, e *startEnv, n int, sha string) string {
			e.gh.addComment(n, "fabrica", roundBody(comment.RoundClose, n, sha))
			setupGit(t, e.origin, "branch", "-D", issueBranch(n))
			return "`issue-1` ya no parte de " + sha + ", el commit de la ronda"
		}},
		{"ronda cerrar con un commit que el clon no tiene", func(_ *testing.T, e *startEnv, n int, _ string) string {
			// Como tras reclonar con issue-N reescrita: el commit de la ronda ya no está en ningún sitio.
			lost := strings.Repeat("b", 40)
			e.gh.addComment(n, "fabrica", roundBody(comment.RoundClose, n, lost))
			return "`issue-1` ya no parte de " + lost + ", el commit de la ronda"
		}},
		{"ronda fallos con un commit que el clon no tiene", func(_ *testing.T, e *startEnv, n int, _ string) string {
			lost := strings.Repeat("b", 40)
			e.gh.addComment(n, "fabrica", roundBody(comment.RoundFailures, n, lost))
			return "`issue-1` ya no parte de " + lost + ", el commit de la ronda"
		}},
		{"ronda fallos con issue-1 borrada y un commit que no está en la rama de desarrollo", func(t *testing.T, e *startEnv, n int, sha string) string {
			e.gh.addComment(n, "fabrica", roundBody(comment.RoundFailures, n, sha))
			setupGit(t, e.origin, "branch", "-D", issueBranch(n))
			return "`issue-1` ya no parte de " + sha + ", el commit de la ronda"
		}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n, sha := answerEnv(t, Options{RunOnce: true}, "")
			reason := tc.prepare(t, e, n, sha)
			pastTurns(t, e, n)
			runOnce(t, e, f, nil)

			requireNotCollected(t, e, n, reason)
			wantTurns := []string{"1 iniciada normal", "1 bien normal", "2 iniciada normal", "2 fallo normal", "3 iniciada respuesta", "3 bien respuesta"}
			if got := e.turns(t, n); !slices.Equal(got, wantTurns) {
				t.Errorf("telemetría = %q, se esperaba %q", got, wantTurns)
			}
			requireCountsReset(t, e, n)
		})
	}
}

// La persona vuelve a mover a Respondido una ronda cuya respuesta Pendiente ya se aplicó: no se
// recoge otra vez.
func TestRespondToAnAppliedRound(t *testing.T) {
	e, f, n, _ := answerEnv(t, Options{RunOnce: true}, comment.RoundDoubts)
	e.sbx.agent = answering(t, agent.AnswersDoubts, claudeOutput(pendingAnswer), sandbox.Exit{}, answerCommit)
	runOnce(t, e, f, nil)
	if col := e.gh.cardOf(n).column; col != colPending {
		t.Fatalf("tras la respuesta, el issue está en %s; se esperaba en Pendiente", col)
	}
	e.gh.putCard(n, colAnswered)
	e.gh.writes, e.sbx.calls = nil, nil
	runOnce(t, e, f, nil)

	requireNotCollected(t, e, n, "la última ronda ya se aplicó")
	want := []string{"1 iniciada respuesta", "1 bien respuesta", "2 iniciada respuesta", "2 bien respuesta"}
	if got := e.turns(t, n); !slices.Equal(got, want) {
		t.Errorf("telemetría = %q, se esperaba %q", got, want)
	}
}

// Pendiente a una ronda dudas: primero se sube el commit, después se comenta con su SHA y después se
// mueve. El sandbox se queda. La rama de desarrollo, aunque haya avanzado, no se trae.
func TestRespondAppliesPendingToDoubts(t *testing.T) {
	e, f, n, sha := answerEnv(t, Options{RunOnce: true}, comment.RoundDoubts)
	dev := e.pushOn(t, e.cfg.DevBranch, e.cfg.DevBranch, "en desarrollo", map[string]string{"otro.md": "otro\n"})
	var resolved string
	e.sbx.agent = answering(t, agent.AnswersDoubts, claudeOutput(pendingAnswer), sandbox.Exit{}, func(ctx context.Context, t *testing.T, dir string) {
		if head, err := runGit(ctx, dir, "rev-parse", "HEAD"); err != nil || head != sha {
			t.Errorf("HEAD del sandbox = %s, %v; se esperaba el de la ronda, %s", head, err, sha)
		}
		resolved = agentCommit(ctx, t, dir, "[Humano] Dudas resueltas", testFolder+"/dudas.md")
	})
	runOnce(t, e, f, nil)

	want := answerWrites("push issue-1", "comment #1: ### Dudas resueltas", "column #1 Pendiente", "status #1 Todo")
	if !slices.Equal(e.gh.writes, want) {
		t.Errorf("escrituras = %q\nse esperaban %q", e.gh.writes, want)
	}
	if body := lastComment(e, n); !strings.Contains(body, "- D-01 · Archivar") || !strings.Contains(body, "- **Commits**: "+resolved[:7]+" [Humano] Dudas resueltas") {
		t.Errorf("el comentario no lleva el texto del agente y el commit subido con su SHA corto:\n%s", body)
	}
	requireRemote(t, f, n, resolved)
	if _, err := runGit(t.Context(), e.origin, "merge-base", "--is-ancestor", dev, issueBranch(n)); err == nil {
		t.Errorf("issue-1 contiene %s: la vuelta de respuesta ha traído la rama de desarrollo", dev)
	}
	requireBoxAt(t, e, &turnCtx{issue: e.gh.issues[n-1].Issue, box: sandbox.IssueName(sandbox.Prefix(e.cfg.Repo), n)}, resolved)
	if got, want := sessionResults(t, e, n), []string{string(agent.AnswersDoubts) + " " + resultSuccess}; !slices.Equal(got, want) {
		t.Errorf("sesiones = %q, se esperaba %q", got, want)
	}
	if got, want := e.turns(t, n), []string{"1 iniciada respuesta", "1 bien respuesta"}; !slices.Equal(got, want) {
		t.Errorf("telemetría = %q, se esperaba %q", got, want)
	}
}

// Humano sin commits publica «Falta algo en tu respuesta», que deja la ronda abierta, mueve el issue
// a Humano y borra el sandbox.
func TestRespondHumanWithoutCommits(t *testing.T) {
	e, f, n, _ := answerEnv(t, Options{RunOnce: true}, comment.RoundDoubts)
	e.sbx.agent = answering(t, agent.AnswersDoubts, claudeOutput(humanAnswer), sandbox.Exit{}, nil)
	runOnce(t, e, f, nil)

	want := answerWrites("comment #1: ### Falta algo en tu respuesta", "column #1 Humano", "status #1 In review")
	if !slices.Equal(e.gh.writes, want) {
		t.Errorf("escrituras = %q\nse esperaban %q", e.gh.writes, want)
	}
	if r := lastRound(e.gh.issues[n-1].comments, "fabrica"); r.comment == nil || !r.open {
		t.Errorf("tras «Falta algo en tu respuesta» la ronda no sigue abierta: %+v", r)
	}
	if len(e.sbx.boxes) != 0 {
		t.Errorf("quedan sandboxes: %v", e.sbx.boxes)
	}
	if got, want := e.turns(t, n), []string{"1 iniciada respuesta", "1 bien respuesta"}; !slices.Equal(got, want) {
		t.Errorf("telemetría = %q, se esperaba %q", got, want)
	}
}

// La entrada de respuestas-* lleva la ronda sin marcas y los comentarios de después de cuentas con
// permiso que no son de la fábrica: también los de la cuenta del token sin la marca, que son de la
// persona.
func TestRespondInputHasTheRoundAndTheReplies(t *testing.T) {
	e, f, n, sha := answerEnv(t, Options{RunOnce: true}, "")
	// La cuenta del token tiene permiso de escritura, como en GitHub: sube a issue-N.
	e.gh.perms["fabrica"] = "write"
	e.gh.perms["jefa"] = "admin"
	e.gh.addComment(n, "persona", "D-01: antes de la ronda")
	round := roundBody(comment.RoundDoubts, n, sha)
	e.gh.addComment(n, "fabrica", round)
	for _, c := range []struct{ author, body string }{
		{"persona", "D-01: Archivar"},
		{"fabrica", "D-02: Guardar"},
		{"intrusa", "D-01: Borrar"},
		{"fabrica", factoryComment("### Respuesta no recogida")},
		{"jefa", "D-02: Aceptar"},
	} {
		e.gh.addComment(n, c.author, c.body)
	}
	e.sbx.agent = answering(t, agent.AnswersDoubts, claudeOutput(humanAnswer), sandbox.Exit{}, nil)
	runOnce(t, e, f, nil)

	in := inputs(t, e, n)[agent.AnswersDoubts]
	if in.Person != "persona" || in.Folder != testFolder || in.Round == nil {
		t.Fatalf("entrada de respuestas-dudas = %+v", in)
	}
	r := in.Round
	url := e.gh.issues[n-1].comments[1].URL
	if r.Kind != string(comment.RoundDoubts) || r.SHA != sha || r.URL != url {
		t.Errorf("ronda = %s %s %s; se esperaba dudas %s %s", r.Kind, r.SHA, r.URL, sha, url)
	}
	if r.Body != comment.Strip(round) || strings.Contains(r.Body, "<!--") || !strings.Contains(r.Body, "- [x] D-01 · Archivar") {
		t.Errorf("texto de la ronda:\n%s\nse esperaba sin marcas y con la casilla marcada", r.Body)
	}
	var replies []string
	for _, c := range r.Replies {
		replies = append(replies, c.Author+": "+c.Body)
	}
	if want := []string{"persona: D-01: Archivar", "fabrica: D-02: Guardar", "jefa: D-02: Aceptar"}; !slices.Equal(replies, want) {
		t.Errorf("posteriores = %q, se esperaban %q", replies, want)
	}
}

// Una respuesta que no cabe en la ronda es un fallo «sin esquema»: no se sube ni se comenta nada, el
// sandbox se borra y el issue se queda en Respondido. Lo ve el esquema, la comprobación en Go del
// título de Pendiente (que el esquema ve antes de Sanitize) o land, con Humano o Cerrar con commits.
func TestRespondWithAnAnswerThatDoesNotFit(t *testing.T) {
	pending := func(text string) string {
		return `{"version":1,"resultado":"Pendiente","comentario":"` + text + `\n- D-01 · Archivar"}`
	}
	for _, tc := range []struct {
		name  string
		round comment.RoundKind
		kind  agent.Kind
		out   string
	}{
		{"Humano sin el título", comment.RoundDoubts, agent.AnswersDoubts, `{"version":1,"resultado":"Humano","comentario":"### Dudas resueltas"}`},
		{"Pendiente con el título de Humano", comment.RoundDoubts, agent.AnswersDoubts, pending("### Falta algo en tu respuesta")},
		{"Pendiente que empieza por ### Cerrado", comment.RoundDoubts, agent.AnswersDoubts, pending("### Cerrado")},
		{"Pendiente que empieza por ### Cerr<!--ado", comment.RoundDoubts, agent.AnswersDoubts, pending("### Cerr<!--ado")},
		{"Pendiente que empieza por ### Falta algo en tu<!-- respuesta", comment.RoundDoubts, agent.AnswersDoubts, pending("### Falta algo en tu<!-- respuesta")},
		{"Humano con commits", comment.RoundDoubts, agent.AnswersDoubts, humanAnswer},
		{"Cerrar con commits", comment.RoundClose, agent.AnswersClose, closeAnswer},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n, sha := answerEnv(t, Options{RunOnce: true}, tc.round)
			e.sbx.agent = answering(t, tc.kind, claudeOutput(tc.out), sandbox.Exit{}, answerCommit)
			runOnce(t, e, f, nil)
			requireUntouched(t, e, f, n, sha)
			if got, want := sessionResults(t, e, n), []string{string(tc.kind) + " " + resultNoSchema}; !slices.Equal(got, want) {
				t.Errorf("sesiones = %q, se esperaba %q", got, want)
			}
			if got, want := e.turns(t, n), []string{"1 iniciada respuesta", "1 fallo respuesta"}; !slices.Equal(got, want) {
				t.Errorf("telemetría = %q, se esperaba %q", got, want)
			}
			requireTurnEnd(t, e, n, telemetry.ResultFailed, resultNoSchema)
		})
	}
}

// Una sesión que falla tras un commit no deja nada: ni el commit, ni un comentario, ni el sandbox. El
// issue sigue en Respondido y, en la vuelta siguiente, la ronda sigue valiendo.
func TestRespondWithAFailedSession(t *testing.T) {
	e, f, n, sha := answerEnv(t, Options{RunOnce: true}, comment.RoundDoubts)
	e.sbx.agent = answering(t, agent.AnswersDoubts, "", sandbox.Exit{Code: 1}, answerCommit)
	runOnce(t, e, f, nil)
	requireUntouched(t, e, f, n, sha)
	requireTurnEnd(t, e, n, telemetry.ResultFailed, "rc 1")

	e.gh.writes = nil
	e.sbx.agent = answering(t, agent.AnswersDoubts, claudeOutput(pendingAnswer), sandbox.Exit{}, nil)
	runOnce(t, e, f, nil)
	// El issue status ya es el de Respondido.
	want := []string{"label #1 +" + workingLabel, "comment #1: ### Dudas resueltas", "column #1 Pendiente", "status #1 Todo", "label #1 -" + workingLabel}
	if !slices.Equal(e.gh.writes, want) {
		t.Errorf("escrituras de la vuelta siguiente = %q\nse esperaban %q", e.gh.writes, want)
	}
	want = []string{"1 iniciada respuesta", "1 fallo respuesta", "2 iniciada respuesta", "2 bien respuesta"}
	if got := e.turns(t, n); !slices.Equal(got, want) {
		t.Errorf("telemetría = %q, se esperaba %q", got, want)
	}
}

// Con la cuota agotada en respuestas-dudas tras un commit, no se sube nada, el sandbox se borra, la
// vuelta acaba con cuota (no cortada) y la etiqueta se quita; con --run-once, Run devuelve errQuota
// sin esperar.
func TestRespondWithTheQuotaExhausted(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e, f, n, sha := answerEnv(t, Options{RunOnce: true}, comment.RoundDoubts)
		e.sbx.agent = answering(t, agent.AnswersDoubts, quotaOutput, sandbox.Exit{}, answerCommit)
		begin := time.Now()
		runOnce(t, e, f, errQuota)
		requireNoWait(t, e, begin)
		requireUntouched(t, e, f, n, sha)
		if got, want := e.turns(t, n), []string{"1 iniciada respuesta", "1 cuota respuesta"}; !slices.Equal(got, want) {
			t.Errorf("telemetría = %q, se esperaba %q", got, want)
		}
	})
}

// Sin --run-once, tras una vuelta de respuesta con la cuota agotada Run espera con su backoff y hace
// otra.
func TestRunWaitsAfterTheQuotaInAnAnswer(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e, f, n, sha := answerEnv(t, Options{}, comment.RoundDoubts)
		e.sbx.agent = answering(t, agent.AnswersDoubts, quotaOutput, sandbox.Exit{}, answerCommit)
		stop := runInBackground(t, f)
		synctest.Wait()
		<-time.After(time.Minute)
		synctest.Wait()
		stop()
		if got, want := waitsOf(e.logs.String(), "vuelta sin terminar"), []string{"1m0s", "2m0s"}; !slices.Equal(got, want) {
			t.Errorf("esperas de Run = %q, se esperaban %q", got, want)
		}
		want := []string{"1 iniciada respuesta", "1 cuota respuesta", "2 iniciada respuesta", "2 cuota respuesta"}
		if got := e.turns(t, n); !slices.Equal(got, want) {
			t.Errorf("telemetría = %q, se esperaba %q", got, want)
		}
		requireRemote(t, f, n, sha)
	})
}

// Una ronda cerrar vale con issue-1 en un descendiente de su commit: respuestas-cerrar parte de él.
// gitArgs es un proc.Runner que apunta en args los argumentos de cada orden git que lanza.
type gitArgs struct {
	proc.Runner
	args *[]string
}

func (r gitArgs) Run(ctx context.Context, c proc.Cmd) (proc.Result, error) {
	if c.Name == "git" {
		*r.args = append(*r.args, strings.Join(c.Args, " "))
	}
	return r.Runner.Run(ctx, c)
}

// La regla del SHA de dudas es el mismo commit: si issue-N ha avanzado, no se mira si desciende de
// la ronda (sin el commit en el clon, IsAncestor daría error). En cerrar, sí.
func TestRespondLooksForTheDescendantOnlyWhereItCounts(t *testing.T) {
	for _, tc := range []struct {
		kind     comment.RoundKind
		descends bool // si se mira que issue-1 desciende del commit de la ronda
	}{
		{comment.RoundDoubts, false},
		{comment.RoundClose, true},
	} {
		t.Run(string(tc.kind), func(t *testing.T) {
			e, f, n, _ := answerEnv(t, Options{RunOnce: true}, tc.kind)
			e.pushOn(t, issueBranch(n), issueBranch(n), "de la persona", map[string]string{"README.md": "otro\n"})
			var args []string
			f.repo = git.Open(gitArgs{Runner: f.run, args: &args}, e.clone, e.cfg.DevBranch, e.cfg.Token, *e.cfg.GitAuthor)
			e.sbx.agent = answering(t, agent.AnswersClose, claudeOutput(humanAnswer), sandbox.Exit{}, nil)
			runOnce(t, e, f, nil)
			looked := slices.ContainsFunc(args, func(a string) bool {
				return strings.HasPrefix(a, "merge-base --is-ancestor") || strings.HasPrefix(a, "rev-parse --verify --quiet")
			})
			if looked != tc.descends {
				t.Errorf("órdenes git = %q; mira si desciende = %v, se esperaba %v", args, looked, tc.descends)
			}
		})
	}
}

func TestRespondToACloseRoundWithADescendant(t *testing.T) {
	e, f, n, _ := answerEnv(t, Options{RunOnce: true}, comment.RoundClose)
	head := e.pushOn(t, issueBranch(n), issueBranch(n), "retoque de la persona", map[string]string{"README.md": "retocado\n"})
	changes := `{"version":1,"resultado":"Pendiente","comentario":"### Cambios pedidos\n- retocar el saludo"}`
	e.sbx.agent = answering(t, agent.AnswersClose, claudeOutput(changes), sandbox.Exit{}, func(ctx context.Context, t *testing.T, dir string) {
		if got, err := runGit(ctx, dir, "rev-parse", "HEAD"); err != nil || got != head {
			t.Errorf("HEAD del sandbox = %s, %v; se esperaba %s", got, err, head)
		}
	})
	runOnce(t, e, f, nil)
	if want := answerWrites("comment #1: ### Cambios pedidos", "column #1 Pendiente", "status #1 Todo"); !slices.Equal(e.gh.writes, want) {
		t.Errorf("escrituras = %q\nse esperaban %q", e.gh.writes, want)
	}
	if kind := inputs(t, e, n)[agent.AnswersClose].Round; kind == nil || kind.Kind != string(comment.RoundClose) {
		t.Errorf("ronda de la entrada de respuestas-cerrar = %+v", kind)
	}
}

// Una ronda fallos sin issue-N vale si origin/<rama>, sobre la que se abrió, parte de su commit: con
// «Reintentar», el issue vuelve a Pendiente, y la vuelta normal siguiente creará la rama.
func TestRespondToAFailuresRoundWithoutTheIssueBranch(t *testing.T) {
	e, f, n, _ := answerEnv(t, Options{RunOnce: true}, "")
	dev := setupGit(t, e.origin, "rev-parse", e.cfg.DevBranch)
	e.gh.addComment(n, "fabrica", comment.Round(comment.Marker{Kind: comment.RoundFailures, Issue: n, SHA: dev},
		"Fallos: falta tu ayuda", "persona", "falla.\n\n- [x] Reintentar\n- [ ] Cerrarlo sin fusionar"))
	setupGit(t, e.origin, "branch", "-D", issueBranch(n))
	e.pushOn(t, e.cfg.DevBranch, e.cfg.DevBranch, "en desarrollo", map[string]string{"otro.md": "otro\n"})
	runOnce(t, e, f, nil)
	if want := answerWrites("comment #1: ### Reintentar", "column #1 Pendiente", "status #1 Todo"); !slices.Equal(e.gh.writes, want) {
		t.Errorf("escrituras = %q\nse esperaban %q", e.gh.writes, want)
	}
	if got, want := e.turns(t, n), []string{"1 iniciada respuesta", "1 bien respuesta"}; !slices.Equal(got, want) {
		t.Errorf("telemetría = %q, se esperaba %q", got, want)
	}
}

func TestCloseCommitsAndMergeDiff(t *testing.T) {
	newer := git.Commit{SHA: strings.Repeat("a", 40), Subject: "feat(#1): un issue"}
	older := git.Commit{SHA: strings.Repeat("c", 40), Subject: "feat(#1): un issue"}
	other := git.Commit{SHA: strings.Repeat("b", 40), Subject: "feat(#2): otro issue"}
	if got := closeCommits([]git.Commit{other}, 1); len(got) != 0 {
		t.Errorf("closeCommits = %q; no se esperaba ninguno entre los de otro issue", got)
	}
	if got, want := closeCommits([]git.Commit{other, newer, older}, 1), []string{newer.SHA, older.SHA}; !slices.Equal(got, want) {
		t.Errorf("closeCommits = %q; se esperaban los feat(#1) del más nuevo al más viejo, %q", got, want)
	}
	telemetryPath := testFolder + "/telemetria.jsonl"
	for _, tc := range []struct {
		name string
		diff []string
		want []string
	}{
		{"sin diferencias", nil, nil},
		{"solo la telemetría", []string{telemetryPath}, nil},
		{"con otro fichero", []string{telemetryPath, "README.md"}, []string{"README.md"}},
		{"otra telemetría", []string{"agents_plans/2-otro/telemetria.jsonl"}, []string{"agents_plans/2-otro/telemetria.jsonl"}},
	} {
		if got := mergeDiff(tc.diff, telemetryPath); !slices.Equal(got, tc.want) {
			t.Errorf("%s: mergeDiff = %q; se esperaba %q", tc.name, got, tc.want)
		}
	}
}
