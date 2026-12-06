package workspace

import (
	"context"
	"fmt"

	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/comment"
)

// ConflictCheck es lo que falta en el merge que la persona dice haber subido a issue-N.
type ConflictCheck struct {
	Rewritten  bool                   // issue-N no parte del SHA de la marca: la rama se ha reescrito
	MissingDev bool                   // issue-N no contiene el commit de la rama de desarrollo de la marca
	Conflicts  []comment.ConflictFile // los ficheros con bloques de conflicto completos que quedan
}

// Collected dice si no falta nada: el conflicto está recogido.
func (c ConflictCheck) Collected() bool {
	return !c.Rewritten && !c.MissingDev && len(c.Conflicts) == 0
}

// CheckConflict comprueba el merge que la persona dice haber subido a issue-N, que en el clon ya
// traído está en head, con la marca m de la ronda conflictos: que issue-N parte del SHA de la marca
// (no se ha reescrito), que contiene el commit de la rama de desarrollo de la marca y que no quedan
// bloques de conflicto completos en lo que ha cambiado desde la ronda. No repite el Fetch.
func (m *Manager) CheckConflict(ctx context.Context, mk comment.Marker, head string) (ConflictCheck, error) {
	var c ConflictCheck
	inside, err := m.Contains(ctx, head, mk.SHA)
	if err != nil {
		return c, err
	}
	c.Rewritten = !inside
	if inside, err = m.Contains(ctx, head, mk.DevSHA); err != nil {
		return c, err
	}
	c.MissingDev = !inside
	// Con la rama reescrita no hay desde dónde buscar los bloques: se buscan cuando la arregle.
	if !c.Rewritten {
		if c.Conflicts, err = m.leftBlocks(ctx, mk, head, !c.MissingDev); err != nil {
			return c, err
		}
	}
	return c, nil
}

// leftBlocks son los ficheros con bloques de conflicto completos en head entre los que han cambiado
// desde mk.SHA, el commit de la ronda mk, que está en la historia de head. Con merged, el commit de la
// rama de desarrollo mk.DevSHA también lo está y se quitan los que están como en él: llegan tal cual
// de la rama de desarrollo y pueden llevar un bloque a propósito (ownFiles).
func (m *Manager) leftBlocks(ctx context.Context, mk comment.Marker, head string, merged bool) ([]comment.ConflictFile, error) {
	files, err := m.repo.ChangedFiles(ctx, mk.SHA, head)
	if err != nil {
		return nil, fmt.Errorf("leer los ficheros que han cambiado desde la ronda: %w", err)
	}
	if merged {
		if files, err = m.ownFiles(ctx, mk.DevSHA, head, files); err != nil {
			return nil, err
		}
	}
	return m.conflictFiles(ctx, head, files)
}
