package github

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/google/go-cmp/cmp"
)

// commentAt es testdata/comment.json con el id id, su cuerpo y creado id minutos después de
// created.
func commentAt(t *testing.T, id int, created time.Time) map[string]any {
	t.Helper()
	m := fixture(t, "comment.json")
	m["id"] = id
	m["node_id"] = fmt.Sprintf("IC_%d", id)
	m["html_url"] = fmt.Sprintf("https://github.com/duena/prueba-bucle-ralph/issues/15#issuecomment-%d", id)
	m["body"] = fmt.Sprintf("comentario %d", id)
	m["created_at"] = created.Add(time.Duration(id) * time.Minute).Format(time.RFC3339)
	return m
}

func TestComments(t *testing.T) {
	created := time.Date(2026, 11, 30, 10, 8, 47, 0, time.UTC)
	var first, second []any
	var want []Comment
	for id := 1; id <= 130; id++ {
		if id <= 100 {
			first = append(first, commentAt(t, id, created))
		} else {
			second = append(second, commentAt(t, id, created))
		}
		want = append(want, Comment{
			ID:      int64(id),
			NodeID:  fmt.Sprintf("IC_%d", id),
			Author:  "autora",
			Body:    fmt.Sprintf("comentario %d", id),
			URL:     fmt.Sprintf("https://github.com/duena/prueba-bucle-ralph/issues/15#issuecomment-%d", id),
			Created: created.Add(time.Duration(id) * time.Minute),
		})
	}
	var reqs []gotRequest
	var c Client = newTestClient(t, record(t, &reqs, pagesOf(t, first, second)))
	got, err := c.Comments(t.Context(), 15)
	if err != nil {
		t.Fatal(err)
	}
	if diff := cmp.Diff(want, got); diff != "" {
		t.Errorf("Comments (-quiere +da):\n%s", diff)
	}
	wantReqs := []gotRequest{
		{"GET", repoPath + "/issues/15/comments", "per_page=100", ""},
		{"GET", repoPath + "/issues/15/comments", "page=2&per_page=100", ""},
	}
	if diff := cmp.Diff(wantReqs, reqs); diff != "" {
		t.Errorf("peticiones (-quiere +da):\n%s", diff)
	}
}

func TestComment(t *testing.T) {
	var reqs []gotRequest
	var c Client = newTestClient(t, record(t, &reqs, respond(http.StatusCreated, nil, readTestdata(t, "comment.json"))))
	got, err := c.Comment(t.Context(), 15, "hola")
	if err != nil {
		t.Fatal(err)
	}
	if want := "https://github.com/duena/prueba-bucle-ralph/issues/15#issuecomment-7275190756"; got != want {
		t.Errorf("URL = %q, quiere %q", got, want)
	}
	want := []gotRequest{{"POST", repoPath + "/issues/15/comments", "", `{"body":"hola"}` + "\n"}}
	if diff := cmp.Diff(want, reqs); diff != "" {
		t.Errorf("peticiones (-quiere +da):\n%s", diff)
	}
}

func TestCommentErrors(t *testing.T) {
	tooLong := `{"message": "Validation Failed", "errors": [{"resource": "IssueComment", "code": "custom",` +
		` "field": "body", "message": "body is too long (maximum is 65536 characters)"}],` +
		` "documentation_url": "https://docs.github.com/rest/issues/comments#create-an-issue-comment", "status": "422"}`
	for name, tc := range map[string]struct {
		handler http.HandlerFunc
		want    string
	}{
		"422":          {respond(http.StatusUnprocessableEntity, nil, tooLong), "permanente 422: Validation Failed: body is too long (maximum is 65536 characters)"},
		"502 sin JSON": {respond(http.StatusBadGateway, nil, `<html>Bad Gateway</html>`), "infraestructura"},
		"401":          {respond(http.StatusUnauthorized, nil, `{"message": "Bad credentials"}`), "token"},
	} {
		t.Run(name, func(t *testing.T) {
			var c Client = newTestClient(t, tc.handler)
			_, err := c.Comment(t.Context(), 15, "hola")
			if got := class(err); got != tc.want {
				t.Errorf("clase = %q, quiere %q (error: %v)", got, tc.want, err)
			}
			wantNoToken(t, err)
		})
	}
}

