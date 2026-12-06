package factory

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strconv"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/git"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/sbx"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/infra"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/sandboxes"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/workspace"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/comment"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/telemetry"
)

// terminated es lo que hace work cuando decidir-fase da el issue por terminado: la red de seguridad
// sobre issue-N y su comentario «Verificación». Si falla, el issue sigue en el bucle sin moverse, y
// no es un fallo de la vuelta: la siguiente lee la salida en el comentario. Si pasa, abre la ronda
// cerrar.
func (f *factory) terminated(ctx context.Context, t *turnCtx) error {
	branch := workspace.IssueBranch(t.issue.Number)
	ref := "refs/remotes/origin/" + branch
	// land ha subido issue-N desde el host: si la respuesta del push se ha perdido, origin/issue-N
	// del clon se ha quedado atrás, y de ahí sale el sandbox de la red (ADR-03 de agents_wiki/software-factory/managers/workspace/ADR.md).
	if err := f.ws.Fetch(ctx); err != nil {
		return err
	}
	sha, err := f.ws.RevParse(ctx, ref)
	if err != nil {
		return fmt.Errorf("leer origin/%s: %w", branch, err)
	}
	ok, out, err := f.safetyNet(ctx, t, branch, ref)
	if err != nil {
		return err
	}
	verification := f.texts.Verification(comment.VerificationData{Branch: branch, SHA: sha, OK: ok, Output: out})
	if err := f.issues.Publish(ctx, t.issue.Number, verification); err != nil {
		return err
	}
	if !ok {
		t.log.Info("la red de seguridad falla: el issue sigue en el bucle")
		return nil
	}
	return f.askClose(ctx, t, sha)
}

// askClose abre la ronda cerrar sobre sha, el commit de issue-N que ha pasado la red de seguridad:
// la marca, la comparación con la rama de desarrollo, los commits, el diff --stat y el mensaje de
// la fusión. Después mueve el issue a Humano y borra su sandbox.
func (f *factory) askClose(ctx context.Context, t *turnCtx, sha string) error {
	n := t.issue.Number
	dev := "origin/" + f.cfg.DevBranch
	commits, err := f.ws.Log(ctx, dev+".."+sha)
	if err != nil {
		return fmt.Errorf("leer los commits de %s para la ronda cerrar: %w", workspace.IssueBranch(n), err)
	}
	diff, err := f.ws.DiffStat(ctx, dev+"..."+sha)
	if err != nil {
		return fmt.Errorf("leer los cambios de %s para la ronda cerrar: %w", workspace.IssueBranch(n), err)
	}
	round := f.texts.CloseRound(comment.CloseData{
		Marker:    comment.Marker{Kind: comment.RoundClose, Issue: n, SHA: sha},
		Person:    f.cfg.Person,
		Repo:      f.cfg.Repo.String(),
		DevBranch: f.cfg.DevBranch,
		Title:     t.issue.Title,
		Commits:   commentCommits(commits),
		DiffStat:  diff,
	})
	return f.openRound(ctx, t, round)
}

// safetyNet pasa todas las pruebas del proyecto sobre branch, exactamente en ref del clon del
// Engine, en un sandbox nuevo y sin Claude: lanza el proyecto.sh verificar de
// do-proyecto, con su salida en issues/<N>/verificar.log, y apunta la línea de la red en la
// telemetría. ok solo si sale con 0; con el límite pasado, mal con la salida que haya. ref es
// refs/remotes/origin/issue-N para el issue o refs/heads/<rama> para la rama de desarrollo con el
// squash sin subir, que no está en GitHub.
//
// Un sandbox que no se puede preparar o usar sigue la regla del sandbox del issue: con sbx
// respondiendo es un fallo del issue; si no, infraestructura. El sandbox se borra siempre al
// acabar, también con la parada: no sirve para nada después.
func (f *factory) safetyNet(ctx context.Context, t *turnCtx, branch, ref string) (ok bool, out string, err error) {
	name := sandboxes.VerifyName(sandboxes.Prefix(f.cfg.Repo), branch)
	defer func() {
		// Fuera de infra: con la parada no se puede esperar. Si se queda, lo borra la próxima red de
		// esta misma rama, que mira antes si existe (prepareNet).
		if err := f.boxes.Remove(context.WithoutCancel(ctx), name); err != nil {
			t.log.Warn("no se ha podido borrar el sandbox de la red de seguridad", "sandbox", name, "err", err)
		}
	}()
	start := time.Now()
	if err := f.prepareNet(ctx, t, name, branch, ref); err != nil {
		return false, "", err
	}
	t.log.Info("red de seguridad lanzada", "rama", branch, "ref", ref)
	exit, out, err := f.runNet(ctx, t, name)
	if err != nil {
		return false, "", err
	}
	elapsed := time.Since(start)
	ok = exit.Code == 0 && !exit.TimedOut
	t.log.Info("red de seguridad acabada", "rama", branch, "rc", exit.Code, "duración", elapsed, "bien", ok)
	if err := t.tel.Append(telemetry.SafetyNetLine(t.issue.Number, t.number, netPhase(t), start, elapsed, exit.Code, ok)); err != nil {
		// Como la línea de una sesión: solo es para las tablas de «Cerrado».
		t.log.Warn("no se ha podido escribir la línea de la red de seguridad en la telemetría", "err", err)
	}
	return ok, out, nil
}

