package workspace

import (
	"context"
	"errors"
	"fmt"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/git"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/infra"
)

// PushIssue sube sha a issue-n, del sandbox o del merge en el host. Si GitHub lo rechaza (alguien
// ha subido a issue-N durante la vuelta, una protección de rama o un hook), repetir no lo arregla y
// no se fuerza nada: es un *infra.Failure, «push rechazado» o «push rechazado por GitHub: <mensaje>». El
// de «push rechazado» envuelve además git.ErrRejected: el cierre lo reconoce para empezar otro
// intento.
func (m *Manager) PushIssue(ctx context.Context, n int, sha string) error {
	err := m.PushBranch(ctx, IssueBranch(n), sha)
	if err == nil || infra.Classify(err) != infra.ClassIssue {
		return err
	}
	if errors.Is(err, git.ErrRejected) {
		return fmt.Errorf("%w: %w", &infra.Failure{Reason: "push rechazado"}, err)
	}
	// El de *git.PushRefusedError ya es «push rechazado por GitHub: <mensaje>» (infra.Retrier.Do).
	return infra.AsFailure(err)
}

// PushBranch sube sha a la rama branch de origin dentro de Retry, solo si es de avance rápido. Se
// puede repetir: si un intento anterior ya entró aunque diera error, el remoto ya está en sha y no
// sube nada. Un *git.PushRefusedError sale como el *infra.Failure de infra.Retrier.Do; git.ErrRejected, tal
// cual.
func (m *Manager) PushBranch(ctx context.Context, branch, sha string) error {
	return m.retry(ctx, "subir "+branch, func(ctx context.Context) error {
		remote, err := m.repo.RemoteSHA(ctx, branch)
		if err != nil || remote == sha {
			return err
		}
		return m.repo.Push(ctx, sha, branch)
	})
}
