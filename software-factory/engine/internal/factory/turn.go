package factory

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/infra"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/issues"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/agent"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/comment"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/telemetry"
)

// turnCtx es lo que comparte la vuelta de un issue.
type turnCtx struct {
	issue  issues.Issue
	column string // la columna de la tarjeta al elegirlo: la fase anterior
	kind   string // telemetry.KindNormal o telemetry.KindAnswer
	number int    // el número de la vuelta
	// folder es la carpeta_issue, la de planes del issue, que calculan work y respond. Vacía sin
	// la rama del issue o con folderFail: discard lo tolera (ClosedBlock sin carpeta) y resumeCut
	// devuelve folderFail antes de usarla.
	folder string
	// folderFail es el *infra.Failure de varias ramas o varias carpetas de planes que respond ha
	// tolerado porque la ronda que aplica es fallos, que se aplica sin carpeta.
	folderFail *infra.Failure
	// devSHA es el commit de la rama de desarrollo que se está trayendo con un merge a medias, si hay
	// conflicto: dice qué llega con él y va en la marca de la ronda conflictos.
	devSHA string
	// blocks son los ficheros que lista la ronda conflictos (askConflict) cuando el merge de fusionar
	// se ha cancelado por lo que ha visto la fábrica. Sin ellos, la ronda remite a notas.md.
	blocks []string
	// roundURL es la ronda que aplica una vuelta de respuesta mientras no ha escrito nada de la
	// respuesta en GitHub: si la vuelta falla, sus respuestas no se han aplicado, y la ronda fallos lo
	// dice. Lo pone respond al ir a aplicar la respuesta a una ronda que vale, y lo vacía lo primero
	// de la respuesta que llega a GitHub: sus commits, un comentario que la aplica (publishAnswer) o la
	// fusión subida. Lo que prepara el cierre sin hacerlo, como traer la rama de desarrollo a la
	// del issue, no la aplica.
	roundURL string
	// open dice que su línea iniciada aún no tiene final: la escriben work y respond o, si la
	// vuelta se corta, abandon.
	open  bool
	log   *slog.Logger
	tel   telemetry.Log
	perms map[string]bool // si cada cuenta tiene permiso de escritura, una pregunta por vuelta
}

// end escribe la línea final de la vuelta, con resultado result (y el motivo reason de un fallo).
func (t *turnCtx) end(result, reason string) error {
	if err := t.tel.Append(telemetry.Ended(t.issue.Number, t.number, t.kind, result, reason, time.Now())); err != nil {
		return err
	}
	t.open = false
	return nil
}

// turn es una vuelta: mira que el proyecto esté listo, elige un issue y, con uno elegido, escribe
// su línea iniciada, pone la etiqueta y lanza work o respond. worked dice si ha elegido un issue.
func (f *factory) turn(ctx context.Context) (worked bool, err error) {
	if ready, err := f.projectReady(ctx); err != nil || !ready {
		return false, err
	}
	c, perms, err := f.choose(ctx)
	if err != nil || c.issue.Number == 0 {
		return false, err
	}
	t, err := f.startTurn(c, perms)
	if err != nil {
		return true, err
	}
	if err := f.labeled(ctx, t); err != nil {
		return true, err
	}
	// La vuelta ha terminado: una parada durante la espera de Run no tiene worktree que limpiar. Con
	// error, la vacía abandon.
	f.current = nil
	return true, nil
}

// projectReady trae el clon y dice si el proyecto tiene el skill do-software-factory-build en origin/<rama>. Si
// no lo tiene, no se coge ningún issue: con --run-once, infra.ErrWouldWait.
func (f *factory) projectReady(ctx context.Context) (bool, error) {
	if err := f.ws.Fetch(ctx); err != nil {
		return false, err
	}
	missing, err := f.missingDoProyecto(ctx)
	if err != nil || len(missing) == 0 {
		return err == nil, err
	}
	reason := "el proyecto no tiene el skill do-software-factory-build en origin/" + f.cfg.DevBranch + ": faltan " + strings.Join(missing, ", ")
	if f.opts.RunOnce {
		return false, fmt.Errorf("%w: %s", infra.ErrWouldWait, reason)
	}
	f.log.Warn("no se coge ningún issue: "+reason, "espera", f.cfg.Wait)
	return false, nil
}

