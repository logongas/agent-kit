package factory

import (
	"context"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/issues"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/sandboxes"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/workspace"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/telemetry"
)

// abandonLimit es lo que puede tardar abandon: con la parada, lo que quede lo recoge el arranque
// siguiente.
const abandonLimit = 2 * time.Minute

// abandon deshace lo que la vuelta ha dejado a medias, como una parada limpia: deja el clon en la
// rama de desarrollo igual que origin/<rama> (un merge en HEAD separado, un squash sin subir), para
// el sandbox del issue en curso, porque lo que corre dentro no muere al matar sbx exec, y, si la
// vuelta tiene su línea iniciada sin final, escribe la final cortada, que no cuenta. No sube nada:
// lo que quede en el sandbox lo tira el Prepare de la vuelta siguiente o la limpieza del arranque.
// La etiqueta ya la ha quitado la vuelta. Run la llama siempre que la vuelta acaba con error o la
// corta la parada, con un ctx que no se cancela.
func (f *factory) abandon(ctx context.Context) {
	ctx, cancel := context.WithTimeout(ctx, abandonLimit)
	defer cancel()
	// El clon primero: es git local y rápido, y con sbx colgado el Stop se comería el límite. Con la
	// cuota, Run sigue sin pasar por Start, y la vuelta siguiente usaría un clon sin limpiar.
	if err := f.ws.CleanClone(ctx); err != nil {
		f.log.Error("no se ha podido dejar el clon en la rama de desarrollo", "err", err)
	}
	t := f.current
	f.current = nil
	if t != nil {
		// Sin infra ni BoxErr: aquí no se espera, y un error que solo se apunta no necesita clase. La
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

// cleanAtStart recoge lo que dejó una caída: con un solo Engine por
// repositorio, todo lo que haya es de una vuelta cortada. Quita la etiqueta de todos los issues y
// deja los sandboxes de la factoría sin nada de esa vuelta, sin subir nada. La
// telemetría no se toca: la iniciada sin final ya cuenta como fallo.
func (f *factory) cleanAtStart(ctx context.Context) error {
	if err := f.waitAtStart(ctx, "quitar la etiqueta «"+issues.WorkingLabel+"» de los issues", f.issues.RemoveWorkingLabelEverywhere); err != nil {
		return err
	}
	clean := func(ctx context.Context) error { return f.boxes.CleanSandboxes(ctx, cleanLoop{f}) }
	return f.waitAtStart(ctx, "limpiar los sandboxes de la factoría", clean)
}

// cleanLoop es lo que sabe la factoría para la limpieza de sandboxes de managers/sandboxes.
type cleanLoop struct{ f *factory }

var _ sandboxes.Loop = cleanLoop{}

// InLoop lee el tablero y devuelve los issues en el bucle.
func (l cleanLoop) InLoop(ctx context.Context) (map[int]bool, error) {
	cards, err := l.f.issues.Cards(ctx)
	if err != nil {
		return nil, err
	}
	return inLoop(cards, l.f.brain.IsPhase), nil
}

// Branch es la rama del issue n.
func (l cleanLoop) Branch(n int) string { return workspace.IssueBranch(n) }

// HasCommit dice si ref está en el clon.
func (l cleanLoop) HasCommit(ctx context.Context, ref string) (bool, error) {
	return l.f.ws.HasCommit(ctx, ref)
}
