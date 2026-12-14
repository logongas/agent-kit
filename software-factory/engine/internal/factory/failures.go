package factory

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"

	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/infra"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/workspace"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/agent"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/comment"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/telemetry"
)

// recordTurn escribe la línea final de la vuelta t, que ha acabado con err, ya pasado por
// asFailure, y devuelve lo que ve Run: bien y nil si ha ido bien; fallo con su motivo y nil con un
// *infra.Failure, porque para el bucle la vuelta ha terminado, después de abrir la ronda fallos si el
// issue llega a fallos_max fallos seguidos; cuota y infra.ErrQuota con la cuota agotada. Con la parada o
// infra.ErrWouldWait no escribe nada y devuelve err: abandon escribe cortada.
func (f *factory) recordTurn(ctx context.Context, t *turnCtx, err error) error {
	if err == nil {
		return t.end(telemetry.ResultOK, "")
	}
	if errors.Is(err, infra.ErrQuota) {
		if err := t.end(telemetry.ResultQuota, ""); err != nil {
			return err
		}
		return infra.ErrQuota
	}
	fail, ok := errors.AsType[*infra.Failure](err)
	if !ok || infra.Classify(err) != infra.ClassIssue {
		return err
	}
	t.log.Warn("vuelta fallida", "motivo", fail.Reason)
	if err := t.end(telemetry.ResultFailed, fail.Reason); err != nil {
		return err
	}
	// La vuelta ya ha terminado: si la ronda no se puede abrir, lo intentará la siguiente que falle,
	// porque la cuenta sigue en fallos_max. Solo suben la parada y infra.ErrWouldWait, y abandon no escribe
	// cortada, porque la línea final ya está.
	err = f.failuresRound(ctx, t)
	if err != nil && infra.Classify(err) == infra.ClassIssue {
		t.log.Error("no se ha podido abrir la ronda fallos", "err", err)
		return nil
	}
	return err
}

// reasonAfterCut es el motivo del fallo de la vuelta que no lanza nada porque la anterior se cortó
// por una caída con fallos_max fallos seguidos (afterCut). Distinto de telemetry.ReasonCut: si no, la
// vuelta siguiente vería otra vez una cortada al final y volvería a abrir la ronda.
const reasonAfterCut = "no se lanza el agente: la vuelta anterior se cortó con fallos_max fallos seguidos"

// afterCut da el fallo de la vuelta t si el issue lleva fallos_max fallos seguidos y el último es
// una vuelta cortada por una caída: esa vuelta nunca llegó a recordTurn, que es quien abre la ronda
// fallos, y una vuelta que tumba el Engine cada vez se repetiría para siempre. Con el fallo,
// recordTurn escribe la línea y abre la ronda sin agente. Tras cualquier ronda fallos el último
// fallo es una línea fallo, así que la vuelta que aplica la respuesta no la vuelve a abrir. Va
// antes que respond, también antes que resumeCut, por si lo que tumba el Engine es terminar un
// cierre cortado; la línea es fallo y no bien, así que closedLater sigue viendo el cierre como
// cortado.
func (f *factory) afterCut(t *turnCtx) error {
	lines, err := t.tel.Lines()
	if err != nil {
		return err
	}
	failures := telemetry.ConsecutiveFailures(lines)
	if len(failures) < f.cfg.MaxFailures || failures[len(failures)-1].Reason != telemetry.ReasonCut {
		return nil
	}
	return &infra.Failure{Reason: reasonAfterCut}
}

// failuresRound abre la ronda fallos si el issue de la vuelta t, que acaba de escribir su línea
// fallo, lleva fallos_max fallos seguidos según su telemetría: una fila por fallo, lo último de la
// salida de la última sesión de esas vueltas y, si la vuelta aplicaba una respuesta sin haber
// escrito nada de ella en GitHub, la ronda cuyas respuestas no se han aplicado (t.roundURL). La
// marca lleva el SHA de la rama del issue en GitHub, que ya tiene todo lo subido en la vuelta, o el
// de la rama de desarrollo si la persona la ha borrado: la vuelta siguiente la vuelve a crear desde
// ahí.
func (f *factory) failuresRound(ctx context.Context, t *turnCtx) error {
	lines, err := t.tel.Lines()
	if err != nil {
		return err
	}
	failures := telemetry.ConsecutiveFailures(lines)
	if len(failures) < f.cfg.MaxFailures {
		return nil
	}
	n := t.issue.Number
	branch, sha, err := f.failuresBranch(ctx, n)
	if err != nil {
		return err
	}
	t.log.Warn("fallos seguidos: se abre la ronda fallos", "fallos", len(failures))
	round := f.texts.FailuresRound(comment.FailuresData{
		Marker:    comment.Marker{Kind: comment.RoundFailures, Issue: n, SHA: sha},
		Person:    f.cfg.Person,
		Branch:    branch,
		Max:       f.cfg.MaxFailures,
		Rows:      failureRows(failures, lines),
		AnswerURL: t.roundURL,
		Last:      f.lastOutput(t, failures, lines),
	})
	return f.openRound(ctx, t, round)
}