// choose lee el tablero y los issues abiertos una sola vez, sincroniza el tablero, borra los
// worktrees de los issues cerrados, cierra los cierres cortados y elige el issue de la
// vuelta. Sin candidatos, el choice vacío. perms es la caché de permisos de la vuelta.
func (f *factory) choose(ctx context.Context) (c choice, perms map[string]bool, err error) {
	var cards []issues.Card
	if err := f.infra(ctx, "leer el tablero", func(ctx context.Context) error {
		var err error
		cards, err = f.issues.Cards(ctx)
		return err
	}); err != nil {
		return choice{}, nil, err
	}
	open, err := f.issues.OpenIssues(ctx)
	if err != nil {
		return choice{}, nil, err
	}
	f.issues.SyncBoard(ctx, cards, open)
	if err := f.removeClosedWorktrees(ctx, open); err != nil {
		return choice{}, nil, err
	}
	if err := f.issues.CloseCut(ctx, cards); err != nil {
		return choice{}, nil, err
	}
	perms = map[string]bool{}
	var permErr error
	canWrite := func(login string) bool {
		if permErr != nil {
			return false
		}
		var ok bool
		ok, permErr = f.issues.CanWrite(ctx, perms, login)
		return ok
	}
	c, skips := pick(cards, open, f.opts.Filter, canWrite, f.brain.IsPhase)
	if permErr != nil {
		return choice{}, nil, permErr
	}
	for _, s := range skips {
		f.log.Info("issue saltado", "issue", s.issue, "motivo", s.reason)
	}
	if c.issue.Number == 0 {
		f.log.Info("no hay issues", "espera", f.cfg.Wait)
	}
	return c, perms, nil
}

// move pone la tarjeta del issue de la vuelta en el estado state y, después, su issue status (ver
// Move de managers/issues).
func (f *factory) move(ctx context.Context, t *turnCtx, state string) error {
	return f.issues.Move(ctx, t.issue.Number, state)
}

// startTurn empieza la vuelta del issue elegido: escribe su línea iniciada en issues/<N>/ y la deja
// como la vuelta en curso.
func (f *factory) startTurn(c choice, perms map[string]bool) (*turnCtx, error) {
	n := c.issue.Number
	dir := filepath.Join(f.dirs.issues, strconv.Itoa(n))
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, fmt.Errorf("preparar la carpeta del issue %d: %w", n, err)
	}
	t := &turnCtx{
		issue:  c.issue,
		column: c.card.Column,
		kind:   telemetry.KindNormal,
		log:    f.log.With("issue", n),
		tel:    telemetry.Open(filepath.Join(dir, "telemetria.jsonl")),
		perms:  perms,
	}
	if c.answer {
		t.kind = telemetry.KindAnswer
	}
	lines, err := t.tel.Lines()
	if err != nil {
		return nil, err
	}
	t.number = telemetry.NextTurn(lines)
	if err := t.tel.Append(telemetry.Started(n, t.number, t.kind, time.Now())); err != nil {
		return nil, err
	}
	t.open = true
	f.current = t
	t.log.Info("issue elegido", "vuelta", t.number, "tipo", t.kind, "columna", t.column)
	return t, nil
}

