package comment

import (
	"bytes"
	"cmp"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"
)

// MaxLen son los caracteres que admite GitHub en un comentario.
const MaxLen = 65536

// Publish es el comentario de la fábrica con text: Mark y text, recortado a MaxLen.
func Publish(text string) string {
	return fit(Mark + "\n" + text)
}

// Round es el comentario que abre la ronda m: Mark, la marca de ronda, "### <title>" y
// "@<person>, <text>", recortado a MaxLen (especificación §6.6).
func Round(m Marker, title, person, text string) string {
	return fit(Mark + "\n" + m.String() + "\n### " + title + "\n@" + person + ", " + text)
}

// Sanitize prepara un texto que no escribe el Engine para ir en un comentario: le quita todo "<!--",
// para que nunca pueda parecer una marca, y lo recorta a limit caracteres (especificación §7).
// Quita también los \r, que splitLines no ve: "<\r!--" sería una marca al leer el comentario.
func Sanitize(text string, limit int) string {
	out := make([]byte, 0, len(text))
	for i := range len(text) {
		if text[i] == '\r' {
			continue
		}
		out = append(out, text[i])
		// Quitarlo en cuanto aparece cubre también el que sale al quitar otro ("<!<!----").
		if bytes.HasSuffix(out, []byte("<!--")) {
			out = out[:len(out)-len("<!--")]
		}
	}
	return truncate(string(out), limit)
}

// truncate son los n primeros caracteres de s.
func truncate(s string, n int) string {
	count := 0
	for i := range s {
		if count >= n {
			return s[:i]
		}
		count++
	}
	return s
}

// block son unas líneas seguidas de un texto, lines[from:to].
type block struct{ from, to int }

// fit recorta text a MaxLen caracteres. Acorta primero los bloques de código más largos, uno a uno,
// dejando sus primeras líneas y «… N líneas más»; si ni así cabe, corta el final.
func fit(text string) string {
	excess := utf8.RuneCountInString(text) - MaxLen
	if excess <= 0 {
		return text
	}
	lines := strings.Split(text, "\n")
	blocks := codeBlocks(lines)
	slices.SortStableFunc(blocks, func(a, b block) int {
		return cmp.Compare(runes(lines[b.from:b.to]), runes(lines[a.from:a.to]))
	})
	var cuts []block // de cada bloque acortado, las líneas que se quitan
	for _, b := range blocks {
		keep, saved := shorten(lines[b.from:b.to], excess)
		if saved > 0 {
			cuts = append(cuts, block{b.from + keep, b.to})
			excess -= saved
		}
		if excess <= 0 {
			break
		}
	}
	// De atrás adelante, para que cambiar un bloque no mueva los que quedan por cambiar.
	slices.SortFunc(cuts, func(a, b block) int { return cmp.Compare(b.from, a.from) })
	for _, c := range cuts {
		lines = slices.Replace(lines, c.from, c.to, moreLines(c.to-c.from))
	}
	return truncate(strings.Join(lines, "\n"), MaxLen)
}

// shorten dice cuántas de las primeras líneas de content se quedan para ahorrar al menos excess
// caracteres cambiando las demás por moreLines, y cuántos se ahorran. Si ni quitándolas todas se
// llega, se quitan todas; si así no se ahorra nada, saved no es positivo.
func shorten(content []string, excess int) (keep, saved int) {
	removed := 0
	for keep = len(content) - 1; keep >= 0; keep-- {
		removed += utf8.RuneCountInString(content[keep]) + 1
		saved = removed - utf8.RuneCountInString(moreLines(len(content)-keep)) - 1
		if saved >= excess {
			return keep, saved
		}
	}
	return 0, saved
}

// moreLines es la línea que sustituye a n líneas quitadas de un bloque de código.
func moreLines(n int) string {
	if n == 1 {
		return "… 1 línea más"
	}
	return "… " + strconv.Itoa(n) + " líneas más"
}

// runes son los caracteres de lines, cada una con su salto de línea.
func runes(lines []string) int {
	n := 0
	for _, l := range lines {
		n += utf8.RuneCountInString(l) + 1
	}
	return n
}

// codeBlocks son los bloques de código de lines, delimitados por líneas de tres o más comillas
// invertidas. Un bloque sin cerrar no cuenta: lo que no quepa se corta al final.
func codeBlocks(lines []string) []block {
	var blocks []block
	open := 0 // comillas de la línea que abrió el bloque en curso; 0 fuera de un bloque
	from := 0
	for i, l := range lines {
		l = strings.TrimSpace(l)
		n := len(l) - len(strings.TrimLeft(l, "`"))
		switch {
		// Una línea con más comillas detrás de las del principio (```js```) es código en línea, no
		// una valla.
		case open == 0 && n >= 3 && !strings.Contains(l[n:], "`"):
			open, from = n, i+1
		case open > 0 && n >= open && n == len(l):
			blocks = append(blocks, block{from, i})
			open = 0
		}
	}
	return blocks
}
