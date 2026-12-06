package github

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	gogithub "github.com/google/go-github/v93/github"

	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/secret"
)

const token = "ghp_secreto123"

// newTestClient devuelve un cliente contra un httptest.Server con handler: REST en la raíz y
// GraphQL en /graphql.
func newTestClient(t *testing.T, handler http.HandlerFunc) *client {
	t.Helper()
	srv := httptest.NewServer(handler)
	t.Cleanup(srv.Close)
	return clientFor(srv.URL)
}

func clientFor(url string) *client {
	return clientWithTimeout(url, time.Minute)
}

func clientWithTimeout(url string, timeout time.Duration) *client {
	return newWithURLs(secret.Secret(token), Repo{Owner: "dueño", Name: "repo"}, url+"/", url+"/graphql", timeout)
}

// queryViewer hace una consulta GraphQL de prueba por client.query.
func queryViewer(ctx context.Context, c *client, board bool) error {
	var q struct{ Viewer struct{ Login string } }
	return c.query(ctx, board, &q, nil)
}

func TestGraphQLUsesTransport(t *testing.T) {
	var auth, path string
	c := newTestClient(t, func(w http.ResponseWriter, r *http.Request) {
		auth, path = r.Header.Get("Authorization"), r.URL.Path
		_, _ = w.Write([]byte(`{"data": {"viewer": {"login": "fabrica"}}}`))
	})
	if err := queryViewer(t.Context(), c, false); err != nil {
		t.Fatal(err)
	}
	if path != "/graphql" || auth != "Bearer "+token {
		t.Errorf("GraphQL llega a %q con Authorization %q, quiere /graphql con el token", path, auth)
	}
}

func TestRateLimitReset(t *testing.T) {
	const reset = 1_900_000_000
	for _, api := range []string{"REST", "GraphQL"} {
		t.Run(api+" 403 sin cupo", func(t *testing.T) {
			c := newTestClient(t, respond(http.StatusForbidden, map[string]string{
				"X-RateLimit-Remaining": "0", "X-RateLimit-Reset": fmt.Sprint(reset),
			}, `{"message": "API rate limit exceeded"}`))
			rl := wantRateLimit(t, call(t.Context(), c, api, false))
			if !rl.Reset.Equal(time.Unix(reset, 0)) {
				t.Errorf("Reset = %v, quiere %v", rl.Reset, time.Unix(reset, 0))
			}
		})
		t.Run(api+" 429 con Retry-After", func(t *testing.T) {
			c := newTestClient(t, respond(http.StatusTooManyRequests, map[string]string{"Retry-After": "60"}, `{}`))
			before := time.Now()
			rl := wantRateLimit(t, call(t.Context(), c, api, false))
			low, high := before.Add(60*time.Second), time.Now().Add(60*time.Second)
			if rl.Reset.Before(low) || rl.Reset.After(high) {
				t.Errorf("Reset = %v, quiere ahora + 60 s (entre %v y %v)", rl.Reset, low, high)
			}
		})
	}
}

func wantRateLimit(t *testing.T, err error) *RateLimitError {
	t.Helper()
	rl, ok := errors.AsType[*RateLimitError](err)
	if !ok {
		t.Fatalf("error = %v, quiere *RateLimitError", err)
	}
	return rl
}

// respond es un handler que contesta con status, las cabeceras headers y body.
func respond(status int, headers map[string]string, body string) http.HandlerFunc {
	return func(w http.ResponseWriter, _ *http.Request) {
		for k, v := range headers {
			w.Header().Set(k, v)
		}
		w.WriteHeader(status)
		_, _ = w.Write([]byte(body))
	}
}

// call hace una petición REST (Account) o GraphQL (queryViewer) y devuelve su error.
func call(ctx context.Context, c *client, api string, board bool) error {
	if api == "REST" {
		_, err := c.Account(ctx)
		return err
	}
	return queryViewer(ctx, c, board)
}

// class es la clase de un error según Client, para las tablas.
func class(err error) string {
	if err == nil {
		return "nil"
	}
	if _, ok := errors.AsType[*RateLimitError](err); ok {
		return "cupo"
	}
	if e, ok := errors.AsType[*PermanentError](err); ok {
		return fmt.Sprintf("permanente %d: %s", e.Status, e.Msg)
	}
	if e, ok := errors.AsType[*BoardGoneError](err); ok {
		return "tablero: " + e.Msg
	}
	switch {
	case errors.Is(err, ErrUnavailable) && errors.Is(err, ErrUnauthorized):
		return "token"
	case errors.Is(err, ErrUnavailable):
		return "infraestructura"
	}
	return "sin clase"
}

