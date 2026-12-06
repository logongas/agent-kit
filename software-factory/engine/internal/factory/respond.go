package factory

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/git"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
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
	head      string          // origin/issue-N en el clon, u origin/<rama> en fallos sin issue-N; "" sin issue-N
	descends  bool            // head desciende del SHA de la marca; solo donde lo mira roundProblem
	badEditor string          // el primer editor del comentario de la ronda sin permiso de escritura
	replies   []agent.Comment // los comentarios posteriores de cuentas con permiso que no son de la fábrica
}

// next es lo que se hace con la respuesta de respuestas-*.
type next int

const (
	nextPending  next = iota // a Pendiente; el sandbox se queda para las vueltas siguientes
	nextHuman                // a Humano con la misma ronda, y se borra el sandbox
	nextClose                // cierre con fusión
	nextDiscard              // descarte, cerrar sin fusionar
	nextNoSchema             // la respuesta no cabe en la ronda: fallo de esquema
)

// respond es la vuelta de respuesta de un issue en Respondido: lee la ronda y, si vale, aplica lo
// que ha respondido la persona. No trae la rama de desarrollo ni crea issue-N: si no existe, la
// ronda no cuadra. Devuelve cómo acaba, y la línea final la escribe recordTurn; una respuesta que
// no se recoge acaba bien, porque no es un fallo de la fábrica.
func (f *factory) respond(ctx context.Context, t *turnCtx) error {
	// Primero GitHub y después el Fetch, como en ensureIssueBranch: así el clon tiene siempre la rama
	// que GitHub ha dicho que existe, aunque alguien la cree entre las dos llamadas.
	exists, err := f.issueExists(ctx, t.issue.Number)
	if err != nil {
		return err
	}
	if err := f.ws.Fetch(ctx); err != nil {
		return err
	}
	// Sin issue-N no hay carpeta: la ronda no cuadra. El fallo de varias carpetas de planes se aplaza
	// hasta leer la ronda: una ronda fallos se aplica sin carpeta, y es así como la persona sale de
	// ese mismo fallo. Cualquier otro error de la carpeta falla ya.
	var folderFail *infra.Failure
	if exists {
		if err := f.findFolder(ctx, t); err != nil && !errors.As(err, &folderFail) {
			return err
		}
	}
	r, err := f.readRound(ctx, t, exists)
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
	// Antes que nada más, el cierre o el descarte cortado, sin agente ni respuestas: issue-N puede
	// estar ya borrada.
	if cut, err := f.resumeCut(ctx, t, r.cut, exists); err != nil || cut {
		return err
	}
	if problem := roundProblem(r.Round, t.issue.Number, r.head, r.descends, r.badEditor); problem != "" {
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
// no terminó (closedLater), o es una ronda cerrar cuya fusión ya está subida (pushedClose). exists
// dice si existe issue-N: sin ella no hay fusión que comprobar ni rama que borrar. Tras «Cerrado»,
// el SHA comprobado de issue-N sale de comprobar otra vez la fusión: si ya no cuadra, alguien ha
// subido a issue-N después, y la rama se conserva.
func (f *factory) resumeCut(ctx context.Context, t *turnCtx, r issues.Round, exists bool) (bool, error) {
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
	}
	if r.Closed == issues.ClosedUnmerged {
		t.log.Info("descarte cortado: se termina")
		return true, f.closeOut(ctx, t, github.CloseNotPlanned)
	}
	var squash, checked string
	if exists && r.Valid && r.Marker.Kind == comment.RoundClose && r.Marker.Issue == t.issue.Number {
		var err error
		if squash, checked, err = f.pushedClose(ctx, t, r.Marker.SHA); err != nil {
			return false, err
		}
	}
	switch {
	case r.Closed == issues.ClosedMerged:
		t.log.Info("cierre cortado después de «Cerrado»: se termina")
		return true, f.finishClose(ctx, t, "", checked)
	case squash != "":
		t.log.Info("cierre cortado después del push: se termina", "fusión", squash)
		return true, f.finishClose(ctx, t, squash, checked)
	}
	return false, nil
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

// pushedClose mira, en el clon ya traído y con issue-N, si la fusión de la ronda cerrar del commit
// roundSHA ya está en origin/<rama>: hay un feat(#N) en Log(roundSHA..origin/<rama>), que así es
// posterior a la ronda y no el de un cierre anterior de un issue reabierto, y origin/issue-N es
// igual, sin contar la copia de la telemetría del squash, que uno de ellos o que origin/<rama>. Lo
// primero lo ve aunque la rama de desarrollo haya avanzado después, y aunque después haya otro
// feat(#N) hecho a mano; lo segundo, aunque la persona haya llevado a la rama de desarrollo lo que
// subió a issue-N después del squash. Si está, devuelve el commit de la fusión y el SHA de
// origin/issue-N comprobado; si no, los dos vacíos. Un commit de ronda que el clon no tiene no
// tiene nada posterior (ADR-06 de agents_wiki/software-factory/managers/workspace/ADR.md).
func (f *factory) pushedClose(ctx context.Context, t *turnCtx, roundSHA string) (squash, checked string, err error) {
	known, err := f.ws.HasCommit(ctx, roundSHA)
	if err != nil {
		return "", "", fmt.Errorf("mirar si el clon tiene el commit de la ronda: %w", err)
	}
	if !known {
		return "", "", nil
	}
	n := t.issue.Number
	dev, issue := "refs/remotes/origin/"+f.cfg.DevBranch, "refs/remotes/origin/"+workspace.IssueBranch(n)
	devLog, err := f.ws.Log(ctx, roundSHA+".."+dev)
	if err != nil {
		return "", "", fmt.Errorf("leer los commits de la rama de desarrollo desde la ronda: %w", err)
	}
	feats := closeCommits(devLog, n)
	if len(feats) == 0 {
		return "", "", nil
	}
	// Sin carpeta no se sabe qué copia de la telemetría ignorar, y un cierre subido podría pasar por
	// no subido: «Reintentar» llevaría a Pendiente un issue ya fusionado.
	if t.folderFail != nil {
		return "", "", t.folderFail
	}
	revs := slices.Clone(feats)
	if devLog[0].SHA != feats[0] {
		revs = append(revs, dev)
	}
	for _, rev := range revs {
		diff, err := f.ws.ChangedFiles(ctx, rev, issue)
		if err != nil {
			return "", "", fmt.Errorf("comparar %s con %s: %w", rev, workspace.IssueBranch(n), err)
		}
		if len(mergeDiff(diff, telemetryCopy(t.folder))) > 0 {
			continue
		}
		if checked, err = f.ws.RevParse(ctx, issue); err != nil {
			return "", "", fmt.Errorf("leer origin/%s: %w", workspace.IssueBranch(n), err)
		}
		// Con la rama de desarrollo igual que issue-N, la fusión que anuncia «Cerrado» es el feat(#N)
		// más nuevo.
		if rev == dev {
			rev = feats[0]
		}
		return rev, checked, nil
	}
	return "", "", nil
}

// closeCommits son los SHA de los feat(#n) de devLog, del más nuevo al más viejo, como devLog.
func closeCommits(devLog []git.Commit, n int) []string {
	var shas []string
	for _, c := range devLog {
		if featIssue(c.Subject) == n {
			shas = append(shas, c.SHA)
		}
	}
	return shas
}

// readRound lee la última ronda del issue de la vuelta; exists dice si issue-N existe. Solo con una
// ronda de este issue que se entiende y sigue abierta lee además las ediciones de su comentario,
// issue-N y los comentarios posteriores: sin ella roundProblem ya tiene el motivo, y un cierre o
// descarte cortado se termina sin leer las respuestas.
func (f *factory) readRound(ctx context.Context, t *turnCtx, exists bool) (round, error) {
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
	if r.head, r.descends, err = f.issueHead(ctx, t.issue.Number, r.Marker, exists); err != nil {
		return round{}, err
	}
	after := slices.IndexFunc(comments, func(c github.Comment) bool { return c.ID == r.Comment.ID })
	r.replies, err = f.replies(ctx, t, comments[after+1:])
	return r, err
}

// roundProblem dice por qué no se puede recoger la ronda r del issue issue, con el motivo de
// «Respuesta no recogida», o "" si se puede. head es el de issueHead, descends si desciende del SHA
// de la marca y badEditor, el primer editor del comentario sin permiso. closed no es un problema:
// respond lo mira antes. Sin issue-N (head vacío) la ronda no cuadra, y el motivo es el de un SHA
// del que ya no parte: no hay rama en la que esté. conflictos no mira el SHA de issue-N.
func roundProblem(r issues.Round, issue int, head string, descends bool, badEditor string) string {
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
	branch := "`" + workspace.IssueBranch(issue) + "`"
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

// issueExists dice si issue-n existe en GitHub. Se pregunta a GitHub, como al crearla, y no se toma
// por inexistente un error del clon, que es un fallo o infraestructura y nunca una «Respuesta no
// recogida».
func (f *factory) issueExists(ctx context.Context, n int) (bool, error) {
	return f.issues.IssueBranchExists(ctx, n)
}

// issueHead es el HEAD de origin/issue-n en el clon ya traído, o "" si no existe (exists): la
// vuelta de respuesta no la crea. La excepción es la ronda fallos, que sin issue-N se abre sobre
// origin/<rama>, desde donde la vuelta normal siguiente la vuelve a crear: su HEAD es entonces el
// de origin/<rama>. descends, si desciende del SHA de la marca m, solo se mira donde lo usa
// roundProblem, en cerrar y fallos con otro HEAD. Un SHA que el clon no tiene (la persona ha
// reescrito la rama y el clon es nuevo) no desciende: con el clon ya traído no está en la historia
// de origin/issue-N, e IsAncestor daría error y no false, así que la ronda acabaría en fallos en
// vez de no recogerse.
func (f *factory) issueHead(ctx context.Context, n int, m comment.Marker, exists bool) (head string, descends bool, err error) {
	branch := workspace.IssueBranch(n)
	switch {
	case !exists && m.Kind == comment.RoundFailures:
		branch = f.cfg.DevBranch
	case !exists:
		return "", false, nil
	}
	if head, err = f.ws.RevParse(ctx, "refs/remotes/origin/"+branch); err != nil {
		return "", false, fmt.Errorf("leer origin/%s: %w", branch, err)
	}
	if head == m.SHA || m.Kind != comment.RoundClose && m.Kind != comment.RoundFailures {
		return head, false, nil
	}
	if descends, err = f.ws.Contains(ctx, head, m.SHA); err != nil {
		return "", false, err
	}
	return head, descends, nil
}

// replies son los comentarios de after, los posteriores a la ronda, que puede leer el agente: los
// de cuentas con permiso de escritura que no son de la fábrica. Los de la cuenta del token sin la
// marca son de la persona y sí entran. Sin ninguno, una lista vacía.
func (f *factory) replies(ctx context.Context, t *turnCtx, after []github.Comment) ([]agent.Comment, error) {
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

// answer aplica con respuestas-dudas o respuestas-cerrar la respuesta a la ronda r, en un sandbox
// nuevo: el de antes se borró al abrir la ronda. El sandbox solo
// se queda con Pendiente; con Humano o Cerrar se borra siempre, también si falla el comentario o el
// movimiento. Con Cerrar lo borran el cierre o el descarte, en el orden que les toca. Si la sesión
// falla o se queda sin cuota, también se borra y el issue se queda en Respondido sin comentario: la
// ronda sigue valiendo, porque issue-N no ha cambiado.
func (f *factory) answer(ctx context.Context, t *turnCtx, r round) error {
	before, err := f.prepareBox(ctx, t)
	if err != nil {
		return err
	}
	a, act, commits, err := f.answerSession(ctx, t, r, before)
	if len(commits) > 0 {
		t.roundURL = ""
	}
	if err != nil {
		return f.dropBox(ctx, t, err)
	}
	err = f.applyAnswer(ctx, t, r, a, act, commits)
	switch {
	case act == nextPending:
		return err
	case err != nil:
		return f.dropBox(ctx, t, err)
	case act == nextHuman:
		return f.boxes.RemoveBox(ctx, t.box)
	}
	return nil
}

// applyAnswer publica el comentario de la respuesta a a la ronda r, si lo hay, con los commits ya
// subidos, y sigue según act: mueve el issue, o lo cierra o lo descarta.
func (f *factory) applyAnswer(ctx context.Context, t *turnCtx, r round, a agent.Answer, act next, commits []git.Commit) error {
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

// answerSession lanza el agente de la ronda r en el sandbox, que está en before, y sube o descarta
// sus commits con land. Devuelve la respuesta, qué hacer con ella y los commits subidos. El error es
// el de runAgent o land, o el de la propia sesión (s.err). Con él no se publica ni se mueve nada, como
// en decidePhase y runPhase, aunque land haya subido algo: devuelve lo subido también con error, por
// ejemplo si falla devolver el sandbox al HEAD traído tras el push (ADR-04 de agents_wiki/software-factory/factory/bucle/ADR.md).
func (f *factory) answerSession(ctx context.Context, t *turnCtx, r round, before string) (agent.Answer, next, []git.Commit, error) {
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
	commits, err := f.land(ctx, t, kind, before, s)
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

// dropBox borra el sandbox de una vuelta de respuesta que ha acabado con err, un fallo o la cuota,
// y devuelve err: lo que tenga sin subir no se subirá nunca, y la vuelta siguiente crea otro. Con
// la parada o infra.ErrWouldWait no lo borra: abandon deja la vuelta cortada y la vuelta siguiente lo
// prepara otra vez. Si no se puede borrar, el error lleva los dos, como en push: errors.As da el
// motivo del fallo, y classify, la parada del borrado.
func (f *factory) dropBox(ctx context.Context, t *turnCtx, err error) error {
	// Antes de unirlo al del borrado: si no, un *infra.Failure de RemoveBox daría el motivo.
	err = infra.AsFailure(err)
	if !errors.Is(err, infra.ErrQuota) && infra.Classify(err) != infra.ClassIssue {
		return err
	}
	if rmErr := f.boxes.RemoveBox(ctx, t.box); rmErr != nil {
		return errors.Join(err, rmErr)
	}
	return err
}
