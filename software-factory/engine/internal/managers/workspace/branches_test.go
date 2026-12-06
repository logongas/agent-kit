package workspace

import (
	"errors"
	"testing"

	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/infra"
)

func TestIssueFolder(t *testing.T) {
	for _, tc := range []struct {
		name, plans string
		existing    []string
		want, fail  string
	}{
		{"ninguna", "agents_plans", []string{"agents_plans/12-otro", "agents_plans/2-otro"}, "agents_plans/1-anadir-el-boton-guardar", ""},
		{"la planes con barra", "agents_plans/", nil, "agents_plans/1-anadir-el-boton-guardar", ""},
		{"una", "agents_plans", []string{"agents_plans/1-de-antes", "agents_plans/12-otro"}, "agents_plans/1-de-antes", ""},
		{"dos", "agents_plans", []string{"agents_plans/1-a", "agents_plans/1-b"}, "", "varias carpetas de planes"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got, err := issueFolder(tc.plans, 1, "Añadir el botón «Guardar»", tc.existing)
			if fail, ok := errors.AsType[*infra.Failure](err); tc.fail == "" && err != nil || tc.fail != "" && (!ok || fail.Reason != tc.fail) {
				t.Errorf("error = %v; quiere un *infra.Failure %q", err, tc.fail)
			}
			if got != tc.want {
				t.Errorf("issueFolder = %q; se esperaba %q", got, tc.want)
			}
		})
	}
}