type classCase struct {
	name    string
	api     string // REST o GraphQL
	board   bool
	handler http.HandlerFunc
	want    string
}

func classCases() []classCase {
	secondary := `{"message": "You have exceeded a secondary rate limit",` +
		` "documentation_url": "https://docs.github.com/rest/overview/rate-limits-for-the-rest-api#about-secondary-rate-limits"}`
	gqlErr := func(typ string) http.HandlerFunc {
		return respond(http.StatusOK, nil, `{"data": null, "errors": [{"type": "`+typ+`", "message": "algo de `+typ+`"}]}`)
	}
	cases := []classCase{
		{"422", "REST", false, respond(422, nil, `{"message": "Validation Failed", "errors": [{"resource": "Issue", "field": "body", "code": "custom", "message": "body is too long"}]}`), "permanente 422: Validation Failed: body is too long"},
		{"404", "REST", false, respond(404, nil, `{"message": "Not Found"}`), "permanente 404: Not Found"},
		{"429 sin cabeceras", "REST", false, respond(429, nil, `{"message": "Too Many Requests"}`), "infraestructura"},
		{"403 sin permiso", "REST", false, respond(403, nil, `{"message": "Resource not accessible"}`), "permanente 403: Resource not accessible"},
		{"403 cupo agotado sin Reset", "REST", false, respond(403, map[string]string{"X-RateLimit-Remaining": "0"}, `{"message": "API rate limit exceeded"}`), "infraestructura"},
		{"GraphQL NOT_FOUND", "GraphQL", false, gqlErr("NOT_FOUND"), "permanente 404: algo de NOT_FOUND"},
		{"GraphQL FORBIDDEN", "GraphQL", false, gqlErr("FORBIDDEN"), "permanente 403: algo de FORBIDDEN"},
		{"GraphQL UNPROCESSABLE", "GraphQL", false, gqlErr("UNPROCESSABLE"), "permanente 422: algo de UNPROCESSABLE"},
		{"GraphQL VALIDATION", "GraphQL", false, gqlErr("VALIDATION"), "permanente 422: algo de VALIDATION"},
		{"GraphQL otro type", "GraphQL", false, gqlErr("INTERNAL"), "infraestructura"},
		{"GraphQL sin type", "GraphQL", false, respond(http.StatusOK, nil, `{"errors": [{"message": "Something went wrong"}]}`), "infraestructura"},
		{"GraphQL RATE_LIMITED", "GraphQL", false, respond(http.StatusOK, map[string]string{"X-RateLimit-Remaining": "0", "X-RateLimit-Reset": "1900000000"}, `{"errors": [{"type": "RATE_LIMITED", "message": "API rate limit exceeded"}]}`), "cupo"},
		{"GraphQL RATE_LIMITED sin Reset", "GraphQL", false, gqlErr("RATE_LIMITED"), "infraestructura"},
		{"GraphQL RATE_LIMITED segundo sin Reset", "GraphQL", false, respond(http.StatusOK, nil, `{"errors": [{"type": "NOT_FOUND", "message": "x"}, {"type": "RATE_LIMITED", "message": "y"}]}`), "infraestructura"},
		{"GraphQL RATE_LIMITED segundo", "GraphQL", false, respond(http.StatusOK, map[string]string{"Retry-After": "60"}, `{"errors": [{"type": "NOT_FOUND", "message": "x"}, {"type": "RATE_LIMITED", "message": "y"}]}`), "cupo"},
		{"tablero NOT_FOUND", "GraphQL", true, gqlErr("NOT_FOUND"), "tablero: algo de NOT_FOUND"},
		{"tablero UNPROCESSABLE", "GraphQL", true, gqlErr("UNPROCESSABLE"), "tablero: algo de UNPROCESSABLE"},
		{"tablero VALIDATION", "GraphQL", true, gqlErr("VALIDATION"), "tablero: algo de VALIDATION"},
		{"tablero 422 HTTP", "GraphQL", true, respond(422, nil, `{"message": "opción desconocida"}`), "tablero: opción desconocida"},
		{"tablero FORBIDDEN", "GraphQL", true, gqlErr("FORBIDDEN"), "permanente 403: algo de FORBIDDEN"},
	}
	for _, api := range []string{"REST", "GraphQL"} {
		cases = append(cases,
			classCase{"401 " + api, api, false, respond(401, nil, `{"message": "Bad credentials"}`), "token"},
			classCase{"500 " + api, api, false, respond(500, nil, `{"message": "Server Error"}`), "infraestructura"},
			classCase{"502 sin JSON " + api, api, false, respond(502, nil, `<html>Bad Gateway</html>`), "infraestructura"},
			classCase{"403 límite secundario " + api, api, false, respond(403, nil, secondary), "infraestructura"},
		)
	}
	return cases
}

