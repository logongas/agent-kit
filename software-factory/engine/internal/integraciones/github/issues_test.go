package github

import (
	"reflect"
	"testing"
	"time"
)

const issue12 = `{"assignees":[],"author":"autora","blocked_by":2,"body":"El cuerpo","closed_at":null,` +
	`"created_at":"2026-01-02T03:04:05Z","labels":["x"],"node_id":"I_12","number":12,"state":"open",` +
	`"state_reason":null,"title":"Un título","url":"https://github.com/o/r/issues/12"}`

func wantIssue12() Issue {
	return Issue{
		Number:    12,
		NodeID:    "I_12",
		Title:     "Un título",
		Body:      "El cuerpo",
		URL:       "https://github.com/o/r/issues/12",
		Author:    "autora",
		Open:      true,
		Created:   time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC),
		BlockedBy: 2,
	}
}

func TestIssue(t *testing.T) {
	c, run := newTestClient(t, ok(issue12))
	got, err := c.Issue(t.Context(), 12)
	if err != nil || !reflect.DeepEqual(got, wantIssue12()) {
		t.Errorf("Issue = %#v, %v", got, err)
	}
	wantArgs(t, run, issueArgs("view", "12"))

	c, _ = newTestClient(t, failed(3, "Not Found (HTTP 404)"))
	if _, err := c.Issue(t.Context(), 12); class(err) != "permanente 404" {
		t.Errorf("err = %v, quiere un 404", err)
	}
}

func TestOpenIssues(t *testing.T) {
	c, run := newTestClient(t, ok(`[{"number":3,"state":"open","title":"a"},{"number":9,"state":"closed","title":"b"}]`))
	got, err := c.OpenIssues(t.Context())
	want := []Issue{{Number: 3, Title: "a", Open: true}, {Number: 9, Title: "b"}}
	if err != nil || !reflect.DeepEqual(got, want) {
		t.Errorf("OpenIssues = %#v, %v", got, err)
	}
	wantArgs(t, run, issueArgs("list", "--state", "open", "--limit", "0"))

	c, _ = newTestClient(t, failed(1, "Server Error (HTTP 500)"))
	if got, err := c.OpenIssues(t.Context()); got != nil || class(err) != "infraestructura" {
		t.Errorf("OpenIssues = %v, %v", got, err)
	}
}

func TestClose(t *testing.T) {
	c, run := newTestClient(t, ok(issue12))
	if err := c.Close(t.Context(), 12, CloseNotPlanned); err != nil {
		t.Fatal(err)
	}
	wantArgs(t, run, issueArgs("close", "12", "--reason", "not_planned"))

	c, _ = newTestClient(t, failed(3, "Not Found (HTTP 404)"))
	if err := c.Close(t.Context(), 12, CloseCompleted); class(err) != "permanente 404" {
		t.Errorf("err = %v, quiere un 404", err)
	}
}

func TestSetIssueStatus(t *testing.T) {
	c, run := newTestClient(t, ok(`{"number":12,"status":"In progress","available":["In progress"]}`))
	if err := c.SetIssueStatus(t.Context(), 12, "In progress"); err != nil {
		t.Fatal(err)
	}
	wantArgs(t, run, issueArgs("status", "12", "In progress", "--skip-closed"))

	c, _ = newTestClient(t, failed(3, "unknown issue status: Nada (available: Todo)"))
	if err := c.SetIssueStatus(t.Context(), 12, "Nada"); class(err) != "permanente 404" {
		t.Errorf("err = %v, quiere permanente", err)
	}
}
