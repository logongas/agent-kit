package workspace

import (
	"context"
	"errors"
	"fmt"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/git"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/infra"
)

// ErrDevMoved es la rama de desarrollo que ha avanzado en GitHub mientras se fusionaba en issue-N: el
// squash saldría de una rama de desarrollo que issue-N no tiene dentro.
var ErrDevMoved = errors.New("la rama de desarrollo ha avanzado durante la fusión en issue-N")

// Raced dice si err es de alguien que ha subido antes durante el intento del cierre, con el clon ya
// en la rama de desarrollo como origin: pide otro intento.
func Raced(err error) bool {
	return errors.Is(err, git.ErrRejected) || errors.Is(err, ErrDevMoved)
}

// JoinCleanup une cause con cleanup, el error de devolver el clon a la rama de desarrollo igual que
// origin. Si cleanup falla, cause deja de pedir otro intento (Raced), porque el siguiente
// partiría de un clon a medio deshacer: es un *infra.Failure con el motivo corto de cause, y los dos
// errores solo van en su texto.
func JoinCleanup(cause, cleanup error) error {
	if cleanup == nil || !Raced(cause) {
		return errors.Join(cause, cleanup)
	}
	reason := "push rechazado"
	if errors.Is(cause, ErrDevMoved) {
		reason = ErrDevMoved.Error()
	}
	if fail := (*infra.Failure)(nil); errors.As(cause, &fail) {
		reason = fail.Reason
	}
	// Sin %w en cause: su cadena lleva el rechazo.
	return fmt.Errorf("%w: %s; %w", &infra.Failure{Reason: reason}, cause.Error(), cleanup)
}

// DevConflicts mira, en el clon ya traído, si origin/<rama> ya está dentro de origin/issue-N y, si no
// lo está, qué ficheros chocarían al traerla; ninguno si se fusiona limpia.
func (m *Manager) DevConflicts(ctx context.Context, n int) (inside bool, files []string, err error) {
	dev, branch := "origin/"+m.cfg.DevBranch, "origin/"+IssueBranch(n)
	if inside, err = m.repo.IsAncestor(ctx, dev, branch); err != nil {
		return false, nil, fmt.Errorf("mirar si %s está dentro de %s: %w", dev, branch, err)
	}
	if inside {
		return true, nil, nil
	}
	if files, err = m.repo.MergeConflicts(ctx, branch, dev); err != nil {
		return false, nil, fmt.Errorf("mirar si %s choca con %s: %w", dev, branch, err)
	}
	return false, files, nil
}

// MergeOnHost fusiona la rama de desarrollo en issue-N en el clon del Engine, con HEAD separado en
// origin/issue-N porque el clon no tiene ramas issue-N, lo sube y vuelve a la rama de desarrollo,
// donde se deja siempre el clon. Si GitHub rechaza el push, el merge se tira al volver y es el
// *infra.Failure de PushIssue: nada se fuerza, y la vuelta siguiente (o, al cerrar, el intento siguiente)
// lo intenta otra vez sobre lo que haya. Un merge que falla aunque DevConflicts lo diera por
// limpio se deshace y es un error sin clase, un fallo de la vuelta.
func (m *Manager) MergeOnHost(ctx context.Context, n int) (err error) {
	branch := IssueBranch(n)
	if err := m.repo.Detach(ctx, "origin/"+branch); err != nil {
		return fmt.Errorf("separar HEAD en origin/%s: %w", branch, err)
	}
	defer func() {
		if switchErr := m.repo.SwitchDev(ctx); switchErr != nil {
			err = JoinCleanup(err, fmt.Errorf("volver a la rama de desarrollo: %w", switchErr))
		}
	}()
	msg := fmt.Sprintf("Merge branch '%s' into %s", m.cfg.DevBranch, branch)
	if err := m.repo.Merge(ctx, "origin/"+m.cfg.DevBranch, msg); err != nil {
		err = fmt.Errorf("fusionar origin/%s en %s: %w", m.cfg.DevBranch, branch, err)
		if m.repo.MergeInProgress() {
			if abortErr := m.repo.MergeAbort(ctx); abortErr != nil {
				err = errors.Join(err, fmt.Errorf("deshacer el merge: %w", abortErr))
			}
		}
		return err
	}
	sha, err := m.repo.RevParse(ctx, "HEAD")
	if err != nil {
		return fmt.Errorf("leer el merge de %s: %w", branch, err)
	}
	if err := m.PushIssue(ctx, n, sha); err != nil {
		return err
	}
	m.log.With("issue", n).Info("rama de desarrollo fusionada en el host", "rama", branch, "commit", sha)
	// Si la respuesta del push se ha perdido, origin/issue-N del clon se ha quedado atrás, y de ahí
	// sale el sandbox (ADR-03 de agents_wiki/software-factory/managers/workspace/ADR.md).
	return m.Fetch(ctx)
}

// DevStillInside comprueba, tras el merge en el host, que la rama de desarrollo en la que queda el clon está
// dentro de origin/issue-N. El Fetch de después del push puede traer commits que otro ha subido
// mientras tanto: el squash los llevaría sin que issue-N los tenga, y es ErrDevMoved, otro intento.
func (m *Manager) DevStillInside(ctx context.Context, n int) error {
	dev, branch := "origin/"+m.cfg.DevBranch, "origin/"+IssueBranch(n)
	inside, err := m.repo.IsAncestor(ctx, dev, branch)
	switch {
	case err != nil:
		return fmt.Errorf("mirar si %s está dentro de %s: %w", dev, branch, err)
	case !inside:
		return ErrDevMoved
	}
	return nil
}
