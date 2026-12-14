package workspace

import (
	"context"
	"log/slog"
	"path/filepath"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/git"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/gitmanager"
)

// Retry repite op, que hace what, mientras falle por la infraestructura: es infra.Retrier.Do armado
// con el log y las opciones de ahora. Lo pone quien crea el Manager, que es quien tiene --run-once.
type Retry func(ctx context.Context, what string, op func(context.Context) error) error

// cloneName es la carpeta del clon dentro de la carpeta de trabajo.
const cloneName = "clon"

// Config es lo que el Manager necesita saber del repositorio y de dónde están el clon y los
// worktrees.
type Config struct {
	Dir       string    // la carpeta de trabajo, ruta absoluta: dentro van clon y los worktrees
	URL       string    // de dónde se clona: la URL del repositorio, o la que ponga una prueba
	DevBranch string    // la rama de desarrollo, la rama en la que está el clon
	Plans     string    // la carpeta de planes, donde está la carpeta de cada issue
	Token     git.Token // el token con el que git habla con GitHub
	// GitManager es la orden git-manager.sh: un nombre que se busca en el PATH o una ruta. Vacía,
	// git-manager.sh.
	GitManager string
	// VerifyTimeout es el plazo de la verificación de Close.
	VerifyTimeout time.Duration
}

// Reader son las lecturas del clon que la vuelta hace tal cual: no cambian nada en él. Los revs son
// los de git (refs/remotes/origin/<rama>, un SHA, a..b). Los worktrees comparten el repositorio, así
// que valen también para sus commits y sus ramas.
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

// Manager es lo que la factoría hace con el repositorio en el host. Lleva embebidas las lecturas del
// clon (Reader), que existen desde que Prepare lo deja listo.
//
// No es seguro para varias goroutines: es de una sola vuelta.
type Manager struct {
	Reader
	run   git.Runner
	cfg   Config
	log   *slog.Logger
	retry Retry
	// author es el autor de los commits, el de Prepare, que crea clone y gm con él.
	author git.Author
	clone  *git.Local
	gm     gitmanager.Client
	fix    cloneFix
}

// New devuelve el Manager del repositorio de cfg, que lanza git y git-manager con run, apunta lo que
// hace en log y repite con retry lo que tiene que repetir. No abre el clon: lo hace Prepare, cuando
// ya se conoce el autor por defecto de los commits.
func New(run git.Runner, cfg Config, log *slog.Logger, retry Retry) *Manager {
	return &Manager{run: run, cfg: cfg, log: log, retry: retry}
}

// cloneDir es la carpeta del clon.
func (m *Manager) cloneDir() string {
	return filepath.Join(m.cfg.Dir, cloneName)
}

// open prepara con author el git del clon, sus lecturas y git-manager.
func (m *Manager) open(author git.Author) {
	m.author = author
	m.clone = m.local(m.cloneDir())
	m.Reader = m.clone
	m.gm = gitmanager.New(m.run, gitmanager.Config{
		Command:       m.cfg.GitManager,
		Repo:          m.cloneDir(),
		Base:          m.cfg.DevBranch,
		Token:         m.cfg.Token,
		Author:        gitmanager.Author{Name: author.Name, Email: author.Email},
		VerifyTimeout: m.cfg.VerifyTimeout,
	})
}

// local es el git de la carpeta dir.
func (m *Manager) local(dir string) *git.Local {
	return git.NewLocal(m.run, dir, m.cfg.Token, m.author)
}
