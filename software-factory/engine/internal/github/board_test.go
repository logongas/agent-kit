package github

import (
	"net/http"
	"testing"

	"github.com/google/go-cmp/cmp"
)

// testBoard es el tablero de testdata/cards-*.json: el id del campo Status es el grabado (saneado); el número,
// el id del proyecto y los de las opciones son de prueba.
func testBoard() Board {
	return Board{
		ProjectID:     "PVT_tablero",
		StatusFieldID: "PVTSSF_status",
		Options:       map[string]string{"Hecho": "98236657", "En curso": "47fc9ee4"},
		Number:        3,
	}
}

// cardsQuery son los trozos que debe llevar la consulta de Cards: la de bajo coste de arquitectura
// §3.10, con el campo Status pedido por nombre para que uno borrado dé NOT_FOUND.
var cardsQuery = []string{
	`repositoryOwner(login: $owner)`,
	`... on ProjectV2Owner`,
	`projectV2(number: $number)`,
	`field(name: "Status")`,
	`items(first: 100, after: $cursor)`,
	`fieldValueByName(name: "Status")`,
	`... on Issue`,
}

// cardsVars son las variables de la consulta de Cards del tablero testBoard en la página cursor (nil
// es la primera).
func cardsVars(cursor any) map[string]any {
	return map[string]any{"owner": "dueño", "number": 3.0, "cursor": cursor}
}

// cardsProject es el proyecto de una respuesta de la consulta de Cards (fixture de cards-*.json).
func cardsProject(m map[string]any) map[string]any {
	return m["data"].(map[string]any)["repositoryOwner"].(map[string]any)["projectV2"].(map[string]any)
}

// items es la lista de items de una respuesta de la consulta de Cards.
func items(m map[string]any) map[string]any {
	return cardsProject(m)["items"].(map[string]any)
}

// cardNode es el item i de testdata/name.
func cardNode(t *testing.T, name string, i int) map[string]any {
	t.Helper()
	return items(fixture(t, name))["nodes"].([]any)[i].(map[string]any)
}

// cardsPages son las dos páginas de Cards: las grabadas, con casos que no hay en el tablero de
// prueba sacados de sus items. En la primera, el issue 22 pasa a abierto, sin columna y sin issue
// status, y se añaden un issue de otro repositorio y un item que no es un issue; en la segunda, el
// repositorio del issue 20 va en otras mayúsculas.
func cardsPages(t *testing.T) (first, second string) {
	t.Helper()
	page1 := fixture(t, "cards-1.json")
	nodes := items(page1)["nodes"].([]any)
	open := nodes[1].(map[string]any)
	open["fieldValueByName"] = nil
	content := open["content"].(map[string]any)
	content["state"], content["status"] = "OPEN", nil
	otherRepo := cardNode(t, "cards-1.json", 0)
	otherRepo["id"] = "PVTI_otro"
	otherRepo["content"].(map[string]any)["repository"] = map[string]any{"nameWithOwner": "dueño/otro"}
	notIssue := cardNode(t, "cards-1.json", 0)
	notIssue["id"] = "PVTI_borrador"
	notIssue["content"] = map[string]any{}
	items(page1)["nodes"] = append(nodes, otherRepo, notIssue)

	page2 := fixture(t, "cards-2.json")
	upper := items(page2)["nodes"].([]any)[0].(map[string]any)
	upper["content"].(map[string]any)["repository"] = map[string]any{"nameWithOwner": "DUEÑO/Repo"}
	return jsonOf(t, page1), jsonOf(t, page2)
}

func TestCards(t *testing.T) {
	first, second := cardsPages(t)
	var reqs []gotRequest
	var c Client = newTestClient(t, record(t, &reqs, replies(t, first, second)))
	got, err := c.Cards(t.Context(), testBoard())
	if err != nil {
		t.Fatal(err)
	}
	want := []Card{
		{ItemID: "PVTI_tablero_hN38h8", Issue: 23, Column: "Hecho", IssueStatus: "Done", Closed: true},
		{ItemID: "PVTI_tablero_hNkA5k", Issue: 22},
		{ItemID: "PVTI_tablero_hNVuPM", Issue: 20, Column: "Hecho", IssueStatus: "Done", Closed: true},
		{ItemID: "PVTI_tablero_hNZ6Qc", Issue: 21, Column: "Hecho", IssueStatus: "Not planned", Closed: true},
	}
	if diff := cmp.Diff(want, got); diff != "" {
		t.Errorf("Cards (-quiere +da):\n%s", diff)
	}
	checkGraphQL(t, reqs,
		wantGraphQL{cardsQuery, cardsVars(nil)},
		wantGraphQL{cardsQuery, cardsVars(items(fixture(t, "cards-1.json"))["pageInfo"].(map[string]any)["endCursor"])},
	)
}

