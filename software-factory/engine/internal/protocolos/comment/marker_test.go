package comment

import (
	"slices"
	"strings"
	"testing"
)

var (
	sha    = strings.Repeat("a1", 20)
	devSHA = strings.Repeat("b2", 20)
)

func TestParseMarkerRoundTrip(t *testing.T) {
	markers := []Marker{
		{Kind: RoundDoubts, Issue: 7, SHA: sha},
		{Kind: RoundClose, Issue: 12, SHA: sha},
		{Kind: RoundConflicts, Issue: 3, SHA: sha, DevSHA: devSHA},
		{Kind: RoundFailures, Issue: 1, SHA: sha},
	}
	for _, m := range markers {
		got, found, valid := ParseMarker(Round(m, "Título", "persona", "texto"))
		if got != m || !found || !valid {
			t.Errorf("ParseMarker(Round(%+v)) = %+v, %t, %t", m, got, found, valid)
		}
	}
}

func TestMarkerString(t *testing.T) {
	m := Marker{Kind: RoundConflicts, Issue: 3, SHA: sha, DevSHA: devSHA}
	want := "<!-- factory:humano:conflictos:3:" + sha + ":" + devSHA + " -->"
	if got := m.String(); got != want {
		t.Errorf("String = %q, quiere %q", got, want)
	}
}

func TestParseMarkerInvalid(t *testing.T) {
	cases := []struct{ name, line string }{
		{"tipo desconocido", "<!-- factory:humano:otra:1:" + sha + " -->"},
		{"N no numérico", "<!-- factory:humano:dudas:uno:" + sha + " -->"},
		{"N cero", "<!-- factory:humano:dudas:0:" + sha + " -->"},
		{"N negativo", "<!-- factory:humano:dudas:-1:" + sha + " -->"},
		{"N con cero delante", "<!-- factory:humano:dudas:01:" + sha + " -->"},
		{"SHA corto", "<!-- factory:humano:dudas:1:" + sha[:7] + " -->"},
		{"SHA en mayúsculas", "<!-- factory:humano:dudas:1:" + strings.ToUpper(sha) + " -->"},
		{"conflictos sin DevSHA", "<!-- factory:humano:conflictos:1:" + sha + " -->"},
		{"conflictos con DevSHA corto", "<!-- factory:humano:conflictos:1:" + sha + ":" + devSHA[:7] + " -->"},
		{"dudas con DevSHA", "<!-- factory:humano:dudas:1:" + sha + ":" + devSHA + " -->"},
		{"sin cierre", "<!-- factory:humano:dudas:1:" + sha},
		{"algo detrás del cierre", "<!-- factory:humano:dudas:1:" + sha + " --> más"},
	}
	for _, c := range cases {
		got, found, valid := ParseMarker(Mark + "\n" + c.line + "\n### Dudas: falta tu respuesta")
		if got != (Marker{}) || !found || valid {
			t.Errorf("%s: ParseMarker = %+v, %t, %t; quiere el cero, true, false", c.name, got, found, valid)
		}
	}
}

func TestParseMarkerNotFound(t *testing.T) {
	marker := Marker{Kind: RoundDoubts, Issue: 1, SHA: sha}.String()
	cases := []struct{ name, body string }{
		{"vacío", ""},
		{"una línea", Mark},
		{"sin marca de ronda", Mark + "\n### Fase: Planeando"},
		{"marca en la primera línea", marker + "\n" + Mark},
		{"marca en la tercera línea", Mark + "\n### Dudas\n" + marker},
		{"marca citada más abajo", Mark + "\n### Respuesta no recogida\n@persona, mira esto:\n> " + marker},
		{"marca con espacios delante", Mark + "\n " + marker},
	}
	for _, c := range cases {
		if got, found, valid := ParseMarker(c.body); got != (Marker{}) || found || valid {
			t.Errorf("%s: ParseMarker = %+v, %t, %t; quiere el cero, false, false", c.name, got, found, valid)
		}
	}
}

func TestParseMarkerCRLF(t *testing.T) {
	m := Marker{Kind: RoundClose, Issue: 4, SHA: sha}
	body := strings.ReplaceAll(Round(m, "Terminado: falta tu revisión", "persona", "texto\n- [x] Acepto cerrar"), "\n", "\r\n")
	if got, found, valid := ParseMarker(body); got != m || !found || !valid {
		t.Errorf("ParseMarker con \\r\\n = %+v, %t, %t", got, found, valid)
	}
}

func TestIsFactory(t *testing.T) {
	cases := []struct {
		name, body, author string
		want               bool
	}{
		{"de la fábrica", Mark + "\n### Fase: Planeando", "fabrica", true},
		{"mayúsculas en el login", Mark + "\n### Fase: Planeando", "Fabrica", true},
		{"con \\r\\n", Mark + "\r\n### Fase: Planeando", "fabrica", true},
		{"autor distinto", Mark + "\n### Fase: Planeando", "otra", false},
		{"la cuenta del token sin la marca", "D-01: la segunda", "fabrica", false},
		{"la marca en la segunda línea", "Hola\n" + Mark, "fabrica", false},
		{"la marca con algo detrás", Mark + " hola\n### Fase: Planeando", "fabrica", false},
	}
	for _, c := range cases {
		if got := IsFactory(c.body, c.author, "FABRICA"); got != c.want {
			t.Errorf("%s: IsFactory = %t, quiere %t", c.name, got, c.want)
		}
	}
}

