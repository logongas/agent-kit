package github

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"
)

func (c *client) EnsureLabel(ctx context.Context, name, color string) error {
	if err := c.issue(ctx, nil, "label", "create", name, "--color", color, "--force"); err != nil {
		return fmt.Errorf("asegurar la etiqueta %q: %w", name, err)
	}
	return nil
}

func (c *client) AddLabel(ctx context.Context, n int, name string) error {
	if err := c.issue(ctx, nil, "edit", strconv.Itoa(n), "--add-label", name); err != nil {
		return fmt.Errorf("poner la etiqueta %q al issue %d: %w", name, n, err)
	}
	return nil
}

func (c *client) RemoveLabel(ctx context.Context, n int, name string) error {
	err := c.issue(ctx, nil, "edit", strconv.Itoa(n), "--remove-label", name)
	// Un 404 es que el issue no existe: que no tenga la etiqueta ya no es error para edit.
	if e, ok := errors.AsType[*PermanentError](err); ok && e.Status == http.StatusNotFound {
		return nil
	}
	if err != nil {
		return fmt.Errorf("quitar la etiqueta %q del issue %d: %w", name, n, err)
	}
	return nil
}

func (c *client) RemoveLabelEverywhere(ctx context.Context, name string) error {
	labeled, err := c.list(ctx, "--state", "all", "--label", name)
	if err != nil {
		return fmt.Errorf("listar los issues con la etiqueta %q: %w", name, err)
	}
	for _, i := range labeled {
		if err := c.RemoveLabel(ctx, i.Number, name); err != nil {
			return err
		}
	}
	return nil
}
