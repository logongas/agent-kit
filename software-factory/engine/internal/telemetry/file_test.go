package telemetry

import (
	"bytes"
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/google/go-cmp/cmp"
)

// realFile es el telemetria.jsonl de un issue de la versión en bash (prueba-bucle-ralph, issue
// 22): sesiones de host y de sandbox y redes de seguridad con los datos de Claude a null.
const realFile = "testdata/closed/bash-22.jsonl"

func TestRoundTrip(t *testing.T) {
	lines, err := Open(realFile).Lines()
	if err != nil {
		t.Fatal(err)
	}
	orig := jsonLines(t, realFile)
	if len(lines) != len(orig) {
		t.Fatalf("Lines leyó %d líneas de %d", len(lines), len(orig))
	}
	path := filepath.Join(t.TempDir(), "telemetria.jsonl")
	log := Open(path)
	for _, l := range lines {
		if err := log.Append(l); err != nil {
			t.Fatal(err)
		}
	}
	again := jsonLines(t, path)
	for i := range orig {
		if diff := cmp.Diff(normalize(t, orig[i]), normalize(t, again[i])); diff != "" {
			t.Errorf("línea %d cambia al volver a codificarla (-original +nueva):\n%s", i+1, diff)
		}
	}
}

func TestLinesSkipsBroken(t *testing.T) {
	path := filepath.Join(t.TempDir(), "telemetria.jsonl")
	content := `{"issue":4,"vuelta":1,"sesion":"vuelta","resultado":"iniciada"}
{"issue":4,"vuelta":1,"sesion":"decidir-fa
null
42
{"issue":4,"vuelta":"1"}

{"issue":4,"vuelta":1,"sesion":"vuelta","resultado":"bien","campo_nuevo":{"x":[1,2]}}
`
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
	got, err := Open(path).Lines()
	if err != nil {
		t.Fatal(err)
	}
	want := []Line{
		{Issue: 4, Turn: 1, Session: SessionTurn, Result: ResultStarted},
		{Issue: 4, Turn: 1, Session: SessionTurn, Result: ResultOK},
	}
	if diff := cmp.Diff(want, got); diff != "" {
		t.Errorf("Lines (-quiere +da):\n%s", diff)
	}
}

func TestLinesMissingFile(t *testing.T) {
	path := filepath.Join(t.TempDir(), "no-existe", "telemetria.jsonl")
	log := Open(path)
	got, err := log.Lines()
	if err != nil || len(got) != 0 {
		t.Fatalf("Lines de un fichero que no existe = %v, %v; quiere ninguna línea y sin error", got, err)
	}
	if _, err := os.Stat(filepath.Dir(path)); !errors.Is(err, fs.ErrNotExist) {
		t.Errorf("Open o Lines han creado algo en el disco: %v", err)
	}
}

func TestLinesReadError(t *testing.T) {
	if _, err := Open(t.TempDir()).Lines(); err == nil {
		t.Error("Lines de una carpeta no da error")
	}
}

func TestAppendTwice(t *testing.T) {
	path := filepath.Join(t.TempDir(), "telemetria.jsonl")
	log := Open(path)
	first := Line{Issue: 7, Turn: 1, Session: SessionTurn, TurnKind: KindNormal, Result: ResultFailed, Reason: "push <rechazado> & más"}
	second := Line{Issue: 7, Turn: 2, Session: "decidir-fase", Where: "sandbox", InsideSession: new(false)}
	for _, l := range []Line{first, second} {
		if err := log.Append(l); err != nil {
			t.Fatal(err)
		}
	}
	data, err := os.ReadFile(filepath.Clean(path))
	if err != nil {
		t.Fatal(err)
	}
	if n := bytes.Count(data, []byte("\n")); n != 2 || !bytes.HasSuffix(data, []byte("\n")) {
		t.Fatalf("el fichero tiene %d saltos de línea, quiere 2 líneas completas:\n%s", n, data)
	}
	if !bytes.Contains(data, []byte(`"motivo":"push <rechazado> & más"`)) {
		t.Errorf("el motivo no sale tal cual:\n%s", data)
	}
	got, err := log.Lines()
	if err != nil {
		t.Fatal(err)
	}
	if diff := cmp.Diff([]Line{first, second}, got); diff != "" {
		t.Errorf("Lines tras dos Append (-quiere +da):\n%s", diff)
	}
	info, err := os.Stat(path)
	if err != nil {
		t.Fatal(err)
	}
	if perm := info.Mode().Perm(); perm != 0o600 {
		t.Errorf("permisos %o, quiere 600", perm)
	}
}

