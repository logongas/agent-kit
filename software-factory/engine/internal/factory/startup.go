package factory

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"golang.org/x/sys/unix"

	"github.com/logongas/agent-kit/software-factory/engine/internal/config"
	"github.com/logongas/agent-kit/software-factory/engine/internal/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/lock"
	"github.com/logongas/agent-kit/software-factory/engine/internal/sandbox"
)

// La etiqueta de los issues en los que trabaja un agente (especificación §6.1, paso 8).
const (
	workingLabel = "agente trabajando"
	workingColor = "D93F0B"
)

// Start sigue la especificación §6.1, pasos 3-10 (arquitectura §6, «Arranque»).
func (f *factory) Start(ctx context.Context) error {
	if err := f.dirs.create(); err != nil {
		return err
	}
	f.removeTemplateTars()
	if err := f.checkFatal(ctx); err != nil {
		return err
	}
	if err := f.waitFor(ctx, f.waitReady); err != nil {
		return err
	}
	// Va aquí, con el daemon ya comprobado: una parada en la etiqueta o en la plantilla, que
	// pueden tardar, perdería que hubo arreglo.
	if f.fix.cause != nil {
		if err := f.waitAtStart(ctx, "borrar los sandboxes de la factoría", f.removeSandboxes); err != nil {
			return err
		}
	}
	f.warn(ctx)
	label := func(ctx context.Context) error { return f.gh.EnsureLabel(ctx, workingLabel, workingColor) }
	if err := f.waitAtStart(ctx, "preparar la etiqueta «"+workingLabel+"»", label); err != nil {
		return err
	}
	if err := f.waitAtStart(ctx, "preparar la plantilla", f.ensureTemplate); err != nil {
		return err
	}
	if err := f.cleanAtStart(ctx); err != nil {
		return err
	}
	f.log.Info("factoría lista", "tablero", f.board.Number)
	return nil
}

// removeTemplateTars borra los tar de la imagen que una construcción de la plantilla cortada por un
// SIGKILL ha dejado en la carpeta de trabajo, que es la carpeta temporal de BuildTemplate. Va antes
// de construir otra: cada uno ocupa más de 3 GB, y con el disco lleno la construcción fallaría y el
// arranque esperaría para siempre. Un fallo se apunta y se sigue: solo ocupa disco. Se compara cada
// nombre, y no un Glob con la carpeta delante, que podría llevar caracteres de patrón.
func (f *factory) removeTemplateTars() {
	entries, err := os.ReadDir(f.dirs.root)
	if err != nil {
		f.log.Warn("no se han podido buscar los tar de la plantilla", "carpeta", f.dirs.root, "err", err)
		return
	}
	for _, e := range entries {
		// Match solo falla con un patrón mal formado, y TemplateTar no lo es.
		if ok, _ := filepath.Match(sandbox.TemplateTar, e.Name()); !ok || e.IsDir() {
			continue
		}
		tar := filepath.Join(f.dirs.root, e.Name())
		if err := os.Remove(tar); err != nil {
			f.log.Warn("no se ha podido borrar un tar de la plantilla", "fichero", tar, "err", err)
			continue
		}
		f.log.Info("borrado un tar de la plantilla de una construcción cortada", "fichero", tar)
	}
}

// startupError es un error de Start que no está en la lista de la infraestructura (un
// *github.PermanentError de la etiqueta, la plantilla del Brain, el cerrojo de la plantilla...) pero
// espera como ella: al arrancar no hay issue al que culpar, y solo paran checkFatal y el git local
// del clon.
type startupError struct{ err error }

func (e *startupError) Error() string { return e.err.Error() }

func (e *startupError) Unwrap() error { return e.err }

// waitAtStart es infra para los pasos de Start: lo que la vuelta tomaría por un error del issue
// también espera.
func (f *factory) waitAtStart(ctx context.Context, what string, op func(context.Context) error) error {
	return f.infra(ctx, what, func(ctx context.Context) error {
		err := op(ctx)
		if err != nil && classify(err) == classIssue {
			return &startupError{err}
		}
		return err
	})
}

// waitError es algo que no cuadra todavía en el arranque y se arregla sin relanzar el Engine: se
// espera a que cuadre.
type waitError struct{ reason string }

func (e *waitError) Error() string { return e.reason }

