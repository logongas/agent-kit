package github

import (
	"errors"
	"fmt"
	"strings"
	"testing"
	"testing/synctest"
	"time"
)

// class resume la clase de err tal como la ve infra.
func class(err error) string {
	if e, ok := errors.AsType[*PermanentError](err); ok {
		return fmt.Sprintf("permanente %d", e.Status)
	}
	switch {
	case err == nil:
		return "nil"
	case errors.As(err, new(*RateLimitError)):
		return "cupo"
	case errors.As(err, new(*BoardGoneError)):
		return "tablero borrado"
	case errors.Is(err, ErrAmbiguousBoard):
		return "tablero ambiguo"
	case errors.Is(err, ErrUnauthorized) && errors.Is(err, ErrUnavailable):
		return "token no válido"
	case errors.Is(err, ErrUnavailable):
		return "infraestructura"
	}
	return "sin clase"
}

func TestClassify(t *testing.T) {
	const several = "several projects are called 'r' and 0 of them are linked to o/r"
	for name, tc := range map[string]struct {
		exit   int
		msg    string
		kanban bool
		want   string
	}{
		"proyecto borrado":                {3, "project not found: 4 (owner o)", true, "tablero borrado"},
		"campo borrado":                   {3, "field not found in project #4: Status", true, "tablero borrado"},
		"columna borrada":                 {3, "column not found: Hecho (columns of 'Status': Backlog)", true, "tablero borrado"},
		"issue que no existe en kanban":   {3, "issue not found: #9 in o/r", true, "permanente 404"},
		"issue que no existe":             {3, "Not Found (HTTP 404)", false, "permanente 404"},
		"columna fuera de kanban":         {3, "column not found: x", false, "permanente 404"},
		"401":                             {4, "Bad credentials (HTTP 401)", false, "token no válido"},
		"401 sin más texto":               {4, "Requires authentication (HTTP 401)", false, "token no válido"},
		"credenciales":                    {4, "Bad credentials", false, "token no válido"},
		"sin token":                       {4, "no GitHub token: pass --token TOKEN", false, "token no válido"},
		"403":                             {4, "Resource not accessible (HTTP 403)", false, "permanente 403"},
		"scopes":                          {4, "your token has not been granted the required scopes", true, "permanente 403"},
		"tablero ambiguo":                 {2, several, true, "tablero ambiguo"},
		"ambiguo fuera de kanban":         {2, several, false, "permanente 0"},
		"error de uso":                    {2, "unknown option: --x", true, "permanente 0"},
		"422":                             {1, "Validation Failed (HTTP 422)", false, "permanente 422"},
		"410":                             {1, "Issues are disabled (HTTP 410)", false, "permanente 410"},
		"429":                             {1, "Too many requests (HTTP 429)", false, "infraestructura"},
		"500":                             {1, "Server Error (HTTP 500)", false, "infraestructura"},
		"502":                             {1, "Bad Gateway (HTTP 502)", true, "infraestructura"},
		"sin estado HTTP":                 {1, "error connecting to api.github.com", false, "infraestructura"},
		"falta un requisito":              {5, "gh 2.0 is too old", false, "infraestructura"},
		"código que no es de las órdenes": {126, "permission denied", false, "infraestructura"},
		"cupo":                            {6, "API rate limit exceeded (HTTP 403)", false, "cupo"},
	} {
		t.Run(name, func(t *testing.T) {
			err := classify(tc.exit, "un aviso\ngithub-issue.sh: error: "+tc.msg+"\n", tc.kanban)
			if got := class(err); got != tc.want {
				t.Errorf("classify = %q (%v), quiere %q", got, err, tc.want)
			}
			if !strings.Contains(err.Error(), tc.msg) {
				t.Errorf("el error no lleva el mensaje %q: %v", tc.msg, err)
			}
			if strings.Contains(err.Error(), "un aviso") {
				t.Errorf("el error lleva más que la última línea: %v", err)
			}
		})
	}
}

func TestClassifyWithoutMessage(t *testing.T) {
	err := classify(1, "", false)
	if class(err) != "infraestructura" || !strings.Contains(err.Error(), "1") {
		t.Errorf("classify = %v", err)
	}
}

func TestClassifyRateLimitReset(t *testing.T) {
	const last = "github-issue.sh: error: rate limit exceeded\n"
	synctest.Test(t, func(t *testing.T) {
		for name, tc := range map[string]struct {
			notice string
			want   time.Time
		}{
			"reset":       {"rate limit; reset=1900000000\n", time.Unix(1900000000, 0)},
			"retry-after": {"rate limit; retry-after=90\n", time.Now().Add(90 * time.Second)},
			"sin aviso":   {"", time.Now().Add(time.Minute)},
		} {
			e, ok := errors.AsType[*RateLimitError](classify(6, tc.notice+last, false))
			if !ok || !e.Reset.Equal(tc.want) {
				t.Errorf("%s: %v, quiere Reset %v", name, e, tc.want)
			}
		}
	})
}
