package factory

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/sbx"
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

func TestStartKeepsTheOldTemplateIfTheBuildFails(t *testing.T) {
	e := newStartEnv(t)
	tag := templateTag(t)
	e.sbx.Templates[tag] = time.Now().Add(-8 * 24 * time.Hour)
	e.sbx.Errs["BuildTemplate"] = []error{fmt.Errorf("docker build: %w", sbx.ErrUnavailable)}
	if _, err := e.start(t); err != nil {
		t.Fatal(err)
	}
	if e.sbx.Template != tag {
		t.Errorf("plantilla de los sandboxes = %q, se esperaba la vieja %q", e.sbx.Template, tag)
	}
	if logs := e.logs.String(); !strings.Contains(logs, "se sigue con la que hay") {
		t.Errorf("el log no dice que se sigue con la plantilla vieja:\n%s", logs)
	}
}