// netPhase es la fase de la línea de la red de seguridad de la vuelta t: Terminado en la vuelta
// normal y Respondido en la de respuesta, donde va la del cierre.
func netPhase(t *turnCtx) string {
	if t.kind == telemetry.KindAnswer {
		return colAnswered
	}
	return phaseFinished
}

// prepareNet deja listo el sandbox name de la red de seguridad, nuevo: si queda uno de una
// verificación cortada, lo borra antes.
func (f *factory) prepareNet(ctx context.Context, t *turnCtx, name, branch, ref string) error {
	return f.infra(ctx, "preparar el sandbox de la red de seguridad", func(ctx context.Context) error {
		old, err := f.boxes.Exists(ctx, name)
		if err != nil {
			// Tal cual: Exists es la pregunta de BoxErr, y si falla sbx no responde (infraestructura).
			return err
		}
		if old {
			t.log.Info("se borra el sandbox de una red de seguridad cortada", "sandbox", name)
			if err := f.boxes.BoxErr(ctx, name, f.boxes.Remove(ctx, name)); err != nil {
				return err
			}
		}
		return f.boxes.BoxErr(ctx, name, f.boxes.Prepare(ctx, name, branch, ref))
	})
}

// runNet lanza proyecto.sh verificar en el sandbox name, con sh para no depender del bit de
// ejecución, y su salida y su salida de error juntas en issues/<N>/verificar.log.
// Devuelve cómo ha acabado y esa salida.
func (f *factory) runNet(ctx context.Context, t *turnCtx, name string) (exit sbx.Exit, out string, err error) {
	file, err := create(filepath.Join(f.dirs.issues, strconv.Itoa(t.issue.Number), "verificar.log"))
	if err != nil {
		return exit, "", fmt.Errorf("crear verificar.log: %w", err)
	}
	defer func() { err = errors.Join(err, file.Close()) }()
	exit, err = f.runInBox(ctx, t, name, "lanzar la red de seguridad", f.brain.VerifyTimeout(), file, file,
		"sh", doProyecto+"proyecto.sh", "verificar")
	if err != nil {
		return exit, "", err
	}
	data, err := readBack(file)
	if err != nil {
		return exit, "", fmt.Errorf("leer verificar.log: %w", err)
	}
	return exit, string(data), nil
}

// closeAttempts son los intentos del cierre: un push rechazado porque alguien ha subido antes, a
// issue-N o a la rama de desarrollo, empieza otro desde el Fetch.
const closeAttempts = 3

// closeIssue fusiona el issue de la vuelta en la rama de desarrollo con un squash: es la respuesta
// Cerrar a la ronda cerrar con el commit roundSHA. Hace hasta closeAttempts intentos con
// closeAttempt; nada se fuerza, y tres intentos seguidos en los que alguien ha subido antes
// (workspace.Raced) son un fallo de la vuelta, con el squash ya deshecho: el issue se queda en
// Respondido.
func (f *factory) closeIssue(ctx context.Context, t *turnCtx, roundSHA string) error {
	var err error
	for i := range closeAttempts {
		err = f.closeAttempt(ctx, t, roundSHA)
		if !workspace.Raced(err) {
			return err
		}
		if i < closeAttempts-1 {
			t.log.Info("alguien ha subido antes al cerrar: se empieza otra vez", "err", err)
		}
	}
	return fmt.Errorf("%w: %w", &infra.Failure{Reason: fmt.Sprintf("push rechazado %d veces", closeAttempts)}, err)
}

