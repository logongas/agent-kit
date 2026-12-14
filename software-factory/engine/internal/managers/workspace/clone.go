package workspace

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/git"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/infra"
)

// cloneFix es el arreglo del clon roto: se vacía la carpeta del clon y
// se vuelve a clonar en ella. Dura todo Start: hay un solo arreglo por arranque.
type cloneFix struct {
	// cause es por qué no se podía usar el clon. Si no es nil tras Prepare, ha habido arreglo.
	cause error
	// pending dice que falta vaciar y clonar: sigue así mientras una espera corte el reclonado, para
	// que el intento siguiente no se encuentre la carpeta a medio llenar.
	pending bool
}

// fatalError es un fallo del arranque que ni esperar ni volver a clonar arreglan: para el Engine. No
// deja ver el error de dentro, así que infra no lo repite aunque sea de infraestructura (un 401).
type fatalError struct{ error }

// cloneClass es lo que se hace con el error de un intento de preparar el clon.
type cloneClass int

const (
	cloneReady   cloneClass = iota // el clon está listo
	cloneStopped                   // la parada ha cortado las órdenes, o con --run-once habría que esperar
	cloneFatal                     // se para el Engine
	cloneBroken                    // sin clase: el clon está roto y se arregla
)

// classifyClone clasifica el error de syncClone tras infra, que ya ha esperado mientras git no
// llegaba a GitHub; stopping dice si ha llegado la parada.
func classifyClone(err error, stopping bool) cloneClass {
	switch {
	case err == nil:
		return cloneReady
	case stopping, errors.Is(err, infra.ErrWouldWait):
		return cloneStopped
	case errors.As(err, new(*fatalError)):
		return cloneFatal
	default:
		return cloneBroken
	}
}

// Prepare deja el clon listo, con author como autor de los commits: lo clona en la rama de
// desarrollo si no lo hay, comprueba su origin y lo trae. Es una comprobación de waitFor: se
// espera mientras devOnGitHub, que dice si la rama de desarrollo está en GitHub, dé error, y con
// Retry mientras git no llegue a GitHub. Un clon roto se vacía y se vuelve a clonar, una vez por
// Start; lo que falle después es fatal. Los errores de devOnGitHub se devuelven tal cual.
func (m *Manager) Prepare(ctx context.Context, author git.Author, devOnGitHub func(context.Context) error) error {
	m.open(author)
	if err := devOnGitHub(ctx); err != nil {
		return err
	}
	for {
		err := m.retry(ctx, "preparar el clon "+m.cloneDir(), m.syncClone)
		switch classifyClone(err, ctx.Err() != nil) {
		case cloneReady:
			return nil
		case cloneStopped, cloneFatal:
			return err
		}
		// Si la rama se ha borrado en GitHub, el clon no tiene origin/<rama> sin estar roto.
		if err := devOnGitHub(ctx); err != nil {
			return err
		}
		if m.fix.cause != nil {
			return fmt.Errorf("el clon del Engine en %s no se puede usar ni tras volver a clonarlo: %w (antes: %w)", m.cloneDir(), err, m.fix.cause)
		}
		m.log.Warn("el clon del Engine no se puede usar: se vacía y se vuelve a clonar", "clon", m.cloneDir(), "err", err)
		m.fix = cloneFix{cause: err, pending: true}
	}
}

// FixCause es por qué no se podía usar el clon si Prepare lo ha arreglado, o nil si no ha hecho
// falta arreglo.
func (m *Manager) FixCause() error {
	return m.fix.cause
}

// syncClone abre el clon de la carpeta de trabajo y lo trae de GitHub o, si no hay o está pendiente
// el arreglo, clona con la rama de desarrollo como única rama local.
func (m *Manager) syncClone(ctx context.Context) error {
	if m.fix.pending {
		if err := m.emptyClone(); err != nil {
			return err
		}
		if err := m.cloneRepo(ctx); err != nil {
			return err
		}
		m.fix.pending = false
	} else if err := m.openClone(ctx); err != nil {
		return err
	}
	origin := "origin/" + m.cfg.DevBranch
	if _, err := m.clone.RevParse(ctx, origin); err != nil {
		return fmt.Errorf("%s no está en el clon ya traído: %w", origin, err)
	}
	return nil
}

