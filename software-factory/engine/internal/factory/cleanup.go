package factory

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/comment"
	"github.com/logongas/agent-kit/software-factory/engine/internal/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/sandbox"
	"github.com/logongas/agent-kit/software-factory/engine/internal/telemetry"
)

// abandonLimit es lo que puede tardar abandon: con la parada, lo que quede lo recoge el arranque
// siguiente (arquitectura §8).
const abandonLimit = 2 * time.Minute

// abandon deshace lo que la vuelta ha dejado a medias, como una parada limpia (especificación
// §6.10, arquitectura §8): deja el clon en la rama de desarrollo igual que origin/<rama> (un merge en
// HEAD separado, un squash sin subir), para el sandbox del issue en curso, porque lo que corre dentro
// no muere al matar sbx exec, y, si la vuelta tiene su línea iniciada sin final, escribe la final
// cortada, que no cuenta. No sube nada: lo que quede en el sandbox lo tira el Prepare de la vuelta
// siguiente o la limpieza del arranque. La etiqueta ya la ha quitado la vuelta. Run la llama siempre
// que la vuelta acaba con error o la corta la parada, con un ctx que no se cancela.
func (f *factory) abandon(ctx context.Context) {
	ctx, cancel := context.WithTimeout(ctx, abandonLimit)
	defer cancel()
	// El clon primero: es git local y rápido, y con sbx colgado el Stop se comería el límite. Con la
	// cuota, Run sigue sin pasar por Start, y la vuelta siguiente usaría un clon sin limpiar.
	if err := f.cleanClone(ctx); err != nil {
		f.log.Error("no se ha podido dejar el clon en la rama de desarrollo", "err", err)
	}
	t := f.current
	f.current = nil
	if t != nil {
		// Sin infra ni boxErr: aquí no se espera, y un error que solo se apunta no necesita clase. La
		// vuelta ya ha soltado el cerrojo del daemon: si otra factoría lo está reiniciando, el Stop
		// falla, pero el reinicio para el sandbox igual.
		if err := f.boxes.Stop(ctx, t.box); err != nil {
			t.log.Warn("no se ha podido parar el sandbox", "sandbox", t.box, "err", err)
		}
	}
	if t == nil || !t.open {
		return
	}
	if err := t.end(telemetry.ResultCut, ""); err != nil {
		t.log.Error("no se ha podido escribir que la vuelta se ha cortado", "err", err)
		return
	}
	t.log.Info("vuelta cortada", "vuelta", t.number)
}

// inLoop son los issues en el bucle según las tarjetas cards: abiertos y en Pendiente o en una fase
// (isPhase). Los demás (cerrados, sin tarjeta o en otra columna) no tienen nada que hacer en su
// sandbox.
func inLoop(cards []github.Card, isPhase func(string) bool) map[int]bool {
	loop := map[int]bool{}
	for _, c := range cards {
		if !c.Closed && (c.Column == colPending || isPhase(c.Column)) {
			loop[c.Issue] = true
		}
	}
	return loop
}

// cleanAtStart recoge lo que dejó una caída (especificación §6.1 paso 10): con un solo Engine por
// repositorio, todo lo que haya es de una vuelta cortada. Quita la etiqueta de todos los issues y
// deja los sandboxes de la factoría sin nada de esa vuelta, sin subir nada (§4.7, caso 4). La
// telemetría no se toca: la iniciada sin final ya cuenta como fallo.
func (f *factory) cleanAtStart(ctx context.Context) error {
	unlabel := func(ctx context.Context) error { return f.gh.RemoveLabelEverywhere(ctx, workingLabel) }
	if err := f.waitAtStart(ctx, "quitar la etiqueta «"+workingLabel+"» de los issues", unlabel); err != nil {
		return err
	}
	return f.waitAtStart(ctx, "limpiar los sandboxes de la factoría", f.cleanSandboxes)
}

// cleanSandboxes conserva el sandbox de cada issue en el bucle con origin/issue-N, devuelto a ella,
// y borra los demás: los de issues fuera del bucle o sin issue-N (la vuelta siguiente la crea otra vez
// desde la rama de desarrollo) y los de la red de seguridad. Los que no reconoce no los toca. Cada
// intento lee otra vez el tablero y los sandboxes.
func (f *factory) cleanSandboxes(ctx context.Context) error {
	cards, err := f.cards(ctx)
	if err != nil {
		return err
	}
	loop := inLoop(cards, f.brain.IsPhase)
	boxes, err := f.boxes.Ours(ctx)
	if err != nil {
		return err
	}
	prefix := sandbox.Prefix(f.cfg.Repo)
	for _, box := range boxes {
		kind, n, ok := sandbox.ParseName(prefix, box.Name)
		if !ok {
			continue
		}
		var ref string
		keep := false
		if kind == sandbox.KindIssue && loop[n] {
			// Se mira en el clon, recién traído, que es de donde trae Prepare. Un error del clon no
			// es «no existe»: sube y se espera.
			ref = "refs/remotes/origin/" + issueBranch(n)
			if keep, err = f.repo.HasCommit(ctx, ref); err != nil {
				return err
			}
		}
		if keep {
			// Con Prepare y no con un ResetTo a secas: si la persona ha subido a issue-N con el Engine
			// parado, el sandbox no tiene ese commit, y Prepare lo trae antes del ResetTo.
			err = f.cleanedBox(ctx, box.Name, "devolverlo a "+ref, f.boxes.Prepare(ctx, box.Name, issueBranch(n), ref))
		} else {
			err = f.cleanedBox(ctx, box.Name, "borrarlo", f.boxes.Remove(ctx, box.Name))
		}
		if err != nil {
			return err
		}
	}
	return nil
}

