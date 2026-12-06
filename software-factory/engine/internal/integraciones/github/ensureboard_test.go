package github

import (
	"errors"
	"net/http"
	"testing"

	"github.com/google/go-cmp/cmp"
	"github.com/shurcooL/githubv4"
)

// specColumns son las columnas del tablero de la fábrica con las fases del Brain java-angular: las
// que pediría factory para prueba-bucle-ralph.
func specColumns() []Column {
	return []Column{
		{"Backlog", "GRAY"},
		{"Pendiente", "GRAY"},
		{"Planeando", "BLUE"},
		{"Implementando", "YELLOW"},
		{"Creando tests", "ORANGE"},
		{"Depurando", "PURPLE"},
		{"Hecho", "GREEN"},
		{"Humano", "RED"},
		{"Respondido", "PINK"},
	}
}

// bashOptions son las opciones de Status de testdata/board-project.json, el tablero que dejó la
// versión en bash en prueba-bucle-ralph.
func bashOptions() []statusOption {
	return []statusOption{
		{"929c0a5f", "Backlog", "GRAY", ""},
		{"b5044dd5", "Pendiente", "GRAY", ""},
		{"985cdb11", "Planeando", "BLUE", ""},
		{"47b4aed1", "Implementando", "YELLOW", ""},
		{"b5d8bb27", "Creando tests", "ORANGE", ""},
		{"90aab817", "Depurando", "PURPLE", ""},
		{"f1a06756", "Hecho", "GREEN", ""},
		{"2d7b135f", "Humano", "RED", ""},
		{"93cfeeab", "Respondido", "PINK", ""},
	}
}

const (
	bashProjectID = "PVT_tablero"
	bashFieldID   = "PVTSSF_status"
	repoNodeID    = "R_kgDOV_lSNA"
)

// bashBoard es el Board de bashOptions.
func bashBoard(options []statusOption) Board {
	ids := map[string]string{}
	for _, o := range options {
		ids[o.Name] = o.ID
	}
	return Board{ProjectID: bashProjectID, StatusFieldID: bashFieldID, Options: ids, Number: 2}
}

// Las consultas de EnsureBoard, con lo que debe llevar su texto y sus variables.
var (
	projectsQuery = []string{`repository(owner: $owner, name: $name)`, `... on ProjectV2Owner`, `projectsV2(first: 100, after: $cursor)`}
	projectsVars  = map[string]any{"owner": "dueño", "name": "repo", "cursor": nil}
	nodesQuery    = []string{`$ids:[ID!]!`, `nodes(ids: $ids)`, `... on ProjectV2`, `fields(first: 100)`, `views(first: 100)`}
)

func nodesVars(ids ...any) map[string]any { return map[string]any{"ids": ids} }

// projectsPage es testdata/board-projects.json con un proyecto por cada título de titles: el
// primero es el grabado y los demás, copias con otro id y otro número.
func projectsPage(t *testing.T, titles ...string) string {
	t.Helper()
	page := fixture(t, "board-projects.json")
	owner := page["data"].(map[string]any)["repository"].(map[string]any)["owner"].(map[string]any)
	list := owner["projectsV2"].(map[string]any)
	recorded := list["nodes"].([]any)[0].(map[string]any)
	nodes := []any{}
	for i, title := range titles {
		p := map[string]any{"id": recorded["id"], "number": recorded["number"], "title": title}
		if i > 0 {
			p["id"], p["number"] = "PVT_otro", 3.0
		}
		nodes = append(nodes, p)
	}
	list["nodes"] = nodes
	return jsonOf(t, page)
}

// bashProject es el proyecto de testdata/board-project.json.
func bashProject(t *testing.T) map[string]any {
	t.Helper()
	return fixture(t, "board-project.json")["data"].(map[string]any)["nodes"].([]any)[0].(map[string]any)
}

// statusOf es el campo Status de un proyecto de bashProject.
func statusOf(p map[string]any) map[string]any {
	for _, n := range p["fields"].(map[string]any)["nodes"].([]any) {
		if f := n.(map[string]any); f["name"] == "Status" {
			return f
		}
	}
	return nil
}

func nodesBody(t *testing.T, projects ...map[string]any) string {
	return jsonOf(t, map[string]any{"data": map[string]any{"nodes": projects}})
}

// optionsJSON son options como van en la variable de updateProjectV2Field.
func optionsJSON(options []statusOption) []any {
	list := make([]any, 0, len(options))
	for _, o := range options {
		m := map[string]any{"name": o.Name, "color": string(o.Color), "description": o.Description}
		if o.ID != "" {
			m["id"] = o.ID
		}
		list = append(list, m)
	}
	return list
}

