package github

import (
	"context"
	"fmt"
	"time"

	gogithub "github.com/google/go-github/v93/github"
)

// Comment es un comentario de un issue.
type Comment struct {
	ID                        int64
	NodeID, Author, Body, URL string
	Created                   time.Time
}

func (c *client) Comments(ctx context.Context, n int) ([]Comment, error) {
	all, err := allPages(func(page gogithub.ListOptions) ([]*gogithub.IssueComment, *gogithub.Response, error) {
		return c.rest.Issues.ListComments(ctx, c.repo.Owner, c.repo.Name, n,
			&gogithub.IssueListCommentsOptions{ListOptions: page})
	})
	if err != nil {
		return nil, fmt.Errorf("leer los comentarios del issue %d: %w", n, classify(err, false))
	}
	comments := make([]Comment, 0, len(all))
	for _, cm := range all {
		comments = append(comments, Comment{
			ID:      cm.GetID(),
			NodeID:  cm.GetNodeID(),
			Author:  login(cm.GetUser()),
			Body:    cm.GetBody(),
			URL:     cm.GetHTMLURL(),
			Created: cm.GetCreatedAt().Time,
		})
	}
	return comments, nil
}

func (c *client) Comment(ctx context.Context, n int, body string) (string, error) {
	cm, _, err := c.rest.Issues.CreateComment(ctx, c.repo.Owner, c.repo.Name, n,
		gogithub.IssueCommentRequest{Body: body})
	if err != nil {
		return "", fmt.Errorf("comentar en el issue %d: %w", n, classify(err, false))
	}
	return cm.GetHTMLURL(), nil
}
