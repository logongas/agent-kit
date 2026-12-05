package factory

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/comment"
	"github.com/logongas/agent-kit/software-factory/engine/internal/git"
	"github.com/logongas/agent-kit/software-factory/engine/internal/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/sandbox"
)

// errClass es lo que se hace con un error (arquitectura §7).
type errClass int

const (
	classIssue errClass = iota // con el issue elegido, un fallo de la vuelta (*failure)
	classInfra                 // infraestructura: se repite la operación
	classStop                  // la parada, errWouldWait o errQuota: sube tal cual
)

// classify dice de qué clase es err. La infraestructura es una lista cerrada (arquitectura §7, clase
// 2): lo que no está en ella es del issue. Un plazo vencido de una petición a GitHub también cumple
// context.DeadlineExceeded, pero lleva github.ErrUnavailable y es infraestructura: si es la parada
// lo decide quien tiene el ctx, mirando ctx.Err().
func classify(err error) errClass {
	switch {
	case errors.Is(err, errWouldWait), errors.Is(err, errQuota):
		return classStop
	case errors.Is(err, github.ErrUnavailable),
		errors.As(err, new(*github.RateLimitError)),
		errors.As(err, new(*github.BoardGoneError)), // boardOp ya ha rehecho el tablero una vez
		errors.As(err, new(*git.RemoteError)),
		errors.Is(err, git.ErrLimit),
		// Con el issue elegido, quien usa el sandbox ha preguntado antes a Exists (boxErr): si sbx
		// responde, ya es un *failure.
		errors.Is(err, sandbox.ErrUnavailable),
		errors.As(err, new(*startupError)):
		return classInfra
	case errors.Is(err, context.Canceled), errors.Is(err, context.DeadlineExceeded):
		return classStop
	}
	return classIssue
}

// infra repite op hasta que sale, se acaba ctx o su error no es de infraestructura (arquitectura §7,
// clase 2, decisión 13): la vuelta sigue donde estaba, sin vueltas perdidas. Entre dos intentos
// espera 1, 2, 5, 10, 10... min (con *github.RateLimitError, hasta Reset + 5 s) y lo apunta con su
// motivo. Con --run-once no espera: devuelve errWouldWait con el motivo, que apunta main. Un
// *github.PermanentError o un *git.PushRefusedError, que repetir no arregla, sale como *failure.
func (f *factory) infra(ctx context.Context, what string, op func(context.Context) error) error {
	var r retry
	for {
		err := op(ctx)
		if err == nil || ctx.Err() != nil {
			return err
		}
		switch classify(err) {
		case classStop:
			return err
		case classIssue:
			return unrepeatable(what, err)
		}
		if err := f.pause(ctx, what, err, &r); err != nil {
			return err
		}
	}
}

// boxErr es lo que hace factory con err, el error de una orden de f.boxes sobre el sandbox name
// (arquitectura §3.11, decisión 9). Si sbx responde a Exists, exista el sandbox o no (alguien lo ha
// borrado a mano, o no se puede usar), es un fallo del issue, *failure «sandbox: <err>», que infra
// no repite y la vuelta siguiente arregla con Prepare. Si Exists también falla, sbx no responde: es
// err, que infra toma por infraestructura y repite. Va dentro de la operación que se pasa a infra,
// porque classify toma sandbox.ErrUnavailable siempre por infraestructura. Con la parada no pregunta.
func (f *factory) boxErr(ctx context.Context, name string, err error) error {
	if err == nil || ctx.Err() != nil {
		return err
	}
	if _, existsErr := f.boxes.Exists(ctx, name); existsErr != nil {
		return err
	}
	return &failure{reason: "sandbox: " + err.Error()}
}

// publish publica body en el issue n dentro de infra (arquitectura §7, decisión 13): se repite hasta
// que sale, y la vuelta sigue después. Se llama después de subir los commits que cita
// (especificación §7) y nunca se guarda en disco. Antes de repetir mira si ya está: una respuesta
// perdida tras crearlo no lo duplica.
func (f *factory) publish(ctx context.Context, n int, body string) error {
	since := time.Now().Add(-clockSkew)
	tried := false
	return f.infra(ctx, fmt.Sprintf("comentar en el issue %d", n), func(ctx context.Context) error {
		if tried {
			done, err := f.published(ctx, n, body, since)
			if err != nil || done {
				return err
			}
		}
		tried = true
		_, err := f.gh.Comment(ctx, n, body)
		return err
	})
}

