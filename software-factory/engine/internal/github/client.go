package github

import (
	"net/http"
	"time"

	gogithub "github.com/google/go-github/v93/github"
	"github.com/shurcooL/githubv4"

	"github.com/logongas/agent-kit/software-factory/engine/internal/config"
)

type client struct {
	rest *gogithub.Client
	gql  *githubv4.Client
	repo config.Repo
}

var _ Client = (*client)(nil)

// requestTimeout es el plazo de cada petición HTTP, del envío al final del cuerpo: GitHub corta en
// su lado las que pasan de 10 s, y sin plazo una conexión colgada pararía la factoría para siempre.
// Va en el http.Client y no en el ctx para que el error lleve la URL y no se confunda con la
// parada.
const requestTimeout = 60 * time.Second

// New devuelve el cliente de GitHub de la factoría del repositorio repo, con el token.
func New(token config.Secret, repo config.Repo) Client {
	return newWithURLs(token, repo, "https://api.github.com/", "https://api.github.com/graphql", requestTimeout)
}

// newWithURLs es New contra otras URL y con otro plazo por petición, para httptest en las pruebas.
func newWithURLs(token config.Secret, repo config.Repo, restURL, gqlURL string, timeout time.Duration) *client {
	transport := &rateTransport{next: http.DefaultTransport, token: token}
	// NewClient solo falla con una URL mal formada o un plazo negativo, y aquí son constantes o los
	// de las pruebas.
	rest, _ := gogithub.NewClient(
		gogithub.WithTransport(transport),
		gogithub.WithURLs(&restURL, nil),
		gogithub.WithTimeout(timeout),
		gogithub.WithDisableRateLimitCheck(),
	)
	return &client{
		rest: rest,
		gql:  githubv4.NewEnterpriseClient(gqlURL, &http.Client{Transport: transport, Timeout: timeout}),
		repo: repo,
	}
}