// notYet da un *waitError con el motivo.
func notYet(format string, args ...any) error {
	return &waitError{reason: fmt.Sprintf(format, args...)}
}

// waitFor repite check cada espera_min mientras dé un *waitError, y apunta el motivo en el log. Con
// --run-once no espera: devuelve errWouldWait con el motivo. Cualquier otro error de check es fatal.
func (f *factory) waitFor(ctx context.Context, check func(context.Context) error) error {
	for {
		err := check(ctx)
		var wait *waitError
		if !errors.As(err, &wait) {
			return err
		}
		// Lo que no cuadra porque la parada ha cortado las órdenes no es algo que esperar.
		if err := ctx.Err(); err != nil {
			return err
		}
		if f.opts.RunOnce {
			return fmt.Errorf("%w: el arranque tendría que esperar: %s", errWouldWait, wait.reason)
		}
		f.log.Warn("el arranque espera", "motivo", wait.reason, "espera", f.cfg.Wait)
		if err := sleep(ctx, f.cfg.Wait); err != nil {
			return err
		}
	}
}

// checkFatal hace las comprobaciones que paran el Engine (especificación §6.1, paso 3), salvo la del
// Brain, que hace main. Con la cuenta del token completa persona y git_autor si no vienen.
func (f *factory) checkFatal(ctx context.Context) error {
	if err := unix.Access(f.kvm, unix.R_OK|unix.W_OK); err != nil {
		return fmt.Errorf("sbx necesita leer y escribir %s: %w", f.kvm, err)
	}
	for _, name := range []string{"sbx", "docker", "git"} {
		if _, err := f.run.LookPath(name); err != nil {
			return fmt.Errorf("%s no está instalado: %w", name, err)
		}
	}
	return f.readAccount(ctx)
}

// readAccount lee la cuenta del token y comprueba que es un token clásico con los scopes que hacen
// falta (especificación §2.2, decisión 45). Si GitHub no responde, se espera; si dice que el token no
// vale, se para.
func (f *factory) readAccount(ctx context.Context) error {
	var account github.Account
	err := f.infra(ctx, "leer la cuenta del token", func(ctx context.Context) error {
		var err error
		account, err = f.gh.Account(ctx)
		if errors.Is(err, github.ErrUnauthorized) {
			// En la vuelta un 401 se reintenta; al arrancar, es una comprobación que para.
			return &fatalError{err}
		}
		return err
	})
	switch {
	case err != nil:
		return fmt.Errorf("comprobar el token: %w", err)
	case account.Scopes == nil:
		return errors.New("token no clásico: GitHub no dice sus scopes, y hace falta uno clásico con repo, project y workflow")
	}
	var missing []string
	for _, scope := range []string{"repo", "project", "workflow"} {
		if !slices.Contains(account.Scopes, scope) {
			missing = append(missing, scope)
		}
	}
	if len(missing) > 0 {
		return fmt.Errorf("al token le faltan los scopes %s", strings.Join(missing, ", "))
	}
	f.account = account
	if f.cfg.Person == "" {
		f.cfg.Person = account.Login
	}
	if f.cfg.GitAuthor == nil {
		name := account.Name
		if name == "" {
			name = account.Login
		}
		f.cfg.GitAuthor = &config.Author{Name: name, Email: fmt.Sprintf("%d+%s@users.noreply.github.com", account.ID, account.Login)}
	}
	return nil
}

// waitReady es una comprobación de waitFor que hace el paso del clon (especificación §6.1, paso 4)
// y, ya con el clon al día, las comprobaciones que esperan (paso 5). Cada intento trae otra vez el
// clon, así que un push que arregla algo se ve en el intento siguiente.
func (f *factory) waitReady(ctx context.Context) error {
	if err := f.prepareClone(ctx); err != nil {
		return err
	}
	return f.checkReady(ctx)
}

