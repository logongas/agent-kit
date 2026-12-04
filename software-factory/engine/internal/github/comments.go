package github

import (
	"context"
	"fmt"
	"time"

	gogithub "github.com/google/go-github/v93/github"
	"github.com/shurcooL/githubv4"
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

func (c *client) Editors(ctx context.Context, commentNodeID string) ([]string, error) {
	vars := map[string]any{
		"id":     githubv4.ID(commentNodeID),
		"cursor": (*githubv4.String)(nil),
	}
	var editors []string
	seen := map[string]bool{}
	for {
		var q struct {
			Node struct {
				IssueComment struct {
					UserContentEdits struct {
						PageInfo pageInfo
						Nodes    []struct{ Editor struct{ Login string } }
					} `graphql:"userContentEdits(first: 100, after: $cursor)"`
				} `graphql:"... on IssueComment"`
			} `graphql:"node(id: $id)"`
		}
		if err := c.query(ctx, false, &q, vars); err != nil {
			return nil, fmt.Errorf("leer quién ha editado el comentario %s: %w", commentNodeID, err)
		}
		edits := q.Node.IssueComment.UserContentEdits
		// GitHub da una entrada por edición: la misma cuenta sale tantas veces como haya editado.
		for _, e := range edits.Nodes {
			editor := e.Editor.Login
			if editor == "" {
				editor = "ghost"
			}
			if !seen[editor] {
				seen[editor] = true
				editors = append(editors, editor)
			}
		}
		if !edits.PageInfo.HasNextPage {
			return editors, nil
		}
		vars["cursor"] = new(edits.PageInfo.EndCursor)
	}
}
