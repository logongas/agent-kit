package factory

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/infra"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/issues"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/workspace"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/agent"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/comment"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/telemetry"
)

// round es lo que lee readRound: la última ronda y, si se puede recoger, lo que hace falta para ver
// si vale y para el agente.
type round struct {
	issues.Round
	// cut es la ronda desde la que se mira el cierre o el descarte cortado (resumeCut): la última o, si
	// es fallos, la última que no es fallos (la primera fallos si no hay otra), con closed contado
	// hasta el final. Las rondas fallos que abren las vueltas que no consiguen terminar un cierre
	// cortado no lo tapan.
	cut       issues.Round
	head      string          // el de issueHead: el de la rama del issue, o el de desarrollo en fallos sin ella; "" sin ella
	descends  bool            // head desciende del SHA de la marca; solo donde lo mira roundProblem
	badEditor string          // el primer editor del comentario de la ronda sin permiso de escritura
	replies   []agent.Comment // los comentarios posteriores de cuentas con permiso que no son de la fábrica
}

// next es lo que se hace con la respuesta de respuestas-*.
type next int

const (
	nextPending  next = iota // a Pendiente
	nextHuman                // a Humano con la misma ronda
	nextClose                // cierre con fusión
	nextDiscard              // descarte, cerrar sin fusionar
	nextNoSchema             // la respuesta no cabe en la ronda: fallo de esquema
)

// respond es la vuelta de respuesta de un issue en Respondido: lee la ronda y, si vale, aplica lo
// que ha respondido la persona. No trae la rama de desarrollo ni crea la rama del issue: si no
// existe, la ronda no cuadra. Devuelve cómo acaba, y la línea final la escribe recordTurn; una
// respuesta que no se recoge acaba bien, porque no es un fallo de la fábrica.
func (f *factory) respond(ctx context.Context, t *turnCtx) error {
	n := t.issue.Number
	if err := f.ws.Fetch(ctx); err != nil {
		return err
	}
	// La persona ha podido subir a la rama del issue: el worktree, si lo hay, se pone al día antes de
	// leer nada de él.
	switch _, err := f.ws.Worktree(ctx, n); {
	case err == nil:
		if err := f.pullWorktree(ctx, n); err != nil {
			return err
		}
	case !errors.Is(err, workspace.ErrNotFound):
		return err
	}
	// Sin la rama del issue no hay carpeta: la ronda no cuadra. El fallo de varias ramas o de varias
	// carpetas de planes se aplaza hasta leer la ronda: una ronda fallos se aplica sin carpeta, y es
	// así como la persona sale de ese mismo fallo. Cualquier otro error falla ya.
	var folderFail *infra.Failure
	branch, exists, err := f.issueExists(ctx, t)
	if err == nil && exists {
		err = f.findFolder(ctx, t)
	}
	if err != nil && !errors.As(err, &folderFail) {
		return err
	}
	r, err := f.readRound(ctx, t, branch, exists)
	if err != nil {
		return err
	}
	if folderFail != nil {
		if !r.Valid || r.Marker.Kind != comment.RoundFailures {
			return folderFail
		}
		t.log.Info("la ronda fallos se aplica sin carpeta del issue", "motivo", folderFail.Reason)
		t.folderFail = folderFail
	}
	// Antes que nada más, el cierre o el descarte cortado, sin agente ni respuestas: la rama del
	// issue puede estar ya borrada.
	if cut, err := f.resumeCut(ctx, t, r.cut, branch, exists); err != nil || cut {
		return err
	}
	if problem := roundProblem(r.Round, n, branch, r.head, r.descends, r.badEditor); problem != "" {
		return f.notCollected(ctx, t, problem)
	}
	t.roundURL = r.Comment.URL
	switch r.Marker.Kind {
	case comment.RoundConflicts:
		return f.applyConflict(ctx, t, r)
	case comment.RoundFailures:
		return f.applyFailures(ctx, t, r)
	}
	return f.answer(ctx, t, r)
}

