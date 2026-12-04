package main

import (
	"strings"
	"testing"
)

func TestRunExitCodes(t *testing.T) {
	tests := []struct {
		name string
		args []string
		code int
		out  string
	}{
		{"sin --config muestra el uso", nil, 2, "Uso: software-factory"},
		{"-h muestra el uso", []string{"-h"}, 2, "Uso: software-factory"},
		{"opción desconocida", []string{"--config", "x.json", "--nope"}, 2, "Uso: software-factory"},
		{"argumentos de más", []string{"--config", "x.json", "sobra"}, 2, "argumentos de más"},
		{"con --config aún no hace nada", []string{"--config", "x.json"}, 1, "sin implementar"},
		{"todas las opciones", []string{"--config", "x.json", "--brain", "b", "--run-once", "-i", "7"}, 1, "sin implementar"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			code, msg := run(tt.args)
			if code != tt.code {
				t.Errorf("código %d, se esperaba %d; salida:\n%s", code, tt.code, msg)
			}
			if !strings.Contains(msg, tt.out) {
				t.Errorf("la salida no contiene %q:\n%s", tt.out, msg)
			}
		})
	}
}

func TestUsageListsEveryOption(t *testing.T) {
	_, msg := run(nil)
	for _, opt := range []string{"--config", "--brain", "--run-once", "-i, --issue-filter"} {
		if !strings.Contains(msg, opt) {
			t.Errorf("el uso no menciona %q:\n%s", opt, msg)
		}
	}
}

func TestParseFlagsReadsEveryOption(t *testing.T) {
	for _, filter := range []string{"-i", "--issue-filter"} {
		opts, err := parseFlags([]string{"--config", "c.json", "--brain", "b", "--run-once", filter, "octocat"})
		if err != nil {
			t.Fatalf("%s: %v", filter, err)
		}
		want := options{config: "c.json", brain: "b", runOnce: true, issueFilter: "octocat"}
		if opts != want {
			t.Errorf("%s: %+v, se esperaba %+v", filter, opts, want)
		}
	}
}
