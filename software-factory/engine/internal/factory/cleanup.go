package factory

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/infra"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/issues"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/workspace"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/telemetry"
)

// abandonLimit es lo que puede tardar abandon: con la parada, lo que quede lo recoge el arranque
// siguiente.
const abandonLimit = 2 * time.Minute

// abandon deshace lo que la vuelta ha dejado a medias, como una parada limpia: deja el worktree del
// issue en curso sin merge ni cambios sin commitear y, si la vuelta tiene su línea iniciada sin
// final, escribe la final cortada, que no cuenta. A la VM de un agente no hay que hacerle nada:
// agent-sandbox la para al cancelarse el contexto de la vuelta (SIGTERM). No sube nada: los commits
// sin subir que queden los tira la vuelta siguiente del issue antes de empezar (restoreWorktree). La
// etiqueta ya la ha quitado la vuelta. Run la llama siempre que la vuelta acaba con error o la corta
// la parada, con un ctx que no se cancela.
func (f *factory) abandon(ctx context.Context) {
	ctx, cancel := context.WithTimeout(ctx, abandonLimit)
	defer cancel()
	t := f.current
	f.current = nil
	if t == nil {
		return
	}
	// Con la cuota, Run sigue sin pasar por Start: el worktree no puede quedarse a medias.
	if err := f.cleanWorktree(ctx, t.issue.Number); err != nil && !errors.Is(err, workspace.ErrNotFound) {
		t.log.Error("no se ha podido limpiar el worktree del issue", "err", err)
	}
	if !t.open {
		return
	}
	if err := t.end(telemetry.ResultCut, ""); err != nil {
		t.log.Error("no se ha podido escribir que la vuelta se ha cortado", "err", err)
		return
	}
	t.log.Info("vuelta cortada", "vuelta", t.number)
}

// cleanWorktree cancela el merge a medias del worktree del issue n y tira sus cambios sin
// commitear. Sin worktree, un error que envuelve workspace.ErrNotFound.
func (f *factory) cleanWorktree(ctx context.Context, n int) error {
	wt, err := f.ws.Worktree(ctx, n)
	if err != nil {
		return err
	}
	merging, err := wt.MergeInProgress(ctx)
	if err != nil {
		return err
	}
	// git-manager no encuentra un worktree con HEAD separado o en otra rama: eso lo arregla Discard.
	if merging && f.ws.Abort(ctx, n) != nil {
		return f.ws.Discard(ctx, n, "")
	}
	changes, err := wt.WorkingChanges(ctx)
	if err != nil || len(changes) == 0 {
		return err
	}
	return wt.Clean(ctx)
}

// cleanAtStart recoge lo que dejó una caída: con un solo Engine por repositorio, todo lo que haya es
// de una vuelta cortada. Quita la etiqueta de todos los issues y borra los worktrees de los
// cerrados. Los de los abiertos se quedan como están: la vuelta de cada issue lo limpia antes de
// empezar. La telemetría no se toca: la iniciada sin final ya cuenta como fallo.
func (f *factory) cleanAtStart(ctx context.Context) error {
	if err := f.waitAtStart(ctx, "quitar la etiqueta «"+issues.WorkingLabel+"» de los issues", f.issues.RemoveWorkingLabelEverywhere); err != nil {
		return err
	}
	return f.waitAtStart(ctx, "borrar los worktrees de los issues cerrados", func(ctx context.Context) error {
		open, err := f.issues.OpenIssues(ctx)
		if err != nil {
			return err
		}
		return f.removeClosedWorktrees(ctx, open)
	})
}

// removeClosedWorktrees borra, con su rama local, los worktrees de los issues cerrados, los que no
// están en open; la rama de GitHub se conserva. Los de los issues abiertos se quedan, también los de
// los que están fuera del bucle. Uno que no se puede borrar se apunta y se deja: no puede parar el
// arranque ni todas las vueltas.
func (f *factory) removeClosedWorktrees(ctx context.Context, open []issues.Issue) error {
	worktrees, err := f.ws.Worktrees(ctx)
	if err != nil {
		return fmt.Errorf("leer los worktrees del clon: %w", err)
	}
	for _, w := range worktrees {
		if slices.ContainsFunc(open, func(i issues.Issue) bool { return i.Number == w.Issue }) {
			continue
		}
		_, err := f.ws.Remove(ctx, w.Issue, true)
		switch {
		case err == nil:
			f.log.Info("borrado el worktree de un issue cerrado", "issue", w.Issue, "worktree", w.Dir)
		case ctx.Err() == nil && infra.Classify(err) == infra.ClassIssue:
			f.log.Warn("no se ha podido borrar el worktree de un issue cerrado", "issue", w.Issue, "worktree", w.Dir, "err", err)
		default:
			return err
		}
	}
	return nil
}