// resumeCut termina el cierre o el descarte que se cortó tras la ronda r, sin agente ni respuestas,
// y dice si lo era: después de la ronda ya hay «Cerrado» o «Cerrado sin fusionar» de un cierre que
// no terminó (closedLater), o es una ronda cerrar cuya fusión ya está subida (pushedClose). La
// fábrica publica los dos comentarios con el worktree y las ramas ya recogidos, así que tras ellos
// solo falta el issue. branch y exists son los de issueExists.
func (f *factory) resumeCut(ctx context.Context, t *turnCtx, r issues.Round, branch string, exists bool) (bool, error) {
	if r.Closed != "" {
		lines, err := t.tel.Lines()
		if err != nil {
			return false, fmt.Errorf("leer la telemetría del issue: %w", err)
		}
		// Antes de pushedClose: el feat(#N) de ese cierre también es posterior a su ronda cerrar.
		if closedLater(lines, r.ClosedAt) {
			t.log.Info("el cierre de después de la ronda terminó: el issue se ha reabierto", "comentario", r.Closed)
			return false, nil
		}
		reason := issues.CloseCompleted
		if r.Closed == issues.ClosedUnmerged {
			reason = issues.CloseNotPlanned
		}
		t.log.Info("cierre cortado después de su comentario: se termina", "comentario", r.Closed)
		return true, f.closeOut(ctx, t, reason)
	}
	if !r.Valid || r.Marker.Kind != comment.RoundClose || r.Marker.Issue != t.issue.Number {
		return false, nil
	}
	feat, err := f.pushedClose(ctx, t, r.Marker.SHA)
	if err != nil || feat == "" {
		return false, err
	}
	// Sin carpeta no se puede repetir close, y «Reintentar» llevaría a Pendiente un issue ya
	// fusionado.
	if t.folderFail != nil {
		return false, t.folderFail
	}
	return f.finishPushed(ctx, t, feat, branch, exists)
}

// noPublish es la verificación del close que solo termina un cierre ya subido: con el squash
// publicado, git-manager no la lanza y solo recoge; si no lo está, falla y no sube nada.
func noPublish() string { return "false" }

// finishPushed termina el cierre cuya fusión, feat, ya está en la rama de desarrollo y que se cortó
// antes de «Cerrado», y dice si lo era. close se puede repetir: con su squash publicado solo recoge
// el worktree y las ramas, sin tocar la de origin si alguien ha subido a ella después. Sin la rama en
// GitHub (exists) no hay nada con lo que comparar la fusión: close la borra después de subirla.
func (f *factory) finishPushed(ctx context.Context, t *turnCtx, feat, branch string, exists bool) (bool, error) {
	n := t.issue.Number
	if !exists {
		t.log.Info("cierre cortado después del push: se termina", "fusión", feat)
		return true, f.finishMerged(ctx, t, feat, branch)
	}
	// close necesita el worktree o la rama local.
	if _, err := f.ws.Start(ctx, n, t.issue.Title); err != nil {
		return false, err
	}
	closed, err := f.ws.Close(ctx, n, closeMessage(t), f.closeFiles(t), noPublish, nil)
	switch {
	case errors.Is(err, workspace.ErrBaseOutside), errors.Is(err, workspace.ErrVerifyFailed):
		// feat no es la fusión de la rama como está ahora: no era un cierre cortado.
		return false, nil
	case errors.Is(err, workspace.ErrNothingToMerge):
		// Todo lo de la rama está ya en la de desarrollo: la fusión es feat, aunque no sea de close.
		t.log.Info("la rama del issue ya está entera en la de desarrollo: se termina el cierre", "fusión", feat)
		return true, f.finishMerged(ctx, t, feat, branch)
	case err != nil:
		return false, pushFailure(err)
	}
	t.log.Info("cierre cortado después del push: se termina", "fusión", closed.Squash)
	return true, f.finishClose(ctx, t, closed)
}

// finishMerged termina el cierre de un issue sin nada que fusionar, con feat como su fusión: borra lo
// que quede de su worktree y sus ramas, que close no recoge, y acaba como el cierre.
func (f *factory) finishMerged(ctx context.Context, t *turnCtx, feat, branch string) error {
	if _, err := f.ws.Remove(ctx, t.issue.Number, false); err != nil {
		return err
	}
	return f.finishClose(ctx, t, workspace.Closed{Squash: feat, Rama: branch})
}

