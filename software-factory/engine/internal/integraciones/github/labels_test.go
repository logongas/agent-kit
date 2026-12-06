package github

import (
	"net/http"
	"testing"

	"github.com/google/go-cmp/cmp"
)

// labelPath es la ruta de la etiqueta «agente trabajando», con el espacio escapado.
const labelPath = repoPath + "/labels/agente%20trabajando"

func TestEnsureLabel(t *testing.T) {
	label := readTestdata(t, "label.json") // agente trabajando, D93F0B
	notFound := `{"message": "Not Found", "documentation_url": "https://docs.github.com/rest/issues/labels#get-a-label", "status": "404"}`
	for name, tc := range map[string]struct {
		get   http.HandlerFunc
		color string
		want  []gotRequest
	}{
		"no existe": {respond(http.StatusNotFound, nil, notFound), "D93F0B", []gotRequest{
			{"GET", labelPath, "", ""},
			{"POST", repoPath + "/labels", "", `{"name":"agente trabajando","color":"D93F0B"}` + "\n"},
		}},
		"otro color": {respond(http.StatusOK, nil, label), "0E8A16", []gotRequest{
			{"GET", labelPath, "", ""},
			{"PATCH", labelPath, "", `{"color":"0E8A16"}` + "\n"},
		}},
		"mismo color en minúsculas": {respond(http.StatusOK, nil, label), "d93f0b", []gotRequest{
			{"GET", labelPath, "", ""},
		}},
	} {
		t.Run(name, func(t *testing.T) {
			var reqs []gotRequest
			var c Client = newTestClient(t, record(t, &reqs, func(w http.ResponseWriter, r *http.Request) {
				if r.Method == http.MethodGet {
					tc.get(w, r)
					return
				}
				_, _ = w.Write([]byte(label))
			}))
			if err := c.EnsureLabel(t.Context(), "agente trabajando", tc.color); err != nil {
				t.Fatal(err)
			}
			if diff := cmp.Diff(tc.want, reqs); diff != "" {
				t.Errorf("peticiones (-quiere +da):\n%s", diff)
			}
		})
	}
}

// Sin url.PathEscape, un nombre con %, # o ? rompería la ruta; el espacio de «agente trabajando»
// no lo prueba, porque url.Parse ya lo escapa.
func TestLabelNameEscaped(t *testing.T) {
	const name, escaped = "50% #1?", "50%25%20%231%3F"
	var reqs []gotRequest
	var c Client = newTestClient(t, record(t, &reqs, respond(http.StatusOK, nil, readTestdata(t, "label.json"))))
	if err := c.EnsureLabel(t.Context(), name, "0E8A16"); err != nil { // label.json es D93F0B: hay PATCH
		t.Fatal(err)
	}
	if err := c.RemoveLabel(t.Context(), 7, name); err != nil {
		t.Fatal(err)
	}
	want := []gotRequest{
		{"GET", repoPath + "/labels/" + escaped, "", ""},
		{"PATCH", repoPath + "/labels/" + escaped, "", `{"color":"0E8A16"}` + "\n"},
		{"DELETE", repoPath + "/issues/7/labels/" + escaped, "", ""},
	}
	if diff := cmp.Diff(want, reqs); diff != "" {
		t.Errorf("peticiones (-quiere +da):\n%s", diff)
	}
}

func TestAddLabel(t *testing.T) {
	var reqs []gotRequest
	var c Client = newTestClient(t, record(t, &reqs, respond(http.StatusOK, nil, "["+readTestdata(t, "label.json")+"]")))
	if err := c.AddLabel(t.Context(), 7, "agente trabajando"); err != nil {
		t.Fatal(err)
	}
	want := []gotRequest{{"POST", repoPath + "/issues/7/labels", "", `["agente trabajando"]` + "\n"}}
	if diff := cmp.Diff(want, reqs); diff != "" {
		t.Errorf("peticiones (-quiere +da):\n%s", diff)
	}
}

func TestRemoveLabel(t *testing.T) {
	notFound := `{"message": "Label does not exist", "documentation_url": "https://docs.github.com/rest/issues/labels#remove-a-label-from-an-issue", "status": "404"}`
	for name, tc := range map[string]struct {
		handler http.HandlerFunc
		want    string
	}{
		"quitada":              {respond(http.StatusOK, nil, `[]`), "nil"},
		"el issue no la tiene": {respond(http.StatusNotFound, nil, notFound), "nil"},
		"500":                  {respond(http.StatusInternalServerError, nil, `{"message": "Server Error"}`), "infraestructura"},
	} {
		t.Run(name, func(t *testing.T) {
			var reqs []gotRequest
			var c Client = newTestClient(t, record(t, &reqs, tc.handler))
			err := c.RemoveLabel(t.Context(), 7, "agente trabajando")
			if got := class(err); got != tc.want {
				t.Errorf("clase = %q, quiere %q (error: %v)", got, tc.want, err)
			}
			wantNoToken(t, err)
			want := []gotRequest{{"DELETE", repoPath + "/issues/7/labels/agente%20trabajando", "", ""}}
			if diff := cmp.Diff(want, reqs); diff != "" {
				t.Errorf("peticiones (-quiere +da):\n%s", diff)
			}
		})
	}
}

func TestRemoveLabelEverywhere(t *testing.T) {
	closed := func(number int) map[string]any {
		m := openIssue(t, number, 0)
		m["state"], m["state_reason"] = "closed", "completed"
		return m
	}
	list := pagesOf(t, []any{openIssue(t, 1, 0), closed(2)}, []any{closed(3)})
	var reqs []gotRequest
	var c Client = newTestClient(t, record(t, &reqs, func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet {
			list(w, r)
			return
		}
		_, _ = w.Write([]byte(`[]`))
	}))
	if err := c.RemoveLabelEverywhere(t.Context(), "agente trabajando"); err != nil {
		t.Fatal(err)
	}
	// Todas las páginas antes del primer DELETE: quitando la etiqueta mientras se pagina, la lista
	// encogería y se saltaría issues.
	want := []gotRequest{
		{"GET", repoPath + "/issues", "labels=agente+trabajando&per_page=100&state=all", ""},
		{"GET", repoPath + "/issues", "labels=agente+trabajando&page=2&per_page=100&state=all", ""},
		{"DELETE", repoPath + "/issues/1/labels/agente%20trabajando", "", ""},
		{"DELETE", repoPath + "/issues/2/labels/agente%20trabajando", "", ""},
		{"DELETE", repoPath + "/issues/3/labels/agente%20trabajando", "", ""},
	}
	if diff := cmp.Diff(want, reqs); diff != "" {
		t.Errorf("peticiones (-quiere +da):\n%s", diff)
	}
}
