package claude

import (
	"slices"
	"testing"
)

func TestArgs(t *testing.T) {
	got := Args("do-factory-fase", "~/factory/entrada.json", "opus", []byte(`{"type":"object"}`))
	want := []string{
		"claude", "-p", "/do-factory-fase ~/factory/entrada.json", "--model", "opus",
		"--dangerously-skip-permissions", "--output-format", "json", "--json-schema", `{"type":"object"}`,
	}
	if !slices.Equal(got, want) {
		t.Errorf("Args = %q, quiere %q", got, want)
	}
}
