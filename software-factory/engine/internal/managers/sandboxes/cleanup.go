package sandboxes

import (
	"context"
	"errors"
	"os"
	"path/filepath"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/sbx"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/infra"
)

// Loop es lo que la limpieza necesita saber de la factoría para decidir qué hacer con cada sandbox
// de un issue.
type Loop interface {
	// InLoop devuelve los issues en el bucle (abiertos y en Pendiente o en una fase). Lee otra vez el
	// tablero en cada llamada.
	InLoop(ctx context.Context) (map[int]bool, error)
	// Branch es la rama del issue n, issue-N.
	Branch(n int) string
	// HasCommit dice si la ref está en el clon del Engine. Un error del clon no es «no existe».
	HasCommit(ctx context.Context, ref string) (bool, error)
}

// CleanSandboxes conserva el sandbox de cada issue en el bucle con origin/issue-N, devuelto a ella,
// y borra los demás: los de issues fuera del bucle o sin issue-N (la vuelta siguiente la crea otra vez
// desde la rama de desarrollo) y los de la red de seguridad. Los que no reconoce no los toca. Cada
// intento lee otra vez el tablero y los sandboxes.
func (m *Manager) CleanSandboxes(ctx context.Context, src Loop) error {
	loop, err := src.InLoop(ctx)
	if err != nil {
		return err
	}
	boxes, err := m.Ours(ctx)
	if err != nil {
		return err
	}
	for _, box := range boxes {
		kind, n, ok := ParseName(m.prefix, box.Name)
		if !ok {
			continue
		}
		var ref string
		keep := false
		if kind == KindIssue && loop[n] {
			// Se mira en el clon, recién traído, que es de donde trae Prepare. Un error del clon no
			// es «no existe»: sube y se espera.
			ref = "refs/remotes/origin/" + src.Branch(n)
			if keep, err = src.HasCommit(ctx, ref); err != nil {
				return err
			}
		}
		if keep {
			// Con Prepare y no con un ResetTo a secas: si la persona ha subido a issue-N con el Engine
			// parado, el sandbox no tiene ese commit, y Prepare lo trae antes del ResetTo.
			err = m.cleanedBox(ctx, box.Name, "devolverlo a "+ref, m.Prepare(ctx, box.Name, src.Branch(n), ref))
		} else {
			err = m.cleanedBox(ctx, box.Name, "borrarlo", m.Remove(ctx, box.Name))
		}
		if err != nil {
			return err
		}
	}
	return nil
}

// RemoveOutOfLoop borra, sin subir nada, los sandboxes de los issues que ya no están en el bucle
// (loop son los que sí, según la lectura del tablero de la vuelta): fuera de una vuelta
// un sandbox no tiene nada pendiente de subir, y lo que tenga es de una vuelta cortada.
// Los de la red de seguridad no se miran: los borra la red siguiente de su rama o el arranque.
func (m *Manager) RemoveOutOfLoop(ctx context.Context, loop map[int]bool) error {
	return m.retry(ctx, "borrar los sandboxes de los issues fuera del bucle", func(ctx context.Context) error {
		boxes, err := m.Ours(ctx)
		if err != nil {
			return err
		}
		for _, box := range boxes {
			kind, n, ok := ParseName(m.prefix, box.Name)
			if !ok || kind != KindIssue || loop[n] {
				continue
			}
			if err := m.cleanedBox(ctx, box.Name, "borrarlo", m.Remove(ctx, box.Name)); err != nil {
				return err
			}
		}
		return nil
	})
}

// cleanedBox es lo que hace la limpieza con err, el error de lo que ha hecho (what) con el sandbox
// name. Si sbx responde (BoxErr da un *infra.Failure), el sandbox se deja como está con un WARN y la
// limpieza sigue con los demás: uno que no se deja limpiar no puede parar el arranque ni todas las
// vueltas, y nunca llega a una sesión sin pasar antes por el Prepare de su vuelta. No cuenta en la
// telemetría de ningún issue. Si sbx no responde, devuelve el error, y se espera. Va dentro de la
// operación de infra o waitAtStart: fuera, el *infra.Failure no se repetiría, o esperaría como del arranque.
func (m *Manager) cleanedBox(ctx context.Context, name, what string, err error) error {
	err = m.BoxErr(ctx, name, err)
	if fail, ok := errors.AsType[*infra.Failure](err); ok {
		m.log.Warn("se deja el sandbox como está: no se ha podido limpiar", "sandbox", name, "operación", what, "err", fail)
		return nil
	}
	if err == nil {
		m.log.Info("sandbox limpio sin subir nada", "sandbox", name, "operación", what)
	}
	return err
}

// RemoveAll borra todos los sandboxes de la factoría tras el arreglo del clon: su workspace
// era el clon vaciado, y sbx tenía sus remotos sandbox-<n> en el .git/config de antes. Se vuelven
// a crear cuando hacen falta. Cada intento vuelve a listarlos.
func (m *Manager) RemoveAll(ctx context.Context) error {
	boxes, err := m.Ours(ctx)
	if err != nil || len(boxes) == 0 {
		return err
	}
	m.log.Warn("se borran los sandboxes de la factoría: su workspace era el clon que se ha vuelto a clonar", "sandboxes", len(boxes))
	for _, box := range boxes {
		if err := m.Remove(ctx, box.Name); err != nil {
			return err
		}
		m.log.Info("sandbox borrado", "sandbox", box.Name)
	}
	return nil
}

// RemoveTemplateTars borra los tar de la imagen que una construcción de la plantilla cortada por un
// SIGKILL ha dejado en dir, que es la carpeta temporal de BuildTemplate (tmpDir de EnsureTemplate). Va antes
// de construir otra: cada uno ocupa más de 3 GB, y con el disco lleno la construcción fallaría y el
// arranque esperaría para siempre. Un fallo se apunta y se sigue: solo ocupa disco. Se compara cada
// nombre, y no un Glob con la carpeta delante, que podría llevar caracteres de patrón.
func (m *Manager) RemoveTemplateTars(dir string) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		m.log.Warn("no se han podido buscar los tar de la plantilla", "carpeta", dir, "err", err)
		return
	}
	for _, e := range entries {
		// Match solo falla con un patrón mal formado, y TemplateTar no lo es.
		if ok, _ := filepath.Match(sbx.TemplateTar, e.Name()); !ok || e.IsDir() {
			continue
		}
		tar := filepath.Join(dir, e.Name())
		if err := os.Remove(tar); err != nil {
			m.log.Warn("no se ha podido borrar un tar de la plantilla", "fichero", tar, "err", err)
			continue
		}
		m.log.Info("borrado un tar de la plantilla de una construcción cortada", "fichero", tar)
	}
}
