package workspace

import (
	"errors"
	"strings"
	"testing"

	"github.com/google/go-cmp/cmp"

	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/infra"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/comment"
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

func TestBranchName(t *testing.T) {
	long := strings.Repeat("abcdefgh ", 30)
	for _, tc := range []struct{ title, want string }{
		{"Añadir el botón «Guardar»", "issue_3_anadir_el_boton_guardar"},
		{"¿¿??", "issue_3_sin_titulo"},
		{long, "issue_3_" + strings.TrimSuffix(strings.Repeat("abcdefgh_", 12)[:maxSlug], "_")},
	} {
		got := BranchName(3, tc.title)
		if got != tc.want {
			t.Errorf("BranchName(%q) = %q; se esperaba %q", tc.title, got, tc.want)
		}
		if issueNumber(got) != 3 {
			t.Errorf("issueNumber(%q) = %d", got, issueNumber(got))
		}
	}
}

func TestIssueNumber(t *testing.T) {
	for branch, want := range map[string]int{
		"issue_12_x": 12, "issue_1_a_b": 1, "develop": 0, "issue_": 0, "issue_12": 0, "issue_12_": 0,
		"issue_x_y": 0, "issue_-1_y": 0, "issue-1": 0,
	} {
		if got := issueNumber(branch); got != want {
			t.Errorf("issueNumber(%q) = %d; se esperaba %d", branch, got, want)
		}
	}
}

func TestConflictFiles(t *testing.T) {
	got, err := ConflictFiles([]string{"a:b.txt:3", "c.go:1", "a:b.txt:20"})
	if err != nil {
		t.Fatal(err)
	}
	want := []comment.ConflictFile{{Path: "a:b.txt", Lines: []int{3, 20}}, {Path: "c.go", Lines: []int{1}}}
	if diff := cmp.Diff(want, got); diff != "" {
		t.Errorf("(-quiere +hay):\n%s", diff)
	}
	if _, err := ConflictFiles([]string{"sin línea"}); err == nil {
		t.Error("se esperaba un error")
	}
}
