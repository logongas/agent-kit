package github

import (
	"reflect"
	"slices"
	"testing"
	"time"
)

func TestComments(t *testing.T) {
	c, run := newTestClient(t, ok(`{"number":12,"comments":[{"author":"ghost","body":"hola\nadiós",`+
		`"created_at":"2026-01-02T03:04:05Z","id":5,"node_id":"IC_5","url":"https://x/5"}]}`))
	got, err := c.Comments(t.Context(), 12)
	want := []Comment{{
		ID: 5, NodeID: "IC_5", Author: "ghost", Body: "hola\nadiós", URL: "https://x/5",
		Created: time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC),
	}}
	if err != nil || !reflect.DeepEqual(got, want) {
		t.Errorf("Comments = %#v, %v", got, err)
	}
	wantArgs(t, run, issueArgs("view", "12", "--comments"))

	c, _ = newTestClient(t, failed(3, "Not Found (HTTP 404)"))
	if _, err := c.Comments(t.Context(), 12); class(err) != "permanente 404" {
		t.Errorf("err = %v, quiere un 404", err)
	}
}

func TestComment(t *testing.T) {
	const body = "--repo otro\nlínea dos\n"
	c, run := newTestClient(t, ok(`{"id":5,"url":"https://x/5"}`))
	url, err := c.Comment(t.Context(), 12, body)
	if err != nil || url != "https://x/5" {
		t.Errorf("Comment = %q, %v", url, err)
	}
	wantArgs(t, run, issueArgs("comment", "12", "--body-file", "-"))
	if got := run.calls[0].stdin; got != body {
		t.Errorf("stdin = %q, quiere %q", got, body)
	}

	c, _ = newTestClient(t, failed(1, "Validation Failed: body is too long (HTTP 422)"))
	if _, err := c.Comment(t.Context(), 12, body); class(err) != "permanente 422" {
		t.Errorf("err = %v, quiere un 422", err)
	}
}

func TestEditors(t *testing.T) {
	c, run := newTestClient(t, ok(`{"editors":["b","a"],"id":5,"node_id":"IC_5"}`))
	got, err := c.Editors(t.Context(), "IC_5")
	if err != nil || !slices.Equal(got, []string{"b", "a"}) {
		t.Errorf("Editors = %q, %v", got, err)
	}
	wantArgs(t, run, issueArgs("comment-editors", "IC_5"))

	c, _ = newTestClient(t, failed(3, "comment not found: IC_5"))
	if got, err := c.Editors(t.Context(), "IC_5"); got != nil || class(err) != "permanente 404" {
		t.Errorf("Editors = %q, %v", got, err)
	}
}
