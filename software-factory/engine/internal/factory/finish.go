package factory

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"strconv"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/infra"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/issues"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/sandboxes"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/workspace"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/comment"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/telemetry"
)

// terminated es lo que hace work cuando decidir-fase da el issue por terminado: la red de seguridad
// sobre la rama del issue y su comentario «Verificación». Si falla, el issue sigue en el bucle sin
// moverse, y no es un fallo de la vuelta: la siguiente lee la salida en el comentario. Si pasa, abre
// la ronda cerrar.
func (f *factory) terminated(ctx context.Context, t *turnCtx) error {
	n := t.issue.Number
	// land ha subido la rama desde el host: con la respuesta del push perdida, origin/<rama> del clon
	// se ha quedado atrás.
	if err := f.ws.Fetch(ctx); err != nil {
		return err
	}
	// La rama local, que es la que se prueba, como origin.
	if err := f.pullWorktree(ctx, n); err != nil {
		return err
	}
	branch, err := f.ws.Branch(ctx, n)
	if err != nil {
		return err
	}
	sha, err := f.ws.RevParse(ctx, "refs/remotes/origin/"+branch)
	if err != nil {
		return fmt.Errorf("leer origin/%s: %w", branch, err)
	}
	ok, out, err := f.verifyBranch(ctx, t, branch, sha)
	if err != nil {
		return err
	}
	verification := f.texts.Verification(comment.VerificationData{Branch: branch, SHA: sha, OK: ok, Output: out})
	if err := f.issues.Publish(ctx, n, verification); err != nil {
		return err
	}
	if !ok {
		t.log.Info("la red de seguridad falla: el issue sigue en el bucle")
		return nil
	}
	return f.askClose(ctx, t, branch, sha)
}

// askClose abre la ronda cerrar sobre sha, el commit de la rama branch del issue que ha pasado la red
// de seguridad:
// la marca, la comparación con la rama de desarrollo, los commits, el diff --stat y el mensaje de
// la fusión. Después mueve el issue a Humano.
func (f *factory) askClose(ctx context.Context, t *turnCtx, branch, sha string) error {
	n := t.issue.Number
	dev := "origin/" + f.cfg.DevBranch
	commits, err := f.ws.Log(ctx, dev+".."+sha)
	if err != nil {
		return fmt.Errorf("leer los commits de %s para la ronda cerrar: %w", branch, err)
	}
	diff, err := f.ws.DiffStat(ctx, dev+"..."+sha)
	if err != nil {
		return fmt.Errorf("leer los cambios de %s para la ronda cerrar: %w", branch, err)
	}
	round := f.texts.CloseRound(comment.CloseData{
		Marker:    comment.Marker{Kind: comment.RoundClose, Issue: n, SHA: sha},
		Person:    f.cfg.Person,
		Repo:      f.cfg.Repo.String(),
		DevBranch: f.cfg.DevBranch,
		Branch:    branch,
		Title:     t.issue.Title,
		Commits:   commentCommits(commits),
		DiffStat:  diff,
	})
	return f.openRound(ctx, t, round)
}

// verifyBranch pasa la red de seguridad, todas las pruebas del proyecto, sobre el commit sha de la
// rama branch del issue: en una copia limpia y suelta del clon, que se borra al acabar, y en una VM
// nueva sin agente. La salida va a issues/<N>/verificar.log y la red, a la telemetría. ok solo si la
// orden acaba con 0; con el plazo pasado, mal con la salida que haya.
func (f *factory) verifyBranch(ctx context.Context, t *turnCtx, branch, sha string) (ok bool, out string, err error) {
	run := f.newNetRun(t.issue.Number)
	copied := run.output + "-clon"
	defer func() {
		if err := os.RemoveAll(copied); err != nil {
			t.log.Warn("no se ha podido borrar la copia de la red de seguridad", "carpeta", copied, "err", err)
		}
	}()
	if err := f.ws.CopyBranch(ctx, copied, branch, sha); err != nil {
		return false, "", err
	}
	log, err := f.verifyLog(t.issue.Number)
	if err != nil {
		return false, "", err
	}
	defer func() { err = errors.Join(err, log.Close()) }()
	t.log.Info("red de seguridad lanzada", "rama", branch, "commit", sha, "resultados", run.output)
	res, err := f.boxes.Exec(ctx, sandboxes.ExecSpec{
		Project: copied,
		Output:  run.output,
		Log:     log,
		Timeout: f.brain.VerifyTimeout(),
		Cmd:     verifyCommand(),
	})
	if err != nil {
		return false, "", err
	}
	ok = res.Status == sandboxes.StatusCompleted
	f.netLine(t, run.start, res, ok)
	return ok, res.Output, nil
}

