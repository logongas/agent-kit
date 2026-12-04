package comment

import (
	"slices"
	"strings"
	"testing"
)

func TestCodeBlocks(t *testing.T) {
	cases := []struct {
		name, text string
		blocks     []block
		open       string // la valla que queda abierta
	}{
		{"comillas", "a\n```\nb\n```\nc", []block{{2, 3}}, ""},
		{"cierra con más comillas", "```\nb\n`````", []block{{1, 2}}, ""},
		{"no cierra con menos comillas", "````\n```\nb", nil, "````"},
		{"no cierra con texto detrás", "```\n``` x\nb", nil, "```"},
		{"código en línea", "```js```\nb", nil, ""},
		{"virgulillas", "~~~\nb\n~~~", []block{{1, 2}}, ""},
		{"virgulillas con comillas en la info", "~~~ `x`\nb\n~~~", []block{{1, 2}}, ""},
		{"comillas dentro de virgulillas", "~~~\n```\n~~~", []block{{1, 2}}, ""},
		{"virgulillas dentro de comillas", "```\n~~~\n```\nb", []block{{1, 2}}, ""},
		{"virgulillas sin cerrar", "a\n~~~\nb", nil, "~~~"},
		{"sangrado", "  ```\nb\n```", []block{{1, 2}}, ""},
		{"cierre sangrado", "```\nb\n   ```", []block{{1, 2}}, ""},
		{"cierre con espacios detrás", "```\nb\n```  ", []block{{1, 2}}, ""},
		{"cuatro espacios no son valla", "    ```\nb", nil, ""},
		{"un tabulador no es valla", "\t```\nb", nil, ""},
		{"no cierra con cuatro espacios", "```\nb\n    ```", nil, "```"},
		{"dos comillas no son valla", "``\nb", nil, ""},
	}
	for _, c := range cases {
		blocks, open := codeBlocks(strings.Split(c.text, "\n"))
		got := strings.Repeat(string(open.char), open.n)
		if !slices.Equal(blocks, c.blocks) || got != c.open {
			t.Errorf("%s: codeBlocks = %v y queda abierta %q; quiere %v y %q", c.name, blocks, got, c.blocks, c.open)
		}
	}
}

func TestCloseFences(t *testing.T) {
	cases := map[string]string{
		"a":                     "a",
		"a\n```\nb":             "a\n```\nb\n```",
		"a\n````go\nb\n```":     "a\n````go\nb\n```\n````",
		"a\n~~~~\nb":            "a\n~~~~\nb\n~~~~",
		"- x\n  ```\n  b":       "- x\n  ```\n  b\n  ```",
		"```\nb\n```\n```js```": "```\nb\n```\n```js```",
		"~~~\n```\n~~~":         "~~~\n```\n~~~",
		"    ```\nb":            "    ```\nb",
		"```\nb\n  ```":         "```\nb\n  ```",
	}
	for text, want := range cases {
		if got := closeFences(text, ownLine); got != want {
			t.Errorf("closeFences(%q) = %q, quiere %q", text, got, want)
		}
		if _, open := codeBlocks(strings.Split(closeFences(text, ownLine), "\n")); open.n != 0 {
			t.Errorf("closeFences(%q) deja una valla abierta", text)
		}
	}
}

// TestCloseFencesAfterPrefix: detrás de un prefijo del Engine la primera línea no es una valla, ni
// para GitHub ni para codeBlocks, y cerrarla abriría un bloque.
func TestCloseFencesAfterPrefix(t *testing.T) {
	cases := map[string]string{
		"```\nsin cerrar":         "```\nsin cerrar",
		"~~~\nb\n```\nsin cerrar": "~~~\nb\n```\nsin cerrar\n```",
	}
	for text, want := range cases {
		if got := closeFences(text, afterPrefix); got != want {
			t.Errorf("closeFences(%q, afterPrefix) = %q, quiere %q", text, got, want)
		}
	}
}

func TestFenceFor(t *testing.T) {
	cases := map[string]string{
		"sin comillas":    "```",
		"`una` y ``dos``": "```",
		"línea\n```\nfin": "````",
		"a ````` b":       "``````",
	}
	for text, want := range cases {
		if got := fenceFor(text); got != want {
			t.Errorf("fenceFor(%q) = %q, quiere %q", text, got, want)
		}
	}
}
