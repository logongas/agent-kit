package github

import (
	"context"
	"fmt"
	"net/http"
	"strings"
)

// Account es la cuenta del token: la de la fábrica.
type Account struct {
	Login  string
	ID     int64
	Name   string
	Scopes []string
}

func (c *client) Account(ctx context.Context) (Account, error) {
	user, resp, err := c.rest.Users.Get(ctx, "")
	if err != nil {
		return Account{}, fmt.Errorf("leer la cuenta del token: %w", classify(err, false))
	}
	return Account{
		Login:  user.GetLogin(),
		ID:     user.GetID(),
		Name:   user.GetName(),
		Scopes: scopes(resp.Header),
	}, nil
}

// scopes lee X-OAuth-Scopes ("repo, project, workflow"). Sin la cabecera es nil (el token no es
// clásico); con la cabecera vacía, un token clásico sin scopes, es una lista vacía.
func scopes(h http.Header) []string {
	values, ok := h[http.CanonicalHeaderKey("X-OAuth-Scopes")]
	if !ok {
		return nil
	}
	list := []string{}
	for _, s := range strings.Split(strings.Join(values, ","), ",") {
		if s = strings.TrimSpace(s); s != "" {
			list = append(list, s)
		}
	}
	return list
}
