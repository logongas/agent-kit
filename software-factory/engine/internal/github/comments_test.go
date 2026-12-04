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
