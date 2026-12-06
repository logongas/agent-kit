package brain

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io/fs"
)

func (b *brain) Template() (fs.FS, string, error) {
	sub, err := fs.Sub(b.fsys, "plantilla")
	if err != nil {
		return nil, "", fmt.Errorf("plantilla del Brain: %w", err)
	}
	h := sha256.New()
	// WalkDir va en orden alfabético, así que el hash no depende de cómo se lean las carpetas.
	err = fs.WalkDir(sub, ".", func(name string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		data, err := fs.ReadFile(sub, name)
		if err != nil {
			return err
		}
		// La ruta y la longitud separan un fichero del siguiente: sin ellas, pasar bytes del final
		// de un fichero al principio del siguiente daría el mismo hash.
		h.Write(fmt.Appendf(nil, "%s\x00%d\x00", name, len(data)))
		h.Write(data)
		return nil
	})
	if err != nil {
		return nil, "", fmt.Errorf("hash de plantilla/ del Brain: %w", err)
	}
	return sub, hex.EncodeToString(h.Sum(nil))[:12], nil
}
