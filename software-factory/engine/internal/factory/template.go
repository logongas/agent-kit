package factory

import (
	"context"
	"errors"
	"io/fs"
	"path/filepath"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/brain"
	"github.com/logongas/agent-kit/software-factory/engine/internal/lock"
)

// templateMaxAge es la edad a la que se vuelve a construir la plantilla, para traer el Claude Code
// del día (especificación §8.9).
const templateMaxAge = 7 * 24 * time.Hour

// ensureTemplate pone en los sandboxes la plantilla del Brain, software-factory-<brain>:<hash>, y
// antes la construye si falta (también si ha cambiado el hash, que cambia la etiqueta) o si tiene
// más de 7 días (especificación §8.9). Se llama sin ningún agente de esta factoría en marcha
// (arquitectura, decisión 11). Si no se puede construir pero ya está, sigue con ella y lo apunta; si
// no está, el error es de infraestructura.
func (f *factory) ensureTemplate(ctx context.Context) error {
	buildCtx, tag, err := template(f.brain)
	if err != nil {
		return err
	}
	fresh, exists, err := f.templateFresh(ctx, tag)
	if err != nil {
		return err
	}
	if !fresh {
		if err := f.buildTemplate(ctx, tag, buildCtx); err != nil {
			if !exists || ctx.Err() != nil {
				return err
			}
			f.log.Warn("no se ha podido construir la plantilla: se sigue con la que hay", "plantilla", tag, "err", err)
		}
	}
	f.boxes.SetTemplate(tag)
	return nil
}

// template devuelve el contexto de construcción de la plantilla del Brain b y su etiqueta,
// software-factory-<brain>:<hash>.
func template(b brain.Brain) (buildCtx fs.FS, tag string, err error) {
	buildCtx, hash, err := b.Template()
	if err != nil {
		return nil, "", err
	}
	return buildCtx, "software-factory-" + b.Name() + ":" + hash, nil
}

// templateFresh dice si la plantilla tag está en sbx (exists) y no tiene más de 7 días (fresh).
func (f *factory) templateFresh(ctx context.Context, tag string) (fresh, exists bool, err error) {
	age, exists, err := f.boxes.TemplateAge(ctx, tag)
	return exists && age <= templateMaxAge, exists, err
}

// buildTemplate construye la plantilla tag con el cerrojo de la plantilla del Brain, que es de la
// máquina (arquitectura §8).
func (f *factory) buildTemplate(ctx context.Context, tag string, buildCtx fs.FS) (err error) {
	l, err := lock.Exclusive(ctx, filepath.Join(f.lockDir, "software-factory-plantilla-"+f.brain.Name()+".lock"))
	if err != nil {
		return err
	}
	defer func() { err = errors.Join(err, l.Release()) }()
	// Otra factoría puede haberla construido mientras se esperaba el cerrojo. Mirar solo si está no
	// basta: una plantilla vieja también está.
	fresh, _, err := f.templateFresh(ctx, tag)
	if err != nil || fresh {
		return err
	}
	f.log.Info("construyendo la plantilla", "plantilla", tag)
	if err := f.boxes.BuildTemplate(ctx, tag, buildCtx, f.dirs.root); err != nil {
		return err
	}
	f.log.Info("plantilla construida", "plantilla", tag)
	return nil
}