// verifyCommand es la orden de la red de seguridad, con sh para no depender del bit de ejecución.
func verifyCommand() []string {
	return []string{"sh", doProyecto + "proyecto.sh", "verificar"}
}

// verifyLog crea, o vacía, issues/<n>/verificar.log, la salida de la última red de seguridad.
func (f *factory) verifyLog(n int) (*os.File, error) {
	file, err := create(filepath.Join(f.dirs.issues, strconv.Itoa(n), "verificar.log"))
	if err != nil {
		return nil, fmt.Errorf("crear verificar.log: %w", err)
	}
	return file, nil
}

// netRun es una red de seguridad: cuándo empieza y su carpeta de resultados.
type netRun struct {
	start  time.Time
	output string
}

// newNetRun crea la carpeta de resultados de una red de seguridad del issue n que empieza ahora,
// issues/<n>/verificar-<marca>/: nueva, porque agent-sandbox no admite una usada.
func (f *factory) newNetRun(n int) netRun {
	start := time.Now()
	base := filepath.Join(f.dirs.issues, strconv.Itoa(n), "verificar-"+start.Format("20060102-150405"))
	output := base
	for i := 2; ; i++ {
		// Cualquier otro error lo dará agent-sandbox al escribir en ella.
		if err := os.Mkdir(output, 0o700); !errors.Is(err, fs.ErrExist) {
			return netRun{start: start, output: output}
		}
		output = base + "-" + strconv.Itoa(i)
	}
}

// netLine apunta en la telemetría la red de seguridad que empezó en start y ha acabado como res.
func (f *factory) netLine(t *turnCtx, start time.Time, res sandboxes.ExecResult, ok bool) {
	t.log.Info("red de seguridad acabada", "estado", res.Status,
		"duración", time.Duration(res.DurationMs)*time.Millisecond, "bien", ok)
	exec := telemetry.Exec{ExitCode: &res.ExitCode, CommandExitCode: res.CommandExitCode, DurationMs: res.DurationMs}
	if err := t.tel.Append(telemetry.SafetyNetLine(t.issue.Number, t.number, netPhase(t), start, exec, ok)); err != nil {
		// Como la línea de una sesión: solo es para las tablas de «Cerrado».
		t.log.Warn("no se ha podido escribir la línea de la red de seguridad en la telemetría", "err", err)
	}
}

// netBroken es el error de infraestructura de una red de seguridad que no ha llegado a decir nada
// del proyecto: su resultado no se puede leer (readErr), ha fallado la VM o la han parado. nil si ha
// pasado, ha fallado o se le ha acabado el plazo.
func netBroken(res sandboxes.ExecResult, readErr error) error {
	if readErr != nil {
		return fmt.Errorf("leer el resultado de la red de seguridad: %w", readErr)
	}
	switch res.Status {
	case sandboxes.StatusCompleted, sandboxes.StatusFailed, sandboxes.StatusTimeout:
		return nil
	}
	return fmt.Errorf("%w: la red de seguridad ha acabado en %s: %s", sandboxes.ErrUnavailable, res.Status, res.Error)
}

// netPhase es la fase de la línea de la red de seguridad de la vuelta t: Terminado en la vuelta
// normal y Respondido en la de respuesta, donde va la del cierre.
func netPhase(t *turnCtx) string {
	if t.kind == telemetry.KindAnswer {
		return colAnswered
	}
	return phaseFinished
}

// closeAttempts son los intentos del cierre: alguien que sube antes, a la rama del issue o a la de
// desarrollo, empieza otro desde update.
const closeAttempts = 3

// closeIssue fusiona el issue de la vuelta en la rama de desarrollo con un squash: es la respuesta
// Cerrar a la ronda cerrar con el commit roundSHA. Hace hasta closeAttempts intentos con
// closeAttempt; nada se fuerza, y tres intentos seguidos en los que alguien ha subido antes
// (movedMeanwhile) son un fallo de la vuelta, sin nada subido a la rama de desarrollo: el issue se
// queda en Respondido.
func (f *factory) closeIssue(ctx context.Context, t *turnCtx, roundSHA string) error {
	var err error
	for i := range closeAttempts {
		err = f.closeAttempt(ctx, t, roundSHA)
		if !movedMeanwhile(err) {
			return err
		}
		if i < closeAttempts-1 {
			t.log.Info("alguien ha subido antes al cerrar: se empieza otra vez", "err", err)
		}
	}
	return fmt.Errorf("%w: %w", &infra.Failure{Reason: fmt.Sprintf("push rechazado %d veces", closeAttempts)}, err)
}

