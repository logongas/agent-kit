package github

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"testing"
)

// repoPath es la ruta REST del repositorio del cliente de prueba (dueño/repo) tal como llega al
// servidor: con la ñ escapada.
const repoPath = "/repos/due%C3%B1o/repo"

// readTestdata devuelve el contenido de testdata/name, una respuesta grabada de GitHub.
func readTestdata(t *testing.T, name string) string {
	t.Helper()
	data, err := os.ReadFile(filepath.Clean(filepath.Join("testdata", name)))
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}

// fixture devuelve testdata/name decodificado, para cambiarle campos antes de servirlo.
func fixture(t *testing.T, name string) map[string]any {
	t.Helper()
	var m map[string]any
	if err := json.Unmarshal([]byte(readTestdata(t, name)), &m); err != nil {
		t.Fatal(err)
	}
	return m
}

// jsonOf es v en JSON.
func jsonOf(t *testing.T, v any) string {
	data, err := json.Marshal(v)
	if err != nil {
		t.Errorf("pasar a JSON: %v", err)
	}
	return string(data)
}

// gotRequest es una petición que ha llegado al servidor de prueba, con la ruta escapada.
type gotRequest struct {
	Method, Path, Query, Body string
}

// record es un handler que apunta cada petición en reqs y contesta con next.
func record(t *testing.T, reqs *[]gotRequest, next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		body, err := io.ReadAll(r.Body)
		if err != nil {
			t.Errorf("leer el cuerpo de la petición: %v", err)
		}
		*reqs = append(*reqs, gotRequest{r.Method, r.URL.EscapedPath(), r.URL.RawQuery, string(body)})
		next(w, r)
	}
}

// pagesOf es un handler que sirve en JSON la página del parámetro page (sin él, la primera) de
// pages, con la cabecera Link a la siguiente como GitHub.
func pagesOf(t *testing.T, pages ...[]any) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		page := 1
		if p := r.URL.Query().Get("page"); p != "" {
			page, _ = strconv.Atoi(p)
		}
		if page < 1 || page > len(pages) {
			t.Errorf("piden la página %q, quiere de 1 a %d", r.URL.Query().Get("page"), len(pages))
			w.WriteHeader(http.StatusNotFound)
			return
		}
		if page < len(pages) {
			q := r.URL.Query()
			q.Set("page", strconv.Itoa(page+1))
			w.Header().Set("Link", fmt.Sprintf(`<http://%s%s?%s>; rel="next"`, r.Host, r.URL.EscapedPath(), q.Encode()))
		}
		_, _ = w.Write([]byte(jsonOf(t, pages[page-1])))
	}
}
