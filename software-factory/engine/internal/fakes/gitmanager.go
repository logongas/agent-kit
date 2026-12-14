package fakes

import (
	"errors"
	"os"
	"path/filepath"
	"testing"

	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
)

// GitManagerPath es la ruta del git-manager.sh del kit, ../git-manager/git-manager.sh desde la raíz
// del módulo: las pruebas usan el de verdad. Salta la prueba si no está, o si la orden no se puede
// lanzar en esta máquina (pide bash 4 y git 2.38).
func GitManagerPath(t *testing.T) string {
	t.Helper()
	dir, err := os.Getwd()
	if err != nil {
		t.Fatal(err)
	}
	// go test corre en la carpeta del paquete.
	for {
		if _, err := os.Stat(filepath.Join(dir, "go.mod")); err == nil {
			break
		}
		if filepath.Dir(dir) == dir {
			t.Fatal("no se encuentra la raíz del módulo")
		}
		dir = filepath.Dir(dir)
	}
	path := filepath.Join(filepath.Dir(dir), "git-manager", "git-manager.sh")
	if _, err := os.Stat(path); err != nil {
		t.Skipf("no está git-manager.sh: %v", err)
	}
	// Sobre una carpeta que no existe sale con 3, o con 5 si falta un requisito.
	_, err = proc.New().Run(t.Context(), proc.Cmd{
		Name: path, Args: []string{"status", "1", "--repo", filepath.Join(t.TempDir(), "no")},
	})
	exit, ok := errors.AsType[*proc.ExitError](err)
	if !ok || exit.Code == 5 {
		t.Skipf("git-manager.sh no se puede lanzar aquí: %v", err)
	}
	return path
}
