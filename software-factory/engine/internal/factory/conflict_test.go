package factory

import (
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/logongas/agent-kit/software-factory/engine/internal/fakes"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/issues"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/workspace"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/comment"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/telemetry"
)

// conflictBlock es un bloque de conflicto completo, el que deja git en un fichero sin resolver.
const conflictBlock = "<<<<<<< HEAD\ndel issue\n=======\nde desarrollo\n>>>>>>> develop\n"

// conflictEnv prepara la respuesta a la ronda conflictos del issue 1, en Respondido: issue-1 con un
// commit que cambia README.md, la rama de desarrollo después con otro que lo cambia distinto y con
// devFiles, y la ronda de la fábrica con los dos SHA y las casillas boxes marcadas. Devuelve los
// commits de issue-1 y de la rama de desarrollo.
func conflictEnv(t *testing.T, devFiles map[string]string, boxes ...string) (e *startEnv, f *factory, n int, issue, dev string) {
	t.Helper()
	e = newStartEnv(t)
	n = e.issueIn(colAnswered)
	issue = e.pushOn(t, e.cfg.DevBranch, workspace.IssueBranch(n), "plan", map[string]string{testFolder + "/plan.md": "plan\n", "README.md": "del issue\n"})
	devFiles["README.md"] = "de desarrollo\n"
	dev = e.pushOn(t, e.cfg.DevBranch, e.cfg.DevBranch, "en desarrollo", devFiles)
	x, err := comment.New()
	if err != nil {
		t.Fatal(err)
	}
	e.gh.AddComment(n, "fabrica", x.ConflictRound(comment.ConflictData{
		Marker: comment.Marker{Kind: comment.RoundConflicts, Issue: n, SHA: issue, DevSHA: dev},
		Person: "persona", DevBranch: e.cfg.DevBranch, Folder: testFolder,
	}))
	for _, box := range boxes {
		tick(t, e, n, box)
	}
	f = e.started(t, Options{RunOnce: true})
	// Sin agentes: la ronda conflictos se aplica sin ellos.
	e.sbx.Agent = byKind(t, nil)
	return e, f, n, issue, dev
}

// personMerge hace, con el git de la persona, lo que pide la ronda conflictos: trae dev a issue-n con
// un merge, deja files en el árbol (así resuelve el conflicto, o no), hace el commit y lo sube.
// Devuelve el SHA subido.
func (e *testEnv) personMerge(t *testing.T, n int, dev string, files map[string]string) string {
	t.Helper()
	setupGit(t, e.work, "fetch", "-q", "origin")
	setupGit(t, e.work, "switch", "-q", "--detach", "origin/"+workspace.IssueBranch(n))
	// Choca en README.md: el merge se queda a medias, y el commit lo termina.
	if _, err := fakes.RunGit(t.Context(), e.work, "merge", "-q", "--no-edit", dev); err == nil {
		t.Fatal("el merge de la prueba no choca")
	}
	commit(t, e.work, "Merge de la rama de desarrollo", files)
	setupGit(t, e.work, "push", "-q", "origin", "HEAD:refs/heads/"+workspace.IssueBranch(n))
	return setupGit(t, e.work, "rev-parse", "HEAD")
}

// requireRoundStays falla si la última ronda del issue n no es de tipo kind o ya no está abierta.
func requireRoundStays(t *testing.T, e *startEnv, n int, kind comment.RoundKind) {
	t.Helper()
	if r := issues.LastRound(e.gh.Issues[n-1].Comments, "fabrica"); !r.Open || r.Marker.Kind != kind {
		t.Errorf("la última ronda es %s y abierta: %v; se esperaba la de %s, abierta", r.Marker.Kind, r.Open, kind)
	}
}

// requireMissingAnswer falla si el último comentario del issue n no es «Falta algo en tu respuesta»
// con text, o si la ronda kind ya no sigue abierta.
func requireMissingAnswer(t *testing.T, e *startEnv, n int, kind comment.RoundKind, text string) {
	t.Helper()
	if body := lastComment(e, n); !strings.Contains(body, text) {
		t.Errorf("«Falta algo en tu respuesta» no dice %q:\n%s", text, body)
	}
	requireRoundStays(t, e, n, kind)
}

// «Ya está resuelto» con un merge limpio subido a issue-N: «Conflicto recogido» y Pendiente. Una línea
// ======= suelta no es un bloque de conflicto, y tampoco cuenta un bloque que llega tal cual de la
// rama de desarrollo, que lo lleva a propósito.
func TestConflictCollected(t *testing.T) {
	example := "docs/ejemplo.md"
	for _, tc := range []struct {
		name     string
		devFiles map[string]string
		readme   string
	}{
		{"merge limpio", map[string]string{}, "los dos\n"},
		{"con una línea ======= suelta", map[string]string{}, "Título\n=======\n\nlos dos\n"},
		{"con un bloque de la rama de desarrollo", map[string]string{example: "Así queda un conflicto:\n\n" + conflictBlock}, "los dos\n"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n, _, dev := conflictEnv(t, tc.devFiles, boxResolved)
			merged := e.personMerge(t, n, dev, map[string]string{"README.md": tc.readme})
			runOnce(t, e, f, nil)
			if want := answerWrites("comment #1: ### Conflicto recogido", "column #1 Pendiente", "status #1 Todo"); !slices.Equal(e.gh.Writes, want) {
				t.Errorf("escrituras = %q\nse esperaban %q", e.gh.Writes, want)
			}
			if body := lastComment(e, n); !strings.Contains(body, "issue-1 en "+merged[:7]) || !strings.Contains(body, dev[:7]) {
				t.Errorf("«Conflicto recogido» no lleva issue-1 en %s ni %s:\n%s", merged[:7], dev[:7], body)
			}
			requireTurnEnd(t, e, n, telemetry.ResultOK, "")
			if prepares := countCalls(e.sbx.Calls, "Prepare"); prepares != 0 {
				t.Errorf("%d Prepare; la ronda conflictos se aplica sin sandbox", prepares)
			}
		})
	}
}

