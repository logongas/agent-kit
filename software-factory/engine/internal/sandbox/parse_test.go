package sandbox

import (
	"errors"
	"os"
	"path/filepath"
	"testing"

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
