package factory

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"

	"github.com/logongas/agent-kit/software-factory/engine/internal/git"
)

// cloneFix es el arreglo del clon roto (especificación §6.1, paso 4): se vacía la carpeta del clon y
// se vuelve a clonar en ella. Dura todo Start: hay un solo arreglo por arranque.
type cloneFix struct {
	// cause es por qué no se podía usar el clon. Si no es nil tras waitReady, ha habido arreglo y
	// Start borra los sandboxes de la factoría.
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
	case stopping, errors.Is(err, errWouldWait):
		return cloneStopped
	case errors.As(err, new(*fatalError)):
		return cloneFatal
	default:
		return cloneBroken
	}
}

// prepareClone es el paso del clon (especificación §6.1, paso 4) como comprobación de waitFor: se
// espera mientras la rama de desarrollo no exista en GitHub, y con infra mientras git no llegue a
// GitHub. Un clon roto se vacía y se vuelve a clonar, una vez por Start; lo que falle después es
// fatal.
func (f *factory) prepareClone(ctx context.Context) error {
	if err := f.devOnGitHub(ctx); err != nil {
		return err
	}
	for {
		err := f.infra(ctx, "preparar el clon "+f.dirs.clone, f.syncClone)
		switch classifyClone(err, ctx.Err() != nil) {
		case cloneReady:
			return nil
		case cloneStopped, cloneFatal:
			return err
		}
		// Si la rama se ha borrado en GitHub, el clon no tiene origin/<rama> sin estar roto.
		if err := f.devOnGitHub(ctx); err != nil {
			return err
		}
		if f.fix.cause != nil {
			return fmt.Errorf("el clon del Engine en %s no se puede usar ni tras volver a clonarlo: %w (antes: %w)", f.dirs.clone, err, f.fix.cause)
		}
		f.log.Warn("el clon del Engine no se puede usar: se vacía y se vuelve a clonar", "clon", f.dirs.clone, "err", err)
		f.fix = cloneFix{cause: err, pending: true}
	}
}

// devOnGitHub da un *waitError si la rama de desarrollo no existe en GitHub o no se sabe.
func (f *factory) devOnGitHub(ctx context.Context) error {
	dev := f.cfg.DevBranch
	exists, err := f.gh.BranchExists(ctx, dev)
	switch {
	case err != nil:
		return notYet("mirar si la rama %s existe en GitHub: %v", dev, err)
	case !exists:
		return notYet("la rama de desarrollo %s no existe en GitHub", dev)
	}
	return nil
}

// syncClone abre el clon de la carpeta de trabajo y lo trae de GitHub o, si no hay o está pendiente
// el arreglo, clona con la rama de desarrollo como única rama local, y después deshace lo que dejó a
// medias una caída.
func (f *factory) syncClone(ctx context.Context) error {
	if f.fix.pending {
		if err := f.emptyClone(); err != nil {
			return err
		}
		repo, err := f.clone(ctx)
		if err != nil {
			return err
		}
		f.repo, f.fix.pending = repo, false
	} else if err := f.openClone(ctx); err != nil {
		return err
	}
	origin := "origin/" + f.cfg.DevBranch
	if _, err := f.repo.RevParse(ctx, origin); err != nil {
		return fmt.Errorf("%s no está en el clon ya traído: %w", origin, err)
	}
	return f.cleanClone(ctx)
}

// openClone abre el clon que hay y lo trae de GitHub o, si no hay, clona. Un enlace a un clon sano
// se usa como el clon.
func (f *factory) openClone(ctx context.Context) error {
	clone, author := f.dirs.clone, *f.cfg.GitAuthor
	_, err := os.Stat(clone)
	switch {
	case errors.Is(err, fs.ErrNotExist):
		f.log.Info("clonando el repositorio", "rama", f.cfg.DevBranch)
		f.repo, err = f.clone(ctx)
		return err
	case err != nil:
		return fmt.Errorf("mirar el clon del Engine en %s: %w", clone, err)
	}
	f.repo = git.Open(f.run, clone, f.cfg.DevBranch, f.cfg.Token, author)
	if err := f.checkOrigin(ctx); err != nil {
		return err
	}
	return f.repo.Fetch(ctx, "origin")
}

