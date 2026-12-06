// Package logging escribe el log del Engine a la vez en
// un fichero rotado por día y en la salida estándar, y sin el token.
//
// No tiene interfaz: devuelve un *slog.Logger, que ya es la abstracción de la biblioteca estándar.
package logging

import (
	"fmt"
	"io"
	"log/slog"
	"os"
	"slices"
	"strings"
)

// New crea el log sobre dir/engine.log (la carpeta con 0700 y el fichero con 0600) y stdout. Las
// líneas llevan la etiqueta «[label]», o «[key-N]» si tienen el atributo key con el valor N. Cada
// cadena de redact sale como "***": es la segunda barrera para el token, después de secret.Secret.
// El io.Closer cierra el fichero; se llama cuando ya nadie escribe en el log.
func New(dir string, stdout io.Writer, label, key string, redact ...string) (*slog.Logger, io.Closer, error) {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, nil, fmt.Errorf("crear la carpeta del log: %w", err)
	}
	file, err := openDailyFile(dir)
	if err != nil {
		return nil, nil, err
	}
	// strings.Replacer prueba las cadenas en el orden de los pares: si una corta que es prefijo de
	// otra fuera antes, de la larga quedaría el resto sin tachar.
	redact = slices.SortedFunc(slices.Values(redact), func(a, b string) int { return len(b) - len(a) })
	pairs := make([]string, 0, 2*len(redact))
	for _, s := range redact {
		// Una cadena vacía casaría en cada posición y llenaría el log de "***".
		if s != "" {
			pairs = append(pairs, s, "***")
		}
	}
	// stdout va primero: io.MultiWriter se para en el primer error, y así un fallo del fichero (disco
	// lleno, rotación imposible, o un error al cerrar el viejo o borrar los antiguos con la línea ya
	// escrita) no deja sin la línea a la consola.
	out := &output{w: io.MultiWriter(stdout, file), redact: strings.NewReplacer(pairs...), label: label, key: key}
	return slog.New(&lineHandler{out: out}), file, nil
}
