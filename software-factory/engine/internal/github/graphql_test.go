package github

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/google/go-cmp/cmp"
)

// replies es un handler GraphQL que contesta a cada petición, con 200, el cuerpo siguiente de
// bodies. Una petición de más es un error de la prueba.
func replies(t *testing.T, bodies ...string) http.HandlerFunc {
	next := 0
	return func(w http.ResponseWriter, _ *http.Request) {
		if next >= len(bodies) {
			t.Errorf("llega la petición %d, quiere %d como mucho", next+1, len(bodies))
			w.WriteHeader(http.StatusInternalServerError)
			return
		}
		_, _ = w.Write([]byte(bodies[next]))
		next++
	}
}

// wantGraphQL es una petición GraphQL esperada: trozos que debe llevar el texto de la consulta y
// sus variables, decodificadas de JSON (los números son float64).
type wantGraphQL struct {
	parts []string
	vars  map[string]any
}

// checkGraphQL comprueba que got son las peticiones want: un POST a /graphql por cada una, con el
// cuerpo {"query": ..., "variables": ...} de GraphQL.
func checkGraphQL(t *testing.T, got []gotRequest, want ...wantGraphQL) {
	t.Helper()
	if len(got) != len(want) {
		t.Fatalf("llegan %d peticiones, quiere %d: %v", len(got), len(want), got)
	}
	for i, w := range want {
		req := got[i]
		if req.Method != http.MethodPost || req.Path != "/graphql" {
			t.Errorf("petición %d: %s %s, quiere POST /graphql", i+1, req.Method, req.Path)
		}
		var body struct {
			Query     string
			Variables map[string]any
		}
		if err := json.Unmarshal([]byte(req.Body), &body); err != nil {
			t.Fatalf("petición %d: el cuerpo no es JSON: %v\n%s", i+1, err, req.Body)
		}
		for _, part := range w.parts {
			if !strings.Contains(body.Query, part) {
				t.Errorf("petición %d: la consulta no lleva %q:\n%s", i+1, part, body.Query)
			}
		}
		if diff := cmp.Diff(w.vars, body.Variables); diff != "" {
			t.Errorf("petición %d: variables (-quiere +da):\n%s", i+1, diff)
		}
	}
}
