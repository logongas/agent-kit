package issues

import (
	"log/slog"
	"strings"
	"testing"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/fakes"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/comment"
)

// publish reconoce su comentario aunque GitHub lo devuelva con \r\n y sin el salto del final.
func TestPublishedComparesTheTextAsGitHubKeepsIt(t *testing.T) {
	gh := fakes.NewGitHub(t.TempDir())
	n := gh.AddIssue(github.Issue{Author: "persona"})
	m := New(gh, Config{}, slog.New(slog.DiscardHandler), direct)
	m.SetAccount(github.Account{Login: "fabrica"})
	body := comment.Publish("### Fase: Implementando\n- **Antes**: Pendiente\n")
	since := time.Now().Add(-ClockSkew)
	gh.AddComment(n, "fabrica", strings.TrimSuffix(strings.ReplaceAll(body, "\n", "\r\n"), "\r\n"))
	for text, want := range map[string]bool{body: true, comment.Publish("### Fase: Depurando"): false} {
		if got, err := m.published(t.Context(), n, text, since); err != nil || got != want {
			t.Errorf("published(%q) = %v, %v; se esperaba %v", text, got, err, want)
		}
	}
}
