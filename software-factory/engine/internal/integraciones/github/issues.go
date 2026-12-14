package github

import (
	"context"
	"fmt"
	"strconv"
	"time"
)

// issueJSON es un issue tal como lo escriben list y view.
type issueJSON struct {
	Number    int       `json:"number"`
	NodeID    string    `json:"node_id"`
	Title     string    `json:"title"`
	Body      string    `json:"body"`
	URL       string    `json:"url"`
	Author    string    `json:"author"`
	State     string    `json:"state"`
	CreatedAt time.Time `json:"created_at"`
	BlockedBy int       `json:"blocked_by"`
}

func (i issueJSON) issue() Issue {
	return Issue{
		Number:    i.Number,
		NodeID:    i.NodeID,
		Title:     i.Title,
		Body:      i.Body,
		URL:       i.URL,
		Author:    i.Author,
		Open:      i.State == "open",
		Created:   i.CreatedAt,
		BlockedBy: i.BlockedBy,
	}
}

// list devuelve todos los issues que da github-issue.sh list con filter.
func (c *client) list(ctx context.Context, filter ...string) ([]Issue, error) {
	var out []issueJSON
	args := append([]string{"list"}, filter...)
	if err := c.issue(ctx, &out, append(args, "--limit", "0")...); err != nil {
		return nil, err
	}
	issues := make([]Issue, 0, len(out))
	for _, i := range out {
		issues = append(issues, i.issue())
	}
	return issues, nil
}

func (c *client) OpenIssues(ctx context.Context) ([]Issue, error) {
	issues, err := c.list(ctx, "--state", "open")
	if err != nil {
		return nil, fmt.Errorf("listar los issues abiertos: %w", err)
	}
	return issues, nil
}

func (c *client) Issue(ctx context.Context, n int) (Issue, error) {
	var out issueJSON
	if err := c.issue(ctx, &out, "view", strconv.Itoa(n)); err != nil {
		return Issue{}, fmt.Errorf("leer el issue %d: %w", n, err)
	}
	return out.issue(), nil
}

func (c *client) Close(ctx context.Context, n int, reason CloseReason) error {
	if err := c.issue(ctx, nil, "close", strconv.Itoa(n), "--reason", string(reason)); err != nil {
		return fmt.Errorf("cerrar el issue %d: %w", n, err)
	}
	return nil
}

func (c *client) SetIssueStatus(ctx context.Context, n int, status string) error {
	// --skip-closed: a un issue cerrado no se le pone, porque un status abierto lo reabriría.
	if err := c.issue(ctx, nil, "status", strconv.Itoa(n), status, "--skip-closed"); err != nil {
		return fmt.Errorf("poner el issue status %s al issue %d: %w", status, n, err)
	}
	return nil
}
