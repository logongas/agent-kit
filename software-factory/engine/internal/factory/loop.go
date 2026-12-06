package factory

import (
	"context"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/infra"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/issues"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/sandboxes"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/workspace"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/agentrunner"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/brain"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/comment"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/config"
)

// factory es la factoría de un repositorio.
type factory struct {
	cfg     config.Config
	brain   brain.Brain
	retrier *infra.Retrier     // repite lo que falla por la infraestructura: f.infra
	ws      *workspace.Manager // el clon del Engine: lo prepara Start cuando ya conoce el autor por defecto
	boxes   *sandboxes.Manager // los sandboxes de la factoría: sus órdenes, el daemon, la plantilla y la limpieza
	issues  *issues.Manager    // el issue en GitHub y su tablero: el tablero, los comentarios, la etiqueta y el cierre
	machine func() error       // la comprobación de la máquina de Start
	texts   comment.Texts
	log     *slog.Logger
	dirs    dirs
	opts    Options
	// backoff es el ritmo de las esperas de Run entre vueltas que acaban con error: cuánto dormir la
	// próxima vez, no qué hacer con ningún issue.
	backoff infra.Backoff
	current *turnCtx // la vuelta del issue en curso, para abandon; nil sin issue elegido
}

var _ Factory = (*factory)(nil)

// Options son las opciones de la línea de órdenes que cambian lo que hace la factoría.
type Options struct {
	RunOnce bool // lo que tendría que esperar acaba con infra.ErrWouldWait
	Filter  Filter
	// Runner es el programa con el que se ejecuta a los agentes: lo crea main y la factoría no sabe
	// cuál es.
	Runner agentrunner.Runner
}

// Managers son los managers con los que trabaja la factoría, ya hechos: los crea main (el Retrier y el
// Manager de los sandboxes se necesitan el uno al otro, y eso se resuelve donde se crean) y la
// factoría no sabe de qué herramientas salen.
type Managers struct {
	// Infra repite lo que falla por la infraestructura. Es el que usan los demás managers (por su
	// Retry) y la vuelta.
	Infra *infra.Retrier
	// Boxes son los sandboxes de la factoría.
	Boxes *sandboxes.Manager
	// Workspace es el clon del Engine.
	Workspace *workspace.Manager
	// Issues son los issues de GitHub y su tablero.
	Issues *issues.Manager
	// Machine comprueba la máquina al arrancar (sandboxes.CheckMachine): el primer error que
	// devuelve es fatal.
	Machine func() error
}

// New devuelve la factoría de cfg, con el Brain b, los managers m, los textos texts de los comentarios
// y el log. No abre el clon: lo hace Start, cuando ya conoce el autor por defecto de los commits.
func New(cfg config.Config, b brain.Brain, m Managers, texts comment.Texts, log *slog.Logger, opts Options) Factory {
	return &factory{
		cfg:     cfg,
		brain:   b,
		retrier: m.Infra,
		ws:      m.Workspace,
		boxes:   m.Boxes,
		issues:  m.Issues,
		machine: m.Machine,
		texts:   texts,
		log:     log,
		dirs:    newDirs(cfg.Dir),
		opts:    opts,
	}
}

// dirs son las carpetas de la carpeta de trabajo. Lo de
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
// tarda unos segundos en dar en sus lecturas lo que se acaba de escribir (medido contra GitHub: hasta
// 5 s en los issues y 3 s en el tablero), y la vuelta siguiente leería el tablero y los comentarios de
// antes de las escrituras de esta.
const readDelay = 20 * time.Second

// Run es el bucle: una vuelta tras otra hasta la parada. Tras una vuelta que acaba con error, o
// cortada por la parada, abandon deshace lo que dejó a medias; después, si no es --run-once, espera
// con backoff y empieza otra. Tras una vuelta que ha trabajado espera readDelay, y sin issues,
// espera_min.
func (f *factory) Run(ctx context.Context) error {
	for !stopped(ctx) {
		worked, err := f.turn(ctx)
		if err != nil || stopped(ctx) {
			f.abandon(context.WithoutCancel(ctx))
		}
		switch {
		case stopped(ctx):
			return nil
		case err != nil && f.opts.RunOnce: // infra.ErrWouldWait o infra.ErrQuota: main sale con 1
			return err
		case err != nil: // infra.ErrQuota, o un error antes de elegir issue
			d := f.backoff.Next(err)
			f.log.Error("vuelta sin terminar", "err", err, "espera", d)
			_ = infra.Sleep(ctx, d) // con la parada, el bucle acaba
			continue
		}
		f.backoff = infra.Backoff{}
		if f.opts.RunOnce {
			return nil
		}
		wait := readDelay
		if !worked {
			wait = f.cfg.Wait
		}
		_ = infra.Sleep(ctx, wait)
	}
	return nil
}

// stopped dice si ha llegado la parada. Run la mira con stopped y no con ctx.Err(): con la parada
// devuelve nil a propósito, y nilerr toma por un error perdido devolver nil tras ver ctx.Err().
func stopped(ctx context.Context) bool {
	return ctx.Err() != nil
}
