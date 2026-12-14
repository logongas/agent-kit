package comment

import (
	"flag"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"text/template"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/agent"
)

var update = flag.Bool("update", false, "reescribe los goldens de testdata con lo que sale")

const (
	issueSHA  = "a1b2c3d4e5f60718293a4b5c6d7e8f9001122334"
	squashSHA = "9f8e7d6c5b4a39281706f5e4d3c2b1a099887766"
	url       = "https://github.com/logongas/prueba-bucle-ralph/issues/7#issuecomment-123"
	branch    = "issue_7_pagina_de_inicio"
	noTelem   = "<!-- factory:telemetria -->\n_(No hay telemetría de este issue.)_\n"
)

func newTexts(t *testing.T) Texts {
	t.Helper()
	x, err := New()
	if err != nil {
		t.Fatalf("New: %v", err)
	}
	return x
}

func TestTemplatesParse(t *testing.T) {
	newTexts(t)
}

func TestGolden(t *testing.T) {
	x := newTexts(t)
	cases := goldenCases()
	files, err := filepath.Glob(filepath.Join("testdata", "*.golden"))
	if err != nil {
		t.Fatal(err)
	}
	for _, f := range files {
		if _, ok := cases[strings.TrimSuffix(filepath.Base(f), ".golden")]; !ok {
			t.Errorf("%s no tiene caso: sobra", f)
		}
	}
	for name, compose := range cases {
		got := compose(x)
		path := filepath.Join("testdata", name+".golden")
		if *update {
			if err := os.WriteFile(path, []byte(got), 0o600); err != nil {
				t.Fatal(err)
			}
			continue
		}
		want, err := os.ReadFile(filepath.Clean(path))
		if err != nil {
			t.Fatalf("%s: %v (¿falta -update?)", name, err)
		}
		if got != string(want) {
			t.Errorf("%s: sale\n%s\n---- y el golden es\n%s", name, got, want)
		}
	}
}

func marker(kind RoundKind) Marker {
	m := Marker{Kind: kind, Issue: 7, SHA: issueSHA}
	if kind == RoundConflicts {
		m.DevSHA = devSHA
	}
	return m
}

var twoCommits = []Commit{
	{SHA: "0a1b2c3d4e5f60718293a4b5c6d7e8f900112233", Subject: "[Implementando] TAREA-03: proyecto Angular"},
	{SHA: "1b2c3d4e5f60718293a4b5c6d7e8f90011223344", Subject: "[Implementando] restos sin commit"},
}

func report(compiles, tests, arose, detail string) agent.Report {
	r := agent.Report{
		Unit:      "TAREA-03 · Proyecto Angular",
		Done:      "Proyecto Angular en `cliente/` con la ruta de inicio.\nFicheros principales: `app.routes.ts` y `inicio.component.ts`.",
		Remaining: "nada",
		Compiles:  agent.Check{State: compiles},
		Tests:     agent.Check{State: tests},
		Arose:     agent.Arose{Kind: arose, Detail: detail},
	}
	if compiles != "no_probado" {
		r.Compiles.Command, r.Compiles.Result = "proyecto.sh compilar", "BUILD SUCCESS"
	}
	if tests != "no_ejecutados" {
		r.Tests.Command, r.Tests.Result = "proyecto.sh probar", "12 pasan, 0 fallan"
	}
	return r
}