// movedMeanwhile dice si err, de un intento del cierre, es de alguien que ha subido mientras tanto:
// a la rama del issue o a la de desarrollo al subir (workspace.ErrOriginMoved), o a la de desarrollo
// entre update y close, que la encuentra fuera de la rama del issue (workspace.ErrBaseOutside).
func movedMeanwhile(err error) bool {
	return errors.Is(err, workspace.ErrOriginMoved) || errors.Is(err, workspace.ErrBaseOutside)
}

// closeAttempt es un intento del cierre: trae la rama de desarrollo a la del issue (update) y la
// fusiona con close, que hace el squash con la copia de la telemetría, le pasa la red de seguridad,
// lo sube y borra el worktree y las ramas; después termina el cierre. Sin subirlo no se cierra ni se
// borra nada. Con un error de alguien que ha subido mientras tanto (movedMeanwhile) se pide otro
// intento. Si la red no llega a acabar por la infraestructura, se espera y se repite todo.
func (f *factory) closeAttempt(ctx context.Context, t *turnCtx, roundSHA string) error {
	n := t.issue.Number
	var closed workspace.Closed
	var out string
	err := f.infra(ctx, "cerrar la rama del issue", func(ctx context.Context) error {
		// Sin restos: update y close piden el worktree limpio.
		if err := f.restoreWorktree(ctx, n); err != nil {
			return err
		}
		if err := f.updateIssue(ctx, t); err != nil {
			return err
		}
		var err error
		closed, out, err = f.closeVerified(ctx, t)
		return err
	})
	if conflict, ok := errors.AsType[*workspace.ConflictError](err); ok {
		// Al cerrar no hay agente fusionar: lo resuelve la persona.
		if err := f.ws.Abort(ctx, n); err != nil {
			return fmt.Errorf("cancelar el merge: %w", err)
		}
		return f.conflictAtClose(ctx, t, conflict.Files)
	}
	if mismatch, ok := errors.AsType[*workspace.MismatchError](err); ok {
		return f.closeMismatch(ctx, t, mismatch)
	}
	switch {
	case errors.Is(err, workspace.ErrVerifyFailed):
		return f.closeNetFailed(ctx, t, out)
	case errors.Is(err, workspace.ErrNothingToMerge):
		return f.closeEmpty(ctx, t, roundSHA)
	case err != nil:
		return err
	}
	// Con la fusión en GitHub, la respuesta Cerrar ya está aplicada.
	t.roundURL = ""
	t.log.Info("fusión subida", "rama", f.cfg.DevBranch, "commit", closed.Squash)
	return f.finishClose(ctx, t, closed)
}

// closeVerified es close con la red de seguridad sobre el squash, antes de subirlo. Lo que escribe
// close, con la salida de la red, va a issues/<N>/verificar.log; out es solo lo que ha escrito la
// orden de la última red, y cada red que llega a acabar va a la telemetría. close da
// ErrVerifyFailed con cualquier código de la verificación: si es que la red no ha llegado a acabar,
// el error es de infraestructura (netBroken).
func (f *factory) closeVerified(ctx context.Context, t *turnCtx) (closed workspace.Closed, out string, err error) {
	n := t.issue.Number
	log, err := f.verifyLog(n)
	if err != nil {
		return closed, "", err
	}
	defer func() { err = errors.Join(err, log.Close()) }()
	// Una por intento de close: lanza la red solo si hay algo que subir.
	var runs []netRun
	verify := func() string {
		run := f.newNetRun(n)
		runs = append(runs, run)
		return f.boxes.VerifyCommand(run.output, f.brain.VerifyTimeout(), verifyCommand())
	}
	closed, err = f.ws.Close(ctx, n, closeMessage(t), f.closeFiles(t), verify, log)
	if ctx.Err() != nil {
		return closed, "", err
	}
	for i, run := range runs {
		failed := i == len(runs)-1 && errors.Is(err, workspace.ErrVerifyFailed)
		res, readErr := f.boxes.ReadExecResult(run.output)
		if broken := netBroken(res, readErr); broken != nil {
			if failed {
				return closed, "", broken
			}
			continue
		}
		f.netLine(t, run.start, res, !failed && res.Status == sandboxes.StatusCompleted)
		out = res.Output
	}
	return closed, out, err
}

