package github

import (
	"net/http"
	"testing"

	"github.com/google/go-cmp/cmp"
)

func TestAccount(t *testing.T) {
	c := newTestClient(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/user" {
			t.Errorf("ruta = %q, quiere /user", r.URL.Path)
		}
		if r.Header.Get("Authorization") != "Bearer "+token {
			t.Errorf("Authorization = %q, quiere el token", r.Header.Get("Authorization"))
		}
		w.Header().Set("X-OAuth-Scopes", "repo, project, workflow, read:org")
		_, _ = w.Write([]byte(`{"login": "fabrica", "id": 42, "name": "La Fábrica"}`))
	})
	got, err := c.Account(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	want := Account{Login: "fabrica", ID: 42, Name: "La Fábrica", Scopes: []string{"repo", "project", "workflow", "read:org"}}
	if diff := cmp.Diff(want, got); diff != "" {
		t.Errorf("Account (-quiere +da):\n%s", diff)
	}
}

func TestAccountScopes(t *testing.T) {
	for name, tc := range map[string]struct {
		header []string // nil: sin cabecera
		want   []string
	}{
		"sin cabecera":     {nil, nil},
		"cabecera vacía":   {[]string{""}, []string{}},
		"varias cabeceras": {[]string{"repo, project", "workflow"}, []string{"repo", "project", "workflow"}},
	} {
		t.Run(name, func(t *testing.T) {
			c := newTestClient(t, func(w http.ResponseWriter, _ *http.Request) {
				for _, v := range tc.header {
					w.Header().Add("X-OAuth-Scopes", v)
				}
				_, _ = w.Write([]byte(`{"login": "fabrica"}`))
			})
			got, err := c.Account(t.Context())
			if err != nil {
				t.Fatal(err)
			}
			// cmp distingue nil de una lista vacía.
			if diff := cmp.Diff(tc.want, got.Scopes); diff != "" {
				t.Errorf("Scopes (-quiere +da):\n%s", diff)
			}
		})
	}
}
