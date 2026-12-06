package issues

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/comment"
)

// Publish publica body en el issue n dentro de Retry: se repite hasta que sale, y la vuelta sigue
// después. Se llama después de subir los commits que cita y nunca se guarda en disco. Antes de
// repetir mira si ya está: una respuesta perdida tras crearlo no lo duplica (ADR-05 de
// agents_wiki/software-factory/managers/issues/ADR.md).
func (m *Manager) Publish(ctx context.Context, n int, body string) error {
	since := time.Now().Add(-ClockSkew)
	tried := false
	return m.retry(ctx, fmt.Sprintf("comentar en el issue %d", n), func(ctx context.Context) error {
		if tried {
			done, err := m.published(ctx, n, body, since)
			if err != nil || done {
				return err
			}
		}
		tried = true
		_, err := m.gh.Comment(ctx, n, body)
		return err
	})
}

// ClockSkew es el margen con el que Publish compara la fecha de GitHub de un comentario con el reloj
// de la máquina, que puede ir algo por delante; GitHub además la da en segundos. Es menos que
// readDelay (el de factory): un comentario igual de una vuelta anterior queda siempre fuera.
const ClockSkew = 10 * time.Second

// published dice si en el issue n hay un comentario de la fábrica body creado desde since. Compara
// los textos con los saltos de línea como \n y sin lo que sobra al final, por si GitHub los guarda
// con \r\n o recorta el final.
func (m *Manager) published(ctx context.Context, n int, body string, since time.Time) (bool, error) {
	comments, err := m.gh.Comments(ctx, n)
	if err != nil {
		return false, err
	}
	body = normalized(body)
	return slices.ContainsFunc(comments, func(c github.Comment) bool {
		return normalized(c.Body) == body && comment.IsFactory(c.Body, c.Author, m.account.Login) && !c.Created.Before(since)
	}), nil
}

// normalized es text con los saltos de línea como \n y sin espacios ni saltos al final.
func normalized(text string) string {
	return strings.TrimRight(strings.ReplaceAll(text, "\r\n", "\n"), " \t\n")
}

// Comments lee los comentarios del issue n, del más antiguo al más nuevo, dentro de Retry.
func (m *Manager) Comments(ctx context.Context, n int) ([]github.Comment, error) {
	var comments []github.Comment
	err := m.retry(ctx, fmt.Sprintf("leer los comentarios del issue %d", n), func(ctx context.Context) error {
		var err error
		comments, err = m.gh.Comments(ctx, n)
		return err
	})
	return comments, err
}