// removeOutOfLoop borra, sin subir nada, los sandboxes de los issues que ya no están en el bucle
// según cards, la lectura del tablero de la vuelta (especificación §6.2 paso 4): fuera de una vuelta
// un sandbox no tiene nada pendiente de subir, y lo que tenga es de una vuelta cortada (§4.7, caso 4).
// Los de la red de seguridad no se miran: los borra la red siguiente de su rama o el arranque.
func (f *factory) removeOutOfLoop(ctx context.Context, cards []github.Card) error {
	loop := inLoop(cards, f.brain.IsPhase)
	prefix := sandbox.Prefix(f.cfg.Repo)
	return f.infra(ctx, "borrar los sandboxes de los issues fuera del bucle", func(ctx context.Context) error {
		boxes, err := f.boxes.Ours(ctx)
		if err != nil {
			return err
		}
		for _, box := range boxes {
			kind, n, ok := sandbox.ParseName(prefix, box.Name)
			if !ok || kind != sandbox.KindIssue || loop[n] {
				continue
			}
			if err := f.cleanedBox(ctx, box.Name, "borrarlo", f.boxes.Remove(ctx, box.Name)); err != nil {
				return err
			}
		}
		return nil
	})
}

// cleanedBox es lo que hace la limpieza con err, el error de lo que ha hecho (what) con el sandbox
// name. Si sbx responde (boxErr da un *failure), el sandbox se deja como está con un WARN y la
// limpieza sigue con los demás: uno que no se deja limpiar no puede parar el arranque ni todas las
// vueltas, y nunca llega a una sesión sin pasar antes por el Prepare de su vuelta. No cuenta en la
// telemetría de ningún issue. Si sbx no responde, devuelve el error, y se espera. Va dentro de la
// operación de infra o waitAtStart: fuera, el *failure no se repetiría, o esperaría como del arranque.
func (f *factory) cleanedBox(ctx context.Context, name, what string, err error) error {
	err = f.boxErr(ctx, name, err)
	if fail, ok := errors.AsType[*failure](err); ok {
		f.log.Warn("se deja el sandbox como está: no se ha podido limpiar", "sandbox", name, "operación", what, "err", fail)
		return nil
	}
	if err == nil {
		f.log.Info("sandbox limpio sin subir nada", "sandbox", name, "operación", what)
	}
	return err
}

// closeCut cierra los issues abiertos con la tarjeta en Hecho cuyo último comentario de la fábrica es
// «Cerrado» o «Cerrado sin fusionar»: un cierre o un descarte cortado justo antes de cerrar el issue,
// que es lo último (especificación §6.2 paso 4, §6.5). Si el último es otro, la tarjeta la ha movido
// la persona y no se toca. cards es la lectura del tablero de la vuelta.
func (f *factory) closeCut(ctx context.Context, cards []github.Card) error {
	for _, card := range cards {
		if card.Column != colDone || card.Closed {
			continue
		}
		if err := f.closeIfCut(ctx, card.Issue); err != nil {
			return err
		}
	}
	return nil
}

// closeIfCut cierra el issue n si su cierre se cortó.
func (f *factory) closeIfCut(ctx context.Context, n int) error {
	var comments []github.Comment
	read := fmt.Sprintf("leer los comentarios del issue %d", n)
	if err := f.infra(ctx, read, func(ctx context.Context) error {
		var err error
		comments, err = f.gh.Comments(ctx, n)
		return err
	}); err != nil {
		return f.skipIssue(n, read, err)
	}
	reason, cut := closingReason(comments, f.account.Login)
	if !cut {
		return nil
	}
	closing := fmt.Sprintf("cerrar el issue %d", n)
	if err := f.infra(ctx, closing, func(ctx context.Context) error {
		return f.gh.Close(ctx, n, reason)
	}); err != nil {
		return f.skipIssue(n, closing, err)
	}
	f.log.Info("issue cerrado: su cierre se había cortado", "issue", n, "motivo", reason)
	return nil
}

// skipIssue apunta el error del issue n que repetir what no arregla (un *failure) y lo deja: el issue
// se salta y la vuelta sigue con los demás, sin comentario ni telemetría, porque un solo issue que
// GitHub no deja cerrar no puede parar todas las vueltas. Los demás errores los devuelve.
func (f *factory) skipIssue(n int, what string, err error) error {
	fail, ok := errors.AsType[*failure](err)
	if !ok {
		return err
	}
	f.log.Warn("se salta el issue en Hecho: no se puede comprobar ni terminar su cierre cortado", "issue", n, "operación", what, "err", fail)
	return nil
}

// closingReason dice con qué motivo se cierra un issue cuyo último comentario de la fábrica
// (comment.IsFactory con la cuenta del token, account) es «Cerrado» (completado) o «Cerrado sin
// fusionar» (not planned). Si es otro o no hay ninguno, cut es false.
func closingReason(comments []github.Comment, account string) (reason github.CloseReason, cut bool) {
	for i := len(comments) - 1; i >= 0; i-- {
		c := comments[i]
		if !comment.IsFactory(c.Body, c.Author, account) {
			continue
		}
		switch closed, unmerged := comment.Closing(c.Body); {
		case closed:
			return github.CloseCompleted, true
		case unmerged:
			return github.CloseNotPlanned, true
		}
		return "", false
	}
	return "", false
}
