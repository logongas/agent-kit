package workspace

import (
	"context"
	"errors"
	"io"
	"strconv"
	"strings"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/git"
)

// Lo que se hace con la rama de un issue, con git-manager. n es el número del issue. Todo lo que
// habla con GitHub va dentro de Retry, y sus errores son los de gitmanager.Client (ver types.go).

// issueOp es git-manager haciendo what en la rama del issue n, dentro de Retry.
func issueOp[T any](ctx context.Context, m *Manager, what string, n int, op func(context.Context) (T, error)) (T, error) {
	var out T
	err := m.retry(ctx, what+" del issue "+strconv.Itoa(n), func(ctx context.Context) error {
		var err error
		out, err = op(ctx)
		return err
	})
	return out, err
}

// Start deja la rama del issue n de título title en GitHub y su worktree en la carpeta de trabajo, y
// trae el clon. Si no tiene ninguna (Branch), la crea desde la rama de desarrollo con el nombre de
// BranchName; si la tiene, usa esa aunque el título haya cambiado. Si la que tiene en local ya se
// había subido y la han borrado en GitHub, tira lo local y la vuelve a crear desde la rama de
// desarrollo. Se puede repetir: con el worktree ya creado no cambia nada ni lo pone al día (ver
// Pull).
func (m *Manager) Start(ctx context.Context, n int, title string) (Branch, error) {
	// Sin worktree, git-manager solo encuentra la rama si se le da su slug.
	existing, err := m.Branch(ctx, n)
	if err != nil {
		return Branch{}, err
	}
	slug := branchSlug(title)
	if existing != "" {
		slug = strings.TrimPrefix(existing, "issue_"+strconv.Itoa(n)+"_")
	}
	b, err := m.start(ctx, n, slug)
	if err != nil {
		return Branch{}, err
	}
	published, err := m.clone.HasCommit(ctx, "refs/remotes/origin/"+b.Rama)
	if err != nil || published {
		return b, err
	}
	// git-manager sube toda rama que no se haya subido nunca: esta la han borrado, y no la vuelve a
	// subir.
	removed, err := m.Remove(ctx, n, true)
	if err != nil {
		return Branch{}, err
	}
	m.log.With("issue", n).Warn("la rama del issue se ha borrado en GitHub: se vuelve a crear",
		"rama", b.Rama, "commit", removed.SHA)
	return m.start(ctx, n, branchSlug(title))
}

// start es Start de git-manager con la rama de slug, y el Fetch.
func (m *Manager) start(ctx context.Context, n int, slug string) (Branch, error) {
	b, err := issueOp(ctx, m, "preparar la rama", n, func(ctx context.Context) (Branch, error) {
		return m.gm.Start(ctx, n, slug, m.cfg.Dir)
	})
	if err != nil {
		return Branch{}, err
	}
	if b.Creada {
		m.log.With("issue", n).Info("rama del issue creada", "rama", b.Rama, "desde", "origin/"+m.cfg.DevBranch)
	}
	// Con la respuesta del push perdida, el clon no tiene origin/<rama> hasta traerlo.
	return b, m.Fetch(ctx)
}

// Status dice cómo está la rama del issue n, con since y wanted como en gitmanager.Client. Mira el
// HEAD del worktree: sin worktree, ErrNotFound.
func (m *Manager) Status(ctx context.Context, n int, since, wanted string) (Status, error) {
	return issueOp(ctx, m, "mirar la rama", n, func(ctx context.Context) (Status, error) {
		return m.gm.Status(ctx, n, since, wanted)
	})
}

// Pull avanza el worktree del issue n con lo que haya de más en origin. Si han divergido,
// ErrOriginMoved.
func (m *Manager) Pull(ctx context.Context, n int) (Pulled, error) {
	return issueOp(ctx, m, "traer la rama", n, func(ctx context.Context) (Pulled, error) {
		return m.gm.Pull(ctx, n)
	})
}

// Update fusiona la rama de desarrollo en la del issue n y la sube. Con conflictos deja el merge a
// medias en el worktree y da *ConflictError: se termina con Continue o se deshace con Abort.
func (m *Manager) Update(ctx context.Context, n int) (Updated, error) {
	return issueOp(ctx, m, "traer la rama de desarrollo a la rama", n, func(ctx context.Context) (Updated, error) {
		return m.gm.Update(ctx, n)
	})
}