// closedLater dice si en lines, la telemetría del issue, hay una vuelta de respuesta acabada en
// bien después de at, la fecha en GitHub de un «Cerrado» o «Cerrado sin fusionar»: ese cierre llegó
// hasta Close, que va lo último, y si el issue sigue abierto es que se ha reabierto. En un cierre o
// un descarte cortado no la hay: toda vuelta de respuesta empieza por terminarlo (resumeCut) y, si
// no lo consigue, falla. El margen issues.ClockSkew, hacia atrás, deja entrar la línea de la propia vuelta
// del cierre con el reloj de la máquina por detrás del de GitHub; la de una vuelta anterior queda
// fuera, porque entre vueltas hay readDelay. No lo ve si la telemetría no lo cuenta: un cierre que
// termina la limpieza, una caída entre Close y la línea final, un corte cerrado a mano o la
// telemetría perdida; entonces el issue reabierto se vuelve a cerrar, y esa vuelta deja su bien.
func closedLater(lines []telemetry.Line, at time.Time) bool {
	return slices.ContainsFunc(lines, func(l telemetry.Line) bool {
		return l.Session == telemetry.SessionTurn && l.TurnKind == telemetry.KindAnswer &&
			l.Result == telemetry.ResultOK && l.Date.After(at.Add(-issues.ClockSkew))
	})
}

// pushedClose mira, en el clon ya traído, si la fusión de la ronda cerrar del commit roundSHA puede
// estar ya en origin/<rama>: devuelve el feat(#N) más nuevo de roundSHA..origin/<rama>, que así es
// posterior a la ronda y no el de un cierre anterior de un issue reabierto, o "" si no hay ninguno.
// Un commit de ronda que el clon no tiene no tiene nada posterior (ADR-06 de
// agents_wiki/software-factory/managers/workspace/ADR.md).
func (f *factory) pushedClose(ctx context.Context, t *turnCtx, roundSHA string) (string, error) {
	known, err := f.ws.HasCommit(ctx, roundSHA)
	if err != nil {
		return "", fmt.Errorf("mirar si el clon tiene el commit de la ronda: %w", err)
	}
	if !known {
		return "", nil
	}
	devLog, err := f.ws.Log(ctx, roundSHA+"..refs/remotes/origin/"+f.cfg.DevBranch)
	if err != nil {
		return "", fmt.Errorf("leer los commits de la rama de desarrollo desde la ronda: %w", err)
	}
	for _, c := range devLog {
		if featIssue(c.Subject) == t.issue.Number {
			return c.SHA, nil
		}
	}
	return "", nil
}

// readRound lee la última ronda del issue de la vuelta; branch y exists son los de issueExists. Solo
// con una ronda de este issue que se entiende y sigue abierta lee además las ediciones de su
// comentario, la rama del issue y los comentarios posteriores: sin ella roundProblem ya tiene el
// motivo, y un cierre o descarte cortado se termina sin leer las respuestas.
func (f *factory) readRound(ctx context.Context, t *turnCtx, branch string, exists bool) (round, error) {
	comments, err := f.issues.Comments(ctx, t.issue.Number)
	if err != nil {
		return round{}, err
	}
	r := round{Round: issues.LastRound(comments, f.issues.Account().Login)}
	r.cut = r.Round
	if r.Valid && r.Marker.Kind == comment.RoundFailures {
		r.cut = issues.ScanRounds(comments, f.issues.Account().Login, comment.RoundFailures)
	}
	if !r.Valid || !r.Open || r.Marker.Issue != t.issue.Number {
		return r, nil
	}
	if r.badEditor, err = f.badEditor(ctx, t, r.Comment.NodeID); err != nil {
		return round{}, err
	}
	if r.head, r.descends, err = f.issueHead(ctx, t.issue.Number, r.Marker, branch, exists); err != nil {
		return round{}, err
	}
	after := slices.IndexFunc(comments, func(c issues.Comment) bool { return c.ID == r.Comment.ID })
	r.replies, err = f.replies(ctx, t, comments[after+1:])
	return r, err
}

