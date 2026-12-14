package github

import (
	"context"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
)

func (c *client) Comments(ctx context.Context, n int) ([]Comment, error) {
	var out struct {
		Comments []struct {
			ID        int64     `json:"id"`
			NodeID    string    `json:"node_id"`
			Author    string    `json:"author"`
			Body      string    `json:"body"`
			URL       string    `json:"url"`
			CreatedAt time.Time `json:"created_at"`
		} `json:"comments"`
	}
	if err := c.issue(ctx, &out, "view", strconv.Itoa(n), "--comments"); err != nil {
		return nil, fmt.Errorf("leer los comentarios del issue %d: %w", n, err)
	}
	comments := make([]Comment, 0, len(out.Comments))
	for _, cm := range out.Comments {
		comments = append(comments, Comment{
			ID:      cm.ID,
			NodeID:  cm.NodeID,
			Author:  cm.Author,
			Body:    cm.Body,
			URL:     cm.URL,
			Created: cm.CreatedAt,
		})
	}
	return comments, nil
}

func (c *client) Comment(ctx context.Context, n int, body string) (string, error) {
	var out struct {
		URL string `json:"url"`
	}
	// El cuerpo va por stdin: no tiene el tope de un argumento ni se ve en ps.
	cmd := proc.Cmd{
		Name:  c.cmds.Issue,
		Args:  []string{"comment", strconv.Itoa(n), "--body-file", "-"},
		Stdin: strings.NewReader(body),
	}
	if err := c.call(ctx, cmd, false, &out); err != nil {
		return "", fmt.Errorf("comentar en el issue %d: %w", n, err)
	}
	return out.URL, nil
}

func (c *client) Editors(ctx context.Context, commentNodeID string) ([]string, error) {
	var out struct {
		Editors []string `json:"editors"`
	}
	if err := c.issue(ctx, &out, "comment-editors", commentNodeID); err != nil {
		return nil, fmt.Errorf("leer quién ha editado el comentario %s: %w", commentNodeID, err)
	}
	return out.Editors, nil
}
