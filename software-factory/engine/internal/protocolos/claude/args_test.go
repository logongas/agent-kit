package claude

import (
	"slices"
	"testing"
)

func TestCommand(t *testing.T) {
	got := Runner{}.Command("do-factory-fase", "~/factory/entrada.json", "opus", []byte(`{"type":"object"}`))
	want := []string{
		"claude", "-p", "/do-factory-fase ~/factory/entrada.json", "--model", "opus",
		"--dangerously-skip-permissions", "--output-format", "json", "--json-schema", `{"type":"object"}`,
	}
	if !slices.Equal(got, want) {
		t.Errorf("Command = %q, quiere %q", got, want)
	}
}
