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
)

// worktreeMark es lo que git-manager pone, en el nombre de la carpeta de un worktree, entre el del
// clon y el de la rama.
const worktreeMark = "-wt-"

// IssueWorktree es el worktree de un issue.
type IssueWorktree struct {
	Issue int
	// Branch es la rama del issue, la que dice el nombre de la carpeta: el HEAD puede estar en otra
	// parte si un agente lo ha movido.
	Branch string
	Dir    string // puede no existir, si la carpeta se ha borrado a mano
}

// Worktrees son los worktrees de issues del clon.
func (m *Manager) Worktrees(ctx context.Context) ([]IssueWorktree, error) {
	all, err := m.clone.Worktrees(ctx)
	if err != nil || len(all) == 0 {
		return nil, err
	}
	// El primero es el del clon. Se mira la carpeta y no la rama: un worktree con HEAD separado o en
	// otra rama sigue siendo del issue.
	prefix := filepath.Base(all[0].Dir) + worktreeMark
	var out []IssueWorktree
	for _, w := range all[1:] {
		branch, ok := strings.CutPrefix(filepath.Base(w.Dir), prefix)
		if n := issueNumber(branch); ok && n > 0 {
			out = append(out, IssueWorktree{Issue: n, Branch: branch, Dir: w.Dir})
		}
	}
	return out, nil
}

// findWorktree es el worktree del issue n, si lo tiene.
func (m *Manager) findWorktree(ctx context.Context, n int) (w IssueWorktree, found bool, err error) {
	all, err := m.Worktrees(ctx)
	if err != nil {
		return w, false, err
	}
	for _, other := range all {
		if other.Issue != n {
			continue
		}
		if found {
			return IssueWorktree{}, false, fmt.Errorf("varios worktrees del issue %d: %s y %s", n, w.Dir, other.Dir)
		}
		w, found = other, true
	}
	return w, found, nil
}

// issueWorktree es el git del worktree del issue n y la rama del issue. Sin worktree, o con su
// carpeta borrada, un error que envuelve ErrNotFound.
func (m *Manager) issueWorktree(ctx context.Context, n int) (*git.Local, string, error) {
	w, found, err := m.findWorktree(ctx, n)
	if err != nil {
		return nil, "", err
	}
	if found {
		_, err := os.Stat(w.Dir)
		if err == nil {
			return m.local(w.Dir), w.Branch, nil
		}
		if !errors.Is(err, fs.ErrNotExist) {
			return nil, "", err
		}
	}
	return nil, "", fmt.Errorf("worktree del issue %d: %w", n, ErrNotFound)
}

// Worktree es el git del worktree del issue n, para leerlo y escribir en local en él. Sin worktree,
// un error que envuelve ErrNotFound.
func (m *Manager) Worktree(ctx context.Context, n int) (*Local, error) {
	wt, _, err := m.issueWorktree(ctx, n)
	return wt, err
}

// Discard descarta lo que se haya hecho en el worktree del issue n: lo devuelve a la rama del issue,
// sin nada a medias ni cambios sin commitear, y deja la rama en sha; con sha vacío, en lo publicado
// en origin/<rama> según el último Fetch o push (si no está en origin, la rama no se mueve). No baja
// de lo publicado (ver ResetTo de git.Local). No sube nada.
func (m *Manager) Discard(ctx context.Context, n int, sha string) error {
	wt, branch, err := m.issueWorktree(ctx, n)
	if err != nil {
		return err
	}
	if err := wt.Switch(ctx, branch); err != nil {
		return fmt.Errorf("volver a la rama %s: %w", branch, err)
	}
	if sha == "" {
		sha = "refs/remotes/origin/" + branch
		published, err := wt.HasCommit(ctx, sha)
		if err != nil || !published {
			return err
		}
	}
	if err := wt.ResetTo(ctx, sha); err != nil {
		return err
	}
	// En sha se pueden ignorar otras cosas.
	return wt.Clean(ctx)
}

// MergeChanges son los ficheros del worktree del issue n que no están ni como en su HEAD ni como en
// devSHA, el commit de la rama de desarrollo que se está fusionando: los que ha puesto quien
// resuelve el merge a medias. Los demás llegan tal cual con él, también los cambios de la persona en
// ficheros que ningún agente puede tocar.
func (m *Manager) MergeChanges(ctx context.Context, n int, devSHA string) ([]string, error) {
	wt, err := m.Worktree(ctx, n)
	if err != nil {
		return nil, err
	}
	files, err := wt.MergeChanges(ctx, devSHA)
	if err != nil {
		return nil, fmt.Errorf("leer los ficheros que ha cambiado quien resuelve el merge: %w", err)
	}
	return files, nil
}
