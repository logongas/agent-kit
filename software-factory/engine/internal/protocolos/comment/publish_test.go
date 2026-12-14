package comment

import (
	"strconv"
	"strings"
	"testing"
	"unicode/utf8"
)

func TestRound(t *testing.T) {
	m := Marker{Kind: RoundDoubts, Issue: 5, SHA: sha}
	got := Round(m, "Dudas: falta tu respuesta", "persona", "hay dudas.\n\n#### D-01 · ¿Cuál?")
	want := "<!-- factory -->\n" +
		"<!-- factory:humano:dudas:5:" + sha + " -->\n" +
		"### Dudas: falta tu respuesta\n" +
		"@persona, hay dudas.\n\n#### D-01 · ¿Cuál?"
	if got != want {
		t.Errorf("Round =\n%s\nquiere\n%s", got, want)
	}
}

func TestPublish(t *testing.T) {
	if got, want := Publish("### Fase: Planeando"), "<!-- factory -->\n### Fase: Planeando"; got != want {
		t.Errorf("Publish = %q, quiere %q", got, want)
	}
}

func TestStrip(t *testing.T) {
	text := "### Dudas: falta tu respuesta\n@persona, hay dudas.\n\n- [x] Sí (recomendada)"
	telemetry := "\n\n<!-- factory:telemetria -->\n#### Telemetría por sesión\n\n| Vuelta |\n| ---: |\n| 1 |\n"
	cases := []struct{ name, body, want string }{
		{"ronda con telemetría", Round(Marker{Kind: RoundDoubts, Issue: 1, SHA: sha}, "Dudas: falta tu respuesta", "persona", "hay dudas.\n\n- [x] Sí (recomendada)") + telemetry, text},
		{"ronda con \\r\\n", strings.ReplaceAll(Round(Marker{Kind: RoundDoubts, Issue: 1, SHA: sha}, "Dudas: falta tu respuesta", "persona", "hay dudas.\n\n- [x] Sí (recomendada)"), "\n", "\r\n"), text},
		{"«Cerrado» con telemetría", Publish("### Cerrado\n- **Rama**: `issue_1_titulo` borrada") + telemetry, "### Cerrado\n- **Rama**: `issue_1_titulo` borrada"},
		{"sin marcas", "### Fase: Planeando", "### Fase: Planeando"},
		{"marca de telemetría dentro de una línea", Publish("### Fase\nla línea <!-- factory:telemetria --> sigue"), "### Fase\nla línea <!-- factory:telemetria --> sigue"},
	}
	for _, c := range cases {
		if got := Strip(c.body); got != c.want {
			t.Errorf("%s: Strip =\n%q\nquiere\n%q", c.name, got, c.want)
		}
	}
}

func TestSanitize(t *testing.T) {
	cases := []struct {
		name, text string
		limit      int
		want       string
	}{
		{"marca de ronda", "mira <!-- factory:humano:dudas:1:" + sha + " --> esto", 1000, "mira  factory:humano:dudas:1:" + sha + " --> esto"},
		{"un <!-- que sale al quitar otro", "a<!<!---- b", 1000, "a b"},
		{"recorte en caracteres, no en bytes", "ñañaña", 4, "ñaña"},
		{"más corto que el límite", "hola", 10, "hola"},
		{"\\r en medio de <!--", "<\r!-- factory:telemetria -->", 1000, " factory:telemetria -->"},
		{"límite negativo", "hola", -1, ""},
	}
	for _, c := range cases {
		got := Sanitize(c.text, c.limit)
		if got != c.want || strings.Contains(got, "<!--") {
			t.Errorf("%s: Sanitize = %q, quiere %q", c.name, got, c.want)
		}
	}
	if got := Sanitize(strings.Repeat("x", 5000), 300); utf8.RuneCountInString(got) != 300 {
		t.Errorf("Sanitize de un texto largo tiene %d caracteres, quiere 300", utf8.RuneCountInString(got))
	}
}

// numberedLines son n líneas numeradas de unos 20 caracteres.
func numberedLines(n int) string {
	l := make([]string, n)
	for i := range l {
		l[i] = "línea número " + strconv.Itoa(i) + " ....."
	}
	return strings.Join(l, "\n")
}