// «Ya está resuelto» sin lo que pide la ronda: «Falta algo en tu conflicto» con lo que falta y
// Humano con la misma ronda. La vuelta acaba bien: no cuenta para fallos_max y pone el tope a cero.
func TestConflictMissing(t *testing.T) {
	for _, tc := range []struct {
		name string
		// push sube a issue-1 lo que haya hecho la persona, que estaba en issue, para traer dev.
		push func(t *testing.T, e *startEnv, n int, issue, dev string)
		want []string
		not  []string
	}{
		{
			name: "sin el merge",
			push: func(*testing.T, *startEnv, int, string, string) {},
			want: []string{"falta `git merge "},
			not:  []string{"ya no parte de", "quedan marcas"},
		},
		{
			name: "con un bloque de conflicto",
			push: func(t *testing.T, e *startEnv, n int, _, dev string) {
				e.personMerge(t, n, dev, map[string]string{"README.md": "Título\n=======\n\n" + conflictBlock})
			},
			want: []string{"quedan marcas de conflicto en `README.md` (líneas 4)"},
			not:  []string{"ya no parte de", "falta `git merge "},
		},
		{
			name: "con la rama reescrita",
			push: func(t *testing.T, e *startEnv, n int, _, dev string) {
				setupGit(t, e.origin, "branch", "-f", workspace.IssueBranch(n), dev)
			},
			want: []string{"ya no parte de"},
			not:  []string{"falta `git merge ", "quedan marcas"},
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n, issue, dev := conflictEnv(t, map[string]string{}, boxResolved)
			writeTurn(t, e, n, telemetry.ResultFailed)
			tc.push(t, e, n, issue, dev)
			runOnce(t, e, f, nil)
			if want := answerWrites("comment #1: ### Falta algo en tu conflicto", "column #1 Humano", "status #1 In review"); !slices.Equal(e.gh.Writes, want) {
				t.Errorf("escrituras = %q\nse esperaban %q", e.gh.Writes, want)
			}
			body := lastComment(e, n)
			for _, text := range tc.want {
				if !strings.Contains(body, text) {
					t.Errorf("«Falta algo en tu conflicto» no dice %q:\n%s", text, body)
				}
			}
			for _, text := range tc.not {
				if strings.Contains(body, text) {
					t.Errorf("«Falta algo en tu conflicto» dice %q:\n%s", text, body)
				}
			}
			requireRoundStays(t, e, n, comment.RoundConflicts)
			requireTurnEnd(t, e, n, telemetry.ResultOK, "")
			requireCountsReset(t, e, n)
		})
	}
}

// Las casillas de la ronda conflictos: «Cerrarlo sin fusionar» descarta el issue; ninguna o las dos,
// «Falta algo en tu respuesta» y Humano con la misma ronda.
func TestRespondToAConflictRound(t *testing.T) {
	missing := answerWrites("comment #1: ### Falta algo en tu respuesta", "column #1 Humano", "status #1 In review")
	for _, tc := range []struct {
		name  string
		boxes []string
		want  []string
		text  string
	}{
		{"cerrarlo sin fusionar", []string{boxDiscard}, answerWrites("comment #1: ### Cerrado sin fusionar", "column #1 Hecho", "close #1 not_planned"), ""},
		{"ninguna", nil, missing, "«Ya está resuelto» o «Cerrarlo sin fusionar», y no hay ninguna marcada"},
		{"las dos", []string{boxResolved, boxDiscard}, missing, "están marcadas las dos"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, f, n, _, _ := conflictEnv(t, map[string]string{}, tc.boxes...)
			runOnce(t, e, f, nil)
			if !slices.Equal(e.gh.Writes, tc.want) {
				t.Errorf("escrituras = %q\nse esperaban %q", e.gh.Writes, tc.want)
			}
			requireTurnEnd(t, e, n, telemetry.ResultOK, "")
			if tc.text != "" {
				requireMissingAnswer(t, e, n, comment.RoundConflicts, tc.text)
			}
		})
	}
}

// Si la vuelta que aplica la respuesta a la ronda conflictos falla antes de publicar nada, la ronda
// fallos que abre dice que esas respuestas no se han aplicado.
func TestFailuresRoundOfAConflictAnswer(t *testing.T) {
	e, f, n, _, dev := conflictEnv(t, map[string]string{}, boxResolved)
	e.personMerge(t, n, dev, map[string]string{"README.md": "los dos\n"})
	url := roundURL(e, n)
	priorFailures(t, e, n)
	e.gh.Errs["Comment"] = []fakes.Injected{{Err: &github.PermanentError{Status: http.StatusUnprocessableEntity, Msg: "Validation Failed"}}}
	runOnce(t, e, f, nil)
	requireSpent(t, e)
	round := requireFailuresRound(t, e, n, setupGit(t, e.origin, "rev-parse", workspace.IssueBranch(n)), "rc 1", "rc 1", "GitHub 422: Validation Failed")
	if want := "Tus respuestas a " + url + " no se han aplicado"; !strings.Contains(round, want) {
		t.Errorf("la ronda no lleva %q:\n%s", want, round)
	}
}
