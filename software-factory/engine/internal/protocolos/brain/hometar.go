package brain

import (
	"archive/tar"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"maps"
	"path"
	"slices"
	"strings"
	"time"
)

func (b *brain) WriteHomeTar(w io.Writer, extra map[string][]byte) error {
	files := map[string][]byte{}
	if err := b.addDir(files, "skills", ".claude/skills"); err != nil {
		return err
	}
	// Ni git ni go:embed guardan una carpeta vacía: un Brain sin subagentes no tiene agents/.
	switch _, err := fs.Stat(b.fsys, "agents"); {
	case err == nil:
		if err := b.addDir(files, "agents", ".claude/agents"); err != nil {
			return err
		}
	case !errors.Is(err, fs.ErrNotExist):
		return fmt.Errorf("subagentes del Brain: %w", err)
	}
	for name, data := range extra {
		if !fs.ValidPath(name) || name == "." {
			return fmt.Errorf("la ruta %q del extra no es válida: tiene que ser relativa al home y sin «..»", name)
		}
		if _, ok := files[name]; ok {
			return fmt.Errorf("el extra %q choca con un fichero del Brain", name)
		}
		files[name] = data
	}
	if err := writeTar(w, files); err != nil {
		return fmt.Errorf("escribir el tar del home: %w", err)
	}
	return nil
}

// addDir añade a files cada fichero de dir del Brain, con su ruta bajo to.
func (b *brain) addDir(files map[string][]byte, dir, to string) error {
	err := fs.WalkDir(b.fsys, dir, func(name string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		data, err := fs.ReadFile(b.fsys, name)
		if err != nil {
			return err
		}
		files[to+strings.TrimPrefix(name, dir)] = data
		return nil
	})
	if err != nil {
		return fmt.Errorf("leer %s/ del Brain: %w", dir, err)
	}
	return nil
}

// writeTar escribe files y sus carpetas en orden alfabético, con fecha y dueño fijos: el mismo
// contenido da los mismos bytes. Las carpetas llevan / al final, así que van antes que lo suyo.
func writeTar(w io.Writer, files map[string][]byte) error {
	entries := map[string]bool{} // ruta → es carpeta
	for name := range files {
		entries[name] = false
		for dir := path.Dir(name); dir != "."; dir = path.Dir(dir) {
			if _, ok := files[dir]; ok {
				// Un tar con el fichero dir y la carpeta dir/ no se puede descomprimir.
				return fmt.Errorf("%s es a la vez fichero y carpeta", dir)
			}
			entries[dir+"/"] = true
		}
	}
	tw := tar.NewWriter(w)
	for _, name := range slices.Sorted(maps.Keys(entries)) {
		hdr := &tar.Header{Name: name, ModTime: time.Unix(0, 0), Mode: 0o644, Typeflag: tar.TypeReg}
		switch {
		case entries[name]:
			hdr.Typeflag, hdr.Mode = tar.TypeDir, 0o755
		case path.Ext(name) == ".sh":
			// embed da 0444 a todo: sin esto, los scripts de los skills no se podrían ejecutar.
			hdr.Mode = 0o755
		}
		hdr.Size = int64(len(files[name]))
		if err := tw.WriteHeader(hdr); err != nil {
			return err
		}
		if _, err := tw.Write(files[name]); err != nil {
			return err
		}
	}
	return tw.Close()
}
