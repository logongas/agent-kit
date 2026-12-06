package github

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net/http"
	"time"

	gogithub "github.com/google/go-github/v93/github"
	"github.com/shurcooL/githubv4"
)

// query lanza la consulta q y mutate la mutación m con su input, y los dos clasifican su error con
// classify (board: es del tablero). Toda llamada GraphQL pasa por uno de los dos: githubv4 solo no
// deja saber el código HTTP ni el type de los errores.
func (c *client) query(ctx context.Context, board bool, q any, vars map[string]any) error {
	return classified(ctx, board, func(ctx context.Context) error { return c.gql.Query(ctx, q, vars) })
}

func (c *client) mutate(ctx context.Context, board bool, m any, input githubv4.Input) error {
	return classified(ctx, board, func(ctx context.Context) error { return c.gql.Mutate(ctx, m, input, nil) })
}

// classified lanza call con un hueco en el ctx para que el transporte apunte la respuesta, y
// clasifica el error con lo que dice esa respuesta.
func classified(ctx context.Context, board bool, call func(context.Context) error) error {
	var seen seenResponse
	err := call(context.WithValue(ctx, seenKey{}, &seen))
	if err == nil {
		return nil
	}
	return classify(graphQLFailure(err, &seen), board)
}

// pageInfo es dónde sigue una lista GraphQL paginada: el cursor va en after de la página siguiente.
type pageInfo struct {
	HasNextPage bool
	EndCursor   githubv4.String
}

// graphQLInt pasa n al Int de GraphQL, que es de 32 bits: un número que no cabe no es de nada de
// GitHub, y sin comprobarlo se truncaría y pediría otro.
func graphQLInt(n int) (githubv4.Int, error) {
	if n < math.MinInt32 || n > math.MaxInt32 {
		return 0, &PermanentError{Status: http.StatusUnprocessableEntity, Msg: fmt.Sprintf("el número %d no cabe en un Int de GraphQL", n)}
	}
	return githubv4.Int(n), nil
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