func updateFieldRequest(options []statusOption) wantGraphQL {
	return wantGraphQL{
		[]string{`$input:UpdateProjectV2FieldInput!`, `updateProjectV2Field(input: $input)`, `projectV2Field{... on ProjectV2SingleSelectField{`},
		map[string]any{"input": map[string]any{"fieldId": bashFieldID, "singleSelectOptions": optionsJSON(options)}},
	}
}

// updateFieldReply es la respuesta de updateProjectV2Field con options, cada una con el id que
// tenía o, si es nueva, uno que le da GitHub.
func updateFieldReply(t *testing.T, options []statusOption) (string, []statusOption) {
	t.Helper()
	created := make([]statusOption, len(options))
	copy(created, options)
	for i := range created {
		if created[i].ID == "" {
			created[i].ID = "nueva" + created[i].Name
		}
	}
	field := map[string]any{"id": bashFieldID, "name": "Status", "options": created}
	body := jsonOf(t, map[string]any{"data": map[string]any{"updateProjectV2Field": map[string]any{"projectV2Field": field}}})
	return body, created
}

// Contra el tablero que dejó bash, con las columnas de la fábrica: lo adopta tal cual, sin
// escribir nada.
func TestEnsureBoardComplete(t *testing.T) {
	var reqs []gotRequest
	var c Client = newTestClient(t, record(t, &reqs, replies(t,
		readTestdata(t, "board-projects.json"), readTestdata(t, "board-project.json"))))
	got, err := c.EnsureBoard(t.Context(), "repo", "Kanban", specColumns())
	if err != nil {
		t.Fatal(err)
	}
	if diff := cmp.Diff(bashBoard(bashOptions()), got); diff != "" {
		t.Errorf("Board (-quiere +da):\n%s", diff)
	}
	checkGraphQL(t, reqs,
		wantGraphQL{projectsQuery, projectsVars},
		wantGraphQL{nodesQuery, nodesVars(bashProjectID)},
	)
}

// Una fase nueva: una sola mutación del campo, con los ids de las que ya estaban y la nueva en su
// sitio. Sin opciones que sobren, no lee las tarjetas.
func TestEnsureBoardNewPhase(t *testing.T) {
	columns := specColumns()
	columns = append(columns[:6:6], append([]Column{{"Revisando", "BLUE"}}, columns[6:]...)...)
	want := append(bashOptions()[:6:6], append([]statusOption{{Name: "Revisando", Color: "BLUE"}}, bashOptions()[6:]...)...)
	reply, created := updateFieldReply(t, want)

	var reqs []gotRequest
	var c Client = newTestClient(t, record(t, &reqs, replies(t,
		readTestdata(t, "board-projects.json"), readTestdata(t, "board-project.json"), reply)))
	got, err := c.EnsureBoard(t.Context(), "repo", "Kanban", columns)
	if err != nil {
		t.Fatal(err)
	}
	if diff := cmp.Diff(bashBoard(created), got); diff != "" {
		t.Errorf("Board (-quiere +da):\n%s", diff)
	}
	checkGraphQL(t, reqs,
		wantGraphQL{projectsQuery, projectsVars},
		wantGraphQL{nodesQuery, nodesVars(bashProjectID)},
		updateFieldRequest(want),
	)
}

// Dos fases quitadas: la que usa una tarjeta (de cualquier repositorio) se queda al final; la
// otra se borra.
func TestEnsureBoardSurplusInUse(t *testing.T) {
	var columns []Column
	for _, col := range specColumns() {
		if col.Name != "Creando tests" && col.Name != "Depurando" {
			columns = append(columns, col)
		}
	}
	all := bashOptions()
	want := append(append(all[:4:4], all[6:]...), all[5])
	reply, _ := updateFieldReply(t, want)

	cards := fixture(t, "cards-1.json")
	items(cards)["pageInfo"].(map[string]any)["hasNextPage"] = false
	inUse := items(cards)["nodes"].([]any)[0].(map[string]any)
	inUse["fieldValueByName"] = map[string]any{"name": "Depurando", "optionId": "90aab817"}
	inUse["content"].(map[string]any)["repository"] = map[string]any{"nameWithOwner": "dueño/otro"}

	var reqs []gotRequest
	var c Client = newTestClient(t, record(t, &reqs, replies(t,
		readTestdata(t, "board-projects.json"), readTestdata(t, "board-project.json"), jsonOf(t, cards), reply)))
	got, err := c.EnsureBoard(t.Context(), "repo", "Kanban", columns)
	if err != nil {
		t.Fatal(err)
	}
	if diff := cmp.Diff(bashBoard(want), got); diff != "" {
		t.Errorf("Board (-quiere +da):\n%s", diff)
	}
	checkGraphQL(t, reqs,
		wantGraphQL{projectsQuery, projectsVars},
		wantGraphQL{nodesQuery, nodesVars(bashProjectID)},
		wantGraphQL{cardsQuery, map[string]any{"owner": "dueño", "number": 2.0, "cursor": nil}},
		updateFieldRequest(want),
	)
}

