package github

import (
	"context"
	"fmt"
	"net/url"
	"strings"

	gogithub "github.com/google/go-github/v93/github"
)

// Las llamadas de go-github con el nombre de la etiqueta en la ruta (GetLabel, UpdateLabel,
// RemoveLabelForIssue) no lo escapan: sin url.PathEscape, un nombre con %, /, # o ? rompería la
// ruta (un espacio o una ñ no: url.Parse los escapa solo).

func (c *client) EnsureLabel(ctx context.Context, name, color string) error {
	label, _, err := c.rest.Issues.GetLabel(ctx, c.repo.Owner, c.repo.Name, url.PathEscape(name))
	switch {
	case isNotFound(err):
		_, _, err = c.rest.Issues.CreateLabel(ctx, c.repo.Owner, c.repo.Name,
			gogithub.CreateIssueLabelRequest{Name: name, Color: &color})
		if err != nil {
			return fmt.Errorf("crear la etiqueta %q: %w", name, classify(err, false))
		}
		return nil
	case err != nil:
		return fmt.Errorf("leer la etiqueta %q: %w", name, classify(err, false))
	case strings.EqualFold(label.GetColor(), color): // GitHub puede devolverlo en minúsculas
		return nil
	}
	_, _, err = c.rest.Issues.UpdateLabel(ctx, c.repo.Owner, c.repo.Name, url.PathEscape(name),
		gogithub.UpdateIssueLabelRequest{Color: &color})
	if err != nil {
		return fmt.Errorf("cambiar el color de la etiqueta %q: %w", name, classify(err, false))
	}
	return nil
}

func (c *client) AddLabel(ctx context.Context, n int, name string) error {
	_, _, err := c.rest.Issues.AddLabelsToIssue(ctx, c.repo.Owner, c.repo.Name, n, []string{name})
	if err != nil {
		return fmt.Errorf("poner la etiqueta %q al issue %d: %w", name, n, classify(err, false))
	}
	return nil
}

func (c *client) RemoveLabel(ctx context.Context, n int, name string) error {
	_, err := c.rest.Issues.RemoveLabelForIssue(ctx, c.repo.Owner, c.repo.Name, n, url.PathEscape(name))
	if err != nil && !isNotFound(err) {
		return fmt.Errorf("quitar la etiqueta %q del issue %d: %w", name, n, classify(err, false))
	}
	return nil
}

func (c *client) RemoveLabelEverywhere(ctx context.Context, name string) error {
	// Primero todas las páginas y después se quita: quitándola mientras se pagina, la lista de
	// GitHub encoge y la paginación por page se saltaría issues.
	labeled, err := allPages(func(page gogithub.ListOptions) ([]*gogithub.Issue, *gogithub.Response, error) {
		return c.rest.Issues.ListByRepo(ctx, c.repo.Owner, c.repo.Name, &gogithub.IssueListByRepoOptions{
			Labels:      []string{name},
			State:       "all",
			ListOptions: page,
		})
	})
	if err != nil {
		return fmt.Errorf("listar los issues con la etiqueta %q: %w", name, classify(err, false))
	}
	for _, i := range labeled {
		if err := c.RemoveLabel(ctx, i.GetNumber(), name); err != nil {
			return err
		}
	}
	return nil
}
