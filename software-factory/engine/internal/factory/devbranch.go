package factory

import (
	"context"
	"fmt"
)

// bringDevBranch trae la rama de desarrollo a issue-N (especificación §6.2, paso 8). Por ahora solo
// mira si ya está dentro.
func (f *factory) bringDevBranch(ctx context.Context, t *turnCtx) error {
	dev, branch := "origin/"+f.cfg.DevBranch, "origin/"+issueBranch(t.issue.Number)
	inside, err := f.repo.IsAncestor(ctx, dev, branch)
	if err != nil {
		return fmt.Errorf("mirar si %s está dentro de %s: %w", dev, branch, err)
	}
	if !inside {
		// TODO: fusionar la rama de desarrollo en issue-N, en el host o con el agente fusionar.
		t.log.Warn("la rama de desarrollo no está dentro de la del issue y todavía no se trae", "rama", dev)
	}
	return nil
}