// Continue cierra el merge a medias del issue n con todo lo que hay en el worktree, lo que se ha
// resuelto y los demás cambios, y lo sube: quien llama comprueba antes qué ficheros son
// (MergeChanges). Si quedan bloques de conflicto, *ConflictError y el merge sigue a medias, sin
// haber preparado nada.
func (m *Manager) Continue(ctx context.Context, n int) (Updated, error) {
	wt, err := m.Worktree(ctx, n)
	if err != nil {
		return Updated{}, err
	}
	tried := false
	return issueOp(ctx, m, "cerrar el merge de la rama", n, func(ctx context.Context) (Updated, error) {
		if tried {
			// El intento anterior puede haber hecho el commit y fallado al subirlo: ya no hay merge
			// que continuar.
			merging, err := wt.MergeInProgress(ctx)
			if err != nil {
				return Updated{}, err
			}
			if !merging {
				pushed, err := m.gm.Push(ctx, n)
				return Updated{Fusionada: true, SHA: pushed.SHA}, err
			}
		}
		tried = true
		return m.continueMerge(ctx, n, wt)
	})
}

// continueMerge es Continue de git-manager, que no hace el commit con cambios que no entrarían en
// él: se preparan y se repite. Los bloques de conflicto los mira antes.
func (m *Manager) continueMerge(ctx context.Context, n int, wt *git.Local) (Updated, error) {
	out, err := m.gm.Continue(ctx, n)
	if !errors.As(err, new(*DirtyError)) {
		return out, err
	}
	if err := wt.StageAll(ctx); err != nil {
		return Updated{}, err
	}
	return m.gm.Continue(ctx, n)
}

// Abort deshace el merge a medias del issue n. git-manager no encuentra un worktree con HEAD
// separado o en otra rama: para eso, Discard.
func (m *Manager) Abort(ctx context.Context, n int) error {
	return m.gm.Abort(ctx, n)
}

// Push sube la rama del issue n, sin forzar. Si alguien ha subido antes, ErrOriginMoved. Lo subido
// se toma de lo que devuelve: origin/<rama> del clon solo vale seguro tras un Fetch.
func (m *Manager) Push(ctx context.Context, n int) (Pushed, error) {
	return issueOp(ctx, m, "subir la rama", n, func(ctx context.Context) (Pushed, error) {
		return m.gm.Push(ctx, n)
	})
}

// Close junta la rama del issue n en un commit message sobre la rama de desarrollo, con los ficheros
// files (ruta en el repositorio → fichero que se copia, con ruta absoluta), lo sube y borra el
// worktree y las ramas. verify, si no es nil, da en cada intento la orden de shell que se lanza
// sobre el commit antes de subirlo (cada intento de una verificación necesita su carpeta de
// resultados), con su salida en verifyLog; si falla, ErrVerifyFailed y no se sube nada.
func (m *Manager) Close(ctx context.Context, n int, message string, files map[string]string, verify func() string, verifyLog io.Writer) (Closed, error) {
	return issueOp(ctx, m, "cerrar la rama", n, func(ctx context.Context) (Closed, error) {
		command := ""
		if verify != nil {
			command = verify()
		}
		return m.gm.Close(ctx, n, message, files, command, verifyLog)
	})
}

// Remove tira el trabajo del issue n: borra su worktree, con lo que tenga sin commitear o a medias,
// su rama local y, sin keepRemote, la de origin. Si ya no queda nada que borrar, no es error.
func (m *Manager) Remove(ctx context.Context, n int, keepRemote bool) (Removed, error) {
	wt, branch, err := m.issueWorktree(ctx, n)
	switch {
	case err == nil:
		// git-manager no borra un worktree con cambios, y no lo encuentra fuera de su rama.
		if err := wt.Switch(ctx, branch); err != nil {
			return Removed{}, err
		}
	case !errors.Is(err, ErrNotFound):
		return Removed{}, err
	}
	return issueOp(ctx, m, "borrar la rama", n, func(ctx context.Context) (Removed, error) {
		out, err := m.gm.Remove(ctx, n, keepRemote)
		if errors.Is(err, ErrNotFound) {
			return Removed{}, nil
		}
		return out, err
	})
}
