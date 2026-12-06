package issues

import (
	"context"
)

// La etiqueta de los issues en los que trabaja un agente.
const (
	WorkingLabel = "agente trabajando"
	WorkingColor = "D93F0B"
)

// EnsureWorkingLabel deja creada la etiqueta WorkingLabel con su color. Sin reintentar: lo
// reintenta el arranque.
func (m *Manager) EnsureWorkingLabel(ctx context.Context) error {
	return m.gh.EnsureLabel(ctx, WorkingLabel, WorkingColor)
}

// RemoveWorkingLabelEverywhere quita la etiqueta WorkingLabel de todos los issues que la tienen.
// Sin reintentar: lo reintenta el arranque.
func (m *Manager) RemoveWorkingLabelEverywhere(ctx context.Context) error {
	return m.gh.RemoveLabelEverywhere(ctx, WorkingLabel)
}

// MarkWorking pone la etiqueta WorkingLabel al issue n, dentro de Retry.
func (m *Manager) MarkWorking(ctx context.Context, n int) error {
	return m.retry(ctx, "poner la etiqueta", func(ctx context.Context) error {
		return m.gh.AddLabel(ctx, n, WorkingLabel)
	})
}

// UnmarkWorking quita la etiqueta WorkingLabel al issue n. Sin reintentar y con la parada ya
// dada: la etiqueta se quita igual. Quien la llama apunta el error y sigue.
func (m *Manager) UnmarkWorking(ctx context.Context, n int) error {
	return m.gh.RemoveLabel(context.WithoutCancel(ctx), n, WorkingLabel)
}