// failuresBranch son la rama del issue n que nombra la ronda fallos y el SHA de su marca: el de la
// rama en GitHub o, sin ella, el de la rama de desarrollo. Con varias ramas del issue, que es un fallo
// del que la ronda tiene que sacarlo, branch es "" y el SHA, también el de desarrollo.
func (f *factory) failuresBranch(ctx context.Context, n int) (branch, sha string, err error) {
	branch, err = f.ws.Branch(ctx, n)
	if err != nil && !errors.Is(err, workspace.ErrSeveralBranches) {
		return "", "", err
	}
	if branch != "" {
		if sha, err = f.ws.RemoteSHA(ctx, branch); err != nil || sha != "" {
			return branch, sha, err
		}
	}
	sha, err = f.ws.RemoteSHA(ctx, f.cfg.DevBranch)
	return branch, sha, err
}

// failureRows son las filas de la ronda fallos de failures, las líneas de ConsecutiveFailures: cada
// una con la última sesión de su vuelta en lines, si la tuvo.
func failureRows(failures, lines []telemetry.Line) []comment.FailureRow {
	rows := make([]comment.FailureRow, len(failures))
	for i, l := range failures {
		rows[i] = comment.FailureRow{Turn: l.Turn, Date: l.Date, Reason: l.Reason}
		if s, ok := lastSession(lines, []int{l.Turn}); ok {
			rows[i].Session = s.Session
		}
	}
	return rows
}

// lastSession es la última línea de sesión de agente de lines de una de las vueltas turns.
func lastSession(lines []telemetry.Line, turns []int) (telemetry.Line, bool) {
	for _, l := range slices.Backward(lines) {
		if l.Where == telemetry.WhereSandbox && slices.Contains(turns, l.Turn) {
			return l, true
		}
	}
	return telemetry.Line{}, false
}

// lastOutput es lo último de la salida de la última sesión de las vueltas de failures: su texto.txt,
// el último mensaje del agente, o si está vacío su agent-sandbox.log. Sin ninguna sesión, nada. Si
// no se puede leer, la ronda sale sin ella.
func (f *factory) lastOutput(t *turnCtx, failures, lines []telemetry.Line) comment.LastOutput {
	turns := make([]int, len(failures))
	for i, l := range failures {
		turns[i] = l.Turn
	}
	s, ok := lastSession(lines, turns)
	if !ok {
		return comment.LastOutput{}
	}
	dir := filepath.Join(f.dirs.issues, strconv.Itoa(t.issue.Number), "sesiones", sessionName(sessionKind(s.Session), s.Date))
	out := comment.LastOutput{Turn: s.Turn, Session: s.Session}
	for _, name := range []string{sessionText, sessionLog} {
		data, err := os.ReadFile(filepath.Clean(filepath.Join(dir, name)))
		if err != nil && !errors.Is(err, fs.ErrNotExist) {
			t.log.Warn("no se puede leer la salida de la sesión para la ronda fallos", "err", err)
		}
		if out.Text = strings.TrimSpace(string(data)); out.Text != "" {
			break
		}
	}
	return out
}

// sessionKind es el tipo de agente de la sesión name de una línea de telemetría: el propio name, o
// el agente de fase si es el skill de una fase.
func sessionKind(name string) agent.Kind {
	if kind := agent.Kind(name); slices.Contains(agent.Kinds(), kind) {
		return kind
	}
	return agent.Phase
}

