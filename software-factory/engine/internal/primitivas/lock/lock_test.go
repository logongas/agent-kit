package lock_test

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
	"time"

	"golang.org/x/sys/unix"

	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/lock"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
)

// Variables de entorno con las que TestChildProcess hace de proceso hijo.
const (
	childModeEnv = "SF_LOCK_CHILD"
	childPathEnv = "SF_LOCK_CHILD_PATH"
)

// childBusy es el código con el que sale el hijo si el cerrojo está ocupado. Distinto de 0: un hijo
// que no hace nada (la variable de entorno no ha llegado) sale con 0.
const childBusy = 3

func lockPath(t *testing.T) string {
	t.Helper()
	return filepath.Join(t.TempDir(), "software-factory-prueba.lock")
}

func tryExclusive(t *testing.T, path string) lock.Lock {
	t.Helper()
	l, err := lock.TryExclusive(path)
	if err != nil {
		t.Fatalf("TryExclusive: %v", err)
	}
	return l
}

func release(t *testing.T, l lock.Lock) {
	t.Helper()
	if err := l.Release(); err != nil {
		t.Fatalf("Release: %v", err)
	}
}

func TestTryExclusiveBusy(t *testing.T) {
	path := lockPath(t)
	held := tryExclusive(t, path)
	defer release(t, held)

	if l, err := lock.TryExclusive(path); !errors.Is(err, lock.ErrBusy) {
		t.Errorf("segundo TryExclusive = %v, %v; quiere ErrBusy", l, err)
	}
}

func TestReleaseLetsOthersIn(t *testing.T) {
	path := lockPath(t)
	release(t, tryExclusive(t, path))

	if _, err := os.Stat(path); err != nil {
		t.Errorf("el fichero del cerrojo no sigue tras Release: %v", err)
	}
	release(t, tryExclusive(t, path))
}

func TestOpenFails(t *testing.T) {
	path := filepath.Join(t.TempDir(), "no-existe", "x.lock")
	if _, err := lock.TryExclusive(path); err == nil || errors.Is(err, lock.ErrBusy) {
		t.Errorf("TryExclusive en una carpeta que no existe = %v; quiere un error que no sea ErrBusy", err)
	}
}

// runChild relanza el binario de la prueba para que TestChildProcess haga mode sobre path.
func runChild(t *testing.T, mode, path string) (proc.Result, error) {
	t.Helper()
	return proc.New().Run(t.Context(), proc.Cmd{
		Name:  os.Args[0],
		Args:  []string{"-test.run=^TestChildProcess$"},
		Env:   []string{childModeEnv + "=" + mode, childPathEnv + "=" + path},
		Limit: time.Minute,
	})
}

func TestBusyAcrossProcesses(t *testing.T) {
	path := lockPath(t)
	held := tryExclusive(t, path)
	defer release(t, held)

	res, err := runChild(t, "try", path)
	if exitErr := (*proc.ExitError)(nil); !errors.As(err, &exitErr) || exitErr.Code != childBusy {
		t.Errorf("hijo = %v (salida %q); quiere que salga con %d (ErrBusy)", err, res.Stdout, childBusy)
	}
}

func TestReleasedWhenHolderDies(t *testing.T) {
	path := lockPath(t)

	res, err := runChild(t, "kill", path)
	if exitErr := (*proc.ExitError)(nil); !errors.As(err, &exitErr) || exitErr.Code != 128+int(unix.SIGKILL) {
		t.Fatalf("hijo = %v (salida %q); quiere que muera por SIGKILL con el cerrojo cogido", err, res.Stdout)
	}
	release(t, tryExclusive(t, path))
}

// TestChildProcess no es una prueba: es el proceso hijo de las pruebas entre procesos, y solo hace
// algo con childModeEnv. Con "try" sale con childBusy si el cerrojo está ocupado; con "kill" lo
// coge y se mata con SIGKILL sin soltarlo.
func TestChildProcess(t *testing.T) {
	mode := os.Getenv(childModeEnv)
	if mode == "" {
		t.Skip("solo como proceso hijo")
	}
	l, err := lock.TryExclusive(os.Getenv(childPathEnv))
	switch {
	case mode == "try" && errors.Is(err, lock.ErrBusy):
		os.Exit(childBusy)
	case err != nil:
		t.Fatalf("TryExclusive: %v", err)
	case mode == "kill":
		if err := unix.Kill(os.Getpid(), unix.SIGKILL); err != nil {
			t.Fatalf("matarse: %v", err)
		}
	}
	t.Fatalf("modo %q: no ha salido como se esperaba (cerrojo %v)", mode, l)
}
