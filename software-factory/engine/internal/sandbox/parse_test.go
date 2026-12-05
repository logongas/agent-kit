package sandbox

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/google/go-cmp/cmp"
)

// Los nombres de testdata: el prefijo de la factoría, su clon y el sandbox con reglas de red.
const (
	testPrefix    = "ejemplo-proyecto-0a1b2c-"
	testWorkspace = "/srv/factoria/clon"
	testSandbox   = testPrefix + "issue-1"
)

func readTestdata(t *testing.T, name string) []byte {
	t.Helper()
	data, err := os.ReadFile(filepath.Clean(filepath.Join("testdata", name)))
	if err != nil {
		t.Fatal(err)
	}
	return data
}

// testdata/sbx-ls.json tiene, además de los dos de la factoría, uno con su prefijo y otro clon, uno
// de otra factoría con el mismo clon y uno de la persona. El parado tiene el clon con «/» al final.
func TestOurs(t *testing.T) {
	want := []Info{
		{Name: testPrefix + "issue-1", Workspaces: []string{testWorkspace}, Running: true},
		{Name: testPrefix + "verificar-main", Workspaces: []string{testWorkspace + "/"}, Running: false},
	}
	for _, ws := range []string{testWorkspace, testWorkspace + "/"} {
		got, err := ours(readTestdata(t, "sbx-ls.json"), testPrefix, ws)
		if err != nil {
			t.Fatal(err)
		}
		if diff := cmp.Diff(want, got); diff != "" {
			t.Errorf("ours con el clon %q (-quiere +hay):\n%s", ws, diff)
		}
	}
}

func TestOursEmpty(t *testing.T) {
	got, err := ours([]byte("null"), testPrefix, testWorkspace)
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 0 {
		t.Errorf("ours de null = %v, quiere ninguno", got)
	}
	all, err := parseList([]byte("[]"))
	if err != nil {
		t.Fatal(err)
	}
	if len(all) != 0 {
		t.Errorf("parseList de [] = %v, quiere ninguno", all)
	}
}

func TestParseListAll(t *testing.T) {
	all, err := parseList(readTestdata(t, "sbx-ls.json"))
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, info := range all {
		names = append(names, info.Name)
	}
	want := []string{
		testPrefix + "issue-3", "otro-repo-9f8e7d-issue-1", testPrefix + "issue-1",
		testPrefix + "verificar-main", "claude-ejemplo",
	}
	if diff := cmp.Diff(want, names); diff != "" {
		t.Errorf("parseList (-quiere +hay):\n%s", diff)
	}
}

func TestParseBroken(t *testing.T) {
	broken := []byte(`[{"name": "a"`)
	if _, err := ours(broken, testPrefix, testWorkspace); !errors.Is(err, ErrUnavailable) {
		t.Errorf("ours de un JSON roto: %v, quiere ErrUnavailable", err)
	}
	if _, err := parseList(broken); !errors.Is(err, ErrUnavailable) {
		t.Errorf("parseList de un JSON roto: %v, quiere ErrUnavailable", err)
	}
	if _, err := networkRules(broken, testSandbox); !errors.Is(err, ErrUnavailable) {
		t.Errorf("networkRules de un JSON roto: %v, quiere ErrUnavailable", err)
	}
}

// testdata/sbx-policy-ls.json tiene, además de una allow y una deny añadidas al sandbox, una
// regla global, una del kit del sandbox (no editable), una de otro sandbox cuyo nombre empieza
// igual y una de ficheros.
func TestNetworkRules(t *testing.T) {
	data := readTestdata(t, "sbx-policy-ls.json")
	got, err := networkRules(data, testSandbox)
	if err != nil {
		t.Fatal(err)
	}
	want := []rule{
		{ID: "rule-allow-1", Decision: "allow", Resources: []string{"example.com"}},
		{ID: "rule-deny-1", Decision: "deny", Resources: []string{"example.net"}},
	}
	if diff := cmp.Diff(want, got); diff != "" {
		t.Errorf("networkRules (-quiere +hay):\n%s", diff)
	}

	got, err = networkRules(data, testPrefix+"issue-9")
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 0 {
		t.Errorf("networkRules de un sandbox sin reglas = %v, quiere ninguna", got)
	}
}