// roundProblem dice por qué no se puede recoger la ronda r del issue issue, con el motivo de
// «Respuesta no recogida», o "" si se puede. branch es la rama del issue, head el de issueHead,
// descends si desciende del SHA de la marca y badEditor, el primer editor del comentario sin permiso.
// closed no es un problema: respond lo mira antes. Sin la rama del issue (head vacío) la ronda no
// cuadra, y el motivo es el de un SHA del que ya no parte: no hay rama en la que esté. conflictos no
// mira el SHA de la rama.
func roundProblem(r issues.Round, issue int, branch, head string, descends bool, badEditor string) string {
	m := r.Marker
	switch {
	case r.Comment == nil:
		return "no hay ningún comentario de la fábrica que abra una ronda"
	case !r.Valid:
		return "la marca de la última ronda está mal formada"
	case !r.Open:
		return "la última ronda ya se aplicó"
	case m.Issue != issue:
		return fmt.Sprintf("la última ronda es del issue %d, no de este", m.Issue)
	case badEditor != "":
		return "el comentario de la ronda lo ha editado @" + badEditor + ", que no tiene permiso de escritura"
	}
	branch = "`" + branch + "`"
	switch {
	case head == "",
		(m.Kind == comment.RoundClose || m.Kind == comment.RoundFailures) && head != m.SHA && !descends:
		return branch + " ya no parte de " + m.SHA + ", el commit de la ronda"
	case m.Kind == comment.RoundDoubts && head != m.SHA:
		return fmt.Sprintf("%s ha cambiado desde la ronda (la ronda es de %s y la rama está en %s)", branch, m.SHA, head)
	}
	return ""
}

// badEditor es el primer editor del comentario de la ronda, de node id nodeID, sin permiso de
// escritura, o "" si todos lo tienen: una cuenta sin permiso podría haber
// marcado las casillas. ghost, una cuenta borrada, nunca lo tiene.
func (f *factory) badEditor(ctx context.Context, t *turnCtx, nodeID string) (string, error) {
	editors, err := f.issues.Editors(ctx, nodeID)
	if err != nil {
		return "", err
	}
	for _, login := range editors {
		ok, err := f.issues.CanWrite(ctx, t.perms, login)
		if err != nil || !ok {
			return login, err
		}
	}
	return "", nil
}

// issueExists dice si la rama del issue de la vuelta está en GitHub según el último Fetch: nunca se
// toma un error del clon por «no existe». branch es su nombre o, sin ninguna, el que se le daría.
// Branch da también la rama del worktree aunque la hayan borrado en GitHub, así que se mira además
// origin/<rama>.
func (f *factory) issueExists(ctx context.Context, t *turnCtx) (branch string, exists bool, err error) {
	branch = workspace.BranchName(t.issue.Number, t.issue.Title)
	found, err := f.ws.Branch(ctx, t.issue.Number)
	if err != nil || found == "" {
		return branch, false, err
	}
	exists, err = f.ws.HasCommit(ctx, "refs/remotes/origin/"+found)
	return found, exists, err
}

// issueHead es el HEAD de la rama branch del issue n, el de su worktree o, sin él, el de
// origin/<branch>; "" si la rama no existe (exists): la vuelta de respuesta no la crea. La excepción
// es la ronda fallos, que sin la rama se abre sobre origin/<rama de desarrollo>, desde donde la
// vuelta normal siguiente la vuelve a crear: su HEAD es entonces ese. descends, si desciende del SHA
// de la marca m, solo se mira donde lo usa roundProblem, en cerrar y fallos con otro HEAD. Un SHA que
// el clon no tiene (la persona ha reescrito la rama y el clon es nuevo) no desciende: con el clon ya
// traído no está en la historia de la rama, e IsAncestor daría error y no false, así que la ronda
// acabaría en fallos en vez de no recogerse.
func (f *factory) issueHead(ctx context.Context, n int, m comment.Marker, branch string, exists bool) (head string, descends bool, err error) {
	switch {
	case exists:
		head, err = f.branchHead(ctx, n, branch)
	case m.Kind == comment.RoundFailures:
		head, err = f.ws.RevParse(ctx, "refs/remotes/origin/"+f.cfg.DevBranch)
	default:
		return "", false, nil
	}
	if err != nil {
		return "", false, fmt.Errorf("leer el HEAD de la rama del issue: %w", err)
	}
	if head == m.SHA || m.Kind != comment.RoundClose && m.Kind != comment.RoundFailures {
		return head, false, nil
	}
	if descends, err = f.ws.Contains(ctx, head, m.SHA); err != nil {
		return "", false, err
	}
	return head, descends, nil
}

