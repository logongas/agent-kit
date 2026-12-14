package github

import "testing"

func TestEnsureLabel(t *testing.T) {
	c, run := newTestClient(t, ok(`{"color":"ff0000","name":"mi etiqueta"}`))
	if err := c.EnsureLabel(t.Context(), "mi etiqueta", "ff0000"); err != nil {
		t.Fatal(err)
	}
	wantArgs(t, run, issueArgs("label", "create", "mi etiqueta", "--color", "ff0000", "--force"))

	c, _ = newTestClient(t, failed(4, "Resource not accessible (HTTP 403)"))
	if err := c.EnsureLabel(t.Context(), "x", "ff0000"); class(err) != "permanente 403" {
		t.Errorf("err = %v, quiere un 403", err)
	}
}

func TestAddLabel(t *testing.T) {
	c, run := newTestClient(t, ok(`{}`))
	if err := c.AddLabel(t.Context(), 12, "x"); err != nil {
		t.Fatal(err)
	}
	wantArgs(t, run, issueArgs("edit", "12", "--add-label", "x"))

	c, _ = newTestClient(t, failed(3, "Not Found (HTTP 404)"))
	if err := c.AddLabel(t.Context(), 12, "x"); class(err) != "permanente 404" {
		t.Errorf("err = %v, quiere un 404", err)
	}
}

func TestRemoveLabel(t *testing.T) {
	for name, tc := range map[string]struct {
		reply reply
		want  string
	}{
		"quitada":             {ok(`{}`), "nil"},
		"issue que no existe": {failed(3, "Not Found (HTTP 404)"), "nil"},
		"500":                 {failed(1, "Server Error (HTTP 500)"), "infraestructura"},
		"403":                 {failed(4, "Forbidden (HTTP 403)"), "permanente 403"},
	} {
		t.Run(name, func(t *testing.T) {
			c, run := newTestClient(t, tc.reply)
			if err := c.RemoveLabel(t.Context(), 12, "x"); class(err) != tc.want {
				t.Errorf("err = %v, quiere %s", err, tc.want)
			}
			wantArgs(t, run, issueArgs("edit", "12", "--remove-label", "x"))
		})
	}
}

func TestRemoveLabelEverywhere(t *testing.T) {
	c, run := newTestClient(t, ok(`[{"number":3},{"number":9}]`), ok(`{}`), failed(3, "Not Found (HTTP 404)"))
	if err := c.RemoveLabelEverywhere(t.Context(), "x"); err != nil {
		t.Fatal(err)
	}
	wantArgs(t, run,
		issueArgs("list", "--state", "all", "--label", "x", "--limit", "0"),
		issueArgs("edit", "3", "--remove-label", "x"),
		issueArgs("edit", "9", "--remove-label", "x"))

	c, _ = newTestClient(t, ok(`[{"number":3},{"number":9}]`), failed(1, "Server Error (HTTP 500)"))
	if err := c.RemoveLabelEverywhere(t.Context(), "x"); class(err) != "infraestructura" {
		t.Errorf("err = %v: el fallo al quitarla de un issue para", err)
	}

	c, _ = newTestClient(t, failed(1, "Server Error (HTTP 500)"))
	if err := c.RemoveLabelEverywhere(t.Context(), "x"); class(err) != "infraestructura" {
		t.Errorf("err = %v, quiere infraestructura", err)
	}
}
