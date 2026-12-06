package factory

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/git"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/infra"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/issues"
)

// Start prepara la factoría antes del bucle: comprueba la máquina y el token, deja el clon al día,
// espera a que cuadre lo que se arregla sin relanzar, deja listos la etiqueta, la plantilla y el
// tablero, y recoge lo que dejó una caída.
func (f *factory) Start(ctx context.Context) error {
	if err := f.dirs.create(); err != nil {
		return err
	}
	f.boxes.RemoveTemplateTars(f.dirs.root)
	if err := f.checkFatal(ctx); err != nil {
		return err
	}
	if err := f.waitFor(ctx, f.waitReady); err != nil {
		return err
	}
	// Va aquí, con el daemon ya comprobado: una parada en la etiqueta o en la plantilla, que
	// pueden tardar, perdería que hubo arreglo.
	if f.ws.FixCause() != nil {
		if err := f.waitAtStart(ctx, "borrar los sandboxes de la factoría", f.boxes.RemoveAll); err != nil {
			return err
		}
	}
	f.warn(ctx)
	if err := f.waitAtStart(ctx, "preparar la etiqueta «"+issues.WorkingLabel+"»", f.issues.EnsureWorkingLabel); err != nil {
		return err
	}
	if err := f.waitAtStart(ctx, "preparar la plantilla", f.ensureTemplate); err != nil {
		return err
	}
	if err := f.cleanAtStart(ctx); err != nil {
		return err
	}
	f.log.Info("factoría lista", "tablero", f.issues.Board().Number)
	return nil
}

// ensureTemplate pone en los sandboxes la plantilla del Brain (ver Manager.EnsureTemplate), con la
// carpeta de trabajo como carpeta temporal de su construcción.
func (f *factory) ensureTemplate(ctx context.Context) error {
	return f.boxes.EnsureTemplate(ctx, f.brain, f.dirs.root)
}

// waitAtStart es infra para los pasos de Start: lo que la vuelta tomaría por un error del issue
// también espera.
func (f *factory) waitAtStart(ctx context.Context, what string, op func(context.Context) error) error {
	return f.infra(ctx, what, func(ctx context.Context) error {
		err := op(ctx)
		if err != nil && infra.Classify(err) == infra.ClassIssue {
			return &infra.StartupError{Err: err}
		}
		return err
	})
}

// fatalError es un fallo del arranque que ni esperar arregla: para el Engine. No deja ver el error
// de dentro, así que infra no lo repite aunque sea de infraestructura (un 401).
type fatalError struct{ error }

// waitError es algo que no cuadra todavía en el arranque y se arregla sin relanzar el Engine: se
// espera a que cuadre.
type waitError struct{ reason string }

func (e *waitError) Error() string { return e.reason }

// notYet da un *waitError con el motivo.
func notYet(format string, args ...any) error {
	return &waitError{reason: fmt.Sprintf(format, args...)}
}

// waitFor repite check cada espera_min mientras dé un *waitError, y apunta el motivo en el log. Con
// --run-once no espera: devuelve infra.ErrWouldWait con el motivo. Cualquier otro error de check es fatal.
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
			return fmt.Errorf("%w: el arranque tendría que esperar: %s", infra.ErrWouldWait, wait.reason)
		}
		f.log.Warn("el arranque espera", "motivo", wait.reason, "espera", f.cfg.Wait)
		if err := infra.Sleep(ctx, f.cfg.Wait); err != nil {
			return err
		}
	}
}

// checkFatal hace las comprobaciones que paran el Engine, salvo la del
// Brain, que hace main. Con la cuenta del token completa persona y git_autor si no vienen.
func (f *factory) checkFatal(ctx context.Context) error {
	if err := f.machine(); err != nil {
		return err
	}
	return f.readAccount(ctx)
}

// readAccount lee la cuenta del token y comprueba que es un token clásico con los scopes que hacen
// falta. Si GitHub no responde, se espera; si dice que el token no
// vale, se para.
func (f *factory) readAccount(ctx context.Context) error {
	var account github.Account
	err := f.infra(ctx, "leer la cuenta del token", func(ctx context.Context) error {
		var err error
		account, err = f.issues.ReadAccount(ctx)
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
	f.issues.SetAccount(account)
	if f.cfg.Person == "" {
		f.cfg.Person = account.Login
	}
	if f.cfg.GitAuthor == nil {
		name := account.Name
		if name == "" {
			name = account.Login
		}
		f.cfg.GitAuthor = &git.Author{Name: name, Email: fmt.Sprintf("%d+%s@users.noreply.github.com", account.ID, account.Login)}
	}
	return nil
}

// waitReady es una comprobación de waitFor que prepara el clon
// y, ya con el clon al día, hace las comprobaciones que esperan. Cada intento trae otra vez el
// clon, así que un push que arregla algo se ve en el intento siguiente.
func (f *factory) waitReady(ctx context.Context) error {
	if err := f.prepareClone(ctx); err != nil {
		return err
	}
	return f.checkReady(ctx)
}

// checkReady hace las comprobaciones que esperan con el clon ya al día
// y prepara el tablero. Lo que no cuadra va junto en un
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
	switch err := f.issues.EnsureBoard(ctx); {
	case errors.Is(err, github.ErrAmbiguousBoard):
		problems = append(problems, "el tablero es ambiguo (que solo uno de esos proyectos esté enlazado al repositorio): "+err.Error())
	case err != nil:
		problems = append(problems, "preparar el tablero: "+err.Error())
	}
	if len(problems) > 0 {
		return notYet("%s", strings.Join(problems, "; "))
	}
	return nil
}

// sbxNotReady dice qué falta en sbx: el daemon al día y el login de Claude.
func (f *factory) sbxNotReady(ctx context.Context) string {
	// Con el daemon pidiendo reinicio fallan todas las órdenes de sbx: va antes.
	if _, err := f.boxes.RestartIfNeeded(ctx); err != nil {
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

// missingDoProyecto devuelve los ficheros del skill do-proyecto que no están en
// origin/<rama>. Si origin/<rama> no está en el clon, error.
func (f *factory) missingDoProyecto(ctx context.Context) ([]string, error) {
	var missing []string
	for _, path := range []string{doProyecto + "SKILL.md", doProyecto + "proyecto.sh"} {
		ok, err := f.ws.HasFile(ctx, "origin/"+f.cfg.DevBranch, path)
		if err != nil {
			return nil, err
		}
		if !ok {
			missing = append(missing, path)
		}
	}
	return missing, nil
}

// warn apunta lo que conviene arreglar pero no impide trabajar. El aviso por red con GitHub no hace
// falta: con sbx 0.55 la denegación de GitHub por sandbox funciona.
func (f *factory) warn(ctx context.Context) {
	secrets, err := f.boxes.Secrets(ctx)
	switch {
	case err != nil:
		f.log.Warn("no se ha podido mirar si sbx tiene el secreto github", "err", err)
	case slices.Contains(secrets, "github"):
		f.log.Warn("sbx tiene el secreto github: su proxy se lo pone a todos los sandboxes de la máquina")
	}
	if strings.EqualFold(f.cfg.Person, f.issues.Account().Login) {
		f.log.Warn("persona es la cuenta del token: GitHub no le avisa de sus propias menciones", "persona", f.cfg.Person)
	}
}