// closeAttempt es un intento del cierre: trae la rama de desarrollo a issue-N, hace el squash con
// la copia de la telemetría, le pasa la red de seguridad antes del push, lo sube, comprueba la
// fusión y la termina. Si algo falla antes del push, deshace el squash: la rama de desarrollo local
// queda como la remota y no se cierra ni se borra nada. Un error que envuelve git.ErrRejected o
// workspace.ErrDevMoved es de alguien que ha subido antes, y pide otro intento.
func (f *factory) closeAttempt(ctx context.Context, t *turnCtx, roundSHA string) error {
	if err := f.ws.Fetch(ctx); err != nil {
		return err
	}
	if stop, err := f.devForClose(ctx, t); err != nil || stop {
		return err
	}
	squash, err := f.squashIssue(ctx, t)
	if errors.Is(err, git.ErrEmptySquash) {
		return f.closeEmpty(ctx, t, roundSHA)
	}
	if err != nil {
		return workspace.JoinCleanup(err, f.ws.UndoSquash(ctx))
	}
	dev := f.cfg.DevBranch
	// La red sale de la rama local del clon: el squash aún no está en GitHub (ADR-07 de agents_wiki/software-factory/factory/bucle/ADR.md).
	ok, out, err := f.safetyNet(ctx, t, dev, "refs/heads/"+dev)
	switch {
	case err != nil:
		return workspace.JoinCleanup(err, f.ws.UndoSquash(ctx))
	case !ok:
		return f.closeNetFailed(ctx, t, out)
	}
	if err := f.ws.PushBranch(ctx, dev, squash); err != nil {
		return workspace.JoinCleanup(err, f.ws.UndoSquash(ctx))
	}
	// Con la fusión en GitHub, la respuesta Cerrar ya está aplicada.
	t.roundURL = ""
	t.log.Info("fusión subida", "rama", dev, "commit", squash)
	checked, err := f.checkClose(ctx, t, squash)
	if err != nil || checked == "" {
		return err
	}
	return f.finishClose(ctx, t, squash, checked)
}

// devForClose trae origin/<rama> a issue-N para el cierre y deja el clon en la rama de desarrollo,
// igual que origin/<rama>. Si choca, abre la ronda conflictos al cerrar y stop dice que la vuelta
// acaba. Si no, el merge va en el host, como en bringDevBranch, y si alguien ha subido antes a
// issue-N su error envuelve git.ErrRejected.
func (f *factory) devForClose(ctx context.Context, t *turnCtx) (stop bool, err error) {
	inside, files, err := f.ws.DevConflicts(ctx, t.issue.Number)
	switch {
	case err != nil:
		return false, err
	case len(files) > 0:
		return true, f.conflictAtClose(ctx, t, files)
	case !inside:
		if err := f.ws.MergeOnHost(ctx, t.issue.Number); err != nil {
			return false, err
		}
		return false, f.ws.DevStillInside(ctx, t.issue.Number)
	}
	if err := f.ws.SwitchDev(ctx); err != nil {
		return false, fmt.Errorf("volver a la rama de desarrollo: %w", err)
	}
	return false, nil
}

// conflictAtClose abre la ronda conflictos «al cerrar» con files, los ficheros que chocan al traer
// origin/<rama> a issue-N, y los dos SHA en la marca: al cerrar no
// hay agente fusionar, y la persona lo resuelve a mano.
func (f *factory) conflictAtClose(ctx context.Context, t *turnCtx, files []string) error {
	n := t.issue.Number
	var shas [2]string
	for i, branch := range []string{workspace.IssueBranch(n), f.cfg.DevBranch} {
		var err error
		if shas[i], err = f.ws.RevParse(ctx, "refs/remotes/origin/"+branch); err != nil {
			return fmt.Errorf("leer origin/%s: %w", branch, err)
		}
	}
	t.log.Info("conflicto al traer la rama de desarrollo para cerrar", "ficheros", files)
	round := f.texts.ConflictRound(comment.ConflictData{
		Marker:    comment.Marker{Kind: comment.RoundConflicts, Issue: n, SHA: shas[0], DevSHA: shas[1]},
		Person:    f.cfg.Person,
		DevBranch: f.cfg.DevBranch,
		Folder:    t.folder,
		AtClose:   true,
		Files:     files,
	})
	return f.openRound(ctx, t, round)
}

