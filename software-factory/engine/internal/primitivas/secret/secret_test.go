package secret

import (
	"bytes"
	"encoding/json"
	"fmt"
	"log/slog"
	"strings"
	"testing"
)

const value = "ghp_tokenfalso0123456789"

func TestSecretHidden(t *testing.T) {
	s := Secret(value)
	for _, verb := range []string{"%v", "%+v", "%#v", "%s", "%d", "%x", "%q"} {
		if out := fmt.Sprintf(verb, s); out != "***" {
			t.Errorf("%s = %q, quiere ***", verb, out)
		}
	}
	data, err := json.Marshal(struct{ Token Secret }{s})
	if err != nil || strings.Contains(string(data), value) {
		t.Errorf("json = %s, %v: lleva el token", data, err)
	}
	var logs bytes.Buffer
	slog.New(slog.NewTextHandler(&logs, nil)).Info("x", "token", s)
	if strings.Contains(logs.String(), value) {
		t.Errorf("slog = %q, lleva el token", logs.String())
	}
	if got := s.Reveal(); got != value {
		t.Errorf("Reveal = %q, quiere el token", got)
	}
}
