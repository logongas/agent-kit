package sandbox

import (
	"archive/tar"
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"strings"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/proc"
)

// TemplateTar es el patrón (de filepath.Glob y os.CreateTemp) del nombre del tar de la imagen que
// BuildTemplate deja en tmpDir mientras construye la plantilla. Un proceso muerto a mitad lo deja
// ahí: quien elige tmpDir lo busca con él para borrarlo.
const TemplateTar = "plantilla-*.tar"

func (s *sandboxes) TemplateAge(ctx context.Context, tag string) (time.Duration, bool, error) {
	data, err := s.sbx(ctx, "template", "ls", "--json")
	if err != nil {
		return 0, false, err
	}
	created, ok, err := templateCreated(data, tag)
	if err != nil || !ok {
		return 0, false, err
	}
	// Con el reloj desfasado, una imagen recién hecha puede salir del futuro.
	return max(0, time.Since(created)), true, nil
}

func (s *sandboxes) BuildTemplate(ctx context.Context, tag string, buildCtx fs.FS, tmpDir string) error {
	tarball, err := contextTar(buildCtx)
	if err != nil {
		return fmt.Errorf("construir la plantilla %s: %w", tag, err)
	}
	if err := s.docker(ctx, buildLimit, tarball, "build", "--pull", "--no-cache", "-t", tag, "-"); err != nil {
		return fmt.Errorf("construir la plantilla %s: %w", tag, err)
	}
	if err := s.load(ctx, tag, tmpDir); err != nil {
		return fmt.Errorf("construir la plantilla %s: %w", tag, err)
	}
	return nil
}

// contextTar empaqueta fsys en memoria como contexto de docker build: proc espera a que acabe la
// copia de la entrada aunque venza el límite, así que su Read no puede bloquearse. Los modos son
// los del fs.FS (embed da 0444), así que un script de plantilla/ se copia con COPY --chmod.
func contextTar(fsys fs.FS) (*bytes.Buffer, error) {
	var buf bytes.Buffer
	tw := tar.NewWriter(&buf)
	if err := tw.AddFS(fsys); err != nil {
		return nil, fmt.Errorf("empaquetar el contexto: %w", err)
	}
	if err := tw.Close(); err != nil {
		return nil, fmt.Errorf("empaquetar el contexto: %w", err)
	}
	return &buf, nil
}

// load pasa la imagen tag del Docker del host a sbx, que no lo ve, con un tar en tmpDir que borra
// al acabar. Los fallos del tar son de la máquina (disco lleno, tmpDir que no existe): envuelven
// ErrUnavailable como el resto de la construcción (especificación §8.9).
func (s *sandboxes) load(ctx context.Context, tag, tmpDir string) (err error) {
	f, err := os.CreateTemp(tmpDir, TemplateTar)
	if err != nil {
		return fmt.Errorf("crear el tar de la imagen: %w: %w", ErrUnavailable, err)
	}
	path := f.Name()
	defer func() {
		if rmErr := os.Remove(path); rmErr != nil {
			err = errors.Join(err, fmt.Errorf("borrar el tar de la imagen: %w: %w", ErrUnavailable, rmErr))
		}
	}()
	if err := f.Close(); err != nil {
		return fmt.Errorf("crear el tar de la imagen: %w: %w", ErrUnavailable, err)
	}
	if err := s.docker(ctx, cmdLimit, nil, "image", "save", "-o", path, tag); err != nil {
		return err
	}
	_, err = s.sbx(ctx, "template", "load", path)
	return err
}

// docker envuelve ErrUnavailable en su fallo, también con el límite vencido.
func (s *sandboxes) docker(ctx context.Context, limit time.Duration, stdin io.Reader, args ...string) error {
	_, err := s.run.Run(ctx, proc.Cmd{Name: "docker", Args: args, Stdin: stdin, Limit: limit, Grace: cmdGrace})
	if err != nil {
		return cliError(ctx, "docker "+strings.Join(args, " "), err)
	}
	return nil
}
