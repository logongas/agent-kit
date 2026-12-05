package lock

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"time"

	"golang.org/x/sys/unix"
)

// retryEvery es cada cuánto se vuelve a intentar un cerrojo ocupado: lo que puede tardar quien
// espera en enterarse de que se ha soltado o de que se ha cancelado ctx.
const retryEvery = time.Second

// Dir es la carpeta de los cerrojos de la máquina (arquitectura §3.4): un tmpfs que se vacía al
// reiniciar, así que nadie tiene que borrar sus ficheros.
const Dir = "/run/lock"

// ErrBusy es un cerrojo que tiene otro.
var ErrBusy = errors.New("cerrojo ocupado")

type lock struct{ f *os.File }

var _ Lock = (*lock)(nil)

// TryExclusive coge el cerrojo exclusivo de path sin esperar; si lo tiene otro, devuelve un error
// que envuelve ErrBusy. Crea el fichero si no existe.
func TryExclusive(path string) (Lock, error) {
	f, err := open(path)
	if err != nil {
		return nil, err
	}
	if err := flock(f, unix.LOCK_EX); err != nil {
		return nil, errors.Join(err, f.Close())
	}
	return &lock{f: f}, nil
}

// Exclusive coge el cerrojo exclusivo de path, esperando a que lo suelten los demás. Si ctx está
// cancelado o se cancela mientras espera, devuelve un error que envuelve ctx.Err(). Crea el fichero
// si no existe.
func Exclusive(ctx context.Context, path string) (Lock, error) {
	return wait(ctx, path, unix.LOCK_EX)
}

// Shared coge el cerrojo compartido de path, esperando a que lo suelte quien lo tenga exclusivo.
// Si ctx está cancelado o se cancela mientras espera, devuelve un error que envuelve ctx.Err().
// Crea el fichero si no existe.
func Shared(ctx context.Context, path string) (Lock, error) {
	return wait(ctx, path, unix.LOCK_SH)
}

func (l *lock) Release() error {
	if err := l.f.Close(); err != nil {
		return fmt.Errorf("soltar el cerrojo %s: %w", l.f.Name(), err)
	}
	return nil
}

func wait(ctx context.Context, path string, how int) (Lock, error) {
	// Con ctx ya cancelado (la parada) no se coge nada, aunque el cerrojo esté libre.
	if err := ctx.Err(); err != nil {
		return nil, fmt.Errorf("esperar el cerrojo %s: %w", path, err)
	}
	f, err := open(path)
	if err != nil {
		return nil, err
	}
	for {
		err := flock(f, how)
		if err == nil {
			return &lock{f: f}, nil
		}
		if !errors.Is(err, ErrBusy) {
			return nil, errors.Join(err, f.Close())
		}
		select {
		case <-ctx.Done():
			return nil, errors.Join(fmt.Errorf("esperar el cerrojo %s: %w", path, ctx.Err()), f.Close())
		case <-time.After(retryEvery):
		}
	}
}

// open abre path, creándolo si no existe. Basta con leer: flock no pide escribir.
func open(path string) (*os.File, error) {
	f, err := os.OpenFile(filepath.Clean(path), os.O_RDONLY|os.O_CREATE, 0o600)
	if err != nil {
		return nil, fmt.Errorf("abrir el cerrojo: %w", err)
	}
	return f, nil
}

// flock intenta coger el cerrojo how (LOCK_EX o LOCK_SH) sin esperar.
func flock(f *os.File, how int) error {
	err := unix.Flock(int(f.Fd()), how|unix.LOCK_NB)
	if errors.Is(err, unix.EWOULDBLOCK) {
		return fmt.Errorf("%s: %w", f.Name(), ErrBusy)
	}
	if err != nil {
		return fmt.Errorf("flock %s: %w", f.Name(), err)
	}
	return nil
}
