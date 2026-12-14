package workspace

import (
	"context"
	"errors"
	"fmt"
	"path"
	"strconv"
	"strings"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/git"
	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/infra"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/brain"
)

const (
	// maxSlug acorta el nombre de la rama, que es también el de la carpeta del worktree: un título
	// de GitHub llega a 256 caracteres y un nombre de fichero, a 255.
	maxSlug = 100
	// noSlug es el slug de un título sin ninguna letra ni número.
	noSlug = "sin_titulo"
)

// branchSlug es el slug de la rama de un issue de título title, como lo admite git-manager.
func branchSlug(title string) string {
	slug := strings.ReplaceAll(brain.Slug(title), "-", "_")
	if len(slug) > maxSlug {
		slug = strings.TrimRight(slug[:maxSlug], "_")
	}
	if slug == "" {
		return noSlug
	}
	return slug
}

// BranchName es el nombre que se le da a la rama del issue n de título title al crearla,
// issue_<n>_<slug>. La rama que ya existe puede llamarse de otra manera, porque el título ha podido
// cambiar: esa la da Branch.
func BranchName(n int, title string) string {
	return "issue_" + strconv.Itoa(n) + "_" + branchSlug(title)
}

// issueNumber es el número del issue de la rama branch, issue_<n>_<slug>, o 0 si no es de esa forma.
func issueNumber(branch string) int {
	rest, ok := strings.CutPrefix(branch, "issue_")
	if !ok {
		return 0
	}
	num, slug, ok := strings.Cut(rest, "_")
	n, err := strconv.Atoi(num)
	if !ok || slug == "" || err != nil || n <= 0 {
		return 0
	}
	return n
}

// Fetch trae al clon lo que hay en GitHub, dentro de Retry.
func (m *Manager) Fetch(ctx context.Context) error {
	return m.retry(ctx, "traer el clon", m.clone.Fetch)
}

// Branch es la rama del issue n: la de su worktree o, sin él, la de origin según el último Fetch.
// "" si no tiene ninguna. No habla con GitHub. Con varias ramas en origin y sin worktree es un
// *infra.Failure que envuelve ErrSeveralBranches: el Engine no elige.
func (m *Manager) Branch(ctx context.Context, n int) (string, error) {
	w, found, err := m.findWorktree(ctx, n)
	if err != nil || found {
		return w.Branch, err
	}
	branch, err := m.clone.RemoteIssueBranch(ctx, n)
	if errors.Is(err, git.ErrSeveralBranches) {
		return "", fmt.Errorf("%w: %w", &infra.Failure{Reason: err.Error()}, err)
	}
	return branch, err
}

// IssueFolder es la carpeta_issue del issue n de título title, la de planes del issue en
// origin/<rama> del clon ya traído o, si la rama no está en origin, en la local. Sin rama, un error
// que envuelve ErrNotFound.
func (m *Manager) IssueFolder(ctx context.Context, n int, title string) (string, error) {
	branch, err := m.Branch(ctx, n)
	if err != nil {
		return "", err
	}
	if branch == "" {
		return "", fmt.Errorf("rama del issue %d: %w", n, ErrNotFound)
	}
	rev := "refs/remotes/origin/" + branch
	published, err := m.clone.HasCommit(ctx, rev)
	if err != nil {
		return "", err
	}
	if !published {
		rev = "refs/heads/" + branch
	}
	dirs, err := m.clone.Dirs(ctx, rev, m.cfg.Plans)
	if err != nil {
		return "", fmt.Errorf("leer las carpetas de planes de %s: %w", rev, err)
	}
	return issueFolder(m.cfg.Plans, n, title, dirs)
}

// issueFolder es la carpeta_issue del issue n de título title: de entre
// existing, las carpetas de plans en la rama del issue, la que se llama <n>-algo; si no hay ninguna,
// <plans>/<n>-<Slug(title)>. Con más de una, el Engine no elige: es un fallo de la vuelta.
func issueFolder(plans string, n int, title string, existing []string) (string, error) {
	prefix := path.Join(plans, strconv.Itoa(n)) + "-"
	var found []string
	for _, dir := range existing {
		if strings.HasPrefix(dir, prefix) {
			found = append(found, dir)
		}
	}
	switch len(found) {
	case 0:
		return prefix + brain.Slug(title), nil
	case 1:
		return found[0], nil
	}
	return "", &infra.Failure{Reason: "varias carpetas de planes"}
}

// CopyBranch deja en dir, que no existe, una copia limpia y suelta del clon en la rama branch tal
// como está en local, para probarla sin tocar su worktree. Si la copia no queda en sha, es un error.
func (m *Manager) CopyBranch(ctx context.Context, dir, branch, sha string) error {
	copied := m.local(dir)
	if err := copied.Clone(ctx, m.cloneDir(), branch); err != nil {
		return fmt.Errorf("copiar la rama %s: %w", branch, err)
	}
	head, err := copied.RevParse(ctx, "HEAD")
	if err != nil {
		return fmt.Errorf("leer el HEAD de la copia de %s: %w", branch, err)
	}
	if head != sha {
		return fmt.Errorf("la copia de %s está en %s y no en %s", branch, head, sha)
	}
	return nil
}

// RemoteSHA es el SHA de branch en GitHub, "" si no existe, leído dentro de Retry.
func (m *Manager) RemoteSHA(ctx context.Context, branch string) (string, error) {
	var sha string
	err := m.retry(ctx, "leer "+branch+" en GitHub", func(ctx context.Context) error {
		var err error
		sha, err = m.clone.RemoteSHA(ctx, branch)
		return err
	})
	return sha, err
}

// RemoteSHAByURL es RemoteSHA preguntando a la URL del repositorio, sin clon y sin reintentar: es
// lo que se mira antes de clonar (ver Prepare).
func (m *Manager) RemoteSHAByURL(ctx context.Context, branch string) (string, error) {
	return git.RemoteSHA(ctx, m.run, m.cfg.URL, branch, m.cfg.Token)
}
