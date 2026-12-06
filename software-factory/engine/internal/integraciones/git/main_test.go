package git

import (
	"bytes"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
)

// realGit es la ruta del git de verdad, y recorded la carpeta donde el git del PATH registra cada
// orden que lanza Repo en un fichero propio, con sus argumentos acabados en NUL. Los fija TestMain.
var realGit, recorded string

// Las pruebas lanzan git real: sin quitar antes las variables heredadas, un go test lanzado desde
// un gancho de git haría commits en ese repositorio. Después de todas las pruebas, falla si alguna
// orden de Repo ha forzado algo («Nada se fuerza», ADR-11 de agents_wiki/software-factory/integraciones/git/ADR.md de la wiki).
func TestMain(m *testing.M) {
	os.Exit(runTests(m))
}

func runTests(m *testing.M) int {
	if _, err := ClearInheritedRepo(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		return 1
	}
	dir, err := recordGit()
	if dir != "" {
		defer func() { _ = os.RemoveAll(dir) }()
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "registrar las órdenes git:", err)
		return 1
	}
	code := m.Run()
	if code == 0 {
		if err := checkNothingForced(); err != nil {
			fmt.Fprintln(os.Stderr, err)
			return 1
		}
	}
	return code
}

// recordGit pone al principio del PATH un git que registra sus argumentos en recorded y lanza el
// de verdad. Así se ven las órdenes que lanza Repo sin ningún proc.Runner falso. Devuelve la
// carpeta que hay que borrar al acabar.
func recordGit() (string, error) {
	var err error
	if realGit, err = proc.New().LookPath("git"); err != nil {
		return "", err
	}
	dir, err := os.MkdirTemp("", "git-registro-")
	if err != nil {
		return "", err
	}
	bin := filepath.Join(dir, "bin")
	recorded = filepath.Join(dir, "ordenes")
	for _, d := range []string{bin, recorded} {
		if err := os.Mkdir(d, 0o750); err != nil {
			return dir, err
		}
	}
	script := filepath.Join(bin, "git")
	body := "#!/bin/sh\nprintf '%s\\0' \"$@\" >\"$(mktemp '" + recorded + "/orden.XXXXXX')\"\n" +
		"exec '" + realGit + "' \"$@\"\n"
	if err := os.WriteFile(script, []byte(body), 0o600); err != nil {
		return dir, err
	}
	if err := os.Chmod(script, 0o100|0o600); err != nil {
		return dir, err
	}
	return dir, os.Setenv("PATH", bin+string(os.PathListSeparator)+os.Getenv("PATH"))
}

// recordedCommands devuelve los argumentos de cada orden registrada.
func recordedCommands() ([][]string, error) {
	entries, err := os.ReadDir(recorded)
	if err != nil {
		return nil, err
	}
	commands := make([][]string, 0, len(entries))
	for _, e := range entries {
		out, err := os.ReadFile(filepath.Clean(filepath.Join(recorded, e.Name())))
		if err != nil {
			return nil, err
		}
		args := strings.Split(string(bytes.TrimSuffix(out, []byte{0})), "\x00")
		commands = append(commands, args)
	}
	return commands, nil
}

// checkNothingForced da un error con cada orden registrada que fuerza algo.
func checkNothingForced() error {
	commands, err := recordedCommands()
	if err != nil {
		return err
	}
	var errs []error
	for _, args := range commands {
		if why := forced(args); why != "" {
			errs = append(errs, fmt.Errorf("git %q fuerza algo: %s", args, why))
		}
	}
	return errors.Join(errs...)
}