func TestKeepsRound(t *testing.T) {
	cases := []struct {
		body string
		want bool
	}{
		{Publish("### Respuesta no recogida\n@persona, no he recogido tus respuestas: motivo."), true},
		{Publish("### Falta algo en tu respuesta\n@persona, en la ronda: hay que marcar una sola casilla."), true},
		{Publish("### Falta algo en tu respuesta"), true},
		{Publish("### Falta algo en tu conflicto\n@persona, todavía no está listo."), true},
		{Publish("### Falta algo en tu respuesta\r\n@persona, desde la web."), true},
		{Publish("### Falta algo en tu respuesta anterior\n@persona."), false},
		{Publish("### Reintentar\n- **Desde**: url"), false},
		{Publish("### Conflicto recogido\n- **Rama**: issue_1_titulo"), false},
		{Publish("### Verificación\n- **Resultado**: mal"), false},
		{Publish("### Dudas resueltas\nTexto."), false},
		{Round(Marker{Kind: RoundDoubts, Issue: 1, SHA: sha}, "Dudas: falta tu respuesta", "persona", "texto"), false},
	}
	for _, c := range cases {
		if got := KeepsRound(c.body); got != c.want {
			t.Errorf("KeepsRound(%q) = %t, quiere %t", c.body, got, c.want)
		}
	}
}

func TestClosing(t *testing.T) {
	cases := []struct {
		body             string
		closed, unmerged bool
	}{
		{Publish("### Cerrado\n- **Fusionado en `develop`**: abc1234 feat(#1): x"), true, false},
		{Publish("### Cerrado sin fusionar\n- **Motivo**: lo has pedido."), false, true},
		{Publish("### Cerrado\r\n- **Rama**: `issue_1_titulo` borrada"), true, false},
		{Publish("### Respuesta no recogida\n### Cerrado"), false, false},
		{Publish("### Cerrado del todo"), false, false},
		{"### Cerrado", true, false},
	}
	for _, c := range cases {
		if closed, unmerged := Closing(c.body); closed != c.closed || unmerged != c.unmerged {
			t.Errorf("Closing(%q) = %t, %t; quiere %t, %t", c.body, closed, unmerged, c.closed, c.unmerged)
		}
	}
}

func TestChecked(t *testing.T) {
	cases := []struct {
		name string
		body string
		want []string
	}{
		{"marcadas con x y X", Publish("texto\n- [x] Uno\n- [ ] Dos\n- [X] Tres  "), []string{"Uno", "Tres"}},
		{"ninguna", Publish("- [ ] Uno\n- [ ] Dos"), nil},
		{"editada en la web", Publish("- [ ] Uno\r\n- [x] Dos\r\n"), []string{"Dos"}},
		{"dentro de un bloque no cuenta", Publish("```\n- [x] Uno\n```\n- [x] Dos"), []string{"Dos"}},
		{"dentro de un bloque con más comillas", Publish("````\n```\n- [x] Uno\n````\n- [ ] Dos"), nil},
		{"detrás de una valla sin cerrar", Publish("- [x] Uno\n~~~\n- [x] Dos"), []string{"Uno"}},
		{"con sangría o en otra lista no es de la ronda", Publish("  - [x] Uno\n* [x] Dos\n-[x] Tres"), nil},
		{"en una ronda, tras sus marcas", Round(Marker{Kind: RoundFailures, Issue: 1, SHA: sha}, "Fallos", "persona", "texto.\n\n- [x] Reintentar"), []string{"Reintentar"}},
	}
	for _, c := range cases {
		if got := Checked(c.body); !slices.Equal(got, c.want) {
			t.Errorf("%s: Checked = %q, quiere %q", c.name, got, c.want)
		}
	}
}

// PhaseChangeOf lee lo que escribe PhaseChange, también editado en la web, y nada más.
func TestPhaseChangeOf(t *testing.T) {
	x := newTexts(t)
	change := x.PhaseChange(PhaseChangeData{Phase: "Depurando", Before: "Implementando", Reason: "falla SaludApiTest"})
	cases := []struct {
		name          string
		body          string
		phase, reason string
		ok            bool
	}{
		{"de PhaseChange", change, "Depurando", "falla SaludApiTest", true},
		{"editado en la web", strings.ReplaceAll(change, "\n", "\r\n"), "Depurando", "falla SaludApiTest", true},
		{"sin motivo", Publish("### Fase: Depurando"), "Depurando", "", true},
		{
			"con un motivo de varias líneas, que la plantilla junta",
			x.PhaseChange(PhaseChangeData{Phase: "Depurando", Before: "Implementando", Reason: "falla\n- **Motivo**: otro"}),
			"Depurando", "falla - **Motivo**: otro", true,
		},
		{"otro título", Publish("### Fases: Depurando\n- **Motivo**: no"), "", "", false},
		{"solo la marca", Mark, "", "", false},
	}
	for _, c := range cases {
		phase, reason, ok := PhaseChangeOf(c.body)
		if phase != c.phase || reason != c.reason || ok != c.ok {
			t.Errorf("%s: PhaseChangeOf = %q, %q, %t; quiere %q, %q, %t", c.name, phase, reason, ok, c.phase, c.reason, c.ok)
		}
	}
}