// Sin proyecto que se llame como el repositorio: lo crea, lo enlaza, le pone las columnas (las de
// serie sobran y, sin tarjetas, se borran) y crea la vista Kanban. Las respuestas de las
// mutaciones son a mano: el proyecto nuevo sale del grabado, con las opciones y la vista de serie.
func TestEnsureBoardCreates(t *testing.T) {
	created := bashProject(t)
	created["repositories"] = map[string]any{"nodes": []any{}}
	created["views"] = map[string]any{"nodes": []any{map[string]any{"name": "View 1", "layout": "TABLE_LAYOUT"}}}
	defaults := []statusOption{{"f75ad846", "Todo", "GREEN", ""}, {"47fc9ee4", "In Progress", "YELLOW", ""}, {"98236657", "Done", "PURPLE", ""}}
	statusOf(created)["options"] = defaults
	want := make([]statusOption, 0, len(specColumns()))
	for _, col := range specColumns() {
		want = append(want, statusOption{Name: col.Name, Color: githubv4.ProjectV2SingleSelectFieldOptionColor(col.Color)})
	}
	reply, options := updateFieldReply(t, want)
	noCards := fixture(t, "cards-1.json")
	items(noCards)["nodes"] = []any{}
	items(noCards)["pageInfo"].(map[string]any)["hasNextPage"] = false

	var reqs []gotRequest
	var c Client = newTestClient(t, record(t, &reqs, replies(t,
		projectsPage(t, "otro"),
		jsonOf(t, map[string]any{"data": map[string]any{"createProjectV2": map[string]any{"projectV2": created}}}),
		`{"data": {"linkProjectV2ToRepository": {"clientMutationId": null}}}`,
		jsonOf(t, noCards),
		reply,
		`{"data": {"createProjectV2View": {"projectV2View": {"id": "PVTV_nueva"}}}}`,
	)))
	got, err := c.EnsureBoard(t.Context(), "repo", "Kanban", specColumns())
	if err != nil {
		t.Fatal(err)
	}
	if diff := cmp.Diff(bashBoard(options), got); diff != "" {
		t.Errorf("Board (-quiere +da):\n%s", diff)
	}
	checkGraphQL(t, reqs,
		wantGraphQL{projectsQuery, projectsVars},
		wantGraphQL{
			[]string{`$input:CreateProjectV2Input!`, `createProjectV2(input: $input)`, `projectV2{id,number,repositories(first: 100)`},
			map[string]any{"input": map[string]any{"ownerId": "U_duena", "title": "repo"}},
		},
		wantGraphQL{
			[]string{`$input:LinkProjectV2ToRepositoryInput!`, `linkProjectV2ToRepository(input: $input)`},
			map[string]any{"input": map[string]any{"projectId": bashProjectID, "repositoryId": repoNodeID}},
		},
		wantGraphQL{cardsQuery, map[string]any{"owner": "dueño", "number": 2.0, "cursor": nil}},
		updateFieldRequest(want),
		wantGraphQL{
			[]string{`$input:CreateProjectV2ViewInput!`, `createProjectV2View(input: $input)`},
			map[string]any{"input": map[string]any{"projectId": bashProjectID, "name": "Kanban", "layout": "BOARD_LAYOUT"}},
		},
	)
}

// Un proyecto con el nombre que no está enlazado: lo enlaza, sin tocar nada más.
func TestEnsureBoardLinks(t *testing.T) {
	unlinked := bashProject(t)
	unlinked["repositories"] = map[string]any{"nodes": []any{}}
	var reqs []gotRequest
	var c Client = newTestClient(t, record(t, &reqs, replies(t,
		readTestdata(t, "board-projects.json"), nodesBody(t, unlinked),
		`{"data": {"linkProjectV2ToRepository": {"clientMutationId": null}}}`)))
	got, err := c.EnsureBoard(t.Context(), "repo", "Kanban", specColumns())
	if err != nil {
		t.Fatal(err)
	}
	if diff := cmp.Diff(bashBoard(bashOptions()), got); diff != "" {
		t.Errorf("Board (-quiere +da):\n%s", diff)
	}
	checkGraphQL(t, reqs,
		wantGraphQL{projectsQuery, projectsVars},
		wantGraphQL{nodesQuery, nodesVars(bashProjectID)},
		wantGraphQL{
			[]string{`linkProjectV2ToRepository(input: $input)`},
			map[string]any{"input": map[string]any{"projectId": bashProjectID, "repositoryId": repoNodeID}},
		},
	)
}