// branchHead es el HEAD del worktree del issue n o, sin él, el de origin/<branch>.
func (f *factory) branchHead(ctx context.Context, n int, branch string) (string, error) {
	wt, err := f.ws.Worktree(ctx, n)
	if errors.Is(err, workspace.ErrNotFound) {
		return f.ws.RevParse(ctx, "refs/remotes/origin/"+branch)
	}
	if err != nil {
		return "", err
	}
	return wt.RevParse(ctx, "HEAD")
}

// replies son los comentarios de after, los posteriores a la ronda, que puede leer el agente: los
// de cuentas con permiso de escritura que no son de la fábrica. Los de la cuenta del token sin la
// marca son de la persona y sí entran. Sin ninguno, una lista vacía.
func (f *factory) replies(ctx context.Context, t *turnCtx, after []issues.Comment) ([]agent.Comment, error) {
	out := []agent.Comment{}
	for _, c := range after {
		if comment.IsFactory(c.Body, c.Author, f.issues.Account().Login) {
			continue
		}
		ok, err := f.issues.CanWrite(ctx, t.perms, c.Author)
		if err != nil {
			return nil, err
		}
		if ok {
			out = append(out, agent.Comment{Date: c.Created, Author: c.Author, Body: c.Body})
		}
	}
	return out, nil
}

// publishAnswer publica body, un comentario que aplica la respuesta a la ronda t.roundURL, y vacía
// t.roundURL: con él en GitHub, la respuesta ya no está sin aplicar.
func (f *factory) publishAnswer(ctx context.Context, t *turnCtx, body string) error {
	if err := f.issues.Publish(ctx, t.issue.Number, body); err != nil {
		return err
	}
	t.roundURL = ""
	return nil
}

// notCollected publica «Respuesta no recogida» con el motivo reason, sin marca de ronda, y mueve el
// issue a Humano, de donde solo sale si la persona lo mueve.
func (f *factory) notCollected(ctx context.Context, t *turnCtx, reason string) error {
	t.log.Info("respuesta no recogida", "motivo", reason)
	if err := f.issues.Publish(ctx, t.issue.Number, f.texts.NotCollected(f.cfg.Person, reason)); err != nil {
		return err
	}
	return f.move(ctx, t, colHuman)
}

// answer aplica con respuestas-dudas o respuestas-cerrar la respuesta a la ronda r. Si la sesión
// falla o se queda sin cuota, el issue se queda en Respondido sin comentario: la ronda sigue
// valiendo, porque la rama del issue no ha cambiado.
func (f *factory) answer(ctx context.Context, t *turnCtx, r round) error {
	// El agente trabaja sobre el worktree, que puede no estar. La rama existe: la ronda ha cuadrado.
	if _, err := f.ws.Start(ctx, t.issue.Number, t.issue.Title); err != nil {
		return err
	}
	a, act, commits, err := f.answerSession(ctx, t, r)
	if len(commits) > 0 {
		t.roundURL = ""
	}
	if err != nil {
		return err
	}
	return f.applyAnswer(ctx, t, r, a, act, commits)
}

