// Software-factory es el Engine de la Software Factory: lleva los issues de un repositorio de GitHub
// por las fases de su Brain, con un agente de Claude Code en un sandbox de sbx por issue.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"os"
	"os/signal"
	"path/filepath"
	"runtime/debug"
	"strings"
	"syscall"

	softwarefactory "github.com/logongas/agent-kit/software-factory"
	"github.com/logongas/agent-kit/software-factory/engine/internal/factory"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/git"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/sbx"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/infra"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/issues"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/sandboxes"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/workspace"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/lock"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/logging"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/brain"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/claude"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/comment"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/config"
)

const usage = `software-factory %s

Uso: software-factory --config <fichero> [--brain <carpeta>] [--run-once] [-i|--issue-filter N|LOGIN]

  --config <fichero>            Obligatoria: la configuración de la factoría.
  --brain <carpeta>             Usa un Brain local en vez del embebido que dice la configuración.
  --run-once                    Una sola vuelta y sale.
  -i, --issue-filter N|LOGIN    Solo el issue N o los issues cuyo autor es esa cuenta.
`

type options struct {
	config      string
	brain       string
	runOnce     bool
	issueFilter string
}

func main() {
	// Lo primero, antes de lanzar nada: con GIT_DIR o las demás heredadas, git trabajaría en otro
	// repositorio, y git.Repo se niega a lanzar git (ADR-03 de agents_wiki/software-factory/integraciones/git/ADR.md).
	cleared, err := git.ClearInheritedRepo()
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	code, msg := run(os.Args[1:], cleared)
	fmt.Fprint(os.Stderr, msg)
	os.Exit(code)
}

// run devuelve el código de salida y lo que hay que escribir en la salida de errores. cleared son
// los nombres de las variables de git heredadas que ha quitado main.
func run(args, cleared []string) (int, string) {
	opts, err := parseFlags(args)
	if err != nil {
		msg := fmt.Sprintf(usage, version())
		if !errors.Is(err, flag.ErrHelp) {
			msg = err.Error() + "\n\n" + msg
		}
		return 2, msg
	}
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, os.Interrupt)
	defer stop()
	return engine(ctx, opts, cleared, lock.Dir, os.Stdout)
}

func parseFlags(args []string) (options, error) {
	var opts options
	fs := flag.NewFlagSet("software-factory", flag.ContinueOnError)
	// Los errores y el uso los escribe run: así sale el mismo uso cuando falta --config, que flag no detecta.
	fs.SetOutput(io.Discard)
	fs.StringVar(&opts.config, "config", "", "")
	fs.StringVar(&opts.brain, "brain", "", "")
	fs.BoolVar(&opts.runOnce, "run-once", false, "")
	fs.StringVar(&opts.issueFilter, "i", "", "")
	fs.StringVar(&opts.issueFilter, "issue-filter", "", "")
	if err := fs.Parse(args); err != nil {
		return options{}, err
	}
	if fs.NArg() > 0 {
		return options{}, fmt.Errorf("argumentos de más: %v", fs.Args())
	}
	if opts.config == "" {
		return options{}, errors.New("falta --config")
	}
	return opts, nil
}

// engine monta el Engine a mano y lo arranca. Lo que falla antes
// de tener el log va en el mensaje para la salida de errores; lo demás, en el log.
func engine(ctx context.Context, opts options, cleared []string, lockDir string, stdout io.Writer) (code int, msg string) {
	cfg, err := config.Load(opts.config)
	if err != nil {
		return 1, err.Error() + "\n"
	}
	repoLock, err := lock.TryExclusive(filepath.Join(lockDir, "software-factory-"+config.Slug(cfg.Repo)+".lock"))
	if errors.Is(err, lock.ErrBusy) {
		return 1, fmt.Sprintf("ya hay una factoría de %s en esta máquina: %v\n", cfg.Repo, err)
	}
	if err != nil {
		return 1, err.Error() + "\n"
	}
	defer func() {
		if err := repoLock.Release(); err != nil {
			msg += fmt.Sprintf("soltar el cerrojo: %v\n", err)
		}
	}()
	log, logFile, err := logging.New(filepath.Join(cfg.Dir, "logs"), stdout, "factory", "issue", cfg.Token.Reveal())
	if err != nil {
		return 1, err.Error() + "\n"
	}
	defer func() {
		if err := logFile.Close(); err != nil {
			msg += fmt.Sprintf("cerrar el log: %v\n", err)
		}
	}()
	log.Info("arranca la factoría", "repositorio", cfg.Repo, "version", version())
	if len(cleared) > 0 {
		// Solo los nombres: un GIT_CONFIG_PARAMETERS heredado puede llevar un token.
		log.Warn("quitadas del entorno las variables de git heredadas", "variables", strings.Join(cleared, ","))
	}
	warnConfigMode(log, opts.config)

	run := proc.New()
	b, err := loadBrain(cfg.Brain, opts.brain)
	if err != nil {
		log.Error("Brain inválido", "err", err)
		return 1, ""
	}
	texts, err := comment.New()
	if err != nil {
		log.Error("las plantillas de los comentarios no compilan", "err", err)
		return 1, ""
	}
	f := factory.New(cfg, b, newManagers(cfg, b, run, opts.runOnce, log), texts, log, factory.Options{
		RunOnce: opts.runOnce,
		Filter:  factory.ParseFilter(opts.issueFilter),
		Runner:  claude.Runner{},
	})
	return serve(ctx, f, log), ""
}

