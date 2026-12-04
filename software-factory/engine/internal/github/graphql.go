package github

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"time"

	gogithub "github.com/google/go-github/v93/github"
)

// query lanza la consulta q con c.gql y clasifica su error con classify (board: es del tablero).
// Las llamadas GraphQL pasan por aquí (y las mutaciones, por un mutate igual, de la tarea 18): githubv4 solo no
// deja saber el código HTTP ni el type de los errores.
func (c *client) query(ctx context.Context, board bool, q any, vars map[string]any) error {
	var seen seenResponse
	err := c.gql.Query(context.WithValue(ctx, seenKey{}, &seen), q, vars)
	if err == nil {
		return nil
	}
	return classify(graphQLFailure(err, &seen), board)
}

// graphQLFailure cambia el error de githubv4 por uno con lo que dice la respuesta: si no es 200, el
// mismo error que daría go-github en REST; si es 200 con errors, el RATE_LIMITED si hay alguno
// (*RateLimitError si la respuesta dice hasta cuándo esperar) o si no el primero, con su type. Sin
// respuesta (red, ctx, cupo del transporte) o sin errors que leer, err tal cual.
func graphQLFailure(err error, seen *seenResponse) error {
	if seen.resp == nil {
		return err
	}
	if seen.resp.StatusCode != http.StatusOK {
		resp := *seen.resp
		resp.Body = io.NopCloser(bytes.NewReader(seen.body))
		if apiErr := gogithub.CheckResponse(&resp); apiErr != nil {
			return apiErr
		}
		return err
	}
	var out struct {
		Errors []struct{ Type, Message string }
	}
	if json.Unmarshal(seen.body, &out) != nil || len(out.Errors) == 0 {
		return err
	}
	for _, e := range out.Errors {
		if e.Type != "RATE_LIMITED" {
			continue
		}
		if reset, ok := rateLimitReset(seen.resp.Header, time.Now()); ok {
			return &RateLimitError{Reset: reset}
		}
		return &graphQLError{Type: e.Type, Msg: e.Message}
	}
	first := out.Errors[0]
	return &graphQLError{Type: first.Type, Msg: first.Message}
}
