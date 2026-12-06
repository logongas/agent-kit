package issues

import (
	"context"
	"errors"
	"fmt"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/workspace"
)

// OpenIssues lee los issues abiertos, del más antiguo al más nuevo, dentro de Retry.
func (m *Manager) OpenIssues(ctx context.Context) ([]github.Issue, error) {
	var issues []github.Issue
	err := m.retry(ctx, "leer los issues abiertos", func(ctx context.Context) error {
		var err error
		issues, err = m.gh.OpenIssues(ctx)
		return err
	})
	return issues, err
}

// Issue lee el issue n de un commit de la rama de desarrollo, dentro de Retry. found es false si
// GitHub dice que no lo puede dar (*github.PermanentError).
func (m *Manager) Issue(ctx context.Context, n int) (issue github.Issue, found bool, err error) {
	err = m.retry(ctx, fmt.Sprintf("leer el issue %d", n), func(ctx context.Context) error {
		var err error
		issue, err = m.gh.Issue(ctx, n)
		if errors.As(err, new(*github.PermanentError)) {
			return nil
		}
		found = err == nil
		return err
	})
	return issue, found, err
}

// BranchExists dice si la rama branch existe en GitHub. Sin reintentar: lo usan quienes ya van dentro
// de un reintento o de una espera.
func (m *Manager) BranchExists(ctx context.Context, branch string) (bool, error) {
	return m.gh.BranchExists(ctx, branch)
}

// IssueBranchExists dice si issue-n existe en GitHub, dentro de Retry. Se pregunta a GitHub, como al
// crearla, y no se toma por inexistente un error del clon, que es un fallo o infraestructura y nunca
// una «Respuesta no recogida».
func (m *Manager) IssueBranchExists(ctx context.Context, n int) (bool, error) {
	branch := workspace.IssueBranch(n)
	var exists bool
	err := m.retry(ctx, "mirar si existe "+branch, func(ctx context.Context) error {
		var err error
		exists, err = m.gh.BranchExists(ctx, branch)
		return err
	})
	return exists, err
}

// Editors son las cuentas que han editado el comentario de node id nodeID, dentro de Retry.
func (m *Manager) Editors(ctx context.Context, nodeID string) ([]string, error) {
	var editors []string
	err := m.retry(ctx, "leer las ediciones de la ronda", func(ctx context.Context) error {
		var err error
		editors, err = m.gh.Editors(ctx, nodeID)
		return err
	})
	return editors, err
}
