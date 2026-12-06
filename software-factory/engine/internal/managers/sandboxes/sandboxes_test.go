package sandboxes

import (
	"context"
	"errors"
	"regexp"
	"strings"
	"testing"

	"github.com/google/go-cmp/cmp"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/sbx"
)

// Los nombres de la prueba: el prefijo de la factoría y su clon.
const (
	testPrefix    = "ejemplo-proyecto-0a1b2c-"
	testWorkspace = "/srv/factoria/clon"
)

// listClient es un sbx.Client que solo responde a List: lo demás es nil y falla si se llama.
type listClient struct {
	sbx.Client
	infos []sbx.Info
	err   error
}

func (c listClient) List(context.Context) ([]sbx.Info, error) { return c.infos, c.err }

// listed son los sandboxes de sbx/testdata/sbx-ls.json (más uno sin workspaces): además de los dos
// de la factoría, uno con su prefijo y otro clon, uno de otra factoría con el mismo clon
// y uno de la persona. El parado tiene el clon con «/» al final.
func listed() []sbx.Info {
	return []sbx.Info{
		{Name: testPrefix + "issue-3", Workspaces: []string{"/srv/otra-factoria/clon"}, Running: true},
		{Name: "otro-repo-9f8e7d-issue-1", Workspaces: []string{testWorkspace}, Running: true},
		{Name: testPrefix + "issue-1", Workspaces: []string{testWorkspace}, Running: true},
		{Name: testPrefix + "verificar-main", Workspaces: []string{testWorkspace + "/"}, Running: false},
		{Name: "claude-ejemplo", Workspaces: []string{"/srv/proyectos/ejemplo"}, Running: true},
		{Name: testPrefix + "issue-4"}, // sin workspaces
	}
}

func TestOurs(t *testing.T) {
	want := []sbx.Info{
		{Name: testPrefix + "issue-1", Workspaces: []string{testWorkspace}, Running: true},
		{Name: testPrefix + "verificar-main", Workspaces: []string{testWorkspace + "/"}, Running: false},
	}
	for _, ws := range []string{testWorkspace, testWorkspace + "/"} {
		s := New(listClient{infos: listed()}, testPrefix, ws, nil)
		got, err := s.Ours(t.Context())
		if err != nil {
			t.Fatal(err)
		}
		if diff := cmp.Diff(want, got); diff != "" {
			t.Errorf("Ours con el clon %q (-quiere +hay):\n%s", ws, diff)
		}
	}
}

func TestOursEmpty(t *testing.T) {
	got, err := New(listClient{}, testPrefix, testWorkspace, nil).Ours(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 0 {
		t.Errorf("Ours sin sandboxes = %v, quiere ninguno", got)
	}
}

func TestOursListFails(t *testing.T) {
	_, err := New(listClient{err: sbx.ErrUnavailable}, testPrefix, testWorkspace, nil).Ours(t.Context())
	if !errors.Is(err, sbx.ErrUnavailable) {
		t.Errorf("Ours con List fallando: %v, quiere ErrUnavailable", err)
	}
}

// setUpScript no fuerza nada, como los guiones de git de sbx: sin -f, --force*, + en un refspec,
// branch -D ni switch -C.
func TestSetUpScriptForcesNothing(t *testing.T) {
	shortF := regexp.MustCompile(`^-[a-zA-Z]*f`)
	for _, word := range strings.Fields(setUpScript) {
		word = strings.Trim(word, `"'`)
		if shortF.MatchString(word) || strings.HasPrefix(word, "--force") || strings.HasPrefix(word, "+") {
			t.Errorf("setUpScript lleva %q", word)
		}
	}
}
