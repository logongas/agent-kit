package sandboxes

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"strings"
)

// Brain es lo que ExtractSkills necesita del Brain.
type Brain interface {
	// FS es la carpeta del Brain: skills/ y, si tiene subagentes, agents/.
	FS() fs.FS
}

// ExtractSkills borra dir y escribe en él lo que hay en skills/ del Brain b, una carpeta por skill,
// que es lo que se da a un agente en RunSpec.Skills. Si el Brain tiene agents/, va en dir/agents/.
// Los .sh quedan ejecutables.
func (m *Manager) ExtractSkills(b Brain, dir string) error {
	if err := os.RemoveAll(dir); err != nil {
		return fmt.Errorf("borrar los skills de antes: %w", err)
	}
	fsys := b.FS()
	if err := extractDir(fsys, "skills", dir); err != nil {
		return err
	}
	// Ni git ni go:embed guardan una carpeta vacía: un Brain sin subagentes no tiene agents/.
	switch _, err := fs.Stat(fsys, "agents"); {
	case errors.Is(err, fs.ErrNotExist):
		return nil
	case err != nil:
		return fmt.Errorf("subagentes del Brain: %w", err)
	}
	return extractDir(fsys, "agents", filepath.Join(dir, "agents"))
}

// extractDir copia la carpeta from de fsys en la carpeta to.
func extractDir(fsys fs.FS, from, to string) error {
	err := fs.WalkDir(fsys, from, func(name string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		target := filepath.Join(to, filepath.FromSlash(strings.TrimPrefix(name, from)))
		if d.IsDir() {
			err = os.MkdirAll(target, 0o750)
		} else {
			err = extractFile(fsys, name, target)
		}
		if err != nil {
			return err
		}
		// Aparte y después de crearlo: así no depende del umask.
		return os.Chmod(target, mode(name, d.IsDir()))
	})
	if err != nil {
		return fmt.Errorf("escribir %s/ del Brain en %s: %w", from, to, err)
	}
	return nil
}

func extractFile(fsys fs.FS, name, target string) error {
	data, err := fs.ReadFile(fsys, name)
	if err != nil {
		return err
	}
	return os.WriteFile(target, data, 0o600)
}

// mode son los permisos de lo que se extrae: los lee cualquiera, porque dentro de la VM el agente
// no tiene por qué ser el mismo usuario. embed da 0444 a todo: sin esto, los scripts de los skills
// no se podrían ejecutar.
func mode(name string, dir bool) fs.FileMode {
	if dir || path.Ext(name) == ".sh" {
		return 0o755
	}
	return 0o644
}