// openClone trae de GitHub el clon que hay o, si no hay, clona. Un enlace a un clon sano se usa
// como el clon.
func (m *Manager) openClone(ctx context.Context) error {
	_, err := os.Stat(m.cloneDir())
	switch {
	case errors.Is(err, fs.ErrNotExist):
		m.log.Info("clonando el repositorio", "rama", m.cfg.DevBranch)
		return m.cloneRepo(ctx)
	case err != nil:
		return fmt.Errorf("mirar el clon del Engine en %s: %w", m.cloneDir(), err)
	}
	if err := m.checkOrigin(ctx); err != nil {
		return err
	}
	return m.clone.Fetch(ctx)
}

// cloneRepo clona en la carpeta del clon, que crea solo para la persona: git la crearía con la
// umask. Si ya existe, es la que acaba de vaciar el arreglo y se queda como está, igual que la raíz,
// logs e issues cuando ya existen.
func (m *Manager) cloneRepo(ctx context.Context) error {
	if err := m.removeOrphanWorktrees(); err != nil {
		return &fatalError{fmt.Errorf("borrar los worktrees de un clon que ya no está: %w", err)}
	}
	if err := os.Mkdir(m.cloneDir(), 0o700); err != nil && !errors.Is(err, fs.ErrExist) {
		return fmt.Errorf("preparar la carpeta del clon: %w", err)
	}
	return m.clone.Clone(ctx, m.cfg.URL, m.cfg.DevBranch)
}

// removeOrphanWorktrees borra las carpetas de los worktrees de un clon anterior: el nuevo no las
// conoce, y start no crea un worktree en una carpeta que ya tiene algo.
func (m *Manager) removeOrphanWorktrees() error {
	entries, err := os.ReadDir(m.cfg.Dir)
	if errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	for _, e := range entries {
		branch, ok := strings.CutPrefix(e.Name(), cloneName+worktreeMark)
		if !ok || issueNumber(branch) == 0 || !e.IsDir() {
			continue
		}
		dir := filepath.Join(m.cfg.Dir, e.Name())
		m.log.Warn("se borra un worktree de un clon que ya no está", "worktree", dir)
		if err := os.RemoveAll(dir); err != nil {
			return err
		}
	}
	return nil
}

// checkOrigin comprueba que el clon es del repositorio de la factoría: una carpeta de trabajo de
// otro repositorio no se arregla volviendo a clonar, porque sus issues/ también son de ese otro.
func (m *Manager) checkOrigin(ctx context.Context) error {
	u, err := m.clone.OriginURL(ctx)
	if err != nil {
		return err
	}
	// cfg.URL es la URL de la que se clona: la del repositorio o, en las pruebas, el bare.
	if !sameURL(u, m.cfg.URL) {
		return &fatalError{fmt.Errorf("la carpeta de trabajo es de otro repositorio (origin %s, configurado %s): usa otra carpeta_trabajo o borra la vieja entera, clon/ e issues/", u, m.cfg.URL)}
	}
	return nil
}

// sameURL dice si a y b son la misma URL de repositorio: sin distinguir mayúsculas, como GitHub, y
// con o sin el .git final.
func sameURL(a, b string) bool {
	norm := func(u string) string { return strings.TrimSuffix(strings.ToLower(u), ".git") }
	return norm(a) == norm(b)
}

// emptyClone vacía la carpeta del clon para el arreglo. Un enlace o un fichero en su sitio no se
// toca: es fatal, como no poder vaciarla.
func (m *Manager) emptyClone() error {
	clone := m.cloneDir()
	info, err := os.Lstat(clone)
	switch {
	case err == nil && !info.IsDir():
		err = errors.New("no es una carpeta (es un enlace o un fichero): no se toca")
	case err == nil || errors.Is(err, fs.ErrNotExist):
		err = emptyDir(clone)
	}
	if err != nil {
		return &fatalError{fmt.Errorf("el clon del Engine en %s no se puede usar ni rehacer: %w (antes: %w)", clone, err, m.fix.cause)}
	}
	return nil
}

// emptyDir borra lo que hay dentro de dir sin borrar dir. RemoveAll no sigue los enlaces de dentro.
func emptyDir(dir string) error {
	entries, err := os.ReadDir(dir)
	if errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	for _, e := range entries {
		if err := os.RemoveAll(filepath.Join(dir, e.Name())); err != nil {
			return err
		}
	}
	return nil
}