// labeled pone la etiqueta «agente trabajando» al issue de la vuelta, lee su cuerpo y la trabaja
// (respond si está en Respondido, work si no; ninguno si afterCut da el fallo que abre la ronda
// fallos), escribe la línea final con recordTurn y quita la etiqueta al acabar, también si falla o se
// corta.
func (f *factory) labeled(ctx context.Context, t *turnCtx) error {
	n := t.issue.Number
	// Antes de ponerla: si la respuesta de AddLabel se pierde, la etiqueta puede estar puesta.
	defer func() {
		// Con la parada ctx ya no vale, y la etiqueta se quita igual (UnmarkWorking).
		if err := f.issues.UnmarkWorking(ctx, n); err != nil {
			t.log.Warn("no se ha podido quitar la etiqueta", "etiqueta", issues.WorkingLabel, "err", err)
		}
	}()
	err := infra.AsFailure(f.issues.MarkWorking(ctx, n))
	if err == nil {
		err = infra.AsFailure(f.afterCut(t))
	}
	if err == nil {
		err = infra.AsFailure(f.readBody(ctx, t))
	}
	if err == nil {
		if t.kind == telemetry.KindAnswer {
			err = infra.AsFailure(f.respond(ctx, t))
		} else {
			err = infra.AsFailure(f.work(ctx, t))
		}
	}
	return f.recordTurn(ctx, t, err)
}

// readBody pone en t.issue el cuerpo del issue, que OpenIssues no trae: se lee solo el del elegido,
// para la entrada de sus agentes, sea la vuelta normal o de respuesta. Si GitHub no lo puede dar, la
// vuelta falla.
func (f *factory) readBody(ctx context.Context, t *turnCtx) error {
	issue, found, err := f.issues.Issue(ctx, t.issue.Number)
	if err != nil {
		return err
	}
	if !found {
		return &infra.Failure{Reason: fmt.Sprintf("no se puede leer el issue %d", t.issue.Number)}
	}
	t.issue.Body = issue.Body
	return nil
}

// work es la vuelta normal de un issue en el bucle, con el orden de
// efectos traer → comprobar → subir → comentar → mover. Devuelve cómo acaba, y la línea final la
// escribe recordTurn.
func (f *factory) work(ctx context.Context, t *turnCtx) error {
	if err := f.ensureIssueBranch(ctx, t); err != nil {
		return err
	}
	if err := f.findFolder(ctx, t); err != nil {
		return err
	}
	if stop, err := f.topeRound(ctx, t); err != nil || stop {
		return err
	}
	if stop, err := f.bringDevBranch(ctx, t); err != nil || stop {
		return err
	}
	d, pushed, err := f.decidePhase(ctx, t)
	if err != nil {
		return err
	}
	if d.Phase == phaseError {
		// Es un fallo de la vuelta, y un fallo no se comenta.
		return &infra.Failure{Reason: "Error: " + d.Reason}
	}
	change := f.texts.PhaseChange(comment.PhaseChangeData{Phase: d.Phase, Before: t.column, Reason: d.Reason})
	if err := f.issues.Publish(ctx, t.issue.Number, change); err != nil {
		return err
	}
	switch d.Phase {
	case colHuman:
		return f.askDoubts(ctx, t, d.Doubts, pushed)
	case phaseFinished:
		return f.terminated(ctx, t)
	}
	return f.runPhase(ctx, t, d)
}

// ensureIssueBranch deja la rama del issue en GitHub y su worktree en la carpeta de trabajo, sin
// restos de una vuelta cortada: si la rama no existe, la crea desde la de desarrollo (ver Start de
// managers/workspace). Limpiar va antes: Start y lo que viene después no admiten un worktree movido
// de su rama, y traer la rama de desarrollo subiría commits que no han pasado por land.
func (f *factory) ensureIssueBranch(ctx context.Context, t *turnCtx) error {
	n := t.issue.Number
	if err := f.restoreWorktree(ctx, n); err != nil {
		return err
	}
	_, err := f.ws.Start(ctx, n, t.issue.Title)
	return err
}

// findFolder pone en t la carpeta_issue, la de planes del issue en origin/<rama del issue>.
func (f *factory) findFolder(ctx context.Context, t *turnCtx) error {
	folder, err := f.ws.IssueFolder(ctx, t.issue.Number, t.issue.Title)
	t.folder = folder
	return err
}