// squashIssue hace en la rama de desarrollo local el squash de origin/issue-N, «feat(#N): <título
// exacto>», con la copia de la telemetría del issue tal como está ahora, y devuelve su SHA. Sin
// nada que fusionar, un error que envuelve git.ErrEmptySquash.
func (f *factory) squashIssue(ctx context.Context, t *turnCtx) (string, error) {
	n := t.issue.Number
	data, err := os.ReadFile(filepath.Clean(filepath.Join(f.dirs.issues, strconv.Itoa(n), "telemetria.jsonl")))
	if err != nil {
		return "", fmt.Errorf("leer la telemetría del issue: %w", err)
	}
	return f.ws.Squash(ctx, n, t.issue.Title, map[string][]byte{telemetryCopy(t.folder): data})
}

// telemetryCopy es la ruta en el repositorio de la copia de la telemetría que lleva el squash: la
// de la carpeta del issue folder.
func telemetryCopy(folder string) string {
	return path.Join(folder, "telemetria.jsonl")
}

// closeEmpty es el squash sin nada que fusionar del intento de cierre de la ronda roundSHA: si la
// fusión ya está subida (pushedClose), el cierre se cortó después del push y se termina; si no, es
// un fallo de la vuelta.
func (f *factory) closeEmpty(ctx context.Context, t *turnCtx, roundSHA string) error {
	squash, checked, err := f.pushedClose(ctx, t, roundSHA)
	switch {
	case err != nil:
		return err
	case squash == "":
		return &infra.Failure{Reason: "nada que fusionar"}
	}
	t.log.Info("la fusión ya estaba subida: se termina el cierre", "fusión", squash)
	t.roundURL = ""
	return f.finishClose(ctx, t, squash, checked)
}

// closeNetFailed es la red del cierre que falla con la salida out: deshace
// el squash, publica la Verificación de la rama de desarrollo con el squash y lleva el issue a
// Pendiente, de donde irá a Depurando. La Verificación deja la ronda aplicada. El sandbox de la
// respuesta también se borra: con Cerrar no se queda nunca.
func (f *factory) closeNetFailed(ctx context.Context, t *turnCtx, out string) error {
	if err := f.ws.UndoSquash(ctx); err != nil {
		return err
	}
	t.log.Info("la red de seguridad del cierre falla: no se sube nada y el issue vuelve a Pendiente")
	verification := f.texts.Verification(comment.VerificationData{Branch: f.cfg.DevBranch, Squash: true, Output: out})
	if err := f.publishAnswer(ctx, t, verification); err != nil {
		return err
	}
	if err := f.move(ctx, t, colPending); err != nil {
		return err
	}
	return f.boxes.RemoveBox(ctx, t.box)
}

// checkClose comprueba la fusión ya subida, squash: squash en la historia de origin/<rama>, aunque
// otro haya subido después, y sin diferencias con origin/issue-N salvo la copia de la telemetría.
// Devuelve el SHA de origin/issue-N comprobado. Si no cuadra, abre la ronda fallos con lo que no
// cuadra y devuelve "": la fusión ya está en GitHub, así que no se deshace nada ni se arregla sola.
func (f *factory) checkClose(ctx context.Context, t *turnCtx, squash string) (string, error) {
	// Tras un push desde el host, el clon solo vale después de un Fetch (ADR-03 de agents_wiki/software-factory/managers/workspace/ADR.md).
	if err := f.ws.Fetch(ctx); err != nil {
		return "", err
	}
	n := t.issue.Number
	dev, issue := "refs/remotes/origin/"+f.cfg.DevBranch, "refs/remotes/origin/"+workspace.IssueBranch(n)
	checked, err := f.ws.RevParse(ctx, issue)
	if err != nil {
		return "", fmt.Errorf("leer %s: %w", issue, err)
	}
	inside, err := f.ws.Contains(ctx, dev, squash)
	if err != nil {
		return "", err
	}
	mismatch := &comment.Mismatch{DevBranch: f.cfg.DevBranch, SHA: squash, Title: t.issue.Title}
	if inside {
		diff, err := f.ws.ChangedFiles(ctx, squash, issue)
		if err != nil {
			return "", fmt.Errorf("comparar la fusión con %s: %w", workspace.IssueBranch(n), err)
		}
		if mismatch.Files = mergeDiff(diff, telemetryCopy(t.folder)); len(mismatch.Files) == 0 {
			return checked, nil
		}
	}
	t.log.Warn("la fusión subida no cuadra: ronda fallos", "en origin", inside, "ficheros", mismatch.Files)
	round := f.texts.FailuresRound(comment.FailuresData{
		Marker:   comment.Marker{Kind: comment.RoundFailures, Issue: n, SHA: checked},
		Person:   f.cfg.Person,
		Mismatch: mismatch,
	})
	return "", f.openRound(ctx, t, round)
}