func TestClassify(t *testing.T) {
	for _, tc := range classCases() {
		t.Run(tc.name, func(t *testing.T) {
			err := call(t.Context(), newTestClient(t, tc.handler), tc.api, tc.board)
			if got := class(err); got != tc.want {
				t.Errorf("clase = %q, quiere %q (error: %v)", got, tc.want, err)
			}
			wantNoToken(t, err)
		})
	}
}

func TestClassifyNetworkError(t *testing.T) {
	srv := httptest.NewServer(http.NotFoundHandler())
	srv.Close()
	for _, api := range []string{"REST", "GraphQL"} {
		err := call(t.Context(), clientFor(srv.URL), api, false)
		if got := class(err); got != "infraestructura" {
			t.Errorf("%s con el servidor caído: clase = %q, quiere infraestructura (error: %v)", api, got, err)
		}
		wantNoToken(t, err)
	}
}

func TestCanceledContext(t *testing.T) {
	c := newTestClient(t, respond(http.StatusOK, nil, `{}`))
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	for _, api := range []string{"REST", "GraphQL"} {
		if err := call(ctx, c, api, false); !errors.Is(err, context.Canceled) || class(err) != "sin clase" {
			t.Errorf("%s con el ctx cancelado: %v, quiere context.Canceled sin ErrUnavailable", api, err)
		}
	}
}

func TestRequestTimeout(t *testing.T) {
	for name, handler := range map[string]http.HandlerFunc{
		// Sin cabeceras: el plazo corta la espera de la respuesta.
		"REST": func(_ http.ResponseWriter, r *http.Request) { <-r.Context().Done() },
		// Con las cabeceras mandadas: el plazo corta también la lectura del cuerpo, que en GraphQL
		// hace el transporte (seenResponse.keep).
		"GraphQL": func(w http.ResponseWriter, r *http.Request) {
			w.WriteHeader(http.StatusOK)
			w.(http.Flusher).Flush()
			<-r.Context().Done()
		},
	} {
		t.Run(name, func(t *testing.T) {
			srv := httptest.NewServer(handler)
			t.Cleanup(srv.Close)
			err := call(t.Context(), clientWithTimeout(srv.URL, 50*time.Millisecond), name, false)
			if got := class(err); got != "infraestructura" {
				t.Errorf("clase = %q, quiere infraestructura (error: %v)", got, err)
			}
			// El plazo vencido del http.Client cumple también context.DeadlineExceeded: la parada se
			// distingue por el ctx de quien llama, no por el error.
			if !errors.Is(err, context.DeadlineExceeded) || !strings.Contains(err.Error(), srv.URL) {
				t.Errorf("error = %v, quiere un plazo vencido con la URL", err)
			}
		})
	}
}

func TestRedirectToOtherHostWithoutToken(t *testing.T) {
	var auth string
	other := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		auth = r.Header.Get("Authorization")
		_, _ = w.Write([]byte(`{"login": "fabrica"}`))
	}))
	t.Cleanup(other.Close)
	c := newTestClient(t, func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, other.URL+"/user", http.StatusFound)
	})
	if _, err := c.Account(t.Context()); err != nil {
		t.Fatal(err)
	}
	if auth != "" {
		t.Errorf("el otro host recibe Authorization %q, quiere ninguna", auth)
	}
}

func wantNoToken(t *testing.T, err error) {
	t.Helper()
	for _, verb := range []string{"%v", "%+v", "%#v"} {
		if out := fmt.Sprintf(verb, err); strings.Contains(out, token) {
			t.Errorf("%s del error lleva el token: %s", verb, out)
		}
	}
	// go-github guarda la respuesta en sus errores, y con ella la petición.
	var resp *http.Response
	if e, ok := errors.AsType[*gogithub.ErrorResponse](err); ok {
		resp = e.Response
	} else if e, ok := errors.AsType[*gogithub.RateLimitError](err); ok {
		resp = e.Response
	} else if e, ok := errors.AsType[*gogithub.AbuseRateLimitError](err); ok {
		resp = e.Response
	}
	if resp != nil && resp.Request.Header.Get("Authorization") != "" {
		t.Errorf("la petición guardada en el error lleva Authorization")
	}
}
