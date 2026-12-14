package issues

import (
	"context"
	"errors"
	"fmt"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
)

// OpenIssues lee los issues abiertos, del más antiguo al más nuevo y sin su cuerpo, dentro de Retry.
func (m *Manager) OpenIssues(ctx context.Context) ([]github.Issue, error) {
	var issues []github.Issue
	err := m.retry(ctx, "leer los issues abiertos", func(ctx context.Context) error {
		var err error
		issues, err = m.gh.OpenIssues(ctx)
		return err
	})
	return issues, err
}

// Issue lee el issue n, con su cuerpo (OpenIssues no lo trae), dentro de Retry. found es false si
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
