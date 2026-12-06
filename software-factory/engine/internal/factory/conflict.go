package factory

import (
	"context"

	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/comment"
)

// applyConflict aplica sin agente la respuesta a la ronda conflictos r: con «Cerrarlo sin
// fusionar», el descarte; con ninguna casilla o las dos, «Falta algo en tu respuesta» y Humano con
// la misma ronda; con «Ya está resuelto», checkConflict.
func (f *factory) applyConflict(ctx context.Context, t *turnCtx, r round) error {
	ok, discard, problem := boxAnswer(r.Comment.Body, boxResolved)
	switch {
	case discard:
		return f.discard(ctx, t, r.Comment.URL)
	case !ok:
		return f.missingAnswer(ctx, t, r, problem)
	}
	return f.checkConflict(ctx, t, r)
}

// checkConflict comprueba sin agente el merge que la persona dice haber subido a issue-N, que en el
// clon ya traído por respond está en r.head (ver CheckConflict de managers/workspace). No compila: lo
// hará Depurando. Si está bien, «Conflicto recogido» y Pendiente; si no, «Falta algo en tu conflicto»
// con lo que falta y Humano con la misma ronda. Las dos acaban bien: lo que falte no es un fallo de
// la fábrica.
func (f *factory) checkConflict(ctx context.Context, t *turnCtx, r round) error {
	m := r.Marker
	check, err := f.ws.CheckConflict(ctx, m, r.head)
	if err != nil {
		return err
	}
	if !check.Collected() {
		t.log.Info("conflicto sin recoger", "reescrita", check.Rewritten, "sinmerge", check.MissingDev, "bloques", len(check.Conflicts))
		missing := comment.ConflictMissingData{
			Person: f.cfg.Person, RoundURL: r.Comment.URL, Round: m, SHA: r.head, DevBranch: f.cfg.DevBranch,
			Rewritten: check.Rewritten, MissingDev: check.MissingDev, Conflicts: check.Conflicts,
		}
		if err := f.publishAnswer(ctx, t, f.texts.ConflictMissing(missing)); err != nil {
			return err
		}
		return f.move(ctx, t, colHuman)
	}
	t.log.Info("conflicto recogido", "commit", r.head)
	collected := f.texts.ConflictCollected(comment.ConflictCollectedData{Round: m, SHA: r.head, DevBranch: f.cfg.DevBranch})
	if err := f.publishAnswer(ctx, t, collected); err != nil {
		return err
	}
	return f.move(ctx, t, colPending)
}
