package agent

import (
	"testing"
	"time"

	"github.com/google/go-cmp/cmp"
)

func TestInputJSONAllFields(t *testing.T) {
	date := time.Date(2026, 12, 4, 10, 30, 0, 0, time.UTC)
	issue := Issue{Repo: "logongas/prueba-bucle-ralph", Number: 12, Title: "Archivar tareas", Body: "Cuerpo", URL: "https://github.com/logongas/prueba-bucle-ralph/issues/12"}
	in := Input{
		Version:     1,
		Kind:        AnswersDoubts,
		Output:      "/home/agent/factory/salida.json",
		Issue:       issue,
		Comments:    []Comment{{Date: date, Body: "### Informe de vuelta · Planeando"}},
		State:       "Pendiente",
		Phases:      []string{"Planeando"},
		Phase:       "Planeando",
		Reason:      "TAREA-01",
		Folder:      "agents_plans/12-archivar-tareas",
		DevBranch:   "develop",
		IssueBranch: "issue-12",
		Wiki:        "agents_wiki",
		Plans:       "agents_plans",
		Person:      "logongas",
		Round: &RoundInput{
			Kind: "dudas", SHA: "a1b2c3d", URL: issue.URL + "#issuecomment-1", Body: "### Dudas: falta tu respuesta",
			Replies: []Comment{{Date: date, Author: "logongas", Body: "D-01: archivar"}},
		},
		Dev:  &DevInput{Commit: "e4f5a6b", Issues: []Issue{issue}},
		Turn: 3,
	}
	want := `{
		"version": 1, "tipo": "respuestas-dudas", "salida": "/home/agent/factory/salida.json",
		"issue": {"repositorio": "logongas/prueba-bucle-ralph", "numero": 12, "titulo": "Archivar tareas", "cuerpo": "Cuerpo", "url": "https://github.com/logongas/prueba-bucle-ralph/issues/12"},
		"comentarios": [{"fecha": "2026-12-04T10:30:00Z", "texto": "### Informe de vuelta · Planeando"}],
		"estado": "Pendiente", "fases": ["Planeando"], "fase": "Planeando", "motivo": "TAREA-01",
		"carpeta_issue": "agents_plans/12-archivar-tareas", "rama": "develop", "rama_issue": "issue-12",
		"wiki": "agents_wiki", "planes": "agents_plans", "persona": "logongas",
		"ronda": {"tipo": "dudas", "sha": "a1b2c3d", "url": "https://github.com/logongas/prueba-bucle-ralph/issues/12#issuecomment-1",
			"texto": "### Dudas: falta tu respuesta",
			"posteriores": [{"fecha": "2026-12-04T10:30:00Z", "autor": "logongas", "texto": "D-01: archivar"}]},
		"desarrollo": {"commit": "e4f5a6b", "issues": [{"repositorio": "logongas/prueba-bucle-ralph", "numero": 12, "titulo": "Archivar tareas", "cuerpo": "Cuerpo", "url": "https://github.com/logongas/prueba-bucle-ralph/issues/12"}]},
		"vuelta": 3
	}`
	assertInputJSON(t, in, want)
}

func TestInputJSONOmitsWhatDoesNotApply(t *testing.T) {
	in := Input{
		Version:     1,
		Kind:        Phase,
		Output:      "/home/agent/factory/salida.json",
		Comments:    []Comment{},
		Folder:      "agents_plans/12-archivar-tareas",
		DevBranch:   "develop",
		IssueBranch: "issue-12",
		Wiki:        "agents_wiki",
		Plans:       "agents_plans",
		Turn:        1,
	}
	want := `{
		"version": 1, "tipo": "fase", "salida": "/home/agent/factory/salida.json",
		"issue": {"repositorio": "", "numero": 0, "titulo": "", "cuerpo": "", "url": ""},
		"comentarios": [],
		"carpeta_issue": "agents_plans/12-archivar-tareas", "rama": "develop", "rama_issue": "issue-12",
		"wiki": "agents_wiki", "planes": "agents_plans", "vuelta": 1
	}`
	assertInputJSON(t, in, want)
}

func assertInputJSON(t *testing.T, in Input, want string) {
	t.Helper()
	got, err := in.JSON()
	if err != nil {
		t.Fatal(err)
	}
	if diff := cmp.Diff(normalize(t, []byte(want)), normalize(t, got)); diff != "" {
		t.Errorf("entrada.json (-quiero +tengo):\n%s", diff)
	}
}
