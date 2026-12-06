package sandboxes

import (
	"context"

	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/infra"
)

// BoxErr es lo que hace factory con err, el error de una orden de los sandboxes sobre el sandbox
// name. Si sbx responde a Exists, exista el sandbox o no (alguien lo ha borrado a mano, o no se
// puede usar), es un fallo del issue, *infra.Failure «sandbox: <err>», que infra no repite y la
// vuelta siguiente arregla con Prepare. Si Exists también falla, sbx no responde: es err, que infra
// toma por infraestructura y repite. Va dentro de la operación que se pasa a infra, porque
// infra.Classify toma sbx.ErrUnavailable siempre por infraestructura. Con la parada no pregunta.
func (m *Manager) BoxErr(ctx context.Context, name string, err error) error {
	if err == nil || ctx.Err() != nil {
		return err
	}
	if _, existsErr := m.Exists(ctx, name); existsErr != nil {
		return err
	}
	return &infra.Failure{Reason: "sandbox: " + err.Error()}
}

// PrepareBox deja el sandbox name de la vuelta listo para su primera sesión, exactamente en ref (la
// del issue, origin/issue-N), con la rama branch sacada. Es Prepare dentro de infra y de BoxErr.
func (m *Manager) PrepareBox(ctx context.Context, name, branch, ref string) error {
	return m.retry(ctx, "preparar el sandbox", func(ctx context.Context) error {
		return m.BoxErr(ctx, name, m.Prepare(ctx, name, branch, ref))
	})
}

// RemoveBox borra el sandbox name de la vuelta, dentro de infra y de BoxErr.
func (m *Manager) RemoveBox(ctx context.Context, name string) error {
	return m.retry(ctx, "borrar el sandbox", func(ctx context.Context) error {
		return m.BoxErr(ctx, name, m.Remove(ctx, name))
	})
}

// ResetBox deja el sandbox name de la vuelta en la rama branch, exactamente en sha, sin nada a
// medias ni cambios sin commit, dentro de infra y de BoxErr.
func (m *Manager) ResetBox(ctx context.Context, name, branch, sha string) error {
	return m.retry(ctx, "devolver el sandbox a "+sha, func(ctx context.Context) error {
		return m.BoxErr(ctx, name, m.ResetTo(ctx, name, branch, sha))
	})
}
