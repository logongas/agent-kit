package config

import (
	"bytes"
	"fmt"
	"log/slog"
	"strings"
	"testing"
)

func TestSecretHiddenInFmt(t *testing.T) {
	cfg, err := Load(writeJSON(t, example()))
	if err != nil {
		t.Fatal(err)
	}
	// Los formatos van en una variable para que vet no se queje de %d sobre un string.
	for _, verb := range []string{"%v", "%+v", "%#v", "%s", "%d", "%x", "%q"} {
		for name, v := range map[string]any{"cfg": cfg, "cfg.Token": cfg.Token} {
			if out := fmt.Sprintf(verb, v); strings.Contains(out, token) || !strings.Contains(out, "***") {
				t.Errorf("%s de %s = %q, quiere *** sin el token", verb, name, out)
			}
		}
	}
	if out := fmt.Sprint(cfg); strings.Contains(out, token) {
		t.Errorf("fmt.Sprint(cfg) = %q, lleva el token", out)
	}
	if got := cfg.Token.Reveal(); got != token {
		t.Errorf("Reveal = %q, quiere el token", got)
	}
}

func TestSecretHiddenInSlog(t *testing.T) {
	cfg, err := Load(writeJSON(t, example()))
	if err != nil {
		t.Fatal(err)
	}
	var logs bytes.Buffer
	slog.New(slog.NewTextHandler(&logs, nil)).Info("arranque", "token", cfg.Token, "cfg", cfg)
	slog.New(slog.NewJSONHandler(&logs, nil)).Info("arranque", "token", cfg.Token, "cfg", cfg)
	if out := logs.String(); strings.Contains(out, token) || strings.Count(out, "***") != 4 {
		t.Errorf("slog = %q, quiere *** sin el token en el token y en cfg de las dos líneas", out)
	}
}
