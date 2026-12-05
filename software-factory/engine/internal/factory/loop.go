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
	// backoff es el ritmo de las esperas de Run entre vueltas que acaban con error: cuánto dormir la
	// próxima vez, no qué hacer con ningún issue (arquitectura §4).
	backoff backoff
	shared  lock.Lock // el cerrojo compartido del daemon de sbx, mientras la vuelta lo tiene
	current *turnCtx  // la vuelta del issue en curso, para abandon; nil sin issue elegido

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

// errQuota es la cuota de Claude agotada (arquitectura §7, clase 3): la vuelta acaba con su línea
// final cuota y Run espera antes de la siguiente.
var errQuota = errors.New("cuota de Claude agotada")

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

// readDelay es lo que espera Run tras una vuelta que ha trabajado, antes de la siguiente: GitHub
// tarda unos segundos en dar en sus lecturas lo que se acaba de escribir (medido en la tarea 19: hasta
// 5 s en los issues y 3 s en el tablero), y la vuelta siguiente leería el tablero y los comentarios de
// antes de las escrituras de esta.
const readDelay = 20 * time.Second

// Run es el bucle (especificación §6.2, arquitectura §6 «Vuelta»): una vuelta tras otra hasta la
// parada. Tras una vuelta que acaba con error, o cortada por la parada, abandon deshace lo que dejó a
// medias; después, si no es --run-once, espera con backoff y empieza otra. Tras una vuelta que ha
// trabajado espera readDelay, y sin issues, espera_min.
func (f *factory) Run(ctx context.Context) error {
	for !stopped(ctx) {
		worked, err := f.turn(ctx)
		if err != nil || stopped(ctx) {
			f.abandon(context.WithoutCancel(ctx))
		}
		switch {
		case stopped(ctx):
			return nil
		case err != nil && f.opts.RunOnce: // errWouldWait o errQuota: main sale con 1 (especificación §2.1)
			return err
		case err != nil: // errQuota, o un error antes de elegir issue
			d := f.backoff.next(err)
			f.log.Error("vuelta sin terminar", "err", err, "espera", d)
			_ = sleep(ctx, d) // con la parada, el bucle acaba
			continue
		}
		f.backoff = backoff{}
		if f.opts.RunOnce {
			return nil
		}
		wait := readDelay
		if !worked {
			wait = f.cfg.Wait
		}
		_ = sleep(ctx, wait)
	}
	return nil
}

// stopped dice si ha llegado la parada. Run la mira con stopped y no con ctx.Err(): con la parada
// devuelve nil a propósito, y nilerr toma por un error perdido devolver nil tras ver ctx.Err().
func stopped(ctx context.Context) bool {
	return ctx.Err() != nil
}

// backoff son las esperas de infraestructura y de cuota (especificación §6.9): 1, 2, 5 y 10 minutos,
// y después 10; con el cupo de GitHub agotado, hasta la hora que da GitHub y 5 s más. El vacío
// empieza por 1.
type backoff struct{ done int }

// next es la espera siguiente tras el error err.
func (b *backoff) next(err error) time.Duration {
	steps := [...]time.Duration{time.Minute, 2 * time.Minute, 5 * time.Minute, 10 * time.Minute}
	d := steps[min(b.done, len(steps)-1)]
	b.done++
	if e, ok := errors.AsType[*github.RateLimitError](err); ok {
		d = max(time.Until(e.Reset), 0) + 5*time.Second
	}
	return d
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
