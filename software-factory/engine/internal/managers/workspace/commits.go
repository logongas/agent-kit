package workspace

import (
	"context"
	"fmt"
)

// Contains dice si el commit sha, que viene de la marca de una ronda o de otra vuelta, está en la
// historia de head, un commit del clon ya traído. Un commit que el clon no tiene no lo está:
// IsAncestor daría error y no false (ADR-06 de agents_wiki/software-factory/managers/workspace/ADR.md).
func (m *Manager) Contains(ctx context.Context, head, sha string) (bool, error) {
	known, err := m.clone.HasCommit(ctx, sha)
	if err != nil {
		return false, fmt.Errorf("mirar si el clon tiene el commit %s de la ronda: %w", sha, err)
	}
	if !known {
		return false, nil
	}
	inside, err := m.clone.IsAncestor(ctx, sha, head)
	if err != nil {
		return false, fmt.Errorf("mirar si %s está en la historia de %s: %w", sha, head, err)
	}
	return inside, nil
}
