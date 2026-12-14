package telemetry

import (
	"flag"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/google/go-cmp/cmp"
)

var update = flag.Bool("update", false, "regenera los goldens propios de testdata/closed (los bash-*.golden no)")

// bashCases son issues reales de prueba-bucle-ralph: su .factory/issue-N/telemetria.jsonl copiado
// en testdata/closed/bash-N.jsonl y la salida de «factory/telemetria.sh N <carpeta>» en
// bash-N.golden. Los goldens de bash no se regeneran.
var bashCases = []struct {
	issue  int
	folder string
}{
	{15, "agents_plans/15-placeholder-en-el-campo-de-tarea-nueva"},                  // 30 líneas, tres redes de seguridad
	{18, "agents_plans/18-anadir-archunit"},                                         // un timeout y una red mal
	{21, ""},                                                                        // una sola sesión, sin carpeta
	{22, "agents_plans/22-refactorizar-la-parte-de-angular"},                        // 40 líneas
	{23, "agents_plans/23-anade-un-titulo-a-la-pagina-principal-y-que-sea-en-rojo"}, // red mal dentro de la sesión
}

func TestClosedBlockMatchesBash(t *testing.T) {
	for _, c := range bashCases {
		t.Run(fmt.Sprint(c.issue), func(t *testing.T) {
			lines := closedLines(t, fmt.Sprintf("bash-%d.jsonl", c.issue))
			compareFile(t, fmt.Sprintf("bash-%d.golden", c.issue), ClosedBlock(lines, c.folder))
		})
	}
}

func TestClosedBlockIgnoresTurnLines(t *testing.T) {
	for _, c := range bashCases {
		t.Run(fmt.Sprint(c.issue), func(t *testing.T) {
			lines := withTurnLines(closedLines(t, fmt.Sprintf("bash-%d.jsonl", c.issue)))
			compareFile(t, fmt.Sprintf("bash-%d.golden", c.issue), ClosedBlock(lines, c.folder))
		})
	}
}

// withTurnLines mete las líneas de vuelta alrededor de las sesiones de cada vuelta, con el tipo y
// el resultado según el número de vuelta (el issue 22 los cubre todos), y deja la última vuelta con
// su iniciada sin final, como la vuelta en curso.
func withTurnLines(lines []Line) []Line {
	finals := []Line{
		{TurnKind: KindNormal, Result: ResultOK},
		{TurnKind: KindAnswer, Result: ResultOK},
		{TurnKind: KindNormal, Result: ResultFailed, Reason: "la red de seguridad ha fallado"},
		{TurnKind: KindNormal, Result: ResultQuota},
		{TurnKind: KindAnswer, Result: ResultCut},
	}
	var out []Line
	for i, l := range lines {
		if i == 0 || lines[i-1].Turn != l.Turn {
			final := finals[l.Turn%len(finals)]
			out = append(out, Started(l.Issue, l.Turn, final.TurnKind, l.Date))
		}
		out = append(out, l)
		if i+1 < len(lines) && lines[i+1].Turn != l.Turn {
			final := finals[l.Turn%len(finals)]
			final.Date, final.StartMs, final.Issue, final.Turn, final.Session = l.Date, l.StartMs, l.Issue, l.Turn, SessionTurn
			out = append(out, final)
		}
	}
	return out
}

// TestClosedBlockResults cubre cada resultado y su sufijo (sin esquema, timeout, sin JSON, un
// subtype, rc distinto de 0 con success, error con success, red mal y dentro de la sesión), filas
// fuera de orden por inicio_ms, una sesión sin modelos con tokens, dos modelos con el mismo coste y
// un coste que jq escribe como 1.2e-05. El golden coincide con lo que da el programa jq de
// telemetria.sh sobre el mismo jsonl: si se regenera con -update, hay que volver a compararlo.
func TestClosedBlockResults(t *testing.T) {
	lines := closedLines(t, "resultados.jsonl")
	checkGolden(t, "resultados.golden", ClosedBlock(lines, "agents_plans/7-resultados"))
}

func TestClosedBlockEmpty(t *testing.T) {
	got := ClosedBlock(nil, "agents_plans/7-x")
	checkGolden(t, "vacio.golden", got)
	onlyTurns := []Line{Started(7, 1, KindNormal, time.Now()), Started(7, 2, KindAnswer, time.Now())}
	if again := ClosedBlock(onlyTurns, "agents_plans/7-x"); again != got {
		t.Errorf("con solo líneas de vuelta:\n%s\nquiero lo mismo que sin líneas:\n%s", again, got)
	}
}

