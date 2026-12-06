package workspace

import (
	"context"
	"fmt"
	"path"
	"strconv"
	"strings"

	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/infra"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/brain"
)

// Fetch trae al clon lo que hay en GitHub, dentro de Retry.
func (m *Manager) Fetch(ctx context.Context) error {
	return m.retry(ctx, "traer el clon", func(ctx context.Context) error { return m.repo.Fetch(ctx, "origin") })
}

// SwitchDev deja el clon en la rama de desarrollo.
func (m *Manager) SwitchDev(ctx context.Context) error {
	return m.repo.SwitchDev(ctx)
}

// FetchSandbox trae issue-N del sandbox box (sin crear ninguna ref en el clon) y devuelve su SHA.
func (m *Manager) FetchSandbox(ctx context.Context, box, branch string) (string, error) {
	return m.repo.FetchSandbox(ctx, box, branch)
}

// EnsureIssueBranch deja issue-N en GitHub y traída al clon: si no existe, según branchExists, la crea
// desde origin/<rama>. Va antes que todo lo que puede fallar en el issue, para que una ronda, también
// la de fallos, tenga siempre un SHA de issue-N subido para su marca. El Fetch va después del push: si
// su respuesta se pierde, git no mueve origin/issue-N en el clon, y el intento siguiente ya ve la
// rama y no sube nada.
func (m *Manager) EnsureIssueBranch(ctx context.Context, n int, branchExists func(ctx context.Context, branch string) (bool, error)) error {
	branch := IssueBranch(n)
	err := m.retry(ctx, "crear "+branch, func(ctx context.Context) error {
		exists, err := branchExists(ctx, branch)
		if err != nil || exists {
			return err
		}
		if err := m.repo.Push(ctx, "origin/"+m.cfg.DevBranch, branch); err != nil {
			return err
		}
		m.log.With("issue", n).Info("rama del issue creada", "rama", branch, "desde", "origin/"+m.cfg.DevBranch)
		return nil
	})
	if err != nil {
		return err
	}
	return m.Fetch(ctx)
}

// IssueFolder es la carpeta_issue del issue n de título title, la de planes del issue en
// origin/issue-N del clon ya traído.
func (m *Manager) IssueFolder(ctx context.Context, n int, title string) (string, error) {
	rev := "origin/" + IssueBranch(n)
	dirs, err := m.repo.Dirs(ctx, rev, m.cfg.Plans)
	if err != nil {
		return "", fmt.Errorf("leer las carpetas de planes de %s: %w", rev, err)
	}
	return issueFolder(m.cfg.Plans, n, title, dirs)
}

// issueFolder es la carpeta_issue del issue n de título title: de entre
// existing, las carpetas de plans en issue-N, la que se llama <n>-algo; si no hay ninguna,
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

// RemoteSHA es el SHA de branch en GitHub, "" si no existe, leído dentro de Retry.
func (m *Manager) RemoteSHA(ctx context.Context, branch string) (string, error) {
	var sha string
	err := m.retry(ctx, "leer "+branch+" en GitHub", func(ctx context.Context) error {
		var err error
		sha, err = m.repo.RemoteSHA(ctx, branch)
		return err
	})
	return sha, err
}

// DeleteIssueBranch borra issue-N en GitHub solo si sigue en checked: lo que alguien haya subido
// después de la comprobación no se borra, se conserva y se apunta en el log. El clon no tiene ramas
// issue-N locales que borrar.
func (m *Manager) DeleteIssueBranch(ctx context.Context, n int, checked string) error {
	branch := IssueBranch(n)
	log := m.log.With("issue", n)
	return m.retry(ctx, "borrar "+branch, func(ctx context.Context) error {
		remote, err := m.repo.RemoteSHA(ctx, branch)
		switch {
		case err != nil || remote == "":
			return err
		case remote != checked:
			log.Warn("la rama se conserva en GitHub: ha cambiado después de la comprobación", "rama", branch, "en", remote, "comprobada", checked)
			return nil
		}
		if err := m.repo.DeleteRemoteBranch(ctx, branch); err != nil {
			return err
		}
		log.Info("rama borrada en GitHub", "rama", branch)
		return nil
	})
}
