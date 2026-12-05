package comment

import "strings"

// fence es una línea de valla de un bloque de código: tres o más ` o ~ al principio, con como
// mucho tres espacios de sangría.
type fence struct {
	char   byte
	n      int
	indent string
	from   int // en la valla que queda abierta tras codeBlocks, la primera línea de su bloque
}

// parseFence lee l como valla, con la regla de CommonMark sin contenedores (no se miran las
// listas). Con cuatro espacios de sangría, o un tabulador, ya no es una valla sino código sangrado.
// opens dice si puede abrir un bloque: una de comillas con más comillas detrás (```js```) es código
// en línea, no una valla. closes dice si solo lleva la valla, como la que cierra un bloque.
func parseFence(l string) (f fence, opens, closes bool) {
	rest := strings.TrimLeft(l, " ")
	indent := l[:len(l)-len(rest)]
	if len(indent) > 3 || rest == "" || (rest[0] != '`' && rest[0] != '~') {
		return fence{}, false, false
	}
	f = fence{char: rest[0], indent: indent}
	f.n = len(rest) - len(strings.TrimLeft(rest, rest[:1]))
	if f.n < 3 {
		return fence{}, false, false
	}
	info := strings.TrimSpace(rest[f.n:])
	opens = f.char == '~' || !strings.Contains(info, "`")
	return f, opens, info == ""
}

// codeBlocks son los bloques de código de lines y la valla que queda abierta al final (n 0 si no
// queda ninguna), con la primera línea de su bloque, que en GitHub llega hasta el final. Un bloque
// se cierra con una valla del mismo carácter y al menos tan larga como la que lo abrió, como en
// GitHub fuera de una lista. Las plantillas usan la misma regla para cerrar las vallas que deja
// abiertas un texto ajeno (closeFences): con dos criterios, una línea del Engine podría quedar
// dentro de un bloque para uno de ellos.
func codeBlocks(lines []string) ([]block, fence) {
	var blocks []block
	var open fence // la valla del bloque en curso; n 0 fuera de un bloque
	for i, l := range lines {
		f, opens, closes := parseFence(l)
		switch {
		case open.n == 0 && opens:
			open = f
			open.from = i + 1
		case open.n > 0 && closes && f.char == open.char && f.n >= open.n:
			blocks = append(blocks, block{open.from, i})
			open = fence{}
		}
	}
	return blocks, open
}

// closeFences cierra la valla que deja abierta text, con su misma sangría, para que no se
// empareje con una valla del Engine que venga después y meta sus líneas en un bloque. Con inline,
// text va detrás de un prefijo del Engine en su misma línea (`- **Hecho**: `), así que su primera
// línea no puede abrir un bloque.
func closeFences(text string, inline bool) string {
	lines := strings.Split(text, "\n")
	if inline {
		lines[0] = ""
	}
	_, open := codeBlocks(lines)
	if open.n == 0 {
		return text
	}
	return text + "\n" + open.indent + strings.Repeat(string(open.char), open.n)
}

// fenceFor es la valla para rodear text: una comilla invertida más que la secuencia de comillas
// más larga de text, y como mínimo tres, para que ninguna de sus líneas la cierre.
func fenceFor(text string) string {
	longest, run := 0, 0
	for i := range len(text) {
		if text[i] != '`' {
			run = 0
			continue
		}
		run++
		longest = max(longest, run)
	}
	return strings.Repeat("`", max(3, longest+1))
}