// clockSkew es el margen con el que publish compara la fecha de GitHub de un comentario con el reloj
// de la máquina, que puede ir algo por delante; GitHub además la da en segundos. Es menos que
// readDelay: un comentario igual de una vuelta anterior queda siempre fuera.
const clockSkew = 10 * time.Second

// published dice si en el issue n hay un comentario de la fábrica body creado desde since. Compara
// los textos con los saltos de línea como \n y sin lo que sobra al final, por si GitHub los guarda
// con \r\n o recorta el final.
func (f *factory) published(ctx context.Context, n int, body string, since time.Time) (bool, error) {
	comments, err := f.gh.Comments(ctx, n)
	if err != nil {
		return false, err
	}
	body = normalized(body)
	return slices.ContainsFunc(comments, func(c github.Comment) bool {
		return normalized(c.Body) == body && comment.IsFactory(c.Body, c.Author, f.account.Login) && !c.Created.Before(since)
	}), nil
}

// normalized es text con los saltos de línea como \n y sin espacios ni saltos al final.
func normalized(text string) string {
	return strings.TrimRight(strings.ReplaceAll(text, "\r\n", "\n"), " \t\n")
}

// unrepeatable da el *failure de un error de GitHub que repetir no arregla (especificación §6.9,
// decisión 45), envuelto con la operación what para el log. Los demás errores salen tal cual.
func unrepeatable(what string, err error) error {
	if e, ok := errors.AsType[*github.PermanentError](err); ok {
		return fmt.Errorf("%s: %w", what, &failure{reason: e.Error()})
	}
	if e, ok := errors.AsType[*git.PushRefusedError](err); ok {
		return fmt.Errorf("%s: %w", what, &failure{reason: "push rechazado por GitHub: " + e.Msg})
	}
	return err
}

// retry es cómo van los intentos de una operación de infra.
type retry struct {
	wait backoff
	// restarted dice que ya se ha reiniciado el daemon de sbx: si la orden vuelve a fallar, se espera.
	// Si no, un daemon que sigue pidiendo reinicio se reiniciaría sin parar, y cada reinicio para los
	// sandboxes de todas las factorías de la máquina.
	restarted bool
}

// pause es lo que hace infra antes de repetir what, que ha fallado con cause. Suelta el cerrojo
// compartido del daemon de sbx, si lo tiene, y lo vuelve a coger al acabar: tenerlo mientras espera
// bloquearía el reinicio del daemon que la arreglaría (especificación §8.6, arquitectura decisión
// 10). Si ha fallado una orden de sbx y el daemon pide reinicio, lo reinicia y, la primera vez, no
// espera.
func (f *factory) pause(ctx context.Context, what string, cause error, r *retry) error {
	held := f.shared != nil
	if err := f.releaseShared(); err != nil {
		return err
	}
	if r.restarted || !f.daemonRestarted(ctx, cause) {
		if f.opts.RunOnce {
			return fmt.Errorf("%w: %s: %w", errWouldWait, what, cause)
		}
		d := r.wait.next(cause)
		msg := "se espera por un fallo de infraestructura"
		if errors.Is(cause, github.ErrUnauthorized) {
			msg = "se espera: GitHub dice que el token no vale"
		}
		f.log.Warn(msg, "operación", what, "err", cause, "espera", d)
		if err := sleep(ctx, d); err != nil {
			return err
		}
	} else {
		r.restarted = true
	}
	if held {
		return f.takeShared(ctx)
	}
	return nil
}

// daemonRestarted dice si, tras fallar una orden de sbx con cause, el daemon pedía reinicio y se ha
// reiniciado. Si sbx no responde, tampoco dice si lo pide: entonces no, y se espera como con
// cualquier fallo.
func (f *factory) daemonRestarted(ctx context.Context, cause error) bool {
	if !errors.Is(cause, sandbox.ErrUnavailable) {
		return false
	}
	restarted, err := f.restartDaemon(ctx)
	return err == nil && restarted
}
