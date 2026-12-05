package factory

import (
	"context"
	"fmt"

	"github.com/logongas/agent-kit/software-factory/engine/internal/comment"
)

// applyConflict aplica sin agente la respuesta a la ronda conflictos r (especificación §6.7, decisión
// 48): con «Cerrarlo sin fusionar», el descarte; con ninguna casilla o las dos, «Falta algo en tu
// respuesta» y Humano con la misma ronda; con «Ya está resuelto», checkConflict.
func (f *factory) applyConflict(ctx context.Context, t *turnCtx, r round) error {
	ok, discard, problem := boxAnswer(r.comment.Body, boxResolved)
	switch {
	case discard:
		return f.discard(ctx, t, r.comment.URL)
	case !ok:
		return f.missingAnswer(ctx, t, r, problem)
	}
	return f.checkConflict(ctx, t, r)
}

// checkConflict comprueba sin agente el merge que la persona dice haber subido a issue-N, que en el
// clon ya traído por respond está en r.head (especificación §6.7): que issue-N parte del SHA de la
// marca (no se ha reescrito), que contiene el commit de la rama de desarrollo de la marca y que no
// quedan bloques de conflicto completos en lo que ha cambiado desde la ronda. No compila: lo hará
// Depurando. Si está bien, «Conflicto recogido» y Pendiente; si no, «Falta algo en tu conflicto» con
// lo que falta y Humano con la misma ronda. Las dos acaban bien: lo que falte no es un fallo de la
// fábrica (arquitectura decisión 24).
func (f *factory) checkConflict(ctx context.Context, t *turnCtx, r round) error {
	m := r.marker
	missing := comment.ConflictMissingData{
		Person: f.cfg.Person, RoundURL: r.comment.URL, Round: m, SHA: r.head, DevBranch: f.cfg.DevBranch,
	}
	inside, err := f.contains(ctx, r.head, m.SHA)
	if err != nil {
		return err
	}
	missing.Rewritten = !inside
	if inside, err = f.contains(ctx, r.head, m.DevSHA); err != nil {
		return err
	}
	missing.MissingDev = !inside
	// Con la rama reescrita no hay desde dónde buscar los bloques: se buscan cuando la arregle.
	if !missing.Rewritten {
		if missing.Conflicts, err = f.leftBlocks(ctx, m, r.head, !missing.MissingDev); err != nil {
			return err
		}
	}
	if missing.Rewritten || missing.MissingDev || len(missing.Conflicts) > 0 {
		t.log.Info("conflicto sin recoger", "reescrita", missing.Rewritten, "sinmerge", missing.MissingDev, "bloques", len(missing.Conflicts))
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

// contains dice si el commit sha, que viene de la marca de una ronda o de otra vuelta, está en la
// historia de head, un commit del clon ya traído. Un commit que el clon no tiene no lo está:
// IsAncestor daría error y no false (ADR-125).
func (f *factory) contains(ctx context.Context, head, sha string) (bool, error) {
	known, err := f.repo.HasCommit(ctx, sha)
	if err != nil {
		return false, fmt.Errorf("mirar si el clon tiene el commit %s de la ronda: %w", sha, err)
	}
	if !known {
		return false, nil
	}
	inside, err := f.repo.IsAncestor(ctx, sha, head)
	if err != nil {
		return false, fmt.Errorf("mirar si %s está en la historia de %s: %w", sha, head, err)
	}
	return inside, nil
}

// leftBlocks son los ficheros con bloques de conflicto completos en head entre los que han cambiado
// desde m.SHA, el commit de la ronda m, que está en la historia de head. Con merged, el commit de la
// rama de desarrollo m.DevSHA también lo está y se quitan los que están como en él: llegan tal cual
// de la rama de desarrollo y pueden llevar un bloque a propósito (ownFiles).
func (f *factory) leftBlocks(ctx context.Context, m comment.Marker, head string, merged bool) ([]comment.ConflictFile, error) {
	files, err := f.repo.ChangedFiles(ctx, m.SHA, head)
	if err != nil {
		return nil, fmt.Errorf("leer los ficheros que han cambiado desde la ronda: %w", err)
	}
	if merged {
		if files, err = f.ownFiles(ctx, m.DevSHA, head, files); err != nil {
			return nil, err
		}
	}
	return f.conflictFiles(ctx, head, files)
}