// clone clona en la carpeta del clon, que crea solo para la persona: git la crearía con la umask.
// Si ya existe, es la que acaba de vaciar el arreglo y se queda como está, igual que la raíz, logs e
// issues cuando ya existen.
func (f *factory) clone(ctx context.Context) (git.Repo, error) {
	if err := os.Mkdir(f.dirs.clone, 0o700); err != nil && !errors.Is(err, fs.ErrExist) {
		return nil, fmt.Errorf("preparar la carpeta del clon: %w", err)
	}
	return git.Clone(ctx, f.run, f.url, f.dirs.clone, f.cfg.DevBranch, f.cfg.Token, *f.cfg.GitAuthor)
}

// checkOrigin comprueba que el clon es del repositorio de la factoría: una carpeta de trabajo de
// otro repositorio no se arregla volviendo a clonar, porque sus issues/ también son de ese otro.
func (f *factory) checkOrigin(ctx context.Context) error {
	u, err := f.repo.OriginURL(ctx)
	if err != nil {
		return err
	}
	// f.url es la URL de la que se clona: cfg.Repo.URL() o, en las pruebas, el bare.
	if u != f.url && !f.cfg.Repo.SameURL(u) {
		return &fatalError{fmt.Errorf("la carpeta de trabajo es de otro repositorio (origin %s, configurado %s): usa otra carpeta_trabajo o borra la vieja entera, clon/ e issues/", u, f.url)}
	}
	return nil
}

// emptyClone vacía la carpeta del clon para el arreglo. Un enlace o un fichero en su sitio no se
// toca: es fatal, como no poder vaciarla.
func (f *factory) emptyClone() error {
	clone := f.dirs.clone
	info, err := os.Lstat(clone)
	switch {
	case err == nil && !info.IsDir():
		err = errors.New("no es una carpeta (es un enlace o un fichero): no se toca")
	case err == nil || errors.Is(err, fs.ErrNotExist):
		err = emptyDir(clone)
	}
	if err != nil {
		return &fatalError{fmt.Errorf("el clon del Engine en %s no se puede usar ni rehacer: %w (antes: %w)", clone, err, f.fix.cause)}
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

// cleanClone deja el clon en la rama de desarrollo igual que origin/<rama>, sin cambios ni merges a
// medias: con un solo Engine por repositorio, lo que haya es de una caída (especificación §6.1,
// paso 4) o de una vuelta que se ha cortado (abandon). Un merge a medias es de HEAD separado y se
// deshace antes de volver a la rama; un squash sin subir se deshace con el reset. Si no se puede
// volver a la rama, el reset falla y su error lleva el de la vuelta.
func (f *factory) cleanClone(ctx context.Context) error {
	if f.repo.MergeInProgress() {
		f.log.Warn("se deshace un merge a medias en el clon")
		if err := f.repo.MergeAbort(ctx); err != nil {
			return err
		}
	}
	onDev, err := f.repo.OnDev(ctx)
	if err != nil {
		return err
	}
	var switchErr error
	if !onDev {
		f.log.Warn("el clon no estaba en la rama de desarrollo: se vuelve a ella", "rama", f.cfg.DevBranch)
		switchErr = f.repo.SwitchDev(ctx)
	}
	origin := "origin/" + f.cfg.DevBranch
	if switchErr == nil {
		pushed, err := f.repo.IsAncestor(ctx, "HEAD", origin)
		if err != nil {
			return err
		}
		if !pushed {
			f.log.Warn("se tiran los commits de la rama de desarrollo del clon que no están en "+origin+" (un squash sin subir)", "rama", f.cfg.DevBranch)
		}
	}
	if err := f.repo.ResetHard(ctx, origin); err != nil {
		if switchErr != nil {
			return fmt.Errorf("%w (antes no se pudo volver a la rama de desarrollo: %w)", err, switchErr)
		}
		return err
	}
	return nil
}

// removeSandboxes borra todos los sandboxes de la factoría tras el arreglo del clon: su workspace
// era el clon vaciado, y sbx tenía sus remotos sandbox-<n> en el .git/config de antes. Se vuelven
// a crear cuando hacen falta. Cada intento vuelve a listarlos.
func (f *factory) removeSandboxes(ctx context.Context) error {
	boxes, err := f.boxes.Ours(ctx)
	if err != nil || len(boxes) == 0 {
		return err
	}
	f.log.Warn("se borran los sandboxes de la factoría: su workspace era el clon que se ha vuelto a clonar", "sandboxes", len(boxes))
	for _, box := range boxes {
		if err := f.boxes.Remove(ctx, box.Name); err != nil {
			return err
		}
		f.log.Info("sandbox borrado", "sandbox", box.Name)
	}
	return nil
}
