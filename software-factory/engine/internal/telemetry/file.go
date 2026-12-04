package telemetry

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"time"
)

type file struct{ path string }

var _ Log = (*file)(nil)

// Open devuelve el Log del fichero path. No toca el disco hasta el primer Append o Lines.
func Open(path string) Log {
	return &file{path: path}
}

func (f *file) Append(l Line) error {
	l.Date = l.Date.Truncate(time.Second)
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	// Como jq en bash: un < o un & de un motivo se queda tal cual, sin \u003c.
	enc.SetEscapeHTML(false)
	if err := enc.Encode(l); err != nil {
		return fmt.Errorf("codificar la línea de telemetría: %w", err)
	}
	out, err := os.OpenFile(filepath.Clean(f.path), os.O_WRONLY|os.O_APPEND|os.O_CREATE, 0o600)
	if err != nil {
		return fmt.Errorf("abrir la telemetría: %w", err)
	}
	// Encode deja la línea con su \n: va en un solo Write, que O_APPEND pone entero al final.
	_, werr := out.Write(buf.Bytes())
	if err := errors.Join(werr, out.Close()); err != nil {
		return fmt.Errorf("escribir la telemetría: %w", err)
	}
	return nil
}

func (f *file) Lines() ([]Line, error) {
	data, err := os.ReadFile(filepath.Clean(f.path))
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("leer la telemetría: %w", err)
	}
	var lines []Line
	for raw := range bytes.SplitSeq(data, []byte("\n")) {
		if l, ok := parse(raw); ok {
			lines = append(lines, l)
		}
	}
	return lines, nil
}

// parse decodifica una línea. La comprobación de { rechaza null, que json.Unmarshal acepta y deja
// en una Line vacía.
func parse(raw []byte) (Line, bool) {
	raw = bytes.TrimSpace(raw)
	if len(raw) == 0 || raw[0] != '{' {
		return Line{}, false
	}
	var l Line
	if err := json.Unmarshal(raw, &l); err != nil {
		return Line{}, false
	}
	return l, true
}
