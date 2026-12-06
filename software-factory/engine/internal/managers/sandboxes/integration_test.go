//go:build integration

package sandboxes

import (
	"context"
	"encoding/json"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/sbx"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/config"
)

// Las pruebas de integración lanzan sbx de verdad y solo crean y borran sandboxes con el prefijo
// de itRepo («sfit-t20-<hash>-»): nunca tocan otro sandbox ni otra regla de red. Se lanzan con
//
//	SF_IT_SBX=1 go test -tags integration ./engine/internal/managers/sandboxes/...
//
// y necesitan el daemon de sbx en marcha y la imagen itTemplate ya bajada (se crea con --pull never).
var itRepo = github.Repo{Owner: "sfit", Name: "t20"}

const (
	itTemplate = "docker/sandbox-templates:claude-code"
	itLimit    = 5 * time.Minute // el de cada orden sbx que lanza la prueba
)

// requireSbx salta la prueba salvo con SF_IT_SBX=1, y devuelve el prefijo de prueba.
func requireSbx(t *testing.T) string {
	t.Helper()
	if os.Getenv("SF_IT_SBX") != "1" {
		t.Skip("sin SF_IT_SBX=1")
	}
	prefix := Prefix(config.Slug(itRepo))
	if !strings.HasPrefix(prefix, "sfit-t20-") {
		t.Fatalf("prefijo de prueba %q, quiere uno que empiece por sfit-t20-", prefix)
	}
	return prefix
}

// newSandboxes devuelve los sandboxes de itRepo sobre el clon ws, con sbx de verdad.
func newSandboxes(ws string, hosts []string) Sandboxes {
	return New(sbx.New(proc.New(), ws), Prefix(config.Slug(itRepo)), ws, hosts)
}

// sbxIT lanza sbx --no-input args, sin entrada, y devuelve su salida.
func sbxIT(ctx context.Context, args ...string) ([]byte, error) {
	res, err := proc.New().Run(ctx, proc.Cmd{
		Name:  "sbx",
		Args:  append([]string{"--no-input"}, args...),
		Limit: itLimit,
		Grace: 10 * time.Second,
	})
	return res.Stdout, err
}

// create crea el sandbox name sobre ws y registra antes su borrado (removeAtEnd). Devuelve el
// error de sbx create.
func create(t *testing.T, s Sandboxes, name, ws string) error {
	t.Helper()
	removeAtEnd(t, s, name)
	_, err := sbxIT(t.Context(), "create", "--name", name, "-t", itTemplate, "--pull", "never",
		"--no-progress", "claude", ws)
	return err
}

// removeAtEnd registra el borrado del sandbox name, que corre aunque falle la prueba y comprueba
// que ya no está. Se llama antes de crearlo, y solo con nombres del prefijo de prueba.
func removeAtEnd(t *testing.T, s Sandboxes, name string) {
	t.Helper()
	prefix := Prefix(config.Slug(itRepo))
	if !strings.HasPrefix(name, prefix) {
		t.Fatalf("la prueba solo crea sandboxes con el prefijo %q, no %q", prefix, name)
	}
	t.Cleanup(func() {
		// t.Context() ya está cancelado al limpiar.
		ctx, cancel := context.WithTimeout(context.Background(), 2*itLimit)
		defer cancel()
		if err := s.Remove(ctx, name); err != nil {
			t.Errorf("borrar %s al acabar: %v", name, err)
			return
		}
		if exists, err := s.Exists(ctx, name); err != nil || exists {
			t.Errorf("%s tras borrarlo al acabar: existe %v, error %v", name, exists, err)
		}
	})
}

// rulesOf devuelve los ids de todas las reglas de sbx policy ls --json global que son del sandbox
// name, sean del tipo que sean.
func rulesOf(t *testing.T, name string) []string {
	t.Helper()
	data, err := sbxIT(t.Context(), "policy", "ls", "--json")
	if err != nil {
		t.Fatal(err)
	}
	var policy struct {
		Rules []struct {
			ID        string `json:"id"`
			AppliesTo string `json:"applies_to"`
		} `json:"rules"`
	}
	if err := json.Unmarshal(data, &policy); err != nil {
		t.Fatal(err)
	}
	var ids []string
	for _, r := range policy.Rules {
		if r.AppliesTo == "sandbox:"+name {
			ids = append(ids, r.ID)
		}
	}
	return ids
}

// El límite de nombres de sbx es maxName: crea uno de maxName caracteres y no uno de maxName+1.
func TestNameLimitIT(t *testing.T) {
	prefix := requireSbx(t)
	ws := t.TempDir()
	s := newSandboxes(ws, nil)
	longest := VerifyName(prefix, strings.Repeat("a", maxName))
	if len(longest) != maxName {
		t.Fatalf("%q tiene %d caracteres, quiere %d", longest, len(longest), maxName)
	}
	if err := create(t, s, longest, ws); err != nil {
		t.Errorf("crear %s, de %d caracteres: %v", longest, len(longest), err)
	}
	tooLong := longest + "a"
	if err := create(t, s, tooLong, ws); err == nil {
		t.Errorf("sbx ha creado %s, de %d caracteres", tooLong, len(tooLong))
	}
}