// editsQuery son los trozos que debe llevar la consulta de Editors.
var editsQuery = []string{`node(id: $id)`, `... on IssueComment`, `userContentEdits(first: 100, after: $cursor)`, `editor{login}`}

// editsPage es testdata/comment-edits.json con los editores editors (nil es una cuenta borrada) y,
// si cursor no es "", con otra página después que empieza en cursor.
func editsPage(t *testing.T, cursor string, editors ...any) string {
	t.Helper()
	m := fixture(t, "comment-edits.json")
	edits := m["data"].(map[string]any)["node"].(map[string]any)["userContentEdits"].(map[string]any)
	nodes := make([]any, 0, len(editors))
	for _, e := range editors {
		if e != nil {
			e = map[string]any{"login": e}
		}
		nodes = append(nodes, map[string]any{"editor": e})
	}
	edits["nodes"] = nodes
	if cursor != "" {
		edits["pageInfo"] = map[string]any{"hasNextPage": true, "endCursor": cursor}
	}
	return jsonOf(t, m)
}

func TestEditors(t *testing.T) {
	const cursor = "Y3Vyc29yOnYyOpHPAAAAAYCRHqk="
	var reqs []gotRequest
	var c Client = newTestClient(t, record(t, &reqs, replies(t,
		editsPage(t, cursor, "autora", nil, "autora"),
		editsPage(t, "", "duena", nil, "autora"),
	)))
	got, err := c.Editors(t.Context(), "IC_kwDOV_lSNM7hXKmz")
	if err != nil {
		t.Fatal(err)
	}
	if diff := cmp.Diff([]string{"autora", "ghost", "duena"}, got); diff != "" {
		t.Errorf("Editors (-quiere +da):\n%s", diff)
	}
	checkGraphQL(t, reqs,
		wantGraphQL{editsQuery, map[string]any{"id": "IC_kwDOV_lSNM7hXKmz", "cursor": nil}},
		wantGraphQL{editsQuery, map[string]any{"id": "IC_kwDOV_lSNM7hXKmz", "cursor": cursor}},
	)
}

// Un node id que no es de un comentario no tiene ediciones que leer.
func TestEditorsNotAComment(t *testing.T) {
	var c Client = newTestClient(t, replies(t, `{"data": {"node": {}}}`))
	got, err := c.Editors(t.Context(), "I_kwDOV_lSNM8AAAABkn9jjQ")
	if err != nil || len(got) != 0 {
		t.Errorf("Editors = %v, %v; quiere ninguno sin error", got, err)
	}
}

// Los errores GraphQL llegan con HTTP 200 y se clasifican por su type.
func TestEditorsErrors(t *testing.T) {
	for name, tc := range map[string]struct {
		handler http.HandlerFunc
		want    string
	}{
		"NOT_FOUND": {
			respond(http.StatusOK, nil, readTestdata(t, "node-not-found.json")),
			"permanente 404: Could not resolve to a node with the global id of 'IC_noexiste'",
		},
		"RATE_LIMITED": {respond(http.StatusOK, map[string]string{"X-RateLimit-Remaining": "0", "X-RateLimit-Reset": "1900000000"},
			`{"data": null, "errors": [{"type": "RATE_LIMITED", "message": "API rate limit already exceeded for user ID 1001."}]}`), "cupo"},
		"type desconocido": {
			respond(http.StatusOK, nil, `{"data": null, "errors": [{"type": "SERVICE_UNAVAILABLE", "message": "algo ha ido mal"}]}`),
			"infraestructura",
		},
	} {
		t.Run(name, func(t *testing.T) {
			var c Client = newTestClient(t, tc.handler)
			got, err := c.Editors(t.Context(), "IC_noexiste")
			if class(err) != tc.want || got != nil {
				t.Errorf("Editors = %v, clase %q; quiere ninguno, clase %q (error: %v)", got, class(err), tc.want, err)
			}
			wantNoToken(t, err)
		})
	}
}
