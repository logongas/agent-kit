package comment

import (
	"slices"
	"strconv"
	"strings"
)

// Mark es la primera línea de todo comentario de la fábrica.
const Mark = "<!-- factory -->"

const (
	roundPrefix = "<!-- factory:humano:"
	roundSuffix = " -->"
	// telemetryMark empieza el bloque de telemetría de «Cerrado», que va hasta el final del
	// comentario. Lo escribe telemetry.ClosedBlock.
	telemetryMark = "<!-- factory:telemetria -->"
)

// RoundKind es el tipo de una ronda: qué tiene que responder la persona.
type RoundKind string

// Los tipos de ronda. La del tope de vueltas es de tipo RoundDoubts.
const (
	RoundDoubts    RoundKind = "dudas"
	RoundClose     RoundKind = "cerrar"
	RoundConflicts RoundKind = "conflictos"
	RoundFailures  RoundKind = "fallos"
)

// Marker es la marca de una ronda, la segunda línea de su comentario.
type Marker struct {
	Kind  RoundKind
	Issue int
	// SHA es el commit completo de issue-N ya subido al abrir la ronda.
	SHA string
	// DevSHA es el commit completo de la rama de desarrollo que se quería traer. Solo en
	// RoundConflicts.
	DevSHA string
}

// String es la línea de la marca: <!-- factory:humano:<tipo>:<N>:<SHA>[:<DevSHA>] -->.
func (m Marker) String() string {
	s := roundPrefix + string(m.Kind) + ":" + strconv.Itoa(m.Issue) + ":" + m.SHA
	if m.DevSHA != "" {
		s += ":" + m.DevSHA
	}
	return s + roundSuffix
}

// ParseMarker lee la marca de ronda de la segunda línea de body, y solo de ahí: una marca en otro
// sitio, por ejemplo citada, no es una marca. found dice si esa línea empieza por
// "<!-- factory:humano:"; valid, si además se entiende: tipo conocido, N entero positivo, SHA de 40
// hexadecimales y DevSHA en conflictos y solo en conflictos. Si no es valid, m es el cero.
func ParseMarker(body string) (m Marker, found, valid bool) {
	lines := splitLines(body)
	if len(lines) < 2 || !strings.HasPrefix(lines[1], roundPrefix) {
		return Marker{}, false, false
	}
	m, valid = parseMarker(lines[1])
	return m, true, valid
}

// parseMarker lee una línea que empieza por roundPrefix.
func parseMarker(line string) (Marker, bool) {
	inner, ok := strings.CutSuffix(strings.TrimPrefix(line, roundPrefix), roundSuffix)
	if !ok {
		return Marker{}, false
	}
	fields := strings.Split(inner, ":")
	kind := RoundKind(fields[0])
	want := 3
	if kind == RoundConflicts {
		want = 4
	}
	if len(fields) != want || !known(kind) || !allSHA(fields[2:]) {
		return Marker{}, false
	}
	issue, ok := positive(fields[1])
	if !ok {
		return Marker{}, false
	}
	m := Marker{Kind: kind, Issue: issue, SHA: fields[2]}
	if kind == RoundConflicts {
		m.DevSHA = fields[3]
	}
	return m, true
}

func known(k RoundKind) bool {
	switch k {
	case RoundDoubts, RoundClose, RoundConflicts, RoundFailures:
		return true
	}
	return false
}

// positive lee s como un entero positivo escrito sin signo ni ceros a la izquierda, como lo
// escribe String.
func positive(s string) (int, bool) {
	if s == "" || s[0] < '1' || s[0] > '9' {
		return 0, false
	}
	n, err := strconv.Atoi(s)
	return n, err == nil
}

// allSHA dice si todos los shas son SHA completos de git: 40 hexadecimales en minúscula.
func allSHA(shas []string) bool {
	for _, s := range shas {
		if len(s) != 40 || strings.Trim(s, "0123456789abcdef") != "" {
			return false
		}
	}
	return true
}

// IsFactory dice si un comentario es de la fábrica: de la cuenta del token (sin distinguir
// mayúsculas, como los logins de GitHub) y con Mark en la primera línea. Los demás comentarios de
// esa cuenta los ha escrito la persona con ella (especificación §2.2).
func IsFactory(body, author, account string) bool {
	return strings.EqualFold(author, account) && splitLines(body)[0] == Mark
}

// KeepsRound dice si el comentario deja abierta la ronda que lo precede: «Respuesta no recogida»,
// «Falta algo en tu respuesta» o «Falta algo en tu conflicto» (especificación §6.3). Compara la
// línea del título entera.
func KeepsRound(body string) bool {
	switch title(body) {
	case "### Respuesta no recogida", "### Falta algo en tu respuesta", "### Falta algo en tu conflicto":
		return true
	}
	return false
}

// Closing dice si el comentario es «Cerrado» (closed) o «Cerrado sin fusionar» (unmerged).
func Closing(body string) (closed, unmerged bool) {
	t := title(body)
	return t == "### Cerrado", t == "### Cerrado sin fusionar"
}

// Strip es el texto de body sin marcas, como lo ven los agentes: sin Mark, sin la marca de ronda y
// sin el bloque de telemetría, que va de su marca al final del comentario y no les sirve.
func Strip(body string) string {
	lines := unmarked(body)
	if i := slices.Index(lines, telemetryMark); i >= 0 {
		lines = lines[:i]
	}
	return strings.TrimRight(strings.Join(lines, "\n"), " \t\n")
}

// title es la primera línea de body después de las marcas.
func title(body string) string {
	if lines := unmarked(body); len(lines) > 0 {
		return lines[0]
	}
	return ""
}

// unmarked son las líneas de body sin la de Mark ni la de la marca de ronda que la sigue.
func unmarked(body string) []string {
	lines := splitLines(body)
	if lines[0] == Mark {
		lines = lines[1:]
	}
	if len(lines) > 0 && strings.HasPrefix(lines[0], roundPrefix) {
		lines = lines[1:]
	}
	return lines
}

// splitLines parte body en líneas, sin los \r de los saltos de línea \r\n que deja editar un
// comentario desde la web de GitHub. Siempre hay al menos una línea.
func splitLines(body string) []string {
	return strings.Split(strings.ReplaceAll(body, "\r", ""), "\n")
}
