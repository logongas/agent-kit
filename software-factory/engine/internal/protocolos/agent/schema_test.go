package agent

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/google/go-cmp/cmp"
)

var (
	brainPhases = []string{"Planeando", "Implementando", "Creando tests", "Depurando"}
	answerKinds = []Kind{AnswersDoubts, AnswersClose}
)

// decode llama a Decode con el struct de cada tipo.
func decode(kind Kind, raw []byte) (any, error) {
	switch kind {
	case DecidePhase:
		return Decode[PhaseDecision](kind, brainPhases, raw)
	case Phase:
		return Decode[Report](kind, brainPhases, raw)
	case Merge:
		return Decode[MergeResult](kind, brainPhases, raw)
	default:
		return Decode[Answer](kind, brainPhases, raw)
	}
}

func validExample(t *testing.T, kind Kind) []byte {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join("testdata", string(kind)+".valid.json"))
	if err != nil {
		t.Fatal(err)
	}
	return raw
}

// variant devuelve el ejemplo válido de kind con los cambios de change.
func variant(t *testing.T, kind Kind, change func(obj map[string]any)) []byte {
	t.Helper()
	var obj map[string]any
	if err := json.Unmarshal(validExample(t, kind), &obj); err != nil {
		t.Fatal(err)
	}
	change(obj)
	raw, err := json.Marshal(obj)
	if err != nil {
		t.Fatal(err)
	}
	return raw
}

func normalize(t *testing.T, raw []byte) any {
	t.Helper()
	var v any
	if err := json.Unmarshal(raw, &v); err != nil {
		t.Fatal(err)
	}
	return v
}

func TestValidExamplesRoundTrip(t *testing.T) {
	for _, kind := range Kinds() {
		t.Run(string(kind), func(t *testing.T) {
			raw := validExample(t, kind)
			v, err := decode(kind, raw)
			if err != nil {
				t.Fatal(err)
			}
			again, err := json.Marshal(v)
			if err != nil {
				t.Fatal(err)
			}
			if diff := cmp.Diff(normalize(t, raw), normalize(t, again)); diff != "" {
				t.Errorf("la ida y vuelta cambia el JSON (-ejemplo +recodificado):\n%s", diff)
			}
		})
	}
}

func TestMergeReportWithoutVersion(t *testing.T) {
	res, err := Decode[MergeResult](Merge, nil, validExample(t, Merge))
	if err != nil {
		t.Fatal(err)
	}
	if res.Report.Version != 0 {
		t.Errorf("informe.version = %d, quiero 0", res.Report.Version)
	}
	again, err := json.Marshal(res)
	if err != nil {
		t.Fatal(err)
	}
	var obj struct{ Informe map[string]any }
	if err := json.Unmarshal(again, &obj); err != nil {
		t.Fatal(err)
	}
	if _, ok := obj.Informe["version"]; ok {
		t.Errorf("el informe recodificado lleva version: %s", again)
	}
}

type invalidCase struct {
	name  string
	kind  Kind
	raw   []byte
	field string // lo que tiene que nombrar el error
}

// at devuelve el objeto de o al que lleva path: claves de objeto (string) o posiciones de array (int).
func at(o map[string]any, path ...any) map[string]any {
	var v any = o
	for _, step := range path {
		switch step := step.(type) {
		case string:
			v = v.(map[string]any)[step]
		case int:
			v = v.([]any)[step]
		}
	}
	return v.(map[string]any)
}

