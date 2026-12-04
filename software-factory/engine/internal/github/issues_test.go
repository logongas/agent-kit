package github

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/google/go-cmp/cmp"
)

// issueCreated es el created_at de testdata/issue.json.
var issueCreated = time.Date(2026, 11, 30, 9, 48, 13, 0, time.UTC)

// openIssue es testdata/issue.json abierto, con el número number y blockedBy issues abiertos que
// lo bloquean.
func openIssue(t *testing.T, number, blockedBy int) map[string]any {
	t.Helper()
	m := fixture(t, "issue.json")
	m["number"] = number
	m["node_id"] = fmt.Sprintf("I_%d", number)
	m["html_url"] = fmt.Sprintf("https://github.com/duena/prueba-bucle-ralph/issues/%d", number)
	m["state"], m["state_reason"], m["closed_at"], m["closed_by"] = "open", nil, nil, nil
	m["issue_dependencies_summary"].(map[string]any)["blocked_by"] = blockedBy
	return m
}

// pullRequest es una pull request con el número number, tal como sale en la lista de issues.
func pullRequest(t *testing.T, number int) map[string]any {
	t.Helper()
	m := openIssue(t, number, 0)
	m["pull_request"] = map[string]any{
		"url":      fmt.Sprintf("https://api.github.com/repos/duena/prueba-bucle-ralph/pulls/%d", number),
		"html_url": fmt.Sprintf("https://github.com/duena/prueba-bucle-ralph/pull/%d", number),
	}
	return m
}

// wantOpenIssue es el Issue que debe salir de openIssue(t, number, blockedBy).
func wantOpenIssue(t *testing.T, number, blockedBy int) Issue {
	t.Helper()
	m := fixture(t, "issue.json")
	return Issue{
		Number:    number,
		NodeID:    fmt.Sprintf("I_%d", number),
		Title:     m["title"].(string),
		Body:      m["body"].(string),
		URL:       fmt.Sprintf("https://github.com/duena/prueba-bucle-ralph/issues/%d", number),
		Author:    "autora",
		Open:      true,
		Created:   issueCreated,
		BlockedBy: blockedBy,
	}
}

func TestOpenIssues(t *testing.T) {
	var reqs []gotRequest
	var c Client = newTestClient(t, record(t, &reqs, pagesOf(t,
		[]any{openIssue(t, 1, 2), pullRequest(t, 2), openIssue(t, 3, 0)},
		[]any{pullRequest(t, 4), openIssue(t, 5, 1)},
		[]any{openIssue(t, 6, 0)},
	)))
	got, err := c.OpenIssues(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	want := []Issue{wantOpenIssue(t, 1, 2), wantOpenIssue(t, 3, 0), wantOpenIssue(t, 5, 1), wantOpenIssue(t, 6, 0)}
	if diff := cmp.Diff(want, got); diff != "" {
		t.Errorf("OpenIssues (-quiere +da):\n%s", diff)
	}
	const query = "direction=asc&%sper_page=100&sort=created&state=open"
	wantReqs := []gotRequest{
		{"GET", repoPath + "/issues", fmt.Sprintf(query, ""), ""},
		{"GET", repoPath + "/issues", fmt.Sprintf(query, "page=2&"), ""},
		{"GET", repoPath + "/issues", fmt.Sprintf(query, "page=3&"), ""},
	}
	if diff := cmp.Diff(wantReqs, reqs); diff != "" {
		t.Errorf("peticiones (-quiere +da):\n%s", diff)
	}
}

func TestIssue(t *testing.T) {
	blockedGhost := openIssue(t, 15, 3)
	blockedGhost["user"] = nil
	ghost := wantOpenIssue(t, 15, 3)
	ghost.Author = "ghost"
	closed := wantOpenIssue(t, 15, 0)
	closed.NodeID, closed.Open = "I_kwDOV_lSNM8AAAABjvWvIA", false
	for name, tc := range map[string]struct {
		body string
		want Issue
	}{
		// total_blocked_by es 1 y blocked_by 0: el que lo bloquea está cerrado.
		"cerrado grabado":            {readTestdata(t, "issue.json"), closed},
		"abierto, bloqueado y ghost": {jsonOf(t, blockedGhost), ghost},
	} {
		t.Run(name, func(t *testing.T) {
			var path string
			var c Client = newTestClient(t, func(w http.ResponseWriter, r *http.Request) {
				path = r.URL.EscapedPath()
				_, _ = w.Write([]byte(tc.body))
			})
			got, err := c.Issue(t.Context(), 15)
			if err != nil {
				t.Fatal(err)
			}
			if diff := cmp.Diff(tc.want, got); diff != "" {
				t.Errorf("Issue (-quiere +da):\n%s", diff)
			}
			if path != repoPath+"/issues/15" {
				t.Errorf("ruta = %q, quiere %q", path, repoPath+"/issues/15")
			}
		})
	}
}

func TestIssueNotFound(t *testing.T) {
	var c Client = newTestClient(t, respond(http.StatusNotFound, nil, readTestdata(t, "not-found.json")))
	_, err := c.Issue(t.Context(), 99)
	if got := class(err); got != "permanente 404: Not Found" {
		t.Errorf("clase = %q, quiere permanente 404: Not Found (error: %v)", got, err)
	}
	wantNoToken(t, err)
}

func TestClose(t *testing.T) {
	for reason, stateReason := range map[CloseReason]string{CloseCompleted: "completed", CloseNotPlanned: "not_planned"} {
		t.Run(stateReason, func(t *testing.T) {
			var reqs []gotRequest
			var c Client = newTestClient(t, record(t, &reqs, respond(http.StatusOK, nil, readTestdata(t, "issue.json"))))
			if err := c.Close(t.Context(), 15, reason); err != nil {
				t.Fatal(err)
			}
			want := []gotRequest{{"PATCH", repoPath + "/issues/15", "", `{"state":"closed","state_reason":"` + stateReason + `"}` + "\n"}}
			if diff := cmp.Diff(want, reqs); diff != "" {
				t.Errorf("peticiones (-quiere +da):\n%s", diff)
			}
		})
	}
}
