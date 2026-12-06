package sandboxes

import (
	"context"
	"errors"
	"io/fs"
	"path/filepath"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/lock"
)

// templateMaxAge es la edad a la que se vuelve a construir la plantilla, para traer el Claude Code
// del día.
const templateMaxAge = 7 * 24 * time.Hour

// Brain es lo que la plantilla necesita del Brain.
type Brain interface {
	// Name es el nombre del Brain.
	Name() string
	// Template devuelve plantilla/, el contexto de construcción de la imagen, y su hash corto.
	Template() (fs.FS, string, error)
}

// EnsureTemplate pone en los sandboxes la plantilla del Brain b, software-factory-<brain>:<hash>, y
// antes la construye si falta (también si ha cambiado el hash, que cambia la etiqueta) o si tiene
// más de 7 días. tmpDir es donde BuildTemplate deja el tar de la imagen. Se llama sin ningún agente
// de esta factoría en marcha. Si no se puede construir pero ya está, sigue con ella y lo apunta; si
// no está, el error es de infraestructura.
func (m *Manager) EnsureTemplate(ctx context.Context, b Brain, tmpDir string) error {
	buildCtx, tag, err := Template(b)
	if err != nil {
		return err
	}
	fresh, exists, err := m.templateFresh(ctx, tag)
	if err != nil {
		return err
	}
	if !fresh {
		if err := m.buildTemplate(ctx, b, tag, buildCtx, tmpDir); err != nil {
			if !exists || ctx.Err() != nil {
				return err
			}
			m.log.Warn("no se ha podido construir la plantilla: se sigue con la que hay", "plantilla", tag, "err", err)
		}
	}
	m.SetTemplate(tag)
	return nil
}

// Template devuelve el contexto de construcción de la plantilla del Brain b y su etiqueta,
// software-factory-<brain>:<hash>.
func Template(b Brain) (buildCtx fs.FS, tag string, err error) {
	buildCtx, hash, err := b.Template()
	if err != nil {
		return nil, "", err
	}
	return buildCtx, "software-factory-" + b.Name() + ":" + hash, nil
}

// templateFresh dice si la plantilla tag está en sbx (exists) y no tiene más de 7 días (fresh).
func (m *Manager) templateFresh(ctx context.Context, tag string) (fresh, exists bool, err error) {
	age, exists, err := m.TemplateAge(ctx, tag)
	return exists && age <= templateMaxAge, exists, err
}

// buildTemplate construye la plantilla tag del Brain b con el cerrojo de la plantilla del Brain,
// que es de la máquina.
func (m *Manager) buildTemplate(ctx context.Context, b Brain, tag string, buildCtx fs.FS, tmpDir string) (err error) {
	l, err := lock.Exclusive(ctx, filepath.Join(m.lockDir, "software-factory-plantilla-"+b.Name()+".lock"))
	if err != nil {
		return err
	}
	defer func() { err = errors.Join(err, l.Release()) }()
	// Otra factoría puede haberla construido mientras se esperaba el cerrojo. Mirar solo si está no
	// basta: una plantilla vieja también está.
	fresh, _, err := m.templateFresh(ctx, tag)
	if err != nil || fresh {
		return err
	}
	m.log.Info("construyendo la plantilla", "plantilla", tag)
	if err := m.BuildTemplate(ctx, tag, buildCtx, tmpDir); err != nil {
		return err
	}
	m.log.Info("plantilla construida", "plantilla", tag)
	return nil
}