// applyAnswer publica el comentario de la respuesta a a la ronda r, si lo hay, con los commits ya
// subidos, y sigue según act: mueve el issue, o lo cierra o lo descarta.
func (f *factory) applyAnswer(ctx context.Context, t *turnCtx, r round, a agent.Answer, act next, commits []workspace.Commit) error {
	if a.Comment != "" {
		if err := f.publishAnswer(ctx, t, f.texts.AnswerApplied(a.Comment, commentCommits(commits))); err != nil {
			return err
		}
	}
	switch act {
	case nextPending:
		return f.move(ctx, t, colPending)
	case nextHuman:
		return f.move(ctx, t, colHuman)
	case nextClose:
		return f.closeIssue(ctx, t, r.Marker.SHA)
	case nextDiscard:
		return f.discard(ctx, t, r.Comment.URL)
	}
	return fmt.Errorf("respuesta sin acción que aplicar (%d)", act)
}

// answerSession lanza el agente de la ronda r sobre el worktree y sube o descarta sus commits con
// land. Devuelve la respuesta, qué hacer con ella y los commits subidos. El error es el de runAgent o
// land, o el de la propia sesión (s.err). Con él no se publica ni se mueve nada, como en decidePhase
// y runPhase, aunque land haya subido algo: devuelve lo subido también con error, por ejemplo si
// falla limpiar el worktree tras el push (ADR-04 de agents_wiki/software-factory/factory/bucle/ADR.md).
func (f *factory) answerSession(ctx context.Context, t *turnCtx, r round) (agent.Answer, next, []workspace.Commit, error) {
	var a agent.Answer
	kind := agent.AnswersDoubts
	if r.Marker.Kind == comment.RoundClose {
		kind = agent.AnswersClose
	}
	s, err := f.runAgent(ctx, t, kind, agent.Input{
		Person: f.cfg.Person,
		Round: &agent.RoundInput{
			Kind:    string(r.Marker.Kind),
			SHA:     r.Marker.SHA,
			URL:     r.Comment.URL,
			Body:    comment.Strip(r.Comment.Body),
			Replies: r.replies,
		},
	})
	if err != nil {
		return a, nextNoSchema, nil, err
	}
	a, act := f.checkAnswer(&s, r.Marker.Kind)
	commits, err := f.land(ctx, t, kind, s)
	if err == nil {
		err = s.err()
	}
	return a, act, commits, err
}

// checkAnswer lee la respuesta de la sesión s a una ronda kind y decide qué se hace con ella. Si no
// vale aunque haya pasado el esquema, marca s como «sin esquema» antes de land, que así descarta sus
// commits y lo escribe en la línea de la sesión (ADR-04 de agents_wiki/software-factory/factory/bucle/ADR.md). Es el caso de un Pendiente cuyo
// comentario, ya compuesto como se publicará, tiene un título que el Engine lee como suyo: el
// esquema lo ve antes de Sanitize, que quita «<!--», y «### Cerr<!--ado» se publicaría como
// «### Cerrado» (un cierre cortado sin fusionar nada) o un título de KeepsRound dejaría la ronda
// abierta para aplicarla otra vez.
func (f *factory) checkAnswer(s *sessionOutcome, kind comment.RoundKind) (agent.Answer, next) {
	var a agent.Answer
	if s.result == nil {
		return a, nextNoSchema
	}
	act := nextNoSchema
	if json.Unmarshal(s.result, &a) == nil {
		act = afterAnswer(kind, a)
	}
	if act == nextPending {
		// Sin commits: AnswerApplied da el mismo título con ellos y sin ellos.
		text := f.texts.AnswerApplied(a.Comment, nil)
		if closed, unmerged := comment.Closing(text); closed || unmerged || comment.KeepsRound(text) {
			act = nextNoSchema
		}
	}
	if act == nextNoSchema {
		s.fail, s.result = &infra.Failure{Reason: resultNoSchema}, nil
	}
	return a, act
}

// afterAnswer es lo que se hace con la respuesta a de respuestas-* a una ronda kind: Cerrar es el
// cierre en una ronda cerrar y el descarte en una dudas. Humano o Cerrar con commits también es
// fallo de esquema, pero eso lo ve land.
func afterAnswer(kind comment.RoundKind, a agent.Answer) next {
	switch a.Result {
	case answerPending:
		return nextPending
	case answerHuman:
		return nextHuman
	case answerClose:
		switch kind {
		case comment.RoundClose:
			return nextClose
		case comment.RoundDoubts:
			return nextDiscard
		}
	}
	return nextNoSchema
}
