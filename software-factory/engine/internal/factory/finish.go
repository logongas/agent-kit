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

	"github.com/logongas/agent-kit/software-factory/engine/internal/comment"
	"github.com/logongas/agent-kit/software-factory/engine/internal/git"
	"github.com/logongas/agent-kit/software-factory/engine/internal/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/sandbox"
	"github.com/logongas/agent-kit/software-factory/engine/internal/telemetry"
)

// terminated es lo que hace work cuando decidir-fase da el issue por terminado (especificación
// §6.4): la red de seguridad sobre issue-N y su comentario «Verificación». Si falla, el issue sigue
// en el bucle sin moverse, y no es un fallo de la vuelta: la siguiente lee la salida en el
// comentario. Si pasa, abre la ronda cerrar.
func (f *factory) terminated(ctx context.Context, t *turnCtx) error {
	branch := issueBranch(t.issue.Number)
	ref := "refs/remotes/origin/" + branch
	// land ha subido issue-N desde el host: si la respuesta del push se ha perdido, origin/issue-N
	// del clon se ha quedado atrás, y de ahí sale el sandbox de la red (ADR-117).
	if err := f.fetchOrigin(ctx); err != nil {
		return err
	}
	sha, err := f.repo.RevParse(ctx, ref)
	if err != nil {
		return fmt.Errorf("leer origin/%s: %w", branch, err)
	}
	ok, out, err := f.safetyNet(ctx, t, branch, ref)
	if err != nil {
		return err
	}
	verification := f.texts.Verification(comment.VerificationData{Branch: branch, SHA: sha, OK: ok, Output: out})
	if err := f.publish(ctx, t.issue.Number, verification); err != nil {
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
// la fusión. Después mueve el issue a Humano y borra su sandbox (especificación §6.4, §6.6).
func (f *factory) askClose(ctx context.Context, t *turnCtx, sha string) error {
	n := t.issue.Number
	dev := "origin/" + f.cfg.DevBranch
	commits, err := f.repo.Log(ctx, dev+".."+sha)
	if err != nil {
		return fmt.Errorf("leer los commits de %s para la ronda cerrar: %w", issueBranch(n), err)
	}
	diff, err := f.repo.DiffStat(ctx, dev+"..."+sha)
	if err != nil {
		return fmt.Errorf("leer los cambios de %s para la ronda cerrar: %w", issueBranch(n), err)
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
// Engine, en un sandbox nuevo y sin Claude (especificación §8.7): lanza el proyecto.sh verificar de
// do-proyecto, con su salida en issues/<N>/verificar.log, y apunta la línea de la red en la
// telemetría. ok solo si sale con 0; con el límite pasado, mal con la salida que haya. ref es
// refs/remotes/origin/issue-N para el issue o refs/heads/<rama> para la rama de desarrollo con el
// squash sin subir, que no está en GitHub.
//
// Un sandbox que no se puede preparar o usar sigue la regla del sandbox del issue (arquitectura §3.11,
// decisión 9): con sbx respondiendo es un fallo del issue; si no, infraestructura. El sandbox se
// borra siempre al acabar, también con la parada: no sirve para nada después.
func (f *factory) safetyNet(ctx context.Context, t *turnCtx, branch, ref string) (ok bool, out string, err error) {
	name := sandbox.VerifyName(sandbox.Prefix(f.cfg.Repo), branch)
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
	if err := t.tel.Append(safetyNetLine(t, start, elapsed, exit.Code, ok)); err != nil {
		// Como la línea de una sesión: solo es para las tablas de «Cerrado».
		t.log.Warn("no se ha podido escribir la línea de la red de seguridad en la telemetría", "err", err)
	}
	return ok, out, nil
}

// prepareNet deja listo el sandbox name de la red de seguridad, nuevo: si queda uno de una
// verificación cortada, lo borra antes.
func (f *factory) prepareNet(ctx context.Context, t *turnCtx, name, branch, ref string) error {
	return f.infra(ctx, "preparar el sandbox de la red de seguridad", func(ctx context.Context) error {
		old, err := f.boxes.Exists(ctx, name)
		if err != nil {
			// Tal cual: Exists es la pregunta de boxErr, y si falla sbx no responde (infraestructura).
			return err
		}
		if old {
			t.log.Info("se borra el sandbox de una red de seguridad cortada", "sandbox", name)
			if err := f.boxErr(ctx, name, f.boxes.Remove(ctx, name)); err != nil {
				return err
			}
		}
		return f.boxErr(ctx, name, f.boxes.Prepare(ctx, name, branch, ref))
	})
}

// runNet lanza proyecto.sh verificar en el sandbox name, con sh para no depender del bit de
// ejecución (especificación §3), y su salida y su salida de error juntas en issues/<N>/verificar.log.
// Devuelve cómo ha acabado y esa salida.
func (f *factory) runNet(ctx context.Context, t *turnCtx, name string) (exit sandbox.Exit, out string, err error) {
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

// safetyNetLine es la línea de telemetría de una red de seguridad de la vuelta de t, que empezó en
// start, duró elapsed y acabó con el código rc (especificación §9.3). Como en la versión en bash, la
// duración es lo que ha esperado la vuelta: desde antes de preparar el sandbox hasta que acaba la
// orden. Su fase es Terminado en la vuelta normal y Respondido en la de respuesta, donde va la del
// cierre, también como en bash. Ninguna red corre ya dentro de una sesión.
func safetyNetLine(t *turnCtx, start time.Time, elapsed time.Duration, rc int, ok bool) telemetry.Line {
	phase, result := phaseFinished, telemetry.ResultOK
	if t.kind == telemetry.KindAnswer {
		phase = colAnswered
	}
	if !ok {
		result = telemetry.ResultBad
	}
	return telemetry.Line{
		Date:          start,
		StartMs:       start.UnixMilli(),
		Issue:         t.issue.Number,
		Turn:          t.number,
		Phase:         phase,
		Session:       telemetry.SessionSafetyNet,
		Where:         telemetry.WhereVerify,
		RC:            new(rc),
		Result:        result,
		Error:         new(!ok),
		DurationMs:    elapsed.Milliseconds(),
		InsideSession: new(false),
	}
}

// closeAttempts son los intentos del cierre: un push rechazado porque alguien ha subido antes, a
// issue-N o a la rama de desarrollo, empieza otro desde el Fetch (especificación §6.5).
const closeAttempts = 3

// closeIssue fusiona el issue de la vuelta en la rama de desarrollo con un squash: es la respuesta
// Cerrar a la ronda cerrar con el commit roundSHA (especificación §6.5, decisión 46). Hace hasta
// closeAttempts intentos con closeAttempt; nada se fuerza, y tres intentos seguidos en los que alguien
// ha subido antes (closeRaced) son un fallo de la vuelta, con el squash ya deshecho: el issue se queda
// en Respondido.
func (f *factory) closeIssue(ctx context.Context, t *turnCtx, roundSHA string) error {
	var err error
	for i := range closeAttempts {
		err = f.closeAttempt(ctx, t, roundSHA)
		if !closeRaced(err) {
			return err
		}
		if i < closeAttempts-1 {
			t.log.Info("alguien ha subido antes al cerrar: se empieza otra vez", "err", err)
		}
	}
	return fmt.Errorf("%w: %w", &failure{reason: fmt.Sprintf("push rechazado %d veces", closeAttempts)}, err)
}

// errDevMoved es la rama de desarrollo que ha avanzado en GitHub mientras se fusionaba en issue-N: el
// squash saldría de una rama de desarrollo que issue-N no tiene dentro.
var errDevMoved = errors.New("la rama de desarrollo ha avanzado durante la fusión en issue-N")

// closeRaced dice si err es de alguien que ha subido antes durante el intento, con el clon ya en la
// rama de desarrollo como origin: pide otro intento.
func closeRaced(err error) bool {
	return errors.Is(err, git.ErrRejected) || errors.Is(err, errDevMoved)
}

// joinCleanup une cause con cleanup, el error de devolver el clon a la rama de desarrollo igual que
// origin. Si cleanup falla, cause deja de pedir otro intento (closeRaced), porque el siguiente
// partiría de un clon a medio deshacer: es un *failure con el motivo corto de cause, y los dos
// errores solo van en su texto.
func joinCleanup(cause, cleanup error) error {
	if cleanup == nil || !closeRaced(cause) {
		return errors.Join(cause, cleanup)
	}
	reason := "push rechazado"
	if errors.Is(cause, errDevMoved) {
		reason = errDevMoved.Error()
	}
	if fail := (*failure)(nil); errors.As(cause, &fail) {
		reason = fail.reason
	}
	// Sin %w en cause: su cadena lleva el rechazo.
	return fmt.Errorf("%w: %s; %w", &failure{reason: reason}, cause.Error(), cleanup)
}

// closeAttempt es un intento del cierre (especificación §6.5, pasos 1-6): trae la rama de desarrollo a
// issue-N, hace el squash con la copia de la telemetría, le pasa la red de seguridad antes del push,
// lo sube, comprueba la fusión y la termina. Si algo falla antes del push, deshace el squash: la rama
// de desarrollo local queda como la remota y no se cierra ni se borra nada. Un error que envuelve
// git.ErrRejected o errDevMoved es de alguien que ha subido antes, y pide otro intento.
func (f *factory) closeAttempt(ctx context.Context, t *turnCtx, roundSHA string) error {
	if err := f.fetchOrigin(ctx); err != nil {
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
		return joinCleanup(err, f.undoSquash(ctx))
	}
	dev := f.cfg.DevBranch
	// La red sale de la rama local del clon: el squash aún no está en GitHub (ADR-123).
	ok, out, err := f.safetyNet(ctx, t, dev, "refs/heads/"+dev)
	switch {
	case err != nil:
		return joinCleanup(err, f.undoSquash(ctx))
	case !ok:
		return f.closeNetFailed(ctx, t, out)
	}
	if err := f.pushBranch(ctx, dev, squash); err != nil {
		return joinCleanup(err, f.undoSquash(ctx))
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
// igual que origin/<rama> (especificación §6.5, paso 1). Si choca, abre la ronda conflictos al
// cerrar y stop dice que la vuelta acaba. Si no, el merge va en el host, como en el paso 8, y si
// alguien ha subido antes a issue-N su error envuelve git.ErrRejected.
func (f *factory) devForClose(ctx context.Context, t *turnCtx) (stop bool, err error) {
	inside, files, err := f.devConflicts(ctx, t)
	switch {
	case err != nil:
		return false, err
	case len(files) > 0:
		return true, f.conflictAtClose(ctx, t, files)
	case !inside:
		if err := f.mergeOnHost(ctx, t); err != nil {
			return false, err
		}
		return false, f.devStillInside(ctx, t)
	}
	if err := f.repo.SwitchDev(ctx); err != nil {
		return false, fmt.Errorf("volver a la rama de desarrollo: %w", err)
	}
	return false, nil
}

// devStillInside comprueba, tras el merge en el host, que la rama de desarrollo en la que queda el clon está
// dentro de origin/issue-N. El Fetch de después del push puede traer commits que otro ha subido
// mientras tanto: el squash los llevaría sin que issue-N los tenga, y es errDevMoved, otro intento.
func (f *factory) devStillInside(ctx context.Context, t *turnCtx) error {
	dev, branch := "origin/"+f.cfg.DevBranch, "origin/"+issueBranch(t.issue.Number)
	inside, err := f.repo.IsAncestor(ctx, dev, branch)
	switch {
	case err != nil:
		return fmt.Errorf("mirar si %s está dentro de %s: %w", dev, branch, err)
	case !inside:
		return errDevMoved
	}
	return nil
}

// conflictAtClose abre la ronda conflictos «al cerrar» con files, los ficheros que chocan al traer
// origin/<rama> a issue-N, y los dos SHA en la marca (especificación §6.5 paso 1, §6.6): al cerrar no
// hay agente fusionar, y la persona lo resuelve a mano.
func (f *factory) conflictAtClose(ctx context.Context, t *turnCtx, files []string) error {
	n := t.issue.Number
	var shas [2]string
	for i, branch := range []string{issueBranch(n), f.cfg.DevBranch} {
		var err error
		if shas[i], err = f.repo.RevParse(ctx, "refs/remotes/origin/"+branch); err != nil {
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
// exacto>», con la copia de la telemetría del issue tal como está ahora (especificación §6.5 paso 2,
// §9.3), y devuelve su SHA. Sin nada que fusionar, un error que envuelve git.ErrEmptySquash.
func (f *factory) squashIssue(ctx context.Context, t *turnCtx) (string, error) {
	n := t.issue.Number
	data, err := os.ReadFile(filepath.Clean(filepath.Join(f.dirs.issues, strconv.Itoa(n), "telemetria.jsonl")))
	if err != nil {
		return "", fmt.Errorf("leer la telemetría del issue: %w", err)
	}
	msg := fmt.Sprintf("feat(#%d): %s", n, t.issue.Title)
	return f.repo.SquashCommit(ctx, "origin/"+issueBranch(n), msg, map[string][]byte{telemetryCopy(t.folder): data})
}

// telemetryCopy es la ruta en el repositorio de la copia de la telemetría que lleva el squash: la de la
// carpeta del issue folder (arquitectura §11).
func telemetryCopy(folder string) string {
	return path.Join(folder, "telemetria.jsonl")
}

// closeEmpty es el squash sin nada que fusionar del intento de cierre de la ronda roundSHA
// (especificación §6.5 paso 2): si la fusión ya está subida (pushedClose), el cierre se cortó después
// del push y se termina; si no, es un fallo de la vuelta.
func (f *factory) closeEmpty(ctx context.Context, t *turnCtx, roundSHA string) error {
	squash, checked, err := f.pushedClose(ctx, t, roundSHA)
	switch {
	case err != nil:
		return err
	case squash == "":
		return &failure{reason: "nada que fusionar"}
	}
	t.log.Info("la fusión ya estaba subida: se termina el cierre", "fusión", squash)
	t.roundURL = ""
	return f.finishClose(ctx, t, squash, checked)
}

// undoSquash deja la rama de desarrollo local como origin/<rama>: deshace el squash sin subir.
func (f *factory) undoSquash(ctx context.Context) error {
	if err := f.repo.ResetHard(ctx, "origin/"+f.cfg.DevBranch); err != nil {
		return fmt.Errorf("deshacer el squash: %w", err)
	}
	return nil
}

// closeNetFailed es la red del cierre que falla con la salida out (especificación §6.5 paso 3): deshace
// el squash, publica la Verificación de la rama de desarrollo con el squash y lleva el issue a
// Pendiente, de donde irá a Depurando. La Verificación deja la ronda aplicada. El sandbox de la
// respuesta también se borra: con Cerrar no se queda nunca (especificación §8.8).
func (f *factory) closeNetFailed(ctx context.Context, t *turnCtx, out string) error {
	if err := f.undoSquash(ctx); err != nil {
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
	return f.removeBox(ctx, t)
}

// checkClose comprueba la fusión ya subida, squash (especificación §6.5 paso 5): squash en la historia
// de origin/<rama>, aunque otro haya subido después, y sin diferencias con origin/issue-N salvo la copia
// de la telemetría. Devuelve el SHA de origin/issue-N comprobado. Si no cuadra, abre la ronda fallos
// con lo que no cuadra y devuelve "": la fusión ya está en GitHub, así que no se deshace nada ni se
// arregla sola (decisión 35).
func (f *factory) checkClose(ctx context.Context, t *turnCtx, squash string) (string, error) {
	// Tras un push desde el host, el clon solo vale después de un Fetch (ADR-117).
	if err := f.fetchOrigin(ctx); err != nil {
		return "", err
	}
	n := t.issue.Number
	dev, issue := "refs/remotes/origin/"+f.cfg.DevBranch, "refs/remotes/origin/"+issueBranch(n)
	checked, err := f.repo.RevParse(ctx, issue)
	if err != nil {
		return "", fmt.Errorf("leer %s: %w", issue, err)
	}
	inside, err := f.contains(ctx, dev, squash)
	if err != nil {
		return "", err
	}
	mismatch := &comment.Mismatch{DevBranch: f.cfg.DevBranch, SHA: squash, Title: t.issue.Title}
	if inside {
		diff, err := f.repo.ChangedFiles(ctx, squash, issue)
		if err != nil {
			return "", fmt.Errorf("comparar la fusión con %s: %w", issueBranch(n), err)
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

// finishClose es el final del cierre (especificación §6.5 paso 6, decisión 46) y se puede repetir:
// «Cerrado», issue-N borrada en GitHub solo si sigue en checked, el SHA comprobado, y closeOut, que
// cierra el issue lo último. squash es la fusión que anuncia «Cerrado», o "" si ya está publicado
// después de la ronda. Con checked "" (no se ha podido comprobar) issue-N se conserva.
func (f *factory) finishClose(ctx context.Context, t *turnCtx, squash, checked string) error {
	n := t.issue.Number
	branch := issueBranch(n)
	if squash != "" {
		remote, err := f.remoteSHA(ctx, branch)
		if err != nil {
			return err
		}
		block, err := closedTelemetry(t)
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
		if err := f.publish(ctx, n, closed); err != nil {
			return err
		}
	}
	if err := f.deleteIssueBranch(ctx, t, checked); err != nil {
		return err
	}
	return f.closeOut(ctx, t, github.CloseCompleted)
}

// deleteIssueBranch borra issue-N en GitHub solo si sigue en checked: lo que alguien haya subido
// después de la comprobación no se borra, se conserva y se apunta en el log. El clon no tiene ramas
// issue-N locales que borrar (arquitectura §3.9).
func (f *factory) deleteIssueBranch(ctx context.Context, t *turnCtx, checked string) error {
	branch := issueBranch(t.issue.Number)
	return f.infra(ctx, "borrar "+branch, func(ctx context.Context) error {
		remote, err := f.repo.RemoteSHA(ctx, branch)
		switch {
		case err != nil || remote == "":
			return err
		case remote != checked:
			t.log.Warn("la rama se conserva en GitHub: ha cambiado después de la comprobación", "rama", branch, "en", remote, "comprobada", checked)
			return nil
		}
		if err := f.repo.DeleteRemoteBranch(ctx, branch); err != nil {
			return err
		}
		t.log.Info("rama borrada en GitHub", "rama", branch)
		return nil
	})
}

// discard cierra sin fusionar el issue de la vuelta, como ha pedido la persona en la ronda de URL from
// (especificación §6.5 «Descarte»): «Cerrado sin fusionar», con issue-N, que se conserva en GitHub, y
// el bloque de telemetría, y después closeOut, que lo cierra como not planned lo último.
func (f *factory) discard(ctx context.Context, t *turnCtx, from string) error {
	n := t.issue.Number
	remote, err := f.remoteSHA(ctx, issueBranch(n))
	if err != nil {
		return err
	}
	block, err := closedTelemetry(t)
	if err != nil {
		return err
	}
	unmerged := f.texts.ClosedUnmerged(comment.ClosedData{Issue: n, RoundURL: from, BranchSHA: remote, Telemetry: block})
	if err := f.publishAnswer(ctx, t, unmerged); err != nil {
		return err
	}
	return f.closeOut(ctx, t, github.CloseNotPlanned)
}

// closedTelemetry es el bloque de telemetría de «Cerrado» o «Cerrado sin fusionar» de la vuelta t. Se
// compone ahora, con la sesión de respuesta y la red del cierre; la línea final de la vuelta se
// escribe después y solo queda en issues/<N>/ (arquitectura §11).
func closedTelemetry(t *turnCtx) (string, error) {
	lines, err := t.tel.Lines()
	if err != nil {
		return "", fmt.Errorf("leer la telemetría del issue: %w", err)
	}
	return telemetry.ClosedBlock(lines, t.folder), nil
}

// closeOut es el final del cierre y del descarte tras su comentario (especificación §6.5, decisión 46):
// borra el sandbox del issue, si existe, pasa la tarjeta a Hecho y, lo último, cierra el issue con
// reason. Así una caída deja el issue abierto, y lo termina la vuelta siguiente o, ya en Hecho, la
// limpieza (closeCut).
func (f *factory) closeOut(ctx context.Context, t *turnCtx, reason github.CloseReason) error {
	if err := f.removeBox(ctx, t); err != nil {
		return err
	}
	if err := f.move(ctx, t, colDone); err != nil {
		return err
	}
	n := t.issue.Number
	if err := f.infra(ctx, fmt.Sprintf("cerrar el issue %d", n), func(ctx context.Context) error {
		return f.gh.Close(ctx, n, reason)
	}); err != nil {
		return err
	}
	t.log.Info("issue cerrado", "motivo", reason)
	return nil
}

// remoteSHA es el SHA de branch en GitHub, "" si no existe, leído dentro de infra.
func (f *factory) remoteSHA(ctx context.Context, branch string) (string, error) {
	var sha string
	err := f.infra(ctx, "leer "+branch+" en GitHub", func(ctx context.Context) error {
		var err error
		sha, err = f.repo.RemoteSHA(ctx, branch)
		return err
	})
	return sha, err
}