func goldenCases() map[string]func(Texts) string {
	cases := map[string]func(Texts) string{
		"fase": func(x Texts) string {
			return x.PhaseChange(PhaseChangeData{Phase: "Implementando", Before: "Planeando", Reason: "TAREA-03 sin hacer; después quedan TAREA-04 y TAREA-05"})
		},
		"informe-si-dos-commits": func(x Texts) string {
			return x.TurnReport("Implementando", report("si", "pasan", "nada", ""), twoCommits)
		},
		"informe-no-probado-dudas": func(x Texts) string {
			return x.TurnReport("Planeando", report("no_probado", "no_ejecutados", "dudas", "D-02 en dudas.md"), twoCommits[:1])
		},
		"informe-cambio-plan": func(x Texts) string {
			return x.TurnReport("Depurando", report("no", "fallan", "cambio_plan", "C-01 en cambios-plan.md"), twoCommits[:1])
		},
		"informe-nada-que-hacer": func(x Texts) string {
			return x.TurnReport("Depurando", report("si", "pasan", "nada_que_hacer", ""), twoCommits[:1])
		},
		"informe-fallo-entorno": func(x Texts) string {
			return x.TurnReport("Creando tests", report("no_probado", "no_ejecutados", "fallo_entorno", "sin red para descargar las dependencias"), twoCommits[:1])
		},
		"informe-fusion-resuelto": func(x Texts) string {
			return x.MergeReport(MergeReportData{Report: report("si", "pasan", "nada", ""), Resolved: true, Files: []string{"servidor/pom.xml", "cliente/src/app/app.component.ts"}, Commits: twoCommits[:1]})
		},
		"informe-fusion-sin-resolver": func(x Texts) string {
			return x.MergeReport(MergeReportData{Report: report("no_probado", "no_ejecutados", "nada", ""), Files: []string{"servidor/pom.xml"}, Reason: "las dos ramas cambian la versión de Spring Boot", Commits: twoCommits[:1]})
		},
		"verificacion-bien": func(x Texts) string {
			return x.Verification(VerificationData{Branch: branch, SHA: issueSHA, OK: true, Output: "todo bien"})
		},
		"verificacion-falla": func(x Texts) string {
			return x.Verification(VerificationData{Branch: branch, SHA: issueSHA, Output: numberedLines(45)})
		},
		"verificacion-squash-bien": func(x Texts) string {
			return x.Verification(VerificationData{Branch: "develop", Squash: true, OK: true})
		},
		"verificacion-squash-falla": func(x Texts) string {
			return x.Verification(VerificationData{Branch: "develop", Squash: true, Output: "[ERROR] Tests run: 12, Failures: 1\n```\nBUILD FAILURE\n"})
		},
		"dudas":       doubtsGolden,
		"tope":        topeGolden,
		"cerrar":      closeGolden,
		"no-recogida": func(x Texts) string { return x.NotCollected("logongas", "la última ronda ya se aplicó") },
		"falta-respuesta-fallos": func(x Texts) string {
			return x.MissingAnswer(MissingData{Person: "logongas", RoundURL: url, Kind: RoundFailures})
		},
		"falta-respuesta-conflictos": func(x Texts) string {
			return x.MissingAnswer(MissingData{Person: "logongas", RoundURL: url, Kind: RoundConflicts, Both: true})
		},
		"reintentar": func(x Texts) string { return x.Retry(RetryData{RoundURL: url}) },
		"respuesta": func(x Texts) string {
			return x.AnswerApplied("### Dudas resueltas\n- D-01 · ¿Cliente aparte? → Sí, en `cliente/`\n- **Desde**: "+url, twoCommits)
		},
		"conflicto-recogido": func(x Texts) string {
			return x.ConflictCollected(ConflictCollectedData{Round: marker(RoundConflicts), Branch: branch, SHA: "c3d4e5f60718293a4b5c6d7e8f90011223344556", DevBranch: "develop"})
		},
		"conflicto-falta": func(x Texts) string {
			return x.ConflictMissing(ConflictMissingData{
				Person: "logongas", RoundURL: url, Round: marker(RoundConflicts), Branch: branch, SHA: "c3d4e5f60718293a4b5c6d7e8f90011223344556", DevBranch: "develop",
				Rewritten: true, MissingDev: true, Conflicts: []ConflictFile{{Path: "servidor/pom.xml", Lines: []int{12, 40}}},
			})
		},
		"cerrado-borrada": func(x Texts) string {
			return x.Closed(ClosedData{Issue: 7, Branch: branch, DevBranch: "develop", SHA: squashSHA, Title: "Página de inicio", Telemetry: noTelem})
		},
		"cerrado-conservada": func(x Texts) string {
			return x.Closed(ClosedData{Issue: 7, Branch: branch, DevBranch: "develop", SHA: squashSHA, Title: "Página de inicio", BranchKept: true, BranchSHA: issueSHA, Telemetry: noTelem})
		},
		"cerrado-sin-fusionar-sin-rama": func(x Texts) string {
			return x.ClosedUnmerged(ClosedData{Issue: 7, RoundURL: url, Telemetry: noTelem})
		},
		"cerrado-sin-fusionar": func(x Texts) string {
			return x.ClosedUnmerged(ClosedData{Issue: 7, Branch: branch, BranchSHA: issueSHA, RoundURL: url, Telemetry: noTelem})
		},
	}
	for name, compose := range roundGoldenCases() {
		cases[name] = compose
	}
	return cases
}