func invalidCases(t *testing.T) []invalidCase {
	t.Helper()
	var cases []invalidCase
	// extra añade un campo de más al objeto de path.
	extra := func(kind Kind, path ...any) invalidCase {
		raw := variant(t, kind, func(o map[string]any) { at(o, path...)["sobra"] = 1 })
		return invalidCase{fmt.Sprintf("campo de más en %v", path), kind, raw, jsonPointer(path...) + ": additional properties 'sobra'"}
	}
	// set cambia un campo del objeto de path.
	set := func(name string, kind Kind, field string, value any, path ...any) invalidCase {
		raw := variant(t, kind, func(o map[string]any) { at(o, path...)[field] = value })
		return invalidCase{name, kind, raw, jsonPointer(append(path, field)...)}
	}
	for _, kind := range Kinds() {
		cases = append(cases,
			extra(kind),
			set("version 2", kind, "version", 2),
			invalidCase{"falta version", kind, variant(t, kind, func(o map[string]any) { delete(o, "version") }), "'version'"},
		)
	}
	// El informe de fase y el de fusionar están escritos dos veces: se prueban los dos.
	for kind, path := range map[Kind][]any{Phase: nil, Merge: {"informe"}} {
		in := func(more ...any) []any { return append(append([]any{}, path...), more...) }
		cases = append(cases,
			extra(kind, in("compila")...),
			extra(kind, in("tests")...),
			extra(kind, in("ha_surgido")...),
			set("compila.estado desconocido", kind, "estado", "pasan", in("compila")...),
			set("tests.estado desconocido", kind, "estado", "si", in("tests")...),
			set("ha_surgido.tipo desconocido", kind, "tipo", "duda", in("ha_surgido")...),
		)
	}
	cases = append(cases,
		invalidCase{"version en el informe", Merge, variant(t, Merge, func(o map[string]any) { at(o, "informe")["version"] = 1 }), "'/informe': additional properties 'version'"},
		set("resultado fuera del enum", Merge, "resultado", "resuelta"),
		extra(DecidePhase, "dudas", 0),
		extra(DecidePhase, "dudas", 0, "opciones", 0),
		set("fase que no es del Brain", DecidePhase, "fase", "Revisando"),
		set("Humano sin dudas", DecidePhase, "dudas", []any{}),
		set("motivo vacío", DecidePhase, "motivo", ""),
		set("motivo con salto de línea", DecidePhase, "motivo", "TAREA-03\ny TAREA-04"),
		set("motivo con retorno de carro", DecidePhase, "motivo", "TAREA-03\r"),
		invalidCase{"falta queda", Phase, variant(t, Phase, func(o map[string]any) { delete(o, "queda") }), "'queda'"},
	)
	for _, kind := range answerKinds {
		answer := func(name, result, comment string) invalidCase {
			raw := variant(t, kind, func(o map[string]any) {
				o["resultado"] = result
				o["comentario"] = comment
			})
			return invalidCase{name, kind, raw, "'/comentario'"}
		}
		cases = append(cases,
			set("resultado fuera del enum", kind, "resultado", "Cerrado"),
			answer("Pendiente sin ###", "Pendiente", "Dudas resueltas"),
			answer("Humano sin Falta algo", "Humano", "### Dudas resueltas"),
			answer("Humano con otro título que empieza igual", "Humano", "### Falta algo en tu respuestas"),
			answer("Pendiente con Falta algo", "Pendiente", "### Falta algo en tu respuesta\nD-01"),
			answer("Pendiente con un título que empieza por Falta algo", "Pendiente", "### Falta algo en tu respuesta."),
			answer("Pendiente con Falta algo en tu conflicto", "Pendiente", "### Falta algo en tu conflicto"),
			answer("Pendiente con Respuesta no recogida", "Pendiente", "### Respuesta no recogida\n@persona"),
			answer("Pendiente con Cerrado", "Pendiente", "### Cerrado\n- **Rama**: `issue_1_titulo` borrada"),
			answer("Pendiente con Cerrado sin fusionar", "Pendiente", "### Cerrado sin fusionar"),
			answer("Cerrar con comentario", "Cerrar", "### Cerrado"),
		)
	}
	return cases
}

// jsonPointer devuelve el campo de path como lo nombra el error de validación: '/a/0/b'.
func jsonPointer(path ...any) string {
	var b strings.Builder
	for _, step := range path {
		fmt.Fprintf(&b, "/%v", step)
	}
	return "'" + b.String() + "'"
}

