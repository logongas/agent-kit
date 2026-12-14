package github

import (
	"context"
	"fmt"
)

func (c *client) Account(ctx context.Context) (Account, error) {
	// scopes null (un token que no es clásico) deja Scopes a nil, y [] a una lista vacía.
	var out struct {
		Login  string   `json:"login"`
		ID     int64    `json:"id"`
		Name   string   `json:"name"`
		Scopes []string `json:"scopes"`
	}
	if err := c.issue(ctx, &out, "whoami"); err != nil {
		return Account{}, fmt.Errorf("leer la cuenta del token: %w", err)
	}
	return Account{Login: out.Login, ID: out.ID, Name: out.Name, Scopes: out.Scopes}, nil
}

func (c *client) Permission(ctx context.Context, login string) (string, error) {
	var out struct {
		Permission string `json:"permission"`
	}
	if err := c.issue(ctx, &out, "permission", login); err != nil {
		return "", fmt.Errorf("leer el permiso de %s: %w", login, err)
	}
	return out.Permission, nil
}