// newManagers crea los managers de la factoría con las herramientas de verdad: git y lo instalado con
// run, GitHub, sbx y los cerrojos de la máquina. El Retrier y el Manager de los sandboxes se necesitan
// el uno al otro (el Retrier recibe el Manager como su infra.Daemon y el Manager repite con el
// Retrier), y se resuelve con retry, que llama al Retrier cuando ya está hecho; los demás managers
// repiten con el mismo retry.
func newManagers(cfg config.Config, b brain.Brain, run proc.Runner, runOnce bool, log *slog.Logger) factory.Managers {
	var retrier *infra.Retrier
	retry := func(ctx context.Context, what string, op func(context.Context) error) error {
		return retrier.Do(ctx, what, op)
	}
	clon := filepath.Join(cfg.Dir, "clon")
	prefix := sandboxes.Prefix(config.Slug(cfg.Repo))
	boxes := sandboxes.NewManager(sandboxes.New(sbx.New(run, clon), prefix, clon, cfg.Network),
		prefix, sandboxes.LockDir, log, retry)
	retrier = infra.NewRetrier(log, runOnce, boxes)
	return factory.Managers{
		Infra: retrier,
		Boxes: boxes,
		Workspace: workspace.New(run, workspace.Config{
			Dir:       clon,
			URL:       cfg.Repo.URL(),
			DevBranch: cfg.DevBranch,
			Plans:     cfg.Plans,
			Token:     cfg.Token,
		}, log, retry),
		Issues:  issues.New(github.New(cfg.Token, cfg.Repo), issues.Config{Repo: cfg.Repo, Brain: b}, log, retry),
		Machine: func() error { return sandboxes.CheckMachine(sandboxes.KVM, run.LookPath) },
	}
}

// warnConfigMode avisa si el fichero de configuración, que lleva el token, no tiene permisos 600:
// solo avisa.
func warnConfigMode(log *slog.Logger, path string) {
	info, err := os.Stat(path)
	if err != nil {
		log.Warn("no se han podido mirar los permisos de la configuración", "err", err)
		return
	}
	if mode := info.Mode().Perm(); mode != 0o600 {
		log.Warn("la configuración lleva el token y no tiene permisos 600", "fichero", path, "permisos", fmt.Sprintf("%#o", mode))
	}
}

// loadBrain carga el Brain embebido name o, si dir no es "", el de la carpeta dir (--brain).
func loadBrain(name, dir string) (brain.Brain, error) {
	if dir != "" {
		return brain.Load(os.DirFS(dir))
	}
	sub, err := fs.Sub(softwarefactory.Brains, "brain/"+name)
	if err != nil {
		return nil, fmt.Errorf("el Brain %s: %w", name, err)
	}
	return brain.Load(sub)
}

// serve arranca f, lanza su bucle y devuelve el código de salida: 0 si se para por una señal o, con
// --run-once, tras una vuelta; 1 con un error fatal del arranque o, con --run-once, si tendría que
// esperar o se ha acabado la cuota de Claude.
func serve(ctx context.Context, f factory.Factory, log *slog.Logger) int {
	if err := f.Start(ctx); err != nil {
		if ctx.Err() != nil {
			log.Info("parada durante el arranque")
			return 0
		}
		log.Error("no se puede arrancar", "err", err)
		return 1
	}
	if err := f.Run(ctx); err != nil {
		log.Error("la vuelta no ha terminado", "err", err)
		return 1
	}
	return 0
}

// version es la revisión de git con la que se compiló; con go install @latest no hay vcs.revision
// y queda la versión del módulo, que la lleva dentro.
func version() string {
	info, ok := debug.ReadBuildInfo()
	if !ok {
		return "(versión desconocida)"
	}
	for _, s := range info.Settings {
		if s.Key == "vcs.revision" {
			return s.Value
		}
	}
	return info.Main.Version
}