func TestDecodeInvalid(t *testing.T) {
	for _, c := range invalidCases(t) {
		t.Run(string(c.kind)+"/"+c.name, func(t *testing.T) {
			_, err := decode(c.kind, c.raw)
			if err == nil {
				t.Fatalf("pasa y no debería: %s", c.raw)
			}
			if !strings.Contains(err.Error(), c.field) {
				t.Errorf("el error no nombra %s: %v", c.field, err)
			}
		})
	}
}

func TestDecodeValidVariants(t *testing.T) {
	type validCase struct {
		name string
		kind Kind
		raw  []byte
	}
	cases := []validCase{
		{"motivo vacío en fusionar", Merge, variant(t, Merge, func(o map[string]any) { o["motivo"] = "" })},
		{"motivo de varias líneas en fusionar", Merge, variant(t, Merge, func(o map[string]any) { o["motivo"] = "uno\ndos" })},
		{"fase del Brain sin dudas", DecidePhase, variant(t, DecidePhase, func(o map[string]any) {
			o["fase"] = "Creando tests"
			o["dudas"] = []any{}
		})},
	}
	for _, kind := range answerKinds {
		answer := func(result, comment string) []byte {
			return variant(t, kind, func(o map[string]any) {
				o["resultado"] = result
				o["comentario"] = comment
			})
		}
		cases = append(cases,
			validCase{"Humano con Falta algo", kind, answer("Humano", "### Falta algo en tu respuesta\n@persona, falta D-02.")},
			validCase{"Humano con solo el título", kind, answer("Humano", "### Falta algo en tu respuesta")},
			validCase{"Pendiente con Dudas resueltas", kind, answer("Pendiente", "### Dudas resueltas\n- D-01 · ... → ...")},
			validCase{"Cerrar vacío", kind, answer("Cerrar", "")},
		)
	}
	for _, c := range cases {
		t.Run(string(c.kind)+"/"+c.name, func(t *testing.T) {
			if _, err := decode(c.kind, c.raw); err != nil {
				t.Error(err)
			}
		})
	}
}

func TestSchemaDecidePhaseEnum(t *testing.T) {
	raw, err := Schema(DecidePhase, brainPhases)
	if err != nil {
		t.Fatal(err)
	}
	var doc struct {
		Properties struct {
			Fase struct{ Enum []string }
		}
	}
	if err := json.Unmarshal(raw, &doc); err != nil {
		t.Fatal(err)
	}
	want := []string{"Planeando", "Implementando", "Creando tests", "Depurando", "Humano", "Terminado", "Error"}
	if diff := cmp.Diff(want, doc.Properties.Fase.Enum); diff != "" {
		t.Errorf("enum de fase (-quiero +tengo):\n%s", diff)
	}
	if _, err := compile(DecidePhase, brainPhases); err != nil {
		t.Errorf("el esquema de decidir-fase no compila: %v", err)
	}
}

// Lo que se pasa a claude --json-schema no puede llevar "$schema" (claude lo rechaza) ni
// allOf/anyOf/oneOf en la raíz (la API lo rechaza: «input_schema does not support oneOf, allOf, or
// anyOf at the top level»).
func TestSchemaClaudeCodeRestrictions(t *testing.T) {
	for _, kind := range Kinds() {
		t.Run(string(kind), func(t *testing.T) {
			raw, err := Schema(kind, brainPhases)
			if err != nil {
				t.Fatal(err)
			}
			var root map[string]json.RawMessage
			if err := json.Unmarshal(raw, &root); err != nil {
				t.Fatal(err)
			}
			for _, key := range []string{"$schema", "allOf", "anyOf", "oneOf"} {
				if _, ok := root[key]; ok {
					t.Errorf("el esquema lleva %q en la raíz", key)
				}
			}
		})
	}
}

func TestSchemaUnknownKind(t *testing.T) {
	if _, err := Schema(Kind("revisar"), nil); err == nil {
		t.Error("Schema de un tipo que no existe no da error")
	}
}
