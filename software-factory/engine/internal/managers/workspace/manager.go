package workspace

import (
	"context"
	"log/slog"
	"strconv"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/git"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/secret"
)

// Retry repite op, que hace what, mientras falle por la infraestructura: es infra.Retrier.Do armado
// con el log y las opciones de ahora. Lo pone quien crea el Manager, que es quien tiene --run-once.
type Retry func(ctx context.Context, what string, op func(context.Context) error) error

// Config es lo que el Manager necesita saber del repositorio y de dónde está el clon.
type Config struct {
	Dir       string        // la carpeta del clon
	URL       string        // de dónde se clona: la URL del repositorio, o la que ponga una prueba
	Repo      github.Repo   // el repositorio del que es el clon
	DevBranch string        // la rama de desarrollo, la única rama local del clon
	Plans     string        // la carpeta de planes, donde está la carpeta de cada issue
	Token     secret.Secret // el token con el que git habla con GitHub
}

// Reader son las lecturas del clon que la vuelta hace tal cual: no cambian nada en él. Los revs son
// los de git (refs/remotes/origin/<rama>, un SHA, a..b).
type Reader interface {
	// RevParse es el SHA completo de rev.
	RevParse(ctx context.Context, rev string) (string, error)
	// IsAncestor dice si a es ancestro de b, o b mismo. Con un commit que el clon no tiene es un
	// error y no false: antes hay que preguntar HasCommit.
	IsAncestor(ctx context.Context, a, b string) (bool, error)
	// HasCommit dice si el clon tiene el commit rev.
	HasCommit(ctx context.Context, rev string) (bool, error)
	// HasFile dice si la ruta path existe en rev.
	HasFile(ctx context.Context, rev, path string) (bool, error)
	// Log son los commits de rng, del más nuevo al más viejo.
	Log(ctx context.Context, rng string) ([]git.Commit, error)
	// DiffStat es el git diff --stat de rng.
	DiffStat(ctx context.Context, rng string) (string, error)
	// ChangedFiles son los ficheros que cambian entre from y to.
	ChangedFiles(ctx context.Context, from, to string) ([]string, error)
}

// Manager es lo que la factoría hace con el clon del repositorio en el host. Lleva embebidas las
// lecturas del clon (Reader), que existen desde que Prepare lo deja listo.
//
// No es seguro para varias goroutines: es de una sola vuelta.
type Manager struct {
	Reader
	run   proc.Runner
	cfg   Config
	log   *slog.Logger
	retry Retry
	repo  git.Repo // lo crea Prepare (Open o Clone) cuando ya conoce el autor por defecto
	// author es el autor de los commits del clon, el de Prepare.
	author git.Author
	fix    cloneFix
}

// New devuelve el Manager del clon de cfg, que lanza git con run, apunta lo que hace en log y repite
// con retry lo que tiene que repetir. No abre el clon: lo hace Prepare, cuando ya se conoce el autor
// por defecto de los commits.
func New(run proc.Runner, cfg Config, log *slog.Logger, retry Retry) *Manager {
	return &Manager{run: run, cfg: cfg, log: log, retry: retry}
}

// setRepo pone repo como el clon del Manager y como el de sus lecturas.
func (m *Manager) setRepo(repo git.Repo) {
	m.repo, m.Reader = repo, repo
}

// IssueBranch es la rama del issue n, en GitHub y en el sandbox.
func IssueBranch(n int) string {
	return "issue-" + strconv.Itoa(n)
}
