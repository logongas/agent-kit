package secret

import (
	"fmt"
	"io"
	"log/slog"
)

// Secret es el token de GitHub. fmt, slog y encoding/json lo enseñan como "***": el valor solo sale
// con Reveal.
type Secret string

// String oculta el valor.
func (Secret) String() string { return "***" }

// Format oculta el valor con cualquier verbo de fmt. String solo no basta: %#v usa GoString y un
// verbo que no vale para un string (%d) imprime el valor en claro sin llamar a ningún método.
// El Write de fmt.State no falla y Format no tiene cómo devolver un error.
func (s Secret) Format(f fmt.State, _ rune) { _, _ = io.WriteString(f, s.String()) }

// LogValue oculta el valor en slog.
func (s Secret) LogValue() slog.Value { return slog.StringValue(s.String()) }

// MarshalText oculta el valor cuando encoding/json (o el JSONHandler de slog) serializa un struct
// que lleva el Secret: ahí no actúa LogValue. No hay UnmarshalText a propósito: Config no se
// serializa para volver a leerse, y el token se decodifica como un string.
func (s Secret) MarshalText() ([]byte, error) { return []byte(s.String()), nil }

// Reveal devuelve el valor del token, para pasárselo a git o a la API de GitHub.
func (s Secret) Reveal() string { return string(s) }
