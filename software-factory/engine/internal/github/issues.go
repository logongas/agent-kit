package github

import (
	"context"
	"fmt"
	"time"

	gogithub "github.com/google/go-github/v93/github"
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