func roundGoldenCases() map[string]func(Texts) string {
	conflict := func(atClose bool, files ...string) func(Texts) string {
		return func(x Texts) string {
			return x.ConflictRound(ConflictData{Marker: marker(RoundConflicts), Person: "logongas", DevBranch: "develop", Branch: branch, Folder: "agents_plans/7-pagina-de-inicio", AtClose: atClose, Files: files})
		}
	}
	return map[string]func(Texts) string{
		"conflictos-traer":      conflict(false),
		"conflictos-cerrar":     conflict(true, "servidor/pom.xml", "cliente/package.json"),
		"conflictos-descartado": conflict(false, "servidor/pom.xml"),
		"fallos":                failuresGolden(""),
		"fallos-respuesta":      failuresGolden(url),
		"fallos-fusion": func(x Texts) string {
			return x.FailuresRound(FailuresData{
				Marker: marker(RoundFailures), Person: "logongas", Branch: branch, Max: 3,
				Mismatch: &Mismatch{DevBranch: "develop", SHA: squashSHA, Title: "Página de inicio", Files: []string{"cliente/src/app/app.routes.ts", "README.md"}},
			})
		},
		"fallos-fusion-squash": func(x Texts) string {
			return x.FailuresRound(FailuresData{
				Marker: marker(RoundFailures), Person: "logongas", Branch: branch, Max: 3,
				Mismatch: &Mismatch{DevBranch: "develop", SHA: squashSHA, Title: "Página de inicio"},
			})
		},
	}
}

func doubtsGolden(x Texts) string {
	return x.DoubtsRound(DoubtsData{Marker: marker(RoundDoubts), Person: "logongas", Doubts: []agent.Doubt{
		{
			ID: "D-01", Question: "¿El cliente se sirve desde el propio Spring Boot o aparte?",
			Context:     "El issue no lo dice y cambia cómo se despliega.",
			Options:     []agent.Option{{Text: "Aparte, con su propio servidor"}, {Text: "Desde Spring Boot", Recommended: true}},
			Recommended: "Desde Spring Boot: un solo despliegue.", Discarded: "Un proxy delante: no hace falta todavía.", Open: "Si más adelante hay CDN.",
		},
		{
			ID: "D-02", Question: "¿Qué texto lleva el botón?",
			Options: []agent.Option{{Text: "«Guardar»", Recommended: true}, {Text: "«Aceptar»"}},
		},
	}})
}

func topeGolden(x Texts) string {
	return x.TopeRound(TopeData{Marker: marker(RoundDoubts), Person: "logongas", Branch: branch, Turns: 30, Phase: "Depurando", Reason: "SaludApiTest.devuelveOk sigue fallando"})
}

func closeGolden(x Texts) string {
	return x.CloseRound(CloseData{
		Marker: marker(RoundClose), Person: "logongas", Repo: "logongas/prueba-bucle-ralph", DevBranch: "develop", Branch: branch, Title: "Página de inicio",
		Commits:  twoCommits,
		DiffStat: " cliente/src/app/app.routes.ts | 12 ++++++++++--\n README.md                     |  2 +-\n 2 files changed, 11 insertions(+), 3 deletions(-)",
	})
}

