//go:build integration

package sandbox

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"slices"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/proc"
)

// itTemplatePrefix es el de las plantillas que construyen las pruebas: solo se borran plantillas e
// imágenes con él.
const itTemplatePrefix = "sfit-t22-plantilla:"

// dockerImageIT lanza docker image sub tag, sin entrada.
func dockerImageIT(ctx context.Context, sub, tag string) error {
	_, err := proc.New().Run(ctx, proc.Cmd{
		Name:  "docker",
		Args:  []string{"image", sub, tag},
		Limit: itLimit,
		Grace: 10 * time.Second,
	})
	return err
}

// removeTemplateAtEnd registra el borrado de la plantilla tag de sbx y de su imagen de docker, que
// corre aunque falle la prueba y comprueba que ya no está en sbx. Se llama antes de construirla, y
// solo con etiquetas de itTemplatePrefix.
func removeTemplateAtEnd(t *testing.T, s Sandboxes, tag string) {
	t.Helper()
	if !strings.HasPrefix(tag, itTemplatePrefix) {
		t.Fatalf("la prueba solo construye plantillas con el prefijo %q, no %q", itTemplatePrefix, tag)
	}
	t.Cleanup(func() {
		// t.Context() ya está cancelado al limpiar.
		ctx, cancel := context.WithTimeout(context.Background(), 3*itLimit)
		defer cancel()
		if _, exists, err := s.TemplateAge(ctx, tag); err != nil {
			t.Errorf("mirar la plantilla %s al acabar: %v", tag, err)
		} else if exists {
			// --force quita la pregunta de confirmación; sin él, con --no-input, fallaría.
			if _, err := sbxIT(ctx, "template", "rm", "--force", tag); err != nil {
				t.Errorf("borrar la plantilla %s de sbx al acabar: %v", tag, err)
			}
		}
		if _, exists, err := s.TemplateAge(ctx, tag); err != nil || exists {
			t.Errorf("plantilla %s tras borrarla al acabar: existe %v, error %v", tag, exists, err)
		}
		// Si docker build no llegó a hacerla, no hay imagen que borrar.
		if dockerImageIT(ctx, "inspect", tag) == nil {
			if err := dockerImageIT(ctx, "rm", tag); err != nil {
				t.Errorf("borrar la imagen %s de docker al acabar: %v", tag, err)
			}
		}
	})
}

// TestTemplateIT construye una plantilla mínima sobre itTemplate, mira su edad y crea con ella un
// sandbox. Tarda minutos: docker build con --pull mira si hay una base nueva, y docker image save y
// sbx template load mueven la imagen entera (unos GB, en el TMPDIR). Puede hacer falta subir el
// límite de go test (-timeout 30m).
func TestTemplateIT(t *testing.T) {
	prefix := requireSbx(t)
	ctx := t.Context()
	s := New(proc.New(), itRepo, t.TempDir(), nil)
	random := make([]byte, 6)
	if _, err := rand.Read(random); err != nil {
		t.Fatal(err)
	}
	tag := itTemplatePrefix + hex.EncodeToString(random)
	removeTemplateAtEnd(t, s, tag)

	buildCtx := fstest.MapFS{"Dockerfile": {Data: []byte("FROM " + itTemplate + "\nRUN true\n")}}
	tmpDir := t.TempDir()
	if err := s.BuildTemplate(ctx, tag, buildCtx, tmpDir); err != nil {
		t.Fatalf("BuildTemplate(%s): %v", tag, err)
	}
	checkEmpty(t, tmpDir)

	age, exists, err := s.TemplateAge(ctx, tag)
	if err != nil || !exists || age > 30*time.Minute {
		t.Errorf("TemplateAge(%s) = %v, %v, %v; quiere que exista con menos de 30 min", tag, age, exists, err)
	}
	missing := itTemplatePrefix + "noexiste"
	if _, exists, err := s.TemplateAge(ctx, missing); err != nil || exists {
		t.Errorf("TemplateAge(%s) = %v, %v; quiere false sin error", missing, exists, err)
	}

	// newBox registra el borrado del sandbox después que el de la plantilla: se borra antes.
	b := newBox(t, IssueName(prefix, 221), nil)
	b.s.SetTemplate(tag)
	b.prepare(t, "issue-1", issueRef)
	if exists, err := b.s.Exists(ctx, b.name); err != nil || !exists {
		t.Errorf("Exists tras Prepare con la plantilla %s = %v, %v", tag, exists, err)
	}
}

// TestSecretsIT solo mira los nombres: los valores no se leen ni se imprimen.
func TestSecretsIT(t *testing.T) {
	requireSbx(t)
	s := New(proc.New(), itRepo, t.TempDir(), nil)
	names, err := s.Secrets(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Contains(names, "anthropic") {
		t.Errorf("Secrets = %v, quiere anthropic", names)
	}
}

// TestDaemonIT solo lee: nunca se llama a RestartDaemon de verdad, que pararía todos los
// sandboxes de la máquina.
func TestDaemonIT(t *testing.T) {
	requireSbx(t)
	s := New(proc.New(), itRepo, t.TempDir(), nil)
	if restart, err := s.DaemonNeedsRestart(t.Context()); err != nil || restart {
		t.Errorf("DaemonNeedsRestart = %v, %v; quiere false sin error", restart, err)
	}
}
