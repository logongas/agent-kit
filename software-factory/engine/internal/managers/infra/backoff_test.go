package infra

import (
	"fmt"
	"testing"
	"testing/synctest"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
)

func TestBackoff(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		var b Backoff
		var got []time.Duration
		for range 6 {
			got = append(got, b.Next(unavailable("x")))
		}
		want := []time.Duration{time.Minute, 2 * time.Minute, 5 * time.Minute, 10 * time.Minute, 10 * time.Minute, 10 * time.Minute}
		if fmt.Sprint(got) != fmt.Sprint(want) {
			t.Errorf("esperas = %v, se esperaban %v", got, want)
		}
		limit := &github.RateLimitError{Reset: time.Now().Add(17 * time.Minute)}
		if d := b.Next(fmt.Errorf("x: %w", limit)); d != 17*time.Minute+5*time.Second {
			t.Errorf("espera con el cupo agotado = %s, se esperaba hasta Reset + 5 s", d)
		}
	})
}
