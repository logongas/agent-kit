package lock

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"

	"golang.org/x/sys/unix"
)

// Dir es la carpeta de los cerrojos de la máquina: un tmpfs que se vacía al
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
	if err := flock(f); err != nil {
		return nil, errors.Join(err, f.Close())
	}
	return &lock{f: f}, nil
}

func (l *lock) Release() error {
	if err := l.f.Close(); err != nil {
		return fmt.Errorf("soltar el cerrojo %s: %w", l.f.Name(), err)
	}
	return nil
}

// open abre path, creándolo si no existe. Basta con leer: flock no pide escribir.
func open(path string) (*os.File, error) {
	f, err := os.OpenFile(filepath.Clean(path), os.O_RDONLY|os.O_CREATE, 0o600)
	if err != nil {
		return nil, fmt.Errorf("abrir el cerrojo: %w", err)
	}
	return f, nil
}

// flock intenta coger el cerrojo exclusivo sin esperar.
func flock(f *os.File) error {
	err := unix.Flock(int(f.Fd()), unix.LOCK_EX|unix.LOCK_NB)
	if errors.Is(err, unix.EWOULDBLOCK) {
		return fmt.Errorf("%s: %w", f.Name(), ErrBusy)
	}
	if err != nil {
		return fmt.Errorf("flock %s: %w", f.Name(), err)
	}
	return nil
}
