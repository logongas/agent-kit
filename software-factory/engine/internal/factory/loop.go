package factory

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/brain"
	"github.com/logongas/agent-kit/software-factory/engine/internal/comment"
	"github.com/logongas/agent-kit/software-factory/engine/internal/config"
	"github.com/logongas/agent-kit/software-factory/engine/internal/git"
	"github.com/logongas/agent-kit/software-factory/engine/internal/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/lock"
	"github.com/logongas/agent-kit/software-factory/engine/internal/proc"
	"github.com/logongas/agent-kit/software-factory/engine/internal/sandbox"
)

// factory es la factoría de un repositorio (arquitectura §3.12).
type factory struct {
	cfg     config.Config
	run     proc.Runner
	brain   brain.Brain
	gh      github.Client
	repo    git.Repo // lo crea Start (Open o Clone) cuando ya conoce el autor por defecto
	boxes   sandbox.Sandboxes
	texts   comment.Texts
	log     *slog.Logger
	dirs    dirs
	opts    Options
	account github.Account
	board   github.Board
	fix     cloneFix

	// Lo que la factoría usa de la máquina fuera de su carpeta de trabajo. New pone lo de verdad;
	// las pruebas lo cambian por lo suyo.
	url     string // el origin del clon
	kvm     string
	lockDir string // los cerrojos de la máquina (arquitectura §3.4)
}

var _ Factory = (*factory)(nil)

// Options son las opciones de la línea de órdenes que cambian lo que hace la factoría
// (especificación §2.1).
type Options struct {
	RunOnce bool // lo que tendría que esperar acaba con errWouldWait
	Filter  Filter
}

// errWouldWait es lo que devuelve la factoría con --run-once cuando tendría que esperar, envuelto con
// el motivo: main lo apunta y sale con 1 (especificación §2.1, decisión 13 del plan de tareas).
var errWouldWait = errors.New("con --run-once no se espera")

// New devuelve la factoría de cfg. No abre el clon: lo hace Start, cuando ya conoce el autor por
// defecto de los commits (arquitectura, decisión 26).
func New(cfg config.Config, run proc.Runner, b brain.Brain, gh github.Client, boxes sandbox.Sandboxes, texts comment.Texts, log *slog.Logger, opts Options) Factory {
	return &factory{
		cfg:     cfg,
		run:     run,
		brain:   b,
		gh:      gh,
		boxes:   boxes,
		texts:   texts,
		log:     log,
		dirs:    newDirs(cfg.Dir),
		opts:    opts,
		url:     cfg.Repo.URL(),
		kvm:     "/dev/kvm",
		lockDir: lock.Dir,
	}
}

// dirs son las carpetas de la carpeta de trabajo (especificación §9.1, arquitectura §11). Lo de
// cada issue va en issues/<N>/, y sus sesiones en issues/<N>/sesiones/.
type dirs struct {
	root, clone, logs, issues string
}

func newDirs(root string) dirs {
	return dirs{
		root:   root,
		clone:  filepath.Join(root, "clon"),
		logs:   filepath.Join(root, "logs"),
		issues: filepath.Join(root, "issues"),
	}
}

// create crea las carpetas, solo para la persona. El clon no: lo crea Start al clonar, y que exista
// es lo que dice que ya hay un clon.
func (d dirs) create() error {
	for _, dir := range []string{d.root, d.logs, d.issues} {
		if err := os.MkdirAll(dir, 0o700); err != nil {
			return fmt.Errorf("crear la carpeta de trabajo: %w", err)
		}
	}
	return nil
}

// sleep espera d o a que se acabe ctx, y entonces devuelve su error.
func sleep(ctx context.Context, d time.Duration) error {
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-time.After(d):
		return nil
	}
}
