package brain

import (
	"strings"
	"unicode"

	"golang.org/x/text/unicode/norm"
)

// Slug pasa s a minúsculas ASCII sin acentos, con un guion por cada tanda de lo que no sea letra o
// cifra y sin guiones en los extremos: «Añadir ArchUnit» da anadir-archunit. Da el skill de cada
// fase y la carpeta del issue (carpeta_issue).
func Slug(s string) string {
	var b strings.Builder
	dash := false
	// NFKD separa la letra de su marca (ñ = n + virgulilla), así que basta con saltarse las marcas;
	// la K además deshace las formas de compatibilidad (º = o, ﬁ = fi), como el iconv de bash.
	// Lo que no se descompone (ß, æ, ø) cuenta como separador, a diferencia de iconv.
	for _, r := range norm.NFKD.String(s) {
		switch {
		case unicode.Is(unicode.Mn, r):
		case r < unicode.MaxASCII && (unicode.IsLetter(r) || unicode.IsDigit(r)):
			if dash && b.Len() > 0 {
				b.WriteByte('-')
			}
			dash = false
			b.WriteRune(unicode.ToLower(r))
		default:
			dash = true
		}
	}
	return b.String()
}
