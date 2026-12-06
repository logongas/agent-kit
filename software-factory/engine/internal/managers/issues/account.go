package issues

import (
	"context"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
)

// ReadAccount lee la cuenta del token y sus scopes. Sin reintentar y sin guardarla: el arranque
// decide qué hace con cada error y, si la cuenta vale, la guarda con SetAccount.
func (m *Manager) ReadAccount(ctx context.Context) (github.Account, error) {
	return m.gh.Account(ctx)
}

// SetAccount guarda account como la cuenta del token: la de los comentarios de la fábrica.
func (m *Manager) SetAccount(account github.Account) {
	m.account = account
}

// Account es la cuenta del token que dejó SetAccount.
func (m *Manager) Account() github.Account {
	return m.account
}

// CanWrite dice si la cuenta login tiene permiso de escritura en el repositorio (write o admin), con
// la caché perms de la vuelta: una pregunta a GitHub por cuenta y vuelta. La lectura va dentro de
// Retry.
func (m *Manager) CanWrite(ctx context.Context, perms map[string]bool, login string) (bool, error) {
	if ok, known := perms[login]; known {
		return ok, nil
	}
	var perm string
	err := m.retry(ctx, "leer el permiso de "+login, func(ctx context.Context) error {
		var err error
		perm, err = m.gh.Permission(ctx, login)
		return err
	})
	if err != nil {
		return false, err
	}
	perms[login] = perm == "write" || perm == "admin"
	return perms[login], nil
}