// TestClosedBlockUnencodable: un coste que no cabe en JSON deja el aviso de la versión en bash.
func TestClosedBlockUnencodable(t *testing.T) {
	cost := math.Inf(1)
	got := ClosedBlock([]Line{{Session: "decidir-fase", Result: "success", CostUSD: &cost}}, "")
	if want := "<!-- factory:telemetria -->\n_(No se ha podido generar la telemetría.)_\n"; got != want {
		t.Errorf("ClosedBlock = %q, quiero %q", got, want)
	}
}

func TestClosedBlockLarge(t *testing.T) {
	const folder = "agents_plans/99-grande"
	got := ClosedBlock(largeLines(), folder)
	checkGolden(t, "grande.golden", got)
	if len(got) > closedLimit {
		t.Errorf("el bloque ocupa %d bytes, más de %d", len(got), closedLimit)
	}
	for _, want := range []string{
		`"sesiones":null,"sesiones_en":"` + folder + `/telemetria.jsonl"}`,
		"| **Total** | | | **500 sesiones** |",
	} {
		if !strings.Contains(got, want) {
			t.Errorf("falta %q", want)
		}
	}
	cut := regexp.MustCompile(`(?m)^\| … \| \| \| \d+ sesiones anteriores \(en ` + "`" + folder +
		"/telemetria.jsonl`" + `\) \| \| \| \| \| \| \| \| \|$`)
	if !cut.MatchString(got) {
		t.Error("falta la fila «… N sesiones anteriores»")
	}

	noFolder := ClosedBlock(largeLines(), "")
	for _, want := range []string{`"sesiones":null,"sesiones_en":null}`, "anteriores (en el jsonl del issue) |"} {
		if !strings.Contains(noFolder, want) {
			t.Errorf("sin carpeta falta %q", want)
		}
	}
}

// largeLines son 500 sesiones, que no caben en el bloque ni con el JSON sin sesiones.
func largeLines() []Line {
	start := time.Date(2026, 12, 1, 9, 0, 0, 0, time.FixedZone("", 3600))
	phases := []string{"Planeando", "Implementando", "Creando tests", "Depurando"}
	rc, failed := 0, false
	lines := make([]Line, 500)
	for i := range lines {
		date := start.Add(time.Duration(i) * time.Minute)
		turns := 5 + i%11
		cost := 0.1 + float64(i)/1000
		lines[i] = Line{
			Date: date, StartMs: date.UnixMilli(), Issue: 99, Turn: i/2 + 1, Phase: phases[i/2%len(phases)],
			Session: "do-factory-fase-" + strings.ToLower(phases[i/2%len(phases)]), Where: "sandbox",
			RC: &rc, Result: "success", Error: &failed, DurationMs: int64(60000 + 37*i), Turns: &turns,
			Models: map[string]ModelCost{"claude-opus-5-5": {
				Tokens:  Tokens{Input: int64(i), Output: int64(1000 + i), CacheRead: 100000, CacheWrite: 5000},
				CostUSD: &cost,
			}},
			CostUSD: &cost,
		}
	}
	return lines
}

func closedLines(t *testing.T, name string) []Line {
	t.Helper()
	lines, err := Open(filepath.Join("testdata", "closed", name)).Lines()
	if err != nil {
		t.Fatal(err)
	}
	return lines
}

// checkGolden compara got con un golden propio, o lo reescribe con -update.
func checkGolden(t *testing.T, name, got string) {
	t.Helper()
	if *update {
		if err := os.WriteFile(filepath.Join("testdata", "closed", name), []byte(got), 0o600); err != nil {
			t.Fatal(err)
		}
		return
	}
	compareFile(t, name, got)
}

func compareFile(t *testing.T, name, got string) {
	t.Helper()
	want, err := os.ReadFile(filepath.Clean(filepath.Join("testdata", "closed", name)))
	if err != nil {
		t.Fatal(err)
	}
	if diff := cmp.Diff(string(want), got); diff != "" {
		t.Errorf("%s no cuadra (-golden +ClosedBlock):\n%s", name, diff)
	}
}
