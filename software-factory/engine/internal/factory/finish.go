package factory

import (
	"context"
	"errors"
	"fmt"
	"path/filepath"
	"strconv"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/comment"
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
	if err := f.publish(ctx, n, round); err != nil {
		return err
	}
	if err := f.move(ctx, t, colHuman); err != nil {
		return err
	}
	return f.removeBox(ctx, t)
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
