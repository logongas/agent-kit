package factory

import (
	"context"

	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/workspace"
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

// checkConflict comprueba sin agente el merge que la persona dice haber subido a la rama del issue,
// que en el worktree ya puesto al día por respond está en r.head: que la rama parte del commit de la
// marca (no se ha reescrito), que contiene el de la rama de desarrollo y que no quedan bloques de
// conflicto completos en lo que ha cambiado desde la ronda (git-manager status). No compila: lo hará
// Depurando. Si está bien, «Conflicto recogido» y Pendiente; si no, «Falta algo en tu conflicto» con
// lo que falta y Humano con la misma ronda. Las dos acaban bien: lo que falte no es un fallo de la
// fábrica.
func (f *factory) checkConflict(ctx context.Context, t *turnCtx, r round) error {
	m, n := r.Marker, t.issue.Number
	// Status mira el worktree: si no lo hay, Start lo crea desde la rama de origin.
	branch, err := f.ws.Start(ctx, n, t.issue.Title)
	if err != nil {
		return err
	}
	status, err := f.ws.Status(ctx, n, m.SHA, m.DevSHA)
	if err != nil {
		return err
	}
	missing := comment.ConflictMissingData{
		Person: f.cfg.Person, RoundURL: r.Comment.URL, Round: m, Branch: branch.Rama, SHA: r.head, DevBranch: f.cfg.DevBranch,
		Rewritten: !status.DesciendeDe, MissingDev: !status.Contiene,
	}
	// Con la rama reescrita no hay desde dónde buscar los bloques: se buscan cuando la arregle.
	if !missing.Rewritten {
		if missing.Conflicts, err = workspace.ConflictFiles(status.Bloques); err != nil {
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
	collected := f.texts.ConflictCollected(comment.ConflictCollectedData{Round: m, Branch: branch.Rama, SHA: r.head, DevBranch: f.cfg.DevBranch})
	if err := f.publishAnswer(ctx, t, collected); err != nil {
		return err
	}
	return f.move(ctx, t, colPending)
}