func TestPublishFitsLongCodeBlock(t *testing.T) {
	head := "### Verificación\n- **Resultado**: mal\n\n```\n"
	short := "```\ncorto\n```\n"
	text := head + numberedLines(4000) + "\n```\n\n" + short + "Final."
	if n := utf8.RuneCountInString(text); n < 70000 {
		t.Fatalf("el texto de prueba tiene %d caracteres, quiere al menos 70 000", n)
	}
	got := Publish(text)
	if n := utf8.RuneCountInString(got); n > MaxLen {
		t.Errorf("Publish tiene %d caracteres, más que MaxLen", n)
	}
	if !strings.HasPrefix(got, Mark+"\n"+head+"línea número 0 .....\n") || !strings.HasSuffix(got, "\n```\n\n"+short+"Final.") {
		t.Errorf("Publish no conserva el principio del bloque ni lo que va fuera de él:\n%s", got)
	}
	if !strings.Contains(got, " líneas más\n```\n\n"+short) {
		t.Errorf("Publish no deja «… N líneas más» al final del bloque largo")
	}
}

func TestFitCountsRemovedLines(t *testing.T) {
	block := numberedLines(3300)
	text := "```\n" + block + "\n```"
	got := fit(text)
	kept := strings.Count(got, "línea número ")
	if want := "… " + strconv.Itoa(3300-kept) + " líneas más\n```"; !strings.HasSuffix(got, want) {
		t.Errorf("fit conserva %d líneas y no acaba en %q:\n%s", kept, want, got[len(got)-200:])
	}
	if n := utf8.RuneCountInString(got); n > MaxLen || n < MaxLen-30 {
		t.Errorf("fit deja %d caracteres; quiere justo los que caben", n)
	}
}

func TestFitLongestBlockFirst(t *testing.T) {
	small := "```\n" + numberedLines(1000) + "\n```"
	text := small + "\n\n```\n" + numberedLines(3000) + "\n```"
	got := fit(text)
	if !strings.HasPrefix(got, small+"\n") {
		t.Errorf("fit ha recortado el bloque corto cuando bastaba con el largo")
	}
	if utf8.RuneCountInString(got) > MaxLen {
		t.Errorf("fit pasa de MaxLen")
	}
}

func TestFitWithoutBlocks(t *testing.T) {
	cases := map[string]string{
		"sin bloques":       strings.Repeat("ñ", MaxLen+10),
		"bloque sin cerrar": "```\n" + strings.Repeat("ñ\n", MaxLen),
	}
	for name, text := range cases {
		got := fit(text)
		if n := utf8.RuneCountInString(got); n != MaxLen || !strings.HasPrefix(text, got) {
			t.Errorf("%s: fit deja %d caracteres; quiere los %d primeros", name, n, MaxLen)
		}
	}
}

func TestSanitizedTextIsNotAMarker(t *testing.T) {
	marker := Marker{Kind: RoundDoubts, Issue: 1, SHA: sha}.String()
	for _, text := range []string{marker, strings.Replace(marker, "<!--", "<\r!--", 1), "<!" + marker[:2] + "--" + marker[2:]} {
		if _, found, _ := ParseMarker(Publish(Sanitize(text, 1000))); found {
			t.Errorf("ParseMarker encuentra una marca en Publish(Sanitize(%q))", text)
		}
	}
}

func TestRoundFitsKeepsMarker(t *testing.T) {
	m := Marker{Kind: RoundFailures, Issue: 9, SHA: sha}
	body := Round(m, "Fallos: falta tu ayuda", "persona", "ha fallado.\n\n```\n"+numberedLines(4000)+"\n```\n\n- [ ] Reintentar")
	if got, found, valid := ParseMarker(body); got != m || !found || !valid {
		t.Errorf("ParseMarker de una ronda recortada = %+v, %t, %t", got, found, valid)
	}
	if n := utf8.RuneCountInString(body); n > MaxLen || !strings.HasSuffix(body, "- [ ] Reintentar") {
		t.Errorf("Round recortada tiene %d caracteres o ha perdido las casillas", n)
	}
}

func TestFitIgnoresInlineCode(t *testing.T) {
	text := "```js```\n" + strings.Repeat("prosa\n", 3000) + "```\n" + numberedLines(3000) + "\n```"
	got := fit(text)
	if !strings.HasPrefix(got, "```js```\n"+strings.Repeat("prosa\n", 3000)+"```\nlínea número 0") {
		t.Errorf("fit ha tomado el código en línea por una valla y ha recortado la prosa")
	}
}

func TestFitShortensTildeBlock(t *testing.T) {
	text := "~~~\n" + numberedLines(4000) + "\n~~~\n\n- [ ] Reintentar"
	got := fit(text)
	if !strings.HasSuffix(got, " líneas más\n~~~\n\n- [ ] Reintentar") || utf8.RuneCountInString(got) > MaxLen {
		t.Errorf("fit no acorta el bloque ~~~ y deja lo de detrás:\n%s", got[len(got)-200:])
	}
}
