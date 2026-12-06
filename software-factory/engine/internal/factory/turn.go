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

	"github.com/logongas/agent-kit/software-factory/engine/internal/agent"
	"github.com/logongas/agent-kit/software-factory/engine/internal/comment"
	"github.com/logongas/agent-kit/software-factory/engine/internal/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/lock"
	"github.com/logongas/agent-kit/software-factory/engine/internal/sandbox"
	"github.com/logongas/agent-kit/software-factory/engine/internal/telemetry"
)

// turnCtx es lo que comparte la vuelta de un issue (arquitectura §6).
type turnCtx struct {
	issue  github.Issue
	box    string // el sandbox del issue
	column string // la columna de la tarjeta al elegirlo: la fase anterior
	// item es la tarjeta del issue en el tablero. move la vacía cuando falla, porque puede ser de un
	// tablero que boardOp acaba de rehacer, y la pide otra vez a AddCard.
	item   string
	kind   string // telemetry.KindNormal o telemetry.KindAnswer
	number int    // el número de la vuelta
	// folder es la carpeta_issue, la de planes del issue, que calculan work y respond. Vacía sin
	// issue-N o con folderFail: discard lo tolera (ClosedBlock sin carpeta) y pushedClose devuelve
	// folderFail antes de usarla.
	folder string
	// folderFail es el *failure de varias carpetas de planes que respond ha tolerado porque la ronda
	// que aplica es fallos, que se aplica sin carpeta (especificación §6.9).
	folderFail *failure
	// devSHA es el commit de la rama de desarrollo que trae fusionar, si hay conflicto. land lo usa
	// para ver qué llega con el merge y si se ha hecho con bloques de conflicto.
	devSHA string
	// blocks son los ficheros con bloques de conflicto del merge de fusionar que ha descartado land.
	// Los lista la ronda conflictos (askConflict).
	blocks []string
	// roundURL es la ronda que aplica una vuelta de respuesta mientras no ha escrito nada de la
	// respuesta en GitHub: si la vuelta falla, sus respuestas no se han aplicado, y la ronda fallos lo
	// dice. Lo pone respond al ir a aplicar la respuesta a una ronda que vale, y lo vacía lo primero
	// de la respuesta que llega a GitHub: sus commits, un comentario que la aplica (publishAnswer) o la
	// fusión subida. Lo que prepara el cierre sin hacerlo, como traer la rama de desarrollo a issue-N,
	// no la aplica.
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

// turn es una vuelta (especificación §6.2): los pasos 1-5 y, con un issue elegido, su línea
// iniciada, la etiqueta y work o respond. worked dice si ha elegido un issue. Tiene el cerrojo
// compartido del daemon de sbx de principio a fin, salvo mientras infra espera.
func (f *factory) turn(ctx context.Context) (worked bool, err error) {
	if err := f.holdDaemon(ctx); err != nil {
		return false, err
	}
	defer func() {
		if err := f.releaseShared(); err != nil {
			f.log.Warn("no se ha podido soltar el cerrojo del daemon de sbx", "err", err)
		}
	}()
	// Al empezar la vuelta esta factoría no tiene agentes en marcha (arquitectura, decisión 11).
	if err := f.infra(ctx, "preparar la plantilla", f.ensureTemplate); err != nil {
		return false, err
	}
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
	// La vuelta ha terminado: una parada durante la espera de Run no tiene sandbox que parar. Con
	// error, la vacía abandon.
	f.current = nil
	return true, nil
}

// holdDaemon deja el daemon de sbx listo para la vuelta (especificación §8.6): sin ninguna orden de
// sbx en marcha, lo reinicia si lo pide, y después coge su cerrojo compartido.
func (f *factory) holdDaemon(ctx context.Context) error {
	err := f.infra(ctx, "mirar el daemon de sbx", func(ctx context.Context) error {
		_, err := f.restartDaemon(ctx)
		return err
	})
	if err != nil {
		return err
	}
	return f.takeShared(ctx)
}

// takeShared coge el cerrojo compartido del daemon de sbx.
func (f *factory) takeShared(ctx context.Context) error {
	l, err := lock.Shared(ctx, f.daemonLock())
	if err != nil {
		return err
	}
	f.shared = l
	return nil
}

// releaseShared suelta el cerrojo compartido del daemon de sbx, si lo tiene.
func (f *factory) releaseShared() error {
	if f.shared == nil {
		return nil
	}
	err := f.shared.Release()
	f.shared = nil
	return err
}

// projectReady trae el clon y dice si el proyecto tiene el skill do-proyecto en origin/<rama>
// (especificación §6.2, paso 2). Si no lo tiene, no se coge ningún issue: con --run-once,
// errWouldWait.
func (f *factory) projectReady(ctx context.Context) (bool, error) {
	if err := f.fetchOrigin(ctx); err != nil {
		return false, err
	}
	missing, err := f.missingDoProyecto(ctx)
	if err != nil || len(missing) == 0 {
		return err == nil, err
	}
	reason := "el proyecto no tiene el skill do-proyecto en origin/" + f.cfg.DevBranch + ": faltan " + strings.Join(missing, ", ")
	if f.opts.RunOnce {
		return false, fmt.Errorf("%w: %s", errWouldWait, reason)
	}
	f.log.Warn("no se coge ningún issue: "+reason, "espera", f.cfg.Wait)
	return false, nil
}

// choose lee el tablero y los issues abiertos una sola vez, sincroniza el tablero, borra los
// sandboxes de los issues fuera del bucle, cierra los cierres cortados y elige el issue de la vuelta
// (especificación §6.2, pasos 3-5). Sin candidatos, el choice vacío. perms es la caché de permisos de
// la vuelta.
func (f *factory) choose(ctx context.Context) (c choice, perms map[string]bool, err error) {
	var cards []github.Card
	if err := f.infra(ctx, "leer el tablero", func(ctx context.Context) error {
		var err error
		cards, err = f.cards(ctx)
		return err
	}); err != nil {
		return choice{}, nil, err
	}
	var issues []github.Issue
	if err := f.infra(ctx, "leer los issues abiertos", func(ctx context.Context) error {
		var err error
		issues, err = f.gh.OpenIssues(ctx)
		return err
	}); err != nil {
		return choice{}, nil, err
	}
	f.syncBoard(ctx, cards, issues)
	if err := f.removeOutOfLoop(ctx, cards); err != nil {
		return choice{}, nil, err
	}
	if err := f.closeCut(ctx, cards); err != nil {
		return choice{}, nil, err
	}
	perms = map[string]bool{}
	var permErr error
	canWrite := func(login string) bool {
		if permErr != nil {
			return false
		}
		var ok bool
		ok, permErr = f.canWrite(ctx, perms, login)
		return ok
	}
	c, skips := pick(cards, issues, f.opts.Filter, canWrite, f.brain.IsPhase)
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

// canWrite dice si la cuenta login tiene permiso de escritura en el repositorio (write o admin), con
// la caché perms de la vuelta: una pregunta a GitHub por cuenta y vuelta.
func (f *factory) canWrite(ctx context.Context, perms map[string]bool, login string) (bool, error) {
	if ok, known := perms[login]; known {
		return ok, nil
	}
	var perm string
	err := f.infra(ctx, "leer el permiso de "+login, func(ctx context.Context) error {
		var err error
		perm, err = f.gh.Permission(ctx, login)
		return err
	})
	if err != nil {
		return false, err
	}
	perms[login] = perm == "write" || perm == "admin"
	return perms[login], nil
}

// startTurn empieza la vuelta del issue elegido: escribe su línea iniciada en issues/<N>/
// (especificación §9.3) y la deja como la vuelta en curso.
func (f *factory) startTurn(c choice, perms map[string]bool) (*turnCtx, error) {
	n := c.issue.Number
	dir := filepath.Join(f.dirs.issues, strconv.Itoa(n))
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, fmt.Errorf("preparar la carpeta del issue %d: %w", n, err)
	}
	t := &turnCtx{
		issue:  c.issue,
		box:    sandbox.IssueName(sandbox.Prefix(f.cfg.Repo), n),
		column: c.card.Column,
		item:   c.card.ItemID,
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

// labeled pone la etiqueta «agente trabajando» al issue de la vuelta, la trabaja (respond si está en
// Respondido, work si no; ninguno si afterCut da el fallo que abre la ronda fallos), escribe la línea
// final con recordTurn y quita la etiqueta al acabar, también si falla o se corta.
func (f *factory) labeled(ctx context.Context, t *turnCtx) error {
	n := t.issue.Number
	// Antes de ponerla: si la respuesta de AddLabel se pierde, la etiqueta puede estar puesta.
	defer func() {
		// Con la parada ctx ya no vale, y la etiqueta se quita igual.
		if err := f.gh.RemoveLabel(context.WithoutCancel(ctx), n, workingLabel); err != nil {
			t.log.Warn("no se ha podido quitar la etiqueta", "etiqueta", workingLabel, "err", err)
		}
	}()
	err := asFailure(f.infra(ctx, "poner la etiqueta", func(ctx context.Context) error {
		return f.gh.AddLabel(ctx, n, workingLabel)
	}))
	if err == nil {
		err = asFailure(f.afterCut(t))
	}
	if err == nil {
		if t.kind == telemetry.KindAnswer {
			err = asFailure(f.respond(ctx, t))
		} else {
			err = asFailure(f.work(ctx, t))
		}
	}
	return f.recordTurn(ctx, t, err)
}

// work es la vuelta normal de un issue en el bucle (especificación §6.2, pasos 7-11), con el orden de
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
	before, stop, err := f.bringDevBranch(ctx, t)
	if err != nil || stop {
		return err
	}
	if before == "" {
		if before, err = f.prepareBox(ctx, t); err != nil {
			return err
		}
	}
	d, pushed, err := f.decidePhase(ctx, t, before)
	if err != nil {
		return err
	}
	if d.Phase == phaseError {
		// Es un fallo de la vuelta, y un fallo no se comenta (especificación §6.9).
		return &failure{reason: "Error: " + d.Reason}
	}
	change := f.texts.PhaseChange(comment.PhaseChangeData{Phase: d.Phase, Before: t.column, Reason: d.Reason})
	if err := f.publish(ctx, t.issue.Number, change); err != nil {
		return err
	}
	switch d.Phase {
	case colHuman:
		return f.askDoubts(ctx, t, d.Doubts, pushed)
	case phaseFinished:
		return f.terminated(ctx, t)
	}
	return f.runPhase(ctx, t, d, pushed)
}

// ensureIssueBranch deja issue-N en GitHub y traída al clon (especificación §6.2, paso 7): si no
// existe, la crea desde origin/<rama>. Va antes que todo lo que puede fallar en el issue, para que
// una ronda, también la de fallos, tenga siempre un SHA de issue-N subido para su marca
// (especificación §6.6). El Fetch va después del push: si su respuesta se pierde, git no mueve
// origin/issue-N en el clon, y el intento siguiente ya ve la rama y no sube nada.
func (f *factory) ensureIssueBranch(ctx context.Context, t *turnCtx) error {
	branch := issueBranch(t.issue.Number)
	err := f.infra(ctx, "crear "+branch, func(ctx context.Context) error {
		exists, err := f.gh.BranchExists(ctx, branch)
		if err != nil || exists {
			return err
		}
		if err := f.repo.Push(ctx, "origin/"+f.cfg.DevBranch, branch); err != nil {
			return err
		}
		t.log.Info("rama del issue creada", "rama", branch, "desde", "origin/"+f.cfg.DevBranch)
		return nil
	})
	if err != nil {
		return err
	}
	return f.fetchOrigin(ctx)
}

// fetchOrigin trae al clon lo que hay en GitHub, dentro de infra.
func (f *factory) fetchOrigin(ctx context.Context) error {
	return f.infra(ctx, "traer el clon", func(ctx context.Context) error { return f.repo.Fetch(ctx, "origin") })
}

// findFolder pone en t la carpeta_issue, la de planes del issue en origin/issue-N (especificación
// §4.5).
func (f *factory) findFolder(ctx context.Context, t *turnCtx) error {
	rev := "origin/" + issueBranch(t.issue.Number)
	dirs, err := f.repo.Dirs(ctx, rev, f.cfg.Plans)
	if err != nil {
		return fmt.Errorf("leer las carpetas de planes de %s: %w", rev, err)
	}
	t.folder, err = issueFolder(f.cfg.Plans, t.issue.Number, t.issue.Title, dirs)
	return err
}

// prepareBox deja el sandbox de la vuelta listo para su primera sesión, exactamente en
// origin/issue-N sea cual sea su estado (especificación §6.2 paso 9, decisión 42), y devuelve ese
// SHA, el de antes de la sesión.
func (f *factory) prepareBox(ctx context.Context, t *turnCtx) (string, error) {
	branch := issueBranch(t.issue.Number)
	ref := "refs/remotes/origin/" + branch
	err := f.infra(ctx, "preparar el sandbox", func(ctx context.Context) error {
		return f.boxErr(ctx, t.box, f.boxes.Prepare(ctx, t.box, branch, ref))
	})
	if err != nil {
		return "", err
	}
	sha, err := f.repo.RevParse(ctx, ref)
	if err != nil {
		return "", fmt.Errorf("leer origin/%s: %w", branch, err)
	}
	return sha, nil
}

// decidePhase lanza decidir-fase en el sandbox, que está en before, y trae y sube sus commits
// (especificación §6.2, paso 9). Devuelve su decisión y el HEAD de issue-N ya subido.
func (f *factory) decidePhase(ctx context.Context, t *turnCtx, before string) (agent.PhaseDecision, string, error) {
	var d agent.PhaseDecision
	s, err := f.runAgent(ctx, t, agent.DecidePhase, agent.Input{State: t.column, Phases: f.brain.Phases()})
	if err != nil {
		return d, "", err
	}
	commits, err := f.land(ctx, t, agent.DecidePhase, before, s)
	if err != nil {
		return d, "", err
	}
	if err := s.err(); err != nil {
		return d, "", err
	}
	if err := json.Unmarshal(s.result, &d); err != nil {
		return d, "", fmt.Errorf("leer la salida de decidir-fase: %w", err)
	}
	return d, head(commits, before), nil
}

// askDoubts abre la ronda dudas con doubts y la marca del HEAD head de issue-N, ya subido, mueve el
// issue a Humano y borra su sandbox (especificación §6.6).
func (f *factory) askDoubts(ctx context.Context, t *turnCtx, doubts []agent.Doubt, head string) error {
	round := f.texts.DoubtsRound(comment.DoubtsData{
		Marker: comment.Marker{Kind: comment.RoundDoubts, Issue: t.issue.Number, SHA: head},
		Person: f.cfg.Person,
		Doubts: doubts,
	})
	return f.openRound(ctx, t, round)
}

// openRound publica round, el comentario que abre una ronda, mueve el issue de la vuelta a Humano y
// borra su sandbox (especificación §6.6, §8.8).
func (f *factory) openRound(ctx context.Context, t *turnCtx, round string) error {
	if err := f.publish(ctx, t.issue.Number, round); err != nil {
		return err
	}
	if err := f.move(ctx, t, colHuman); err != nil {
		return err
	}
	return f.removeBox(ctx, t)
}

// runPhase lleva el issue a la fase de d, si no está ya, y lanza su agente en el sandbox, que está
// en before (especificación §6.2, paso 11). Después guarda en commits lo que haya dejado, sube los
// commits y, si la sesión ha ido bien, publica el informe de vuelta con ellos. Si ha fallado o se ha
// quedado sin cuota, los commits se suben igual, sin informe (especificación §6.9).
func (f *factory) runPhase(ctx context.Context, t *turnCtx, d agent.PhaseDecision, before string) error {
	if d.Phase != t.column {
		if err := f.move(ctx, t, d.Phase); err != nil {
			return err
		}
	}
	s, err := f.runAgent(ctx, t, agent.Phase, agent.Input{Phase: d.Phase, Reason: d.Reason})
	if err != nil {
		return err
	}
	if err := f.commitLeftovers(ctx, t, d.Phase, before, s.err() == nil); err != nil {
		return err
	}
	commits, err := f.land(ctx, t, agent.Phase, before, s)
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
	return f.publish(ctx, t.issue.Number, f.texts.TurnReport(d.Phase, r, commentCommits(commits)))
}

// commitLeftovers hace en el sandbox, tras la sesión del agente de la fase phase (o de fusionar, con
// Fusionando), el commit de lo que ha dejado sin commit y, con empty y sin ninguno desde before, uno
// vacío, para que decidir-fase lo note (especificación §6.2, pasos 8 y 11). empty solo va tras una
// sesión de fase que ha ido bien: tras un fallo o la cuota la sesión ya queda en la telemetría.
// Con el estado de git inválido no hace nada: lo da land (arquitectura §6).
func (f *factory) commitLeftovers(ctx context.Context, t *turnCtx, phase, before string, empty bool) error {
	if _, ok, err := f.gitState(ctx, t); err != nil || !ok {
		return err
	}
	emptyMsg := ""
	if empty {
		emptyMsg = "[" + phase + "] sin commits"
	}
	return f.infra(ctx, "guardar los restos de la sesión", func(ctx context.Context) error {
		err := f.boxes.CommitLeftovers(ctx, t.box, "["+phase+"] restos sin commit", emptyMsg, before)
		return f.boxErr(ctx, t.box, err)
	})
}

// removeBox borra el sandbox de la vuelta.
func (f *factory) removeBox(ctx context.Context, t *turnCtx) error {
	return f.infra(ctx, "borrar el sandbox", func(ctx context.Context) error {
		return f.boxErr(ctx, t.box, f.boxes.Remove(ctx, t.box))
	})
}
