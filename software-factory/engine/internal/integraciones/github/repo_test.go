package github

import (
	"net/http"
	"testing"
)

func TestPermission(t *testing.T) {
	for name, tc := range map[string]struct {
		handler   http.HandlerFunc
		want      string
		wantClass string
	}{
		"admin":                {respond(http.StatusOK, nil, readTestdata(t, "permission.json")), "admin", "nil"},
		"cuenta que no existe": {respond(http.StatusNotFound, nil, readTestdata(t, "permission-not-user.json")), "none", "nil"},
		"500":                  {respond(http.StatusInternalServerError, nil, `{"message": "Server Error"}`), "", "infraestructura"},
	} {
		t.Run(name, func(t *testing.T) {
			var path string
			var c Client = newTestClient(t, func(w http.ResponseWriter, r *http.Request) {
				path = r.URL.EscapedPath()
				tc.handler(w, r)
			})
			got, err := c.Permission(t.Context(), "autora")
			if got != tc.want || class(err) != tc.wantClass {
				t.Errorf("Permission = %q, %v; quiere %q con clase %s", got, err, tc.want, tc.wantClass)
			}
			wantNoToken(t, err)
			if want := repoPath + "/collaborators/autora/permission"; path != want {
				t.Errorf("ruta = %q, quiere %q", path, want)
			}
		})
	}
}

func TestBranchExists(t *testing.T) {
	for name, tc := range map[string]struct {
		handler   http.HandlerFunc
		want      bool
		wantClass string
	}{
		"existe":    {respond(http.StatusOK, nil, readTestdata(t, "ref.json")), true, "nil"},
		"no existe": {respond(http.StatusNotFound, nil, `{"message": "Not Found", "status": "404"}`), false, "nil"},
		"422":       {respond(http.StatusUnprocessableEntity, nil, `{"message": "Invalid request"}`), false, "permanente 422: Invalid request"},
	} {
		t.Run(name, func(t *testing.T) {
			var path string
			var c Client = newTestClient(t, func(w http.ResponseWriter, r *http.Request) {
				path = r.URL.EscapedPath()
				tc.handler(w, r)
			})
			got, err := c.BranchExists(t.Context(), "issue-12")
			if got != tc.want || class(err) != tc.wantClass {
				t.Errorf("BranchExists = %v, %v; quiere %v con clase %s", got, err, tc.want, tc.wantClass)
			}
			wantNoToken(t, err)
			if want := repoPath + "/git/ref/heads/issue-12"; path != want {
				t.Errorf("ruta = %q, quiere %q", path, want)
			}
		})
	}
}

func TestBranchExistsEscapesSegments(t *testing.T) {
	var path string
	ref := readTestdata(t, "ref.json")
	var c Client = newTestClient(t, func(w http.ResponseWriter, r *http.Request) {
		path = r.URL.EscapedPath()
		_, _ = w.Write([]byte(ref))
	})
	if _, err := c.BranchExists(t.Context(), "feat/issue#12"); err != nil {
		t.Fatal(err)
	}
	// Las / separan segmentos y no se escapan; el # de un segmento, sí.
	if want := repoPath + "/git/ref/heads/feat/issue%2312"; path != want {
		t.Errorf("ruta = %q, quiere %q", path, want)
	}
}
