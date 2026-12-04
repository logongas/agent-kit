package github

import (
	"context"
	"fmt"
)

func (c *client) Permission(ctx context.Context, login string) (string, error) {
	level, _, err := c.rest.Repositories.GetPermissionLevel(ctx, c.repo.Owner, c.repo.Name, login)
	if isNotFound(err) {
		return "none", nil
	}
	if err != nil {
		return "", fmt.Errorf("leer el permiso de %s: %w", login, classify(err, false))
	}
	return level.GetPermission(), nil
}

func (c *client) BranchExists(ctx context.Context, branch string) (bool, error) {
	// Con GetRef y no con Repositories.GetBranch: GetBranch llama al transporte sin pasar por el
	// http.Client (se salta su plazo) y da sus 404 y 422 como errores de texto, que classify
	// tomaría por infraestructura. GetRef escapa cada segmento y GitHub busca la rama exacta.
	_, _, err := c.rest.Git.GetRef(ctx, c.repo.Owner, c.repo.Name, "heads/"+branch)
	if isNotFound(err) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("buscar la rama %s: %w", branch, classify(err, false))
	}
	return true, nil
}
