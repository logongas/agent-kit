package github

import (
	"reflect"
	"testing"
)

func TestAccount(t *testing.T) {
	for name, tc := range map[string]struct {
		stdout string
		want   Account
	}{
		"token clásico": {
			`{"id":7,"login":"fabrica","name":"La fábrica","scopes":["repo","project"]}`,
			Account{Login: "fabrica", ID: 7, Name: "La fábrica", Scopes: []string{"repo", "project"}},
		},
		"token clásico sin scopes": {
			`{"login":"fabrica","id":7,"name":null,"scopes":[]}`,
			Account{Login: "fabrica", ID: 7, Scopes: []string{}},
		},
		"token de grano fino": {
			`{"login":"fabrica","id":7,"name":null,"scopes":null}`,
			Account{Login: "fabrica", ID: 7},
		},
	} {
		t.Run(name, func(t *testing.T) {
			c, run := newTestClient(t, ok(tc.stdout))
			got, err := c.Account(t.Context())
			if err != nil || !reflect.DeepEqual(got, tc.want) {
				t.Errorf("Account = %#v, %v; quiere %#v", got, err, tc.want)
			}
			wantArgs(t, run, issueArgs("whoami"))
		})
	}
}

func TestPermission(t *testing.T) {
	c, run := newTestClient(t, ok(`{"login":"autora","permission":"write"}`))
	got, err := c.Permission(t.Context(), "autora")
	if err != nil || got != "write" {
		t.Errorf("Permission = %q, %v", got, err)
	}
	wantArgs(t, run, issueArgs("permission", "autora"))

	c, _ = newTestClient(t, failed(3, "Not Found (HTTP 404)"))
	if got, err := c.Permission(t.Context(), "autora"); got != "" || class(err) != "permanente 404" {
		t.Errorf("Permission = %q, %v; quiere un 404", got, err)
	}
}