// conflictAtClose abre la ronda conflictos «al cerrar» con files, los ficheros que chocan al traer
// origin/<rama de desarrollo> a la rama del issue, y los dos SHA en la marca.
func (f *factory) conflictAtClose(ctx context.Context, t *turnCtx, files []string) error {
	n := t.issue.Number
	branch, err := f.ws.Branch(ctx, n)
	if err != nil {
		return err
	}
	var shas [2]string
	for i, name := range []string{branch, f.cfg.DevBranch} {
		if shas[i], err = f.ws.RevParse(ctx, "refs/remotes/origin/"+name); err != nil {
			return fmt.Errorf("leer origin/%s: %w", name, err)
		}
	}
	t.log.Info("conflicto al traer la rama de desarrollo para cerrar", "ficheros", files)
	round := f.texts.ConflictRound(comment.ConflictData{
		Marker:    comment.Marker{Kind: comment.RoundConflicts, Issue: n, SHA: shas[0], DevSHA: shas[1]},
		Person:    f.cfg.Person,
		DevBranch: f.cfg.DevBranch,
		Branch:    branch,
		Folder:    t.folder,
		AtClose:   true,
		Files:     files,
	})
	return f.openRound(ctx, t, round)
}

// telemetryCopy es la ruta en el repositorio de la copia de la telemetría que lleva el squash: la
// de la carpeta del issue folder.
func telemetryCopy(folder string) string {
	return path.Join(folder, "telemetria.jsonl")
}

// closeMessage es el mensaje de la fusión del issue de la vuelta.
func closeMessage(t *turnCtx) string {
	return fmt.Sprintf("feat(#%d): %s", t.issue.Number, t.issue.Title)
}

// closeFiles son los ficheros que la fusión lleva además de la rama del issue, para close: la copia
// de la telemetría del issue tal como está ahora.
func (f *factory) closeFiles(t *turnCtx) map[string]string {
	return map[string]string{telemetryCopy(t.folder): filepath.Join(f.dirs.issues, strconv.Itoa(t.issue.Number), "telemetria.jsonl")}
}

// closeEmpty es el close sin nada que fusionar del intento de cierre de la ronda roundSHA: si la
// fusión ya está subida (pushedClose), se termina el cierre; si no, es un fallo de la vuelta.
func (f *factory) closeEmpty(ctx context.Context, t *turnCtx, roundSHA string) error {
	feat, err := f.pushedClose(ctx, t, roundSHA)
	switch {
	case err != nil:
		return err
	case feat == "":
		return &infra.Failure{Reason: "nada que fusionar"}
	}
	branch, err := f.ws.Branch(ctx, t.issue.Number)
	if err != nil {
		return err
	}
	t.log.Info("la fusión ya estaba subida: se termina el cierre", "fusión", feat)
	t.roundURL = ""
	return f.finishMerged(ctx, t, feat, branch)
}

// closeNetFailed es la red del cierre que falla con la salida out: no se ha subido nada; publica la
// Verificación de la rama de desarrollo con el squash y lleva el issue a Pendiente, de donde irá a
// Depurando. La Verificación deja la ronda aplicada.
func (f *factory) closeNetFailed(ctx context.Context, t *turnCtx, out string) error {
	t.log.Info("la red de seguridad del cierre falla: no se sube nada y el issue vuelve a Pendiente")
	verification := f.texts.Verification(comment.VerificationData{Branch: f.cfg.DevBranch, Squash: true, Output: out})
	if err := f.publishAnswer(ctx, t, verification); err != nil {
		return err
	}
	return f.move(ctx, t, colPending)
}

