package factory

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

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
	kind   string // telemetry.KindNormal o telemetry.KindAnswer
	number int    // el número de la vuelta
	folder string // carpeta_issue: la carpeta de planes del issue, que calculan work y respond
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
	f.current = nil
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
	return true, f.labeled(ctx, t)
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
	if err := f.infra(ctx, "traer el clon", func(ctx context.Context) error { return f.repo.Fetch(ctx, "origin") }); err != nil {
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

// choose lee el tablero y los issues abiertos una sola vez, sincroniza el tablero, cierra los
// cierres cortados y elige el issue de la vuelta (especificación §6.2, pasos 3-5). Sin candidatos,
// el choice vacío. perms es la caché de permisos de la vuelta.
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
// Respondido, work si no) y quita la etiqueta al acabar, también si falla o se corta.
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
	if fail, ok := errors.AsType[*failure](err); ok {
		t.log.Warn("vuelta fallida", "motivo", fail.reason)
		return t.end(telemetry.ResultFailed, fail.reason)
	}
	if err != nil {
		return err
	}
	if t.kind == telemetry.KindAnswer {
		return f.respond(ctx, t)
	}
	return f.work(ctx, t)
}

// work es la vuelta normal de un issue en el bucle (especificación §6.2, pasos 7-12). Por ahora solo
// escribe la línea final.
func (f *factory) work(_ context.Context, t *turnCtx) error {
	return t.end(telemetry.ResultOK, "")
}

// respond es la vuelta de respuesta de un issue en Respondido (especificación §6.3). Por ahora solo
// escribe la línea final.
func (f *factory) respond(_ context.Context, t *turnCtx) error {
	return t.end(telemetry.ResultOK, "")
}