// checkReady hace las comprobaciones que esperan (especificación §6.1, paso 5) con el clon ya al día
// y prepara el tablero (paso 7, el que deja listo para después). Lo que no cuadra va junto en un
// *waitError.
func (f *factory) checkReady(ctx context.Context) error {
	var problems []string
	if problem := f.sbxNotReady(ctx); problem != "" {
		problems = append(problems, problem)
	}
	dev := "origin/" + f.cfg.DevBranch
	switch missing, err := f.missingDoProyecto(ctx); {
	case err != nil:
		problems = append(problems, "mirar do-proyecto en "+dev+": "+err.Error())
	case len(missing) > 0:
		problems = append(problems, "el proyecto no tiene el skill do-proyecto en "+dev+": faltan "+strings.Join(missing, ", "))
	}
	board, err := f.gh.EnsureBoard(ctx, columns(f.brain))
	switch {
	case errors.Is(err, github.ErrAmbiguousBoard):
		problems = append(problems, "el tablero es ambiguo (que solo uno de esos proyectos esté enlazado al repositorio): "+err.Error())
	case err != nil:
		problems = append(problems, "preparar el tablero: "+err.Error())
	default:
		f.board = board
	}
	if len(problems) > 0 {
		return notYet("%s", strings.Join(problems, "; "))
	}
	return nil
}

// sbxNotReady dice qué falta en sbx: el daemon al día y el login de Claude.
func (f *factory) sbxNotReady(ctx context.Context) string {
	// Con el daemon pidiendo reinicio fallan todas las órdenes de sbx: va antes.
	if _, err := f.restartDaemon(ctx); err != nil {
		return "el daemon de sbx: " + err.Error()
	}
	secrets, err := f.boxes.Secrets(ctx)
	if err != nil {
		return "leer los secretos de sbx: " + err.Error()
	}
	if !slices.Contains(secrets, "anthropic") {
		return "sbx no tiene el login de Claude (el secreto anthropic): hay que hacer /login en un sandbox de usar y tirar"
	}
	return ""
}

// missingDoProyecto devuelve los ficheros del skill do-proyecto (especificación §3) que no están en
// origin/<rama>. Si origin/<rama> no está en el clon, error.
func (f *factory) missingDoProyecto(ctx context.Context) ([]string, error) {
	var missing []string
	for _, path := range []string{doProyecto + "SKILL.md", doProyecto + "proyecto.sh"} {
		ok, err := f.repo.HasFile(ctx, "origin/"+f.cfg.DevBranch, path)
		if err != nil {
			return nil, err
		}
		if !ok {
			missing = append(missing, path)
		}
	}
	return missing, nil
}

// restartDaemon reinicia el daemon de sbx si lo pide, con el cerrojo exclusivo del daemon
// (especificación §8.6, arquitectura §8), y dice si lo ha reiniciado.
func (f *factory) restartDaemon(ctx context.Context) (restarted bool, err error) {
	needs, err := f.boxes.DaemonNeedsRestart(ctx)
	if err != nil || !needs {
		return false, err
	}
	l, err := lock.Exclusive(ctx, f.daemonLock())
	if err != nil {
		return false, err
	}
	defer func() { err = errors.Join(err, l.Release()) }()
	// Otra factoría puede haberlo reiniciado mientras se esperaba el cerrojo: dos reinicios
	// seguidos pararían dos veces los sandboxes de todas.
	if needs, err = f.boxes.DaemonNeedsRestart(ctx); err != nil || !needs {
		return false, err
	}
	if err := f.boxes.RestartDaemon(ctx); err != nil {
		return false, err
	}
	f.log.Info("daemon de sbx reiniciado")
	return true, nil
}

// daemonLock es el fichero del cerrojo del daemon de sbx, que es de la máquina: compartido mientras
// una vuelta usa sandboxes y exclusivo para reiniciarlo.
func (f *factory) daemonLock() string {
	return filepath.Join(f.lockDir, "software-factory-sbx-daemon.lock")
}

// warn apunta lo que conviene arreglar pero no impide trabajar (especificación §6.1, paso 6). El
// aviso por red con GitHub no hace falta: con sbx 0.55 la denegación de GitHub por sandbox funciona
// (especificación §8.2).
func (f *factory) warn(ctx context.Context) {
	secrets, err := f.boxes.Secrets(ctx)
	switch {
	case err != nil:
		f.log.Warn("no se ha podido mirar si sbx tiene el secreto github", "err", err)
	case slices.Contains(secrets, "github"):
		f.log.Warn("sbx tiene el secreto github: su proxy se lo pone a todos los sandboxes de la máquina")
	}
	if strings.EqualFold(f.cfg.Person, f.account.Login) {
		f.log.Warn("persona es la cuenta del token: GitHub no le avisa de sus propias menciones", "persona", f.cfg.Person)
	}
}