// TestOmittedFields comprueba qué campos se omiten y cuáles van a null en una línea de vuelta, y
// que razonamiento sin dato va a null.
func TestOmittedFields(t *testing.T) {
	path := filepath.Join(t.TempDir(), "telemetria.jsonl")
	log := Open(path)
	if err := log.Append(Line{Issue: 3, Turn: 1, Session: SessionTurn, Result: ResultStarted}); err != nil {
		t.Fatal(err)
	}
	if err := log.Append(Line{Issue: 3, Turn: 1, Session: "decidir-fase", Tokens: &Tokens{Input: 1}}); err != nil {
		t.Fatal(err)
	}
	got := normalize(t, jsonLines(t, path)[0])
	for _, key := range []string{"tipo", "donde", "motivo", "dentro_de_sesion"} {
		if _, ok := got[key]; ok {
			t.Errorf("%q sale vacío; tiene que omitirse", key)
		}
	}
	for _, key := range []string{"session_id", "rc", "error", "duracion_claude_ms", "duracion_api_ms", "turnos", "tokens", "modelos", "coste_usd", "subagentes", "permisos_denegados"} {
		if v, ok := got[key]; !ok || v != nil {
			t.Errorf("%q = %v; quiere null", key, v)
		}
	}
	tokens, ok := normalize(t, jsonLines(t, path)[1])["tokens"].(map[string]any)
	if v, found := tokens["razonamiento"]; !ok || !found || v != nil {
		t.Errorf("razonamiento sin dato = %v (está: %v); quiere null", v, found)
	}
}

// TestAppendDateInSeconds comprueba que la línea iniciada sale con fecha en segundos, como en
// bash, e inicio_ms con los milisegundos de la misma lectura del reloj.
func TestAppendDateInSeconds(t *testing.T) {
	path := filepath.Join(t.TempDir(), "telemetria.jsonl")
	now := time.Date(2026, 12, 4, 10, 30, 15, 987654321, time.FixedZone("CET", 3600))
	if err := Open(path).Append(Started(5, 2, KindNormal, now)); err != nil {
		t.Fatal(err)
	}
	want := `{"fecha":"2026-12-04T10:30:15+01:00","inicio_ms":1796376615987,`
	if got := jsonLines(t, path)[0]; !bytes.HasPrefix(got, []byte(want)) {
		t.Errorf("la línea empieza por\n%s\nquiere\n%s", got, want)
	}
}

// jsonLines devuelve las líneas de path, sin el salto de línea del final.
func jsonLines(t *testing.T, path string) [][]byte {
	t.Helper()
	data, err := os.ReadFile(filepath.Clean(path))
	if err != nil {
		t.Fatal(err)
	}
	return bytes.Split(bytes.TrimSuffix(data, []byte("\n")), []byte("\n"))
}

// normalize decodifica una línea a un mapa, para compararla sin mirar el orden de los campos ni
// cómo se escapan.
func normalize(t *testing.T, raw []byte) map[string]any {
	t.Helper()
	var m map[string]any
	if err := json.Unmarshal(raw, &m); err != nil {
		t.Fatalf("%s: %v", raw, err)
	}
	return m
}