// topeRound abre la ronda del tope de vueltas si el issue de la vuelta t ha llegado a tope_vueltas
// vueltas normales buenas desde la última respuesta, contadas con su telemetría, y dice si la ha
// abierto: la vuelta acaba ahí, bien. Va después del Fetch de ensureIssueBranch, así que la marca
// lleva el SHA de origin/<rama del issue> de ahora, también si la persona ha subido algo. La fase y el
// motivo salen del último «### Fase» de la fábrica; sin ninguno, la fase es la columna.
func (f *factory) topeRound(ctx context.Context, t *turnCtx) (bool, error) {
	lines, err := t.tel.Lines()
	if err != nil {
		return false, err
	}
	turns := telemetry.TurnsSinceAnswer(lines)
	if turns < f.cfg.MaxTurns {
		return false, nil
	}
	n := t.issue.Number
	branch, err := f.ws.Branch(ctx, n)
	if err != nil {
		return false, err
	}
	sha, err := f.ws.RevParse(ctx, "refs/remotes/origin/"+branch)
	if err != nil {
		return false, fmt.Errorf("leer origin/%s: %w", branch, err)
	}
	comments, err := f.issues.Comments(ctx, n)
	if err != nil {
		return false, err
	}
	phase, reason, found := t.column, "", false
	for _, c := range comments {
		if !comment.IsFactory(c.Body, c.Author, f.issues.Account().Login) {
			continue
		}
		if p, r, ok := comment.PhaseChangeOf(c.Body); ok {
			phase, reason, found = p, r, true
		}
	}
	if !found {
		// No debería pasar tras tope_vueltas vueltas buenas, y el texto de la ronda necesita un motivo.
		reason = "no hay ningún comentario «### Fase» de la fábrica"
		t.log.Warn("ronda del tope sin «### Fase»: la fase es la columna del issue", "columna", t.column)
	}
	t.log.Info("tope de vueltas: se abre su ronda", "vueltas", turns)
	round := f.texts.TopeRound(comment.TopeData{
		Marker: comment.Marker{Kind: comment.RoundDoubts, Issue: n, SHA: sha},
		Person: f.cfg.Person,
		Branch: branch,
		Turns:  f.cfg.MaxTurns,
		Phase:  phase,
		Reason: reason,
	})
	return true, f.openRound(ctx, t, round)
}

// Las casillas de las rondas fallos y conflictos, como las escriben sus plantillas: la de seguir y la
// de descartar, que lleva detrás qué pasa con la rama del issue.
const (
	boxRetry    = "Reintentar"
	boxResolved = "Ya está resuelto"
	boxDiscard  = "Cerrarlo sin fusionar"
)

// Lo que dice boxAnswer cuando la respuesta no tiene una sola casilla.
const (
	noBoxes   = "no hay ninguna casilla marcada"
	bothBoxes = "están marcadas las dos casillas"
)

// boxAnswer lee lo que ha marcado la persona en body, el comentario de una ronda fallos o
// conflictos: proceed es la casilla de seguir (boxRetry o boxResolved), y la otra
// es boxDiscard. ok es solo proceed; discard, solo boxDiscard; con ninguna o con las dos, problem
// dice cuál de los dos casos es (noBoxes o bothBoxes).
func boxAnswer(body, proceed string) (ok, discard bool, problem string) {
	for _, text := range comment.Checked(body) {
		switch {
		case text == proceed:
			ok = true
		case strings.HasPrefix(text, boxDiscard):
			discard = true
		}
	}
	switch {
	case ok && discard:
		return false, false, bothBoxes
	case !ok && !discard:
		return false, false, noBoxes
	}
	return ok, discard, ""
}

// applyFailures aplica sin agente la respuesta a la ronda fallos r: con
// «Reintentar», el comentario Retry y Pendiente; con «Cerrarlo sin fusionar», el descarte; con
// ninguna o las dos, «Falta algo en tu respuesta» y Humano con la misma ronda. La vuelta acaba bien
// en los tres casos, así que la cuenta de fallos empieza de cero. Sin la rama del issue, con «Reintentar» la
// crea la vuelta siguiente.
func (f *factory) applyFailures(ctx context.Context, t *turnCtx, r round) error {
	ok, discard, problem := boxAnswer(r.Comment.Body, boxRetry)
	switch {
	case discard:
		return f.discard(ctx, t, r.Comment.URL)
	case !ok:
		return f.missingAnswer(ctx, t, r, problem)
	}
	t.log.Info("reintentar: el issue vuelve a Pendiente")
	if err := f.publishAnswer(ctx, t, f.texts.Retry(comment.RetryData{RoundURL: r.Comment.URL})); err != nil {
		return err
	}
	return f.move(ctx, t, colPending)
}

// missingAnswer publica «Falta algo en tu respuesta» de la ronda r, fallos o conflictos, que tiene
// ninguna casilla marcada o las dos (problem, de boxAnswer), y mueve el issue a Humano con la misma
// ronda.
func (f *factory) missingAnswer(ctx context.Context, t *turnCtx, r round, problem string) error {
	t.log.Info("respuesta sin una sola casilla", "ronda", r.Marker.Kind, "motivo", problem)
	missing := f.texts.MissingAnswer(comment.MissingData{
		Person:   f.cfg.Person,
		RoundURL: r.Comment.URL,
		Kind:     r.Marker.Kind,
		Both:     problem == bothBoxes,
	})
	if err := f.publishAnswer(ctx, t, missing); err != nil {
		return err
	}
	return f.move(ctx, t, colHuman)
}