// Un tablero, un campo Status o una opción que ya no existen son *BoardGoneError, no
// *PermanentError: factory rehace el tablero (arquitectura decisión 32).
func TestCardsBoardGone(t *testing.T) {
	otherField := fixture(t, "cards-1.json")
	cardsProject(otherField)["field"] = map[string]any{"id": "PVTSSF_otro"}
	for name, tc := range map[string]struct {
		body string
		want string
	}{
		"proyecto NOT_FOUND":       {readTestdata(t, "project-not-found.json"), "tablero: Could not resolve to a ProjectV2 with the number 999."},
		"campo Status NOT_FOUND":   {readTestdata(t, "status-field-not-found.json"), "tablero: Could not resolve to a Unions::ProjectV2FieldConfiguration with the name Status"},
		"campo Status con otro id": {jsonOf(t, otherField), "tablero: campo Status"},
	} {
		t.Run(name, func(t *testing.T) {
			var reqs []gotRequest
			var c Client = newTestClient(t, record(t, &reqs, replies(t, tc.body)))
			cards, err := c.Cards(t.Context(), testBoard())
			if got := class(err); got != tc.want {
				t.Errorf("clase = %q, quiere %q (error: %v)", got, tc.want, err)
			}
			if cards != nil {
				t.Errorf("tarjetas = %v, quiere ninguna", cards)
			}
			wantNoToken(t, err)
			checkGraphQL(t, reqs, wantGraphQL{cardsQuery, cardsVars(nil)})
		})
	}
}

func TestAddCard(t *testing.T) {
	var reqs []gotRequest
	var c Client = newTestClient(t, record(t, &reqs, replies(t, `{"data": {"addProjectV2ItemById": {"item": {"id": "PVTI_nuevo"}}}}`)))
	got, err := c.AddCard(t.Context(), testBoard(), "I_kwDOV_lSNM8AAAABkn9jjQ")
	if err != nil {
		t.Fatal(err)
	}
	if got != "PVTI_nuevo" {
		t.Errorf("item = %q, quiere PVTI_nuevo", got)
	}
	checkGraphQL(t, reqs, wantGraphQL{
		[]string{`$input:AddProjectV2ItemByIdInput!`, `addProjectV2ItemById(input: $input)`, `item{id}`},
		map[string]any{"input": map[string]any{"projectId": "PVT_tablero", "contentId": "I_kwDOV_lSNM8AAAABkn9jjQ"}},
	})
}

// Con board, cualquier NOT_FOUND es *BoardGoneError, también el de un issue que ya no existe
// (tareas/task18.md, «Cambios respecto al plan»).
func TestAddCardNotFound(t *testing.T) {
	var c Client = newTestClient(t, replies(t, readTestdata(t, "node-not-found.json")))
	_, err := c.AddCard(t.Context(), testBoard(), "I_noexiste")
	if want := "tablero: Could not resolve to a node with the global id of 'IC_noexiste'"; class(err) != want {
		t.Errorf("clase = %q, quiere %q (error: %v)", class(err), want, err)
	}
	wantNoToken(t, err)
}

func TestSetColumn(t *testing.T) {
	var reqs []gotRequest
	var c Client = newTestClient(t, record(t, &reqs,
		replies(t, `{"data": {"updateProjectV2ItemFieldValue": {"projectV2Item": {"id": "PVTI_tablero_hN38h8"}}}}`)))
	if err := c.SetColumn(t.Context(), testBoard(), "PVTI_tablero_hN38h8", "En curso"); err != nil {
		t.Fatal(err)
	}
	checkGraphQL(t, reqs, wantGraphQL{
		[]string{`$input:UpdateProjectV2ItemFieldValueInput!`, `updateProjectV2ItemFieldValue(input: $input)`, `projectV2Item{id}`},
		map[string]any{"input": map[string]any{
			"projectId": "PVT_tablero",
			"itemId":    "PVTI_tablero_hN38h8",
			"fieldId":   "PVTSSF_status",
			"value":     map[string]any{"singleSelectOptionId": "47fc9ee4"},
		}},
	})
}

func TestSetColumnErrors(t *testing.T) {
	for name, tc := range map[string]struct {
		column  string
		handler http.HandlerFunc
		calls   int
		want    string
	}{
		// Una columna que no está en el tablero es un error de programación: como *BoardGoneError,
		// factory rehará el tablero para siempre.
		"columna desconocida": {"Revisión", replies(t), 0, "permanente 422: el tablero no tiene la columna Revisión"},
		"422 por opción borrada": {
			"Hecho", respond(http.StatusUnprocessableEntity, nil, `{"message": "opción de Status desconocida"}`), 1,
			"tablero: opción de Status desconocida",
		},
		// La respuesta real de GitHub con un id de opción que no es del campo o que se ha borrado (tarea 19).
		"VALIDATION con 200": {
			"Hecho", respond(http.StatusOK, nil, `{"data": {"updateProjectV2ItemFieldValue": null}, "errors": [{"type": "VALIDATION", "path": ["updateProjectV2ItemFieldValue"], "message": "The single select option Id does not belong to the field"}]}`), 1,
			"tablero: The single select option Id does not belong to the field",
		},
		"UNPROCESSABLE con 200": {
			"Hecho", respond(http.StatusOK, nil, `{"data": null, "errors": [{"type": "UNPROCESSABLE", "message": "opción de Status desconocida"}]}`), 1,
			"tablero: opción de Status desconocida",
		},
	} {
		t.Run(name, func(t *testing.T) {
			var reqs []gotRequest
			var c Client = newTestClient(t, record(t, &reqs, tc.handler))
			err := c.SetColumn(t.Context(), testBoard(), "PVTI_tablero_hN38h8", tc.column)
			if got := class(err); got != tc.want {
				t.Errorf("clase = %q, quiere %q (error: %v)", got, tc.want, err)
			}
			if len(reqs) != tc.calls {
				t.Errorf("llegan %d peticiones, quiere %d", len(reqs), tc.calls)
			}
			wantNoToken(t, err)
		})
	}
}
