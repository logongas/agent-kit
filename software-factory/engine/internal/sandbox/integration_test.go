//go:build integration

package sandbox

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/config"
	"github.com/logongas/agent-kit/software-factory/engine/internal/proc"
)

// Las pruebas de integración lanzan sbx de verdad y solo crean y borran sandboxes con el prefijo
// de itRepo («sfit-t20-<hash>-»): nunca tocan otro sandbox ni otra regla de red. Se lanzan con
//
//	SF_IT_SBX=1 go test -tags integration ./engine/internal/sandbox/...
//
// y necesitan el daemon de sbx en marcha y la imagen itTemplate ya bajada (se crea con --pull never).
var itRepo = config.Repo{Owner: "sfit", Name: "t20"}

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
	prefix := Prefix(itRepo)
	if !strings.HasPrefix(prefix, "sfit-t20-") {
		t.Fatalf("prefijo de prueba %q, quiere uno que empiece por sfit-t20-", prefix)
	}
	return prefix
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
	prefix := Prefix(itRepo)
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

// running dice si el sandbox name de la factoría de s está en marcha según Ours.
func running(t *testing.T, s Sandboxes, name string) bool {
	t.Helper()
	infos, err := s.Ours(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	for _, info := range infos {
		if info.Name == name {
			return info.Running
		}
	}
	t.Fatalf("Ours no da %s: %v", name, infos)
	return false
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

// run lanza args en el sandbox name con el límite limit y devuelve su Exit.
func run(t *testing.T, s Sandboxes, name string, limit time.Duration, args ...string) (Exit, error) {
	t.Helper()
	var out, errw bytes.Buffer
	exit, err := s.Run(t.Context(), name, limit, &out, &errw, args...)
	t.Logf("%s %v: %+v, %v\nsalida: %s\nerror: %s", name, args, exit, err, out.String(), errw.String())
	return exit, err
}

// TestSandboxesIT crea un sandbox y lo usa en orden en los subtests: crearlo cuesta unos segundos.
func TestSandboxesIT(t *testing.T) {
	prefix := requireSbx(t)
	ws := t.TempDir()
	s := New(proc.New(), itRepo, ws, nil)
	name := IssueName(prefix, 1)
	if err := create(t, s, name, ws); err != nil {
		t.Fatalf("crear %s: %v", name, err)
	}

	t.Run("Exists", func(t *testing.T) {
		if exists, err := s.Exists(t.Context(), name); err != nil || !exists {
			t.Errorf("Exists = %v, %v; quiere true", exists, err)
		}
	})
	t.Run("RunTrue", func(t *testing.T) {
		if exit, err := run(t, s, name, time.Minute, "true"); err != nil || exit.Code != 0 || exit.TimedOut {
			t.Errorf("Run true = %+v, %v; quiere 0", exit, err)
		}
	})
	t.Run("RunKill", func(t *testing.T) {
		if exit, err := run(t, s, name, time.Minute, "sh", "-c", "kill -9 $$"); err != nil || exit.Code != 137 || exit.TimedOut {
			t.Errorf("Run kill -9 = %+v, %v; quiere 137 sin TimedOut", exit, err)
		}
	})
	t.Run("RunTimeout", func(t *testing.T) { testTimeout(t, s, name) })
	t.Run("Wake", func(t *testing.T) {
		if err := s.Wake(t.Context(), name); err != nil {
			t.Fatal(err)
		}
		if !running(t, s, name) {
			t.Error("tras Wake Ours lo da parado")
		}
	})
	t.Run("Remove", func(t *testing.T) { testRemove(t, s, name) })
}

// testTimeout comprueba que una orden que pasa su límite da 124 con TimedOut y deja parado el
// sandbox name, que estaba en marcha: así se ve también que Ours lee bien «running».
func testTimeout(t *testing.T, s Sandboxes, name string) {
	t.Helper()
	if !running(t, s, name) {
		t.Fatal("antes del timeout Ours lo da parado")
	}
	exit, err := run(t, s, name, 2*time.Second, "sleep", "100")
	if err != nil || exit.Code != 124 || !exit.TimedOut {
		t.Errorf("Run sleep 100 = %+v, %v; quiere 124 con TimedOut", exit, err)
	}
	if running(t, s, name) {
		t.Error("tras el timeout Ours lo da en marcha")
	}
}

// testRemove añade una regla de red al sandbox name y comprueba que Remove la quita con él.
func testRemove(t *testing.T, s Sandboxes, name string) {
	t.Helper()
	ctx := t.Context()
	if _, err := sbxIT(ctx, "policy", "allow", "network", "--sandbox", name, "example.com"); err != nil {
		t.Fatalf("añadir la regla: %v", err)
	}
	data, err := sbxIT(ctx, "policy", "ls", "--json")
	if err != nil {
		t.Fatal(err)
	}
	if ids, err := networkRules(data, name); err != nil || len(ids) == 0 {
		t.Fatalf("networkRules tras añadir la regla = %v, %v; quiere alguna", ids, err)
	}

	if err := s.Remove(ctx, name); err != nil {
		t.Fatal(err)
	}
	if ids := rulesOf(t, name); len(ids) != 0 {
		t.Errorf("tras Remove quedan reglas de %s: %v", name, ids)
	}
	if exists, err := s.Exists(ctx, name); err != nil || exists {
		t.Errorf("Exists tras Remove = %v, %v; quiere false", exists, err)
	}
	if err := s.Remove(ctx, name); err != nil {
		t.Errorf("segundo Remove: %v", err)
	}
}

// Las órdenes sobre un sandbox que no existe.
func TestMissingIT(t *testing.T) {
	prefix := requireSbx(t)
	s := New(proc.New(), itRepo, t.TempDir(), nil)
	name := IssueName(prefix, 999999)
	ctx := t.Context()
	if exists, err := s.Exists(ctx, name); err != nil || exists {
		t.Fatalf("Exists(%s) = %v, %v: tiene que no existir", name, exists, err)
	}

	exit, err := run(t, s, name, time.Minute, "true")
	if !errors.Is(err, ErrUnavailable) {
		t.Errorf("Run = %+v, %v; quiere ErrUnavailable", exit, err)
	}
	if exists, err := s.Exists(ctx, name); err != nil || exists {
		t.Errorf("Exists tras el 125 = %v, %v; quiere false sin error", exists, err)
	}
	if err := s.Stop(ctx, name); err != nil {
		t.Errorf("Stop: %v", err)
	}
	if _, err := s.GitState(ctx, name); !errors.Is(err, ErrUnavailable) {
		t.Errorf("GitState = %v; quiere ErrUnavailable", err)
	}
}

// El límite de nombres de sbx es maxName: crea uno de maxName caracteres y no uno de maxName+1.
func TestNameLimitIT(t *testing.T) {
	prefix := requireSbx(t)
	ws := t.TempDir()
	s := New(proc.New(), itRepo, ws, nil)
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