// Dos proyectos que se llaman como el repositorio (el segundo, con otras mayúsculas), los dos
// enlazados a otro repositorio: vale el único enlazado también a este; si no hay uno solo,
// ErrAmbiguousBoard sin escribir nada.
func TestEnsureBoardTwoProjects(t *testing.T) {
	for name, tc := range map[string]struct {
		linked    [2]bool
		ambiguous bool
	}{
		"uno enlazado":      {linked: [2]bool{true, false}},
		"el otro enlazado":  {linked: [2]bool{false, true}},
		"ninguno enlazado":  {ambiguous: true},
		"los dos enlazados": {linked: [2]bool{true, true}, ambiguous: true},
	} {
		t.Run(name, func(t *testing.T) {
			var reqs []gotRequest
			var c Client = newTestClient(t, record(t, &reqs, twoProjects(t, tc.linked)))
			got, err := c.EnsureBoard(t.Context(), "repo", "Kanban", specColumns())
			checkGraphQL(t, reqs,
				wantGraphQL{projectsQuery, projectsVars},
				wantGraphQL{nodesQuery, nodesVars(bashProjectID, "PVT_otro")},
			)
			if tc.ambiguous {
				if !errors.Is(err, ErrAmbiguousBoard) {
					t.Errorf("error = %v, quiere ErrAmbiguousBoard", err)
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			want := bashBoard(bashOptions())
			if tc.linked[1] {
				want.ProjectID, want.Number = "PVT_otro", 3
			}
			if diff := cmp.Diff(want, got); diff != "" {
				t.Errorf("Board (-quiere +da):\n%s", diff)
			}
		})
	}
}

// twoProjects sirve dos proyectos que se llaman como el repositorio, enlazados a otro repositorio
// y, según linked, también a este.
func twoProjects(t *testing.T, linked [2]bool) http.HandlerFunc {
	first, second := bashProject(t), bashProject(t)
	second["id"], second["number"] = "PVT_otro", 3.0
	for i, p := range []map[string]any{first, second} {
		repos := []any{map[string]any{"id": "R_otro"}}
		if linked[i] {
			repos = append(repos, map[string]any{"id": repoNodeID})
		}
		p["repositories"] = map[string]any{"nodes": repos}
	}
	return replies(t, projectsPage(t, "repo", "Repo"), nodesBody(t, first, second))
}

// Un proyecto sin campo Status es un tablero roto, no culpa del issue.
func TestEnsureBoardWithoutStatus(t *testing.T) {
	p := bashProject(t)
	statusOf(p)["name"] = "Estado"
	var c Client = newTestClient(t, replies(t, readTestdata(t, "board-projects.json"), nodesBody(t, p)))
	_, err := c.EnsureBoard(t.Context(), "repo", "Kanban", specColumns())
	if want := "tablero: campo Status"; class(err) != want {
		t.Errorf("clase = %q, quiere %q (error: %v)", class(err), want, err)
	}
}

// El proyecto con el nombre está en la segunda página de los de la cuenta: si se perdiera el cursor,
// EnsureBoard crearía otro tablero.
func TestEnsureBoardProjectsPages(t *testing.T) {
	first := fixture(t, "board-projects.json")
	list := first["data"].(map[string]any)["repository"].(map[string]any)["owner"].(map[string]any)["projectsV2"].(map[string]any)
	list["pageInfo"] = map[string]any{"hasNextPage": true, "endCursor": "Mg"}
	list["nodes"] = []any{map[string]any{"id": "PVT_otro", "number": 3.0, "title": "otro"}}
	var reqs []gotRequest
	var c Client = newTestClient(t, record(t, &reqs, replies(t,
		jsonOf(t, first), readTestdata(t, "board-projects.json"), readTestdata(t, "board-project.json"))))
	got, err := c.EnsureBoard(t.Context(), "repo", "Kanban", specColumns())
	if err != nil {
		t.Fatal(err)
	}
	if diff := cmp.Diff(bashBoard(bashOptions()), got); diff != "" {
		t.Errorf("Board (-quiere +da):\n%s", diff)
	}
	checkGraphQL(t, reqs,
		wantGraphQL{projectsQuery, projectsVars},
		wantGraphQL{projectsQuery, map[string]any{"owner": "dueño", "name": "repo", "cursor": "Mg"}},
		wantGraphQL{nodesQuery, nodesVars(bashProjectID)},
	)
}

// El proyecto se borra entre la búsqueda y la lectura: nodes(ids:) lo da como null.
func TestEnsureBoardProjectGone(t *testing.T) {
	var c Client = newTestClient(t, replies(t, readTestdata(t, "board-projects.json"), `{"data": {"nodes": [null]}}`))
	_, err := c.EnsureBoard(t.Context(), "repo", "Kanban", specColumns())
	if want := "tablero: proyecto repo"; class(err) != want {
		t.Errorf("clase = %q, quiere %q (error: %v)", class(err), want, err)
	}
}