// mergeDiff son los ficheros de diff, los que difieren entre la fusión o la rama de desarrollo e issue-N, sin
// telemetryPath, la copia de la telemetría que solo lleva el squash.
func mergeDiff(diff []string, telemetryPath string) []string {
	return slices.DeleteFunc(slices.Clone(diff), func(file string) bool { return file == telemetryPath })
}

// finishClose es el final del cierre y se puede repetir:
// «Cerrado», issue-N borrada en GitHub solo si sigue en checked, el SHA comprobado, y closeOut, que
// cierra el issue lo último. squash es la fusión que anuncia «Cerrado», o "" si ya está publicado
// después de la ronda. Con checked "" (no se ha podido comprobar) issue-N se conserva.
func (f *factory) finishClose(ctx context.Context, t *turnCtx, squash, checked string) error {
	n := t.issue.Number
	branch := workspace.IssueBranch(n)
	if squash != "" {
		remote, err := f.ws.RemoteSHA(ctx, branch)
		if err != nil {
			return err
		}
		block, err := telemetry.ClosedBlockOf(t.tel, t.folder)
		if err != nil {
			return err
		}
		closed := f.texts.Closed(comment.ClosedData{
			Issue:      n,
			DevBranch:  f.cfg.DevBranch,
			SHA:        squash,
			Title:      t.issue.Title,
			BranchKept: remote != "" && remote != checked,
			BranchSHA:  remote,
			Telemetry:  block,
		})
		if err := f.issues.Publish(ctx, n, closed); err != nil {
			return err
		}
	}
	if err := f.ws.DeleteIssueBranch(ctx, n, checked); err != nil {
		return err
	}
	return f.closeOut(ctx, t, github.CloseCompleted)
}

// discard cierra sin fusionar el issue de la vuelta, como ha pedido la persona en la ronda de URL
// from: «Cerrado sin fusionar», con issue-N, que se conserva en GitHub, y el bloque de telemetría,
// y después closeOut, que lo cierra como not planned lo último.
func (f *factory) discard(ctx context.Context, t *turnCtx, from string) error {
	n := t.issue.Number
	remote, err := f.ws.RemoteSHA(ctx, workspace.IssueBranch(n))
	if err != nil {
		return err
	}
	block, err := telemetry.ClosedBlockOf(t.tel, t.folder)
	if err != nil {
		return err
	}
	unmerged := f.texts.ClosedUnmerged(comment.ClosedData{Issue: n, RoundURL: from, BranchSHA: remote, Telemetry: block})
	if err := f.publishAnswer(ctx, t, unmerged); err != nil {
		return err
	}
	return f.closeOut(ctx, t, github.CloseNotPlanned)
}

// closeOut es el final del cierre y del descarte tras su comentario:
// borra el sandbox del issue, si existe, pasa la tarjeta a Hecho y, lo último, cierra el issue con
// reason. Así una caída deja el issue abierto, y lo termina la vuelta siguiente o, ya en Hecho, la
// limpieza (CloseCut de managers/issues).
func (f *factory) closeOut(ctx context.Context, t *turnCtx, reason github.CloseReason) error {
	if err := f.boxes.RemoveBox(ctx, t.box); err != nil {
		return err
	}
	if err := f.move(ctx, t, colDone); err != nil {
		return err
	}
	if err := f.issues.Close(ctx, t.issue.Number, reason); err != nil {
		return err
	}
	t.log.Info("issue cerrado", "motivo", reason)
	return nil
}
