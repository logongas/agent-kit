package sandboxes

import (
	"context"
	"errors"
	"path/filepath"

	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/lock"
)

// HoldDaemon deja el daemon de sbx listo para la vuelta: sin ninguna orden de sbx en marcha, lo
// reinicia si lo pide, y después coge su cerrojo compartido.
func (m *Manager) HoldDaemon(ctx context.Context) error {
	err := m.retry(ctx, "mirar el daemon de sbx", func(ctx context.Context) error {
		_, err := m.RestartIfNeeded(ctx)
		return err
	})
	if err != nil {
		return err
	}
	return m.Take(ctx)
}

// Held dice si la vuelta tiene el cerrojo compartido del daemon.
func (m *Manager) Held() bool { return m.shared != nil }

// Take coge el cerrojo compartido del daemon de sbx.
func (m *Manager) Take(ctx context.Context) error {
	l, err := lock.Shared(ctx, m.daemonLock())
	if err != nil {
		return err
	}
	m.shared = l
	return nil
}

// Release suelta el cerrojo compartido del daemon de sbx, si lo tiene.
func (m *Manager) Release() error {
	if m.shared == nil {
		return nil
	}
	err := m.shared.Release()
	m.shared = nil
	return err
}

// RestartIfNeeded reinicia el daemon de sbx si lo pide, con el cerrojo exclusivo del daemon, y dice
// si lo ha reiniciado.
func (m *Manager) RestartIfNeeded(ctx context.Context) (restarted bool, err error) {
	needs, err := m.DaemonNeedsRestart(ctx)
	if err != nil || !needs {
		return false, err
	}
	l, err := lock.Exclusive(ctx, m.daemonLock())
	if err != nil {
		return false, err
	}
	defer func() { err = errors.Join(err, l.Release()) }()
	// Otra factoría puede haberlo reiniciado mientras se esperaba el cerrojo: dos reinicios
	// seguidos pararían dos veces los sandboxes de todas.
	if needs, err = m.DaemonNeedsRestart(ctx); err != nil || !needs {
		return false, err
	}
	if err := m.RestartDaemon(ctx); err != nil {
		return false, err
	}
	m.log.Info("daemon de sbx reiniciado")
	return true, nil
}

// daemonLock es el fichero del cerrojo del daemon de sbx, que es de la máquina: compartido mientras
// una vuelta usa sandboxes y exclusivo para reiniciarlo.
func (m *Manager) daemonLock() string {
	return filepath.Join(m.lockDir, "software-factory-sbx-daemon.lock")
}