// testdata/sbx-secret-ls.json tiene la forma de la salida de sbx secret ls -g --json de sbx 0.55,
// con anthropic y otro servicio inventado.
func TestParseSecrets(t *testing.T) {
	got, err := parseSecrets(readTestdata(t, "sbx-secret-ls.json"))
	if err != nil {
		t.Fatal(err)
	}
	if diff := cmp.Diff([]string{"anthropic", "ejemplo-servicio"}, got); diff != "" {
		t.Errorf("parseSecrets (-quiere +hay):\n%s", diff)
	}
	if _, err := parseSecrets([]byte(`{"secrets": [`)); !errors.Is(err, ErrUnavailable) {
		t.Errorf("parseSecrets de un JSON roto: %v, quiere ErrUnavailable", err)
	}
}

// testdata/sbx-template-ls.json tiene la forma de la salida de sbx template ls --json de sbx 0.55:
// la primera plantilla tiene un created_at ilegible, y hay dos etiquetas del mismo repositorio con
// fechas distintas.
func TestTemplateCreated(t *testing.T) {
	data := readTestdata(t, "sbx-template-ls.json")
	for _, c := range []struct {
		tag  string
		want string // la fecha, o "" si no está
	}{
		{"software-factory-ejemplo:0123456789ab", "2026-11-30T09:57:26Z"},
		{"docker.io/library/software-factory-ejemplo:0123456789ab", "2026-11-30T09:57:26Z"},
		{"software-factory-ejemplo:89abcdef0123", "2026-11-20T08:00:00Z"},
		{"docker/sandbox-templates:claude-code", "2026-11-15T12:30:00Z"},
		{"software-factory-ejemplo:ffffffffffff", ""},
		{"software-factory-ejemplo", ""},
		{"no-existe:0123456789ab", ""},
	} {
		got, ok, err := templateCreated(data, c.tag)
		if err != nil {
			t.Errorf("templateCreated(%s): %v", c.tag, err)
			continue
		}
		if c.want == "" {
			if ok {
				t.Errorf("templateCreated(%s) = %v, true; quiere que no esté", c.tag, got)
			}
			continue
		}
		want, err := time.Parse(time.RFC3339, c.want)
		if err != nil {
			t.Fatal(err)
		}
		if !ok || !got.Equal(want) {
			t.Errorf("templateCreated(%s) = %v, %v; quiere %v, true", c.tag, got, ok, want)
		}
	}
}

func TestTemplateCreatedBroken(t *testing.T) {
	if _, ok, err := templateCreated(readTestdata(t, "sbx-template-ls.json"), "software-factory-roto:1"); !errors.Is(err, ErrUnavailable) || ok {
		t.Errorf("templateCreated con created_at ilegible = %v, %v; quiere ErrUnavailable", ok, err)
	}
	if _, _, err := templateCreated([]byte(`[{"repository": `), "a:b"); !errors.Is(err, ErrUnavailable) {
		t.Errorf("templateCreated de un JSON roto: %v, quiere ErrUnavailable", err)
	}
	if _, ok, err := templateCreated([]byte("[]"), "a:b"); err != nil || ok {
		t.Errorf("templateCreated de [] = %v, %v; quiere que no esté, sin error", ok, err)
	}
}

func TestImageRef(t *testing.T) {
	for _, c := range []struct{ ref, repo, tag string }{
		{"factoria-x:v1", "docker.io/library/factoria-x", "v1"},
		{"factoria-x", "docker.io/library/factoria-x", "latest"},
		{"usuario/imagen:v2", "docker.io/usuario/imagen", "v2"},
		{"usuario/imagen", "docker.io/usuario/imagen", "latest"},
		{"registro.ejemplo.com/equipo/imagen:v3", "registro.ejemplo.com/equipo/imagen", "v3"},
		{"docker.io/library/factoria-x:v1", "docker.io/library/factoria-x", "v1"},
		{"localhost:5000/x:y", "localhost:5000/x", "y"},
		{"localhost:5000/x", "localhost:5000/x", "latest"},
		{"localhost/x:y", "localhost/x", "y"},
	} {
		if repo, tag := imageRef(c.ref); repo != c.repo || tag != c.tag {
			t.Errorf("imageRef(%s) = %s, %s; quiere %s, %s", c.ref, repo, tag, c.repo, c.tag)
		}
	}
}
