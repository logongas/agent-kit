package github

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"time"

	gogithub "github.com/google/go-github/v93/github"
	"github.com/shurcooL/githubv4"
)

// Issue es un issue del repositorio de la factoría.
type Issue struct {
	Number                           int
	NodeID, Title, Body, URL, Author string
	Open                             bool
	Created                          time.Time
	// BlockedBy son los issues abiertos que lo bloquean (issue_dependencies_summary.blocked_by;
	// total_blocked_by cuenta también los cerrados).
	BlockedBy int
}

// CloseReason es el motivo con el que se cierra un issue (state_reason de GitHub).
type CloseReason string

// Los dos motivos de cierre: hecho, o no se va a hacer.
const (
	CloseCompleted  CloseReason = "completed"
	CloseNotPlanned CloseReason = "not_planned"
)

func (c *client) OpenIssues(ctx context.Context) ([]Issue, error) {
	all, err := allPages(func(page gogithub.ListOptions) ([]*gogithub.Issue, *gogithub.Response, error) {
		return c.rest.Issues.ListByRepo(ctx, c.repo.Owner, c.repo.Name, &gogithub.IssueListByRepoOptions{
			State:       "open",
			Sort:        "created",
			Direction:   "asc",
			ListOptions: page,
		})
	})
	if err != nil {
		return nil, fmt.Errorf("listar los issues abiertos: %w", classify(err, false))
	}
	issues := make([]Issue, 0, len(all))
	for _, i := range all {
		if !i.IsPullRequest() {
			issues = append(issues, toIssue(i))
		}
	}
	return issues, nil
}

func (c *client) Issue(ctx context.Context, n int) (Issue, error) {
	i, _, err := c.rest.Issues.Get(ctx, c.repo.Owner, c.repo.Name, n)
	if err != nil {
		return Issue{}, fmt.Errorf("leer el issue %d: %w", n, classify(err, false))
	}
	return toIssue(i), nil
}

func (c *client) Close(ctx context.Context, n int, reason CloseReason) error {
	_, _, err := c.rest.Issues.Update(ctx, c.repo.Owner, c.repo.Name, n, gogithub.UpdateIssueRequest{
		State:       new("closed"),
		StateReason: new(string(reason)),
	})
	if err != nil {
		return fmt.Errorf("cerrar el issue %d: %w", n, classify(err, false))
	}
	return nil
}

// SetIssueStatusInput es la entrada de la mutación setIssueStatus, que githubv4 no trae generada.
// Se llama y se exporta igual que el tipo GraphQL porque shurcooL/graphql escribe el tipo de la
// variable $input con el nombre del tipo Go.
type SetIssueStatusInput struct {
	IssueID  githubv4.ID `json:"issueId"`
	StatusID githubv4.ID `json:"statusId"`
}

func (c *client) SetIssueStatus(ctx context.Context, n int, status string) error {
	var q struct {
		Repository struct {
			Issue struct {
				ID     string
				State  githubv4.IssueState
				Status struct{ Name string }
			} `graphql:"issue(number: $number)"`
			// Sin paginar: un repositorio tiene pocos planningStatuses (hoy 7, de Backlog a Duplicate).
			PlanningStatuses struct {
				Nodes []struct{ ID, Name string }
			} `graphql:"planningStatuses(first: 100)"`
		} `graphql:"repository(owner: $owner, name: $name)"`
	}
	number, err := graphQLInt(n)
	if err != nil {
		return fmt.Errorf("leer el issue status del issue %d: %w", n, err)
	}
	vars := map[string]any{
		"owner":  githubv4.String(c.repo.Owner),
		"name":   githubv4.String(c.repo.Name),
		"number": number,
	}
	if err := c.query(ctx, false, &q, vars); err != nil {
		return fmt.Errorf("leer el issue status del issue %d: %w", n, err)
	}
	issue, statuses := q.Repository.Issue, q.Repository.PlanningStatuses.Nodes
	// A un issue cerrado no se le pone: un status abierto lo reabriría. Si ya lo
	// tiene, no se escribe (ADR-08 de agents_wiki/software-factory/integraciones/github/ADR.md).
	if issue.State == githubv4.IssueStateClosed || issue.Status.Name == status {
		return nil
	}
	i := slices.IndexFunc(statuses, func(s struct{ ID, Name string }) bool { return s.Name == status })
	if i < 0 {
		err := &PermanentError{Status: http.StatusUnprocessableEntity, Msg: "el repositorio no tiene el issue status " + status}
		return fmt.Errorf("poner el issue status %s al issue %d: %w", status, n, err)
	}
	var m struct {
		SetIssueStatus struct{ ClientMutationID string } `graphql:"setIssueStatus(input: $input)"`
	}
	if err := c.mutate(ctx, false, &m, SetIssueStatusInput{IssueID: issue.ID, StatusID: statuses[i].ID}); err != nil {
		return fmt.Errorf("poner el issue status %s al issue %d: %w", status, n, err)
	}
	return nil
}

func toIssue(i *gogithub.Issue) Issue {
	return Issue{
		Number:    i.GetNumber(),
		NodeID:    i.GetNodeID(),
		Title:     i.GetTitle(),
		Body:      i.GetBody(),
		URL:       i.GetHTMLURL(),
		Author:    login(i.GetUser()),
		Open:      i.GetState() == "open",
		Created:   i.GetCreatedAt().Time,
		BlockedBy: i.GetIssueDependenciesSummary().GetBlockedBy(),
	}
}

// login es el login de u. Una cuenta borrada llega como ghost, o sin usuario.
func login(u *gogithub.User) string {
	if l := u.GetLogin(); l != "" {
		return l
	}
	return "ghost"
}
