package logging

import (
	"context"
	"io"
	"log/slog"
	"strconv"
	"strings"
	"sync"
	"unicode"
)

const timeLayout = "2006-01-02 15:04:05"

// output es el destino que comparten un lineHandler y los que salen de él con WithAttrs y
// WithGroup: un solo cerrojo para que las líneas de loggers distintos no se mezclen.
type output struct {
	mu     sync.Mutex
	w      io.Writer
	redact *strings.Replacer
	label  string // etiqueta de las líneas sin key: «[label]»
	key    string // atributo que da la etiqueta «[key-N]» en vez de «[label]»
}

// lineHandler escribe "fecha hora [label|key-N] mensaje clave=valor...".
type lineHandler struct {
	out    *output
	issue  string // valor del atributo issue de WithAttrs; vacío si no lo hay
	attrs  string // atributos de WithAttrs ya escritos, cada uno con su espacio delante
	prefix string // grupos abiertos con WithGroup, cada uno terminado en "."
}

var _ slog.Handler = (*lineHandler)(nil)

// Enabled deja fuera Debug, como los handlers de slog por defecto.
func (*lineHandler) Enabled(_ context.Context, level slog.Level) bool {
	return level >= slog.LevelInfo
}

// Handle escribe la línea con un solo Write, para que el fichero y la salida estándar la reciban
// entera aunque se escriba desde varios sitios.
func (h *lineHandler) Handle(_ context.Context, r slog.Record) error {
	issue := h.issue
	var attrs strings.Builder
	attrs.WriteString(h.attrs)
	r.Attrs(func(a slog.Attr) bool {
		h.add(&issue, &attrs, a)
		return true
	})

	var line strings.Builder
	line.WriteString(r.Time.Format(timeLayout))
	if issue == "" {
		line.WriteString(" [" + h.out.label + "] ")
	} else {
		line.WriteString(" [" + h.out.key + "-" + issue + "] ")
	}
	line.WriteString(escape(r.Message))
	line.WriteString(attrs.String())
	line.WriteByte('\n')

	h.out.mu.Lock()
	defer h.out.mu.Unlock()
	_, err := io.WriteString(h.out.w, h.out.redact.Replace(line.String()))
	return err
}

func (h *lineHandler) WithAttrs(attrs []slog.Attr) slog.Handler {
	h2 := *h
	var b strings.Builder
	b.WriteString(h.attrs)
	for _, a := range attrs {
		h.add(&h2.issue, &b, a)
	}
	h2.attrs = b.String()
	return &h2
}

func (h *lineHandler) WithGroup(name string) slog.Handler {
	if name == "" {
		return h
	}
	h2 := *h
	h2.prefix += name + "."
	return &h2
}

// add apunta a en issue si es el atributo issue, que solo cuenta fuera de cualquier grupo, y si no
// lo escribe en attrs.
func (h *lineHandler) add(issue *string, attrs *strings.Builder, a slog.Attr) {
	if h.prefix == "" && a.Key == h.out.key {
		*issue = a.Value.Resolve().String()
		return
	}
	appendAttr(attrs, h.prefix, a)
}

// appendAttr escribe " prefijo.clave=valor"; un grupo se aplana con sus claves bajo su nombre.
func appendAttr(b *strings.Builder, prefix string, a slog.Attr) {
	v := a.Value.Resolve()
	if v.Kind() == slog.KindGroup {
		if a.Key != "" {
			prefix += a.Key + "."
		}
		for _, ga := range v.Group() {
			appendAttr(b, prefix, ga)
		}
		return
	}
	if a.Key == "" {
		return
	}
	b.WriteString(" " + prefix + a.Key + "=" + quote(v.String()))
}

// escape deja el mensaje en una línea: los caracteres que no se imprimen (saltos de línea,
// tabuladores) salen escapados como en Go, sin comillas.
func escape(msg string) string {
	if !strings.ContainsFunc(msg, func(r rune) bool { return !unicode.IsPrint(r) }) {
		return msg
	}
	q := strconv.Quote(msg)
	return q[1 : len(q)-1]
}

// quote pone entre comillas los valores vacíos o con espacios, comillas o caracteres que no se
// imprimen: un salto de línea partiría la línea del suceso.
func quote(s string) string {
	if s == "" || strings.ContainsFunc(s, func(r rune) bool {
		return unicode.IsSpace(r) || r == '"' || !unicode.IsPrint(r)
	}) {
		return strconv.Quote(s)
	}
	return s
}
