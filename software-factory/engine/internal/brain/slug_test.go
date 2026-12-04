package brain

import "testing"

func TestSlug(t *testing.T) {
	cases := map[string]string{
		"Creando tests":      "creando-tests",
		"Planeando":          "planeando",
		"Añadir ArchUnit":    "anadir-archunit",
		"Configuración útil": "configuracion-util",
		"Creando   tests":    "creando-tests",
		" Fix: a/b (v2) ":    "fix-a-b-v2",
		"¿Qué?":              "que",
		"Paso 1º":            "paso-1o",
		"ﬁcheros":            "ficheros",
		"x²":                 "x2",
		"!!":                 "",
	}
	for in, want := range cases {
		if got := Slug(in); got != want {
			t.Errorf("Slug(%q) = %q, quiero %q", in, got, want)
		}
	}
}
