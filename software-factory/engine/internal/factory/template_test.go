package factory

import (
	"context"
	"fmt"
	"log/slog"
	"path/filepath"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/config"
	"github.com/logongas/agent-kit/software-factory/engine/internal/lock"
	"github.com/logongas/agent-kit/software-factory/engine/internal/sandbox"
)

// templateTag es la etiqueta de la plantilla del Brain java-angular.
func templateTag(t *testing.T) string {
	t.Helper()
	_, hash, err := javaAngular(t).Template()
	if err != nil {
		t.Fatal(err)
	}
	return "software-factory-java-angular:" + hash
}

// templateFactory devuelve una factoría con lo que usa ensureTemplate (el Brain java-angular, los
// sandboxes sin ninguna plantilla y los cerrojos de la máquina en una carpeta temporal) y sus
// sandboxes.
func templateFactory(t *testing.T) (*factory, *fakeSandboxes) {
	t.Helper()
	sbx := newFakeSandboxes(t, config.Repo{Owner: "duena", Name: "repo"}, t.TempDir())
	f := &factory{
		brain:   javaAngular(t),
		boxes:   sbx,
		log:     slog.New(slog.DiscardHandler),
		dirs:    newDirs(t.TempDir()),
		lockDir: t.TempDir(),
	}
	return f, sbx
}

func TestEnsureTemplateBuildsIfMissingOrOld(t *testing.T) {
	tag := templateTag(t)
	for _, tc := range []struct {
		name      string
		templates map[string]time.Duration // etiqueta → edad
		builds    int
	}{
		{"no hay ninguna", nil, 1},
		{"solo la de otro hash", map[string]time.Duration{"software-factory-java-angular:0123456789ab": time.Hour}, 1},
		{"tiene más de 7 días", map[string]time.Duration{tag: 8 * 24 * time.Hour}, 1},
		{"es reciente", map[string]time.Duration{tag: 6 * 24 * time.Hour}, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f, sbx := templateFactory(t)
			for name, age := range tc.templates {
				sbx.templates[name] = time.Now().Add(-age)
			}
			if err := f.ensureTemplate(t.Context()); err != nil {
				t.Fatal(err)
			}
			if got := countCalls(sbx.calls, "BuildTemplate"); got != tc.builds {
				t.Errorf("BuildTemplate %d veces, se esperaban %d: %q", got, tc.builds, sbx.calls)
			}
			if sbx.template != tag {
				t.Errorf("plantilla de los sandboxes = %q, se esperaba %q", sbx.template, tag)
			}
		})
	}
}

// Otra factoría la construye mientras esta espera el cerrojo: con el cerrojo cogido se vuelve a
// mirar, y no se construye otra vez.
func TestEnsureTemplateLooksAgainWithTheLock(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		ctx, cancel := context.WithTimeout(t.Context(), time.Hour)
		defer cancel()
		tag := templateTag(t)
		f, sbx := templateFactory(t)
		other, err := lock.Exclusive(ctx, filepath.Join(f.lockDir, "software-factory-plantilla-java-angular.lock"))
		if err != nil {
			t.Fatal(err)
		}
		done := make(chan error, 1)
		go func() { done <- f.ensureTemplate(ctx) }()

		synctest.Wait()
		sbx.mu.Lock()
		sbx.templates[tag] = time.Now()
		sbx.mu.Unlock()
		if err := other.Release(); err != nil {
			t.Fatal(err)
		}
		if err := <-done; err != nil {
			t.Fatal(err)
		}
		if got := countCalls(sbx.calls, "TemplateAge"); got != 2 {
			t.Errorf("TemplateAge %d veces, se esperaban 2 (antes y con el cerrojo): %q", got, sbx.calls)
		}
		if got := countCalls(sbx.calls, "BuildTemplate"); got != 0 {
			t.Errorf("se ha construido la plantilla que ya había construido otra factoría: %q", sbx.calls)
		}
		if sbx.template != tag {
			t.Errorf("plantilla de los sandboxes = %q, se esperaba %q", sbx.template, tag)
		}
	})
}

func TestStartKeepsTheOldTemplateIfTheBuildFails(t *testing.T) {
	e := newStartEnv(t)
	tag := templateTag(t)
	e.sbx.templates[tag] = time.Now().Add(-8 * 24 * time.Hour)
	e.sbx.errs["BuildTemplate"] = []error{fmt.Errorf("docker build: %w", sandbox.ErrUnavailable)}
	if _, err := e.start(t); err != nil {
		t.Fatal(err)
	}
	if e.sbx.template != tag {
		t.Errorf("plantilla de los sandboxes = %q, se esperaba la vieja %q", e.sbx.template, tag)
	}
	if logs := e.logs.String(); !strings.Contains(logs, "se sigue con la que hay") {
		t.Errorf("el log no dice que se sigue con la plantilla vieja:\n%s", logs)
	}
}

func TestEnsureTemplateFailsIfTheBuildFailsAndThereIsNone(t *testing.T) {
	f, sbx := templateFactory(t)
	sbx.errs["BuildTemplate"] = []error{fmt.Errorf("docker build: %w", sandbox.ErrUnavailable)}
	if err := f.ensureTemplate(t.Context()); err == nil {
		t.Fatal("ensureTemplate sin plantilla y sin poder construirla no ha dado error")
	}
	if sbx.template != "" {
		t.Errorf("se ha puesto la plantilla %q, que no existe", sbx.template)
	}
}