// decidePhase lanza decidir-fase sobre el worktree y sube sus commits. Devuelve su decisión y el
// HEAD de la rama del issue ya subido.
func (f *factory) decidePhase(ctx context.Context, t *turnCtx) (agent.PhaseDecision, string, error) {
	var d agent.PhaseDecision
	s, err := f.runAgent(ctx, t, agent.DecidePhase, agent.Input{State: t.column, Phases: f.brain.Phases()})
	if err != nil {
		return d, "", err
	}
	commits, err := f.land(ctx, t, agent.DecidePhase, s)
	if err != nil {
		return d, "", err
	}
	if err := s.err(); err != nil {
		return d, "", err
	}
	if err := json.Unmarshal(s.result, &d); err != nil {
		return d, "", fmt.Errorf("leer la salida de decidir-fase: %w", err)
	}
	return d, head(commits, s.before), nil
}

// askDoubts abre la ronda dudas con doubts y la marca del HEAD head de la rama del issue, ya subido,
// y mueve el issue a Humano.
func (f *factory) askDoubts(ctx context.Context, t *turnCtx, doubts []agent.Doubt, head string) error {
	round := f.texts.DoubtsRound(comment.DoubtsData{
		Marker: comment.Marker{Kind: comment.RoundDoubts, Issue: t.issue.Number, SHA: head},
		Person: f.cfg.Person,
		Doubts: doubts,
	})
	return f.openRound(ctx, t, round)
}

// openRound publica round, el comentario que abre una ronda, y mueve el issue de la vuelta a Humano.
func (f *factory) openRound(ctx context.Context, t *turnCtx, round string) error {
	if err := f.issues.Publish(ctx, t.issue.Number, round); err != nil {
		return err
	}
	return f.move(ctx, t, colHuman)
}

// runPhase lleva el issue a la fase de d, si no está ya, y lanza su agente sobre el worktree.
// Después guarda en commits lo que haya dejado, sube los commits y, si la sesión ha ido bien,
// publica el informe de vuelta con ellos. Si ha fallado o se ha quedado sin cuota, los
// commits se suben igual, sin informe.
func (f *factory) runPhase(ctx context.Context, t *turnCtx, d agent.PhaseDecision) error {
	if d.Phase != t.column {
		if err := f.move(ctx, t, d.Phase); err != nil {
			return err
		}
	}
	s, err := f.runAgent(ctx, t, agent.Phase, agent.Input{Phase: d.Phase, Reason: d.Reason})
	if err != nil {
		return err
	}
	if err := f.commitLeftovers(ctx, t, d.Phase, s.before, s.err() == nil); err != nil {
		return err
	}
	commits, err := f.land(ctx, t, agent.Phase, s)
	if err != nil {
		return err
	}
	if err := s.err(); err != nil {
		return err
	}
	var r agent.Report
	if err := json.Unmarshal(s.result, &r); err != nil {
		return fmt.Errorf("leer la salida del agente de %s: %w", d.Phase, err)
	}
	return f.issues.Publish(ctx, t.issue.Number, f.texts.TurnReport(d.Phase, r, commentCommits(commits)))
}

// commitLeftovers hace en el worktree del issue, tras la sesión del agente de la fase phase, el
// commit de lo que ha dejado sin commit y, con empty y sin ninguno desde before, uno vacío, para que
// decidir-fase lo note. empty solo va tras una sesión de fase que ha ido bien: tras un fallo o la
// cuota la sesión ya queda en la telemetría. Con el estado de git inválido no hace nada: lo da land.
func (f *factory) commitLeftovers(ctx context.Context, t *turnCtx, phase, before string, empty bool) error {
	wt, onBranch, inProgress, err := f.worktreeState(ctx, t)
	if err != nil || !onBranch || inProgress != "" {
		return err
	}
	if _, err := wt.CommitAll(ctx, "["+phase+"] restos sin commit", false); err != nil {
		return fmt.Errorf("guardar los restos de la sesión: %w", err)
	}
	if !empty {
		return nil
	}
	commits, err := wt.Log(ctx, before+"..HEAD")
	if err != nil || len(commits) > 0 {
		return err
	}
	_, err = wt.CommitAll(ctx, "["+phase+"] sin commits", true)
	return err
}