// closeMismatch abre la ronda fallos de una fusión ya subida que no es igual que la rama del issue,
// como dice mismatch: la fusión ya está en GitHub, así que no se deshace nada ni se arregla sola.
func (f *factory) closeMismatch(ctx context.Context, t *turnCtx, mismatch *workspace.MismatchError) error {
	n := t.issue.Number
	t.roundURL = ""
	if err := f.ws.Fetch(ctx); err != nil {
		return err
	}
	branch, err := f.ws.Branch(ctx, n)
	if err != nil {
		return err
	}
	sha, err := f.ws.RevParse(ctx, "refs/remotes/origin/"+branch)
	if err != nil {
		return fmt.Errorf("leer origin/%s: %w", branch, err)
	}
	t.log.Warn("la fusión subida no cuadra: ronda fallos", "fusión", mismatch.Squash, "ficheros", mismatch.Files)
	round := f.texts.FailuresRound(comment.FailuresData{
		Marker:   comment.Marker{Kind: comment.RoundFailures, Issue: n, SHA: sha},
		Person:   f.cfg.Person,
		Branch:   branch,
		Mismatch: &comment.Mismatch{DevBranch: f.cfg.DevBranch, SHA: mismatch.Squash, Title: t.issue.Title, Files: mismatch.Files},
	})
	return f.openRound(ctx, t, round)
}

// finishClose es el final del cierre tras close: «Cerrado» con la fusión closed.Squash y closeOut,
// que cierra el issue lo último. closed.Rama es la rama del issue, que close borra en GitHub salvo
// que haya cambiado después de la comprobación: entonces «Cerrado» dice que se conserva.
func (f *factory) finishClose(ctx context.Context, t *turnCtx, closed workspace.Closed) error {
	n := t.issue.Number
	var remote string
	if !closed.RamaRemotaBorrada {
		// Al repetir close puede no haberla borrado este intento: se le pregunta a GitHub.
		var err error
		if remote, err = f.ws.RemoteSHA(ctx, closed.Rama); err != nil {
			return err
		}
	}
	block, err := telemetry.ClosedBlockOf(t.tel, t.folder)
	if err != nil {
		return err
	}
	body := f.texts.Closed(comment.ClosedData{
		Issue:      n,
		Branch:     closed.Rama,
		DevBranch:  f.cfg.DevBranch,
		SHA:        closed.Squash,
		Title:      t.issue.Title,
		BranchKept: remote != "",
		BranchSHA:  remote,
		Telemetry:  block,
	})
	if err := f.issues.Publish(ctx, n, body); err != nil {
		return err
	}
	return f.closeOut(ctx, t, issues.CloseCompleted)
}

// discard cierra sin fusionar el issue de la vuelta, como ha pedido la persona en la ronda de URL
// from: borra su worktree y su rama local, publica «Cerrado sin fusionar», con la rama, que se
// conserva en GitHub, y el bloque de telemetría, y closeOut lo cierra como not planned lo último.
func (f *factory) discard(ctx context.Context, t *turnCtx, from string) error {
	n := t.issue.Number
	// Con varias ramas del issue (folderFail) puede que no se sepa cuál es, ni cuál borrar: se quedan.
	branch, err := f.ws.Branch(ctx, n)
	if err != nil && (t.folderFail == nil || !errors.Is(err, workspace.ErrSeveralBranches)) {
		return err
	}
	if _, err := f.ws.Remove(ctx, n, true); err != nil {
		if t.folderFail == nil || !errors.Is(err, workspace.ErrUsage) {
			return err
		}
		t.log.Warn("no se borran las ramas locales del issue", "err", err)
	}
	var remote string
	if branch != "" {
		if remote, err = f.ws.RemoteSHA(ctx, branch); err != nil {
			return err
		}
	}
	block, err := telemetry.ClosedBlockOf(t.tel, t.folder)
	if err != nil {
		return err
	}
	unmerged := f.texts.ClosedUnmerged(comment.ClosedData{Issue: n, Branch: branch, RoundURL: from, BranchSHA: remote, Telemetry: block})
	if err := f.publishAnswer(ctx, t, unmerged); err != nil {
		return err
	}
	return f.closeOut(ctx, t, issues.CloseNotPlanned)
}

// closeOut es el final del cierre y del descarte tras su comentario:
// pasa la tarjeta a Hecho y, lo último, cierra el issue con reason. Así una caída deja el issue
// abierto, y lo termina la vuelta siguiente o, ya en Hecho, la limpieza (CloseCut de
// managers/issues).
func (f *factory) closeOut(ctx context.Context, t *turnCtx, reason issues.CloseReason) error {
	if err := f.move(ctx, t, colDone); err != nil {
		return err
	}
	if err := f.issues.Close(ctx, t.issue.Number, reason); err != nil {
		return err
	}
	t.log.Info("issue cerrado", "motivo", reason)
	return nil
}
