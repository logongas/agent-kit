package github

import (
	"bytes"
	"io"
	"net/http"
	"strconv"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/secret"
)

// rateTransport es el transporte de los dos clientes, REST y GraphQL: pone el token (que solo vive
// aquí) y convierte un 403 o un 429 de cupo agotado en *RateLimitError. No guarda nada entre
// peticiones.
type rateTransport struct {
	next  http.RoundTripper
	token secret.Secret
}

func (t *rateTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	sent := req
	if sameHostAsFirst(req) {
		sent = req.Clone(req.Context())
		sent.Header.Set("Authorization", "Bearer "+t.token.Reveal())
	}
	resp, err := t.next.RoundTrip(sent)
	if err != nil {
		return nil, err
	}
	// La respuesta apunta a la petición sin el token: go-github la guarda en sus errores.
	resp.Request = req
	if resp.StatusCode == http.StatusForbidden || resp.StatusCode == http.StatusTooManyRequests {
		if reset, ok := rateLimitReset(resp.Header, time.Now()); ok {
			// Lo que diga el cuerpo no cambia nada: hay que esperar igual.
			_ = resp.Body.Close()
			return nil, &RateLimitError{Reset: reset}
		}
	}
	if seen, ok := req.Context().Value(seenKey{}).(*seenResponse); ok {
		return seen.keep(resp)
	}
	return resp, nil
}

// sameHostAsFirst dice si req va al mismo host que la petición que lanzó el Engine: un redirect a
// otro host no lleva el token. http.Client quita Authorization al cambiar de host, pero aquí la
// cabecera se pone después, en el transporte.
func sameHostAsFirst(req *http.Request) bool {
	first := req
	for first.Response != nil {
		first = first.Response.Request
	}
	return first.URL.Host == req.URL.Host
}

// rateLimitReset dice hasta cuándo hay que esperar según las cabeceras de una respuesta: Retry-After
// (segundos) si viene, o X-RateLimit-Reset si X-RateLimit-Remaining es 0. Sin ninguna de las dos, la
// respuesta no es de cupo agotado o no dice hasta cuándo.
func rateLimitReset(h http.Header, now time.Time) (time.Time, bool) {
	if s, err := strconv.Atoi(h.Get("Retry-After")); err == nil {
		return now.Add(time.Duration(s) * time.Second), true
	}
	if h.Get("X-RateLimit-Remaining") != "0" {
		return time.Time{}, false
	}
	unix, err := strconv.ParseInt(h.Get("X-RateLimit-Reset"), 10, 64)
	if err != nil {
		return time.Time{}, false
	}
	return time.Unix(unix, 0), true
}

// seenKey es la clave del ctx con la que client.query y client.mutate piden al transporte una copia
// de la respuesta, como hace httptrace.
type seenKey struct{}

// seenResponse es la copia de la respuesta que apunta el transporte: githubv4 pierde su código y el
// type de los errores GraphQL.
type seenResponse struct {
	resp *http.Response
	body []byte
}

// keep apunta una copia de resp y de su cuerpo, y devuelve resp con el cuerpo repuesto.
func (s *seenResponse) keep(resp *http.Response) (*http.Response, error) {
	body, err := io.ReadAll(resp.Body)
	_ = resp.Body.Close() // el cuerpo ya está leído, o falla la petición con el error de leerlo
	if err != nil {
		return nil, err
	}
	seen := *resp
	s.resp, s.body = &seen, body
	resp.Body = io.NopCloser(bytes.NewReader(body))
	return resp, nil
}
