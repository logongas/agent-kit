package lock_test

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"testing"
	"testing/synctest"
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

// bounded es el contexto de las esperas dentro de la burbuja de synctest: si el cerrojo no llega
// nunca, la espera acaba al pasar una hora del reloj falso, en vez de reintentar sin fin.
func bounded(t *testing.T) context.Context {
	t.Helper()
	ctx, cancel := context.WithTimeout(t.Context(), time.Hour)
	t.Cleanup(cancel)
	return ctx
}

// waitFor coge el cerrojo con get en una goroutine y devuelve por dónde llegará el resultado.
func waitFor(ctx context.Context, path string, get func(context.Context, string) (lock.Lock, error)) <-chan error {
	done := make(chan error, 1)
	go func() {
		l, err := get(ctx, path)
		if err == nil {
			err = l.Release()
		}
		done <- err
	}()
	return done
}

// waiting dice, sin sacarlo, si done sigue sin resultado cuando todo lo de la burbuja está parado.
func waiting(done <-chan error) bool {
	synctest.Wait()
	return len(done) == 0
}

func TestSharedCoexistAndExclusiveWaits(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		path, ctx := lockPath(t), bounded(t)
		first, err := lock.Shared(ctx, path)
		if err != nil {
			t.Fatalf("primer Shared: %v", err)
		}
		second, err := lock.Shared(ctx, path)
		if err != nil {
			t.Fatalf("segundo Shared: %v", err)
		}

		done := waitFor(ctx, path, lock.Exclusive)
		<-time.After(time.Minute)
		if !waiting(done) {
			t.Fatal("Exclusive no espera con dos Shared cogidos")
		}
		release(t, first)
		<-time.After(time.Minute)
		if !waiting(done) {
			t.Fatal("Exclusive no espera con un Shared cogido")
		}
		release(t, second)
		<-time.After(2 * time.Second)
		if waiting(done) {
			t.Fatal("Exclusive sigue esperando con los dos Shared sueltos")
		}
		if err := <-done; err != nil {
			t.Fatalf("Exclusive: %v", err)
		}
	})
}

func TestSharedWaitsForExclusive(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		path := lockPath(t)
		held := tryExclusive(t, path)

		done := waitFor(bounded(t), path, lock.Shared)
		<-time.After(time.Minute)
		if !waiting(done) {
			t.Fatal("Shared no espera con un exclusivo cogido")
		}
		release(t, held)
		<-time.After(2 * time.Second)
		if err := <-done; err != nil {
			t.Fatalf("Shared: %v", err)
		}
	})
}

func TestExclusiveCanceled(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		path := lockPath(t)
		held := tryExclusive(t, path)
		defer release(t, held)
		ctx, cancel := context.WithCancel(bounded(t))
		before := openFiles(t)

		done := waitFor(ctx, path, lock.Exclusive)
		<-time.After(time.Minute)
		if !waiting(done) {
			t.Fatal("Exclusive no espera con un exclusivo cogido")
		}
		cancel()
		if err := <-done; !errors.Is(err, context.Canceled) {
			t.Fatalf("Exclusive cancelado = %v; quiere context.Canceled", err)
		}
		if after := openFiles(t); after != before {
			t.Errorf("ficheros abiertos: %d antes de esperar y %d después; el que esperaba no ha cerrado el suyo", before, after)
		}
	})
}

func TestAlreadyCanceled(t *testing.T) {
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	for name, get := range map[string]func(context.Context, string) (lock.Lock, error){
		"Exclusive": lock.Exclusive,
		"Shared":    lock.Shared,
	} {
		if l, err := get(ctx, lockPath(t)); !errors.Is(err, context.Canceled) {
			t.Errorf("%s con ctx ya cancelado y el cerrojo libre = %v, %v; quiere context.Canceled", name, l, err)
		}
	}
}

// openFiles cuenta los ficheros abiertos del proceso.
func openFiles(t *testing.T) int {
	t.Helper()
	fds, err := os.ReadDir("/proc/self/fd")
	if err != nil {
		t.Fatal(err)
	}
	return len(fds)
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