func failuresGolden(answerURL string) func(Texts) string {
	day := time.Date(2026, 12, 3, 22, 51, 5, 0, time.UTC)
	return func(x Texts) string {
		return x.FailuresRound(FailuresData{
			Marker: marker(RoundFailures), Person: "logongas", Branch: branch, Max: 3, AnswerURL: answerURL,
			Rows: []FailureRow{
				{Turn: 4, Date: day, Session: "do-factory-fase-depurando", Reason: "timeout (7200 s)"},
				{Turn: 5, Date: day.Add(2 * time.Hour), Reason: "vuelta cortada"},
				{Turn: 6, Date: day.Add(3 * time.Hour), Session: "decidir-fase", Reason: "GitHub 422: Validation Failed | body is too long"},
			},
			Last: LastOutput{Turn: 6, Session: "decidir-fase", Text: numberedLines(25)},
		})
	}
}

// Un motivo que acaba en punto no deja dos en la ronda del tope, que cierra la frase con el suyo.
func TestTopeReasonSinglePeriod(t *testing.T) {
	x := newTexts(t)
	want := topeGolden(x)
	got := x.TopeRound(TopeData{Marker: marker(RoundDoubts), Person: "logongas", Branch: branch, Turns: 30, Phase: "Depurando", Reason: "SaludApiTest.devuelveOk sigue fallando. "})
	if got != want {
		t.Errorf("con el motivo acabado en punto sale\n%s\n---- y quiere\n%s", got, want)
	}
}

func TestAnswerAppliedSameTitle(t *testing.T) {
	x := newTexts(t)
	text := "### Dudas resueltas\n- D-01 · ¿Cliente aparte? → Sí"
	with, without := x.AnswerApplied(text, twoCommits), x.AnswerApplied(text, nil)
	if title(with) != title(without) || title(with) != "### Dudas resueltas" {
		t.Errorf("AnswerApplied da los títulos %q con commits y %q sin ellos", title(with), title(without))
	}
	if strings.Contains(without, "Commits") {
		t.Errorf("AnswerApplied sin commits lleva la línea de commits:\n%s", without)
	}
}

// Sin rama que nombrar (ninguna o varias), issue_<N>_*; y la que hay, sin marcas.
func TestBranchName(t *testing.T) {
	x := newTexts(t)
	got := x.FailuresRound(FailuresData{Marker: marker(RoundFailures), Person: "logongas", Max: 3})
	if !strings.Contains(got, "`issue_7_*`") {
		t.Errorf("sin rama, la ronda fallos no nombra issue_7_*:\n%s", got)
	}
	if got := branchName("issue_7_<!--x", 7); got != "issue_7_x" {
		t.Errorf("branchName = %q", got)
	}
}

func TestRoundsHowToAnswer(t *testing.T) {
	x := newTexts(t)
	rounds := map[string]string{
		"dudas":      doubtsGolden(x),
		"tope":       topeGolden(x),
		"cerrar":     closeGolden(x),
		"conflictos": roundGoldenCases()["conflictos-traer"](x),
		"fallos":     failuresGolden("")(x),
	}
	for name, body := range rounds {
		// Tras las marcas y el título, el párrafo de la mención y, justo detrás, «Cómo responder».
		paragraphs := strings.Split(strings.Join(unmarked(body)[1:], "\n"), "\n\n")
		if !strings.HasPrefix(paragraphs[0], "@logongas, ") || !strings.HasPrefix(paragraphs[1], "**Cómo responder** (desde GitHub):\n1. Marca **una casilla") {
			t.Errorf("%s: «Cómo responder» no va justo detrás de la mención:\n%s", name, body)
		}
		if strings.Contains(body, "Para responder desde GitHub") {
			t.Errorf("%s: la mención sigue diciendo cómo responder:\n%s", name, body)
		}
	}
}

func TestRenderErrorKeepsComment(t *testing.T) {
	x := &texts{t: template.Must(template.New("roto.md.tmpl").Parse("### Título\n{{.NoExiste}}"))}
	got := x.render("roto", struct{}{})
	if !strings.HasPrefix(got, "### Título\n") || !strings.Contains(got, "No se ha podido componer") {
		t.Errorf("render con un error de la plantilla = %q", got)
	}
}
