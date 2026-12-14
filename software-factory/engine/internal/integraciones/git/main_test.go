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
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/secret"
)

const (
	dev         = "develop"
	issueBranch = "issue_3_hola"
	fakeToken   = secret.Secret("ghp_tokenfalso0123456789")
	// fakeAuth es base64("x-access-token:" + fakeToken).
	fakeAuth    = "eC1hY2Nlc3MtdG9rZW46Z2hwX3Rva2VuZmFsc28wMTIzNDU2Nzg5"
	unreachable = "http://127.0.0.1:1/x.git"
)

var author = Author{Name: "Fábrica de pruebas", Email: "fabrica@example.com"}

// realGit es la ruta del git de verdad, y recorded la carpeta donde el git del PATH registra cada
// orden que lanza Local en un fichero propio, con sus argumentos acabados en NUL. Los fija TestMain.
var realGit, recorded string

// Las pruebas lanzan git real: sin quitar antes las variables heredadas, un go test lanzado desde
// un gancho de git haría commits en ese repositorio. Después de todas las pruebas, falla si alguna
// orden de Local ha forzado algo («Nada se fuerza», ADR-11 de agents_wiki/software-factory/integraciones/git/ADR.md de la wiki).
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
// de verdad. Así se ven las órdenes que lanza Local sin ningún proc.Runner falso. Devuelve la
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

// setupGit lanza git en dir para preparar o mirar una prueba, con el mismo aislamiento de la
// configuración de quien la lanza que Local, y devuelve su salida sin el salto de línea final.
func setupGit(t *testing.T, dir string, args ...string) string {
	t.Helper()
	env := environment("", Author{Name: "persona", Email: "persona@example.com"})
	// Con el git de verdad: las órdenes que preparan la prueba no son de Local y no se registran.
	res, err := proc.New().Run(t.Context(), proc.Cmd{Name: realGit, Args: args, Dir: dir, Env: env})
	if err != nil {
		t.Fatalf("git %s: %v", strings.Join(args, " "), err)
	}
	return strings.TrimSuffix(string(res.Stdout), "\n")
}

// commit escribe files (ruta → contenido) en el árbol de dir y hace un commit con msg.
func commit(t *testing.T, dir, msg string, files map[string]string) {
	t.Helper()
	for path, content := range files {
		writeFile(t, filepath.Join(dir, path), content)
	}
	setupGit(t, dir, "add", "-A")
	setupGit(t, dir, "commit", "--allow-empty", "-q", "-m", msg)
}

// newOrigin crea un repositorio bare cuya rama por defecto es main, con las ramas main, develop
// e issueBranch (un commit sobre develop), y devuelve su ruta y una copia de trabajo desde la que
// subirle commits.
func newOrigin(t *testing.T) (origin, work string) {
	t.Helper()
	root := t.TempDir()
	origin, work = filepath.Join(root, "origin.git"), filepath.Join(root, "work")
	setupGit(t, root, "init", "-q", "--bare", "-b", "main", origin)
	setupGit(t, root, "clone", "-q", origin, work)
	commit(t, work, "inicio", map[string]string{"README.md": "hola\n"})
	setupGit(t, work, "push", "-q", "origin", "HEAD:refs/heads/main", "HEAD:refs/heads/"+dev)
	commit(t, work, "trabajo del issue", map[string]string{"src/a.txt": "a\n"})
	setupGit(t, work, "push", "-q", "origin", "HEAD:refs/heads/"+issueBranch)
	setupGit(t, work, "reset", "-q", "--hard", "origin/"+dev)
	return origin, work
}

// advance sube a la rama branch de origin, desde la copia de trabajo work, un commit con files
// sobre origin/base. Deja work con HEAD separado.
func advance(t *testing.T, work, base, branch string, files map[string]string) {
	t.Helper()
	setupGit(t, work, "fetch", "-q", "origin")
	setupGit(t, work, "switch", "-q", "--detach", "origin/"+base)
	commit(t, work, "avance de "+branch, files)
	setupGit(t, work, "push", "-q", "origin", "HEAD:refs/heads/"+branch)
}

// cloneOrigin clona origin con Local en una carpeta nueva.
func cloneOrigin(t *testing.T, origin string) (*Local, string) {
	t.Helper()
	dir := filepath.Join(t.TempDir(), "clon")
	l := NewLocal(proc.New(), dir, fakeToken, author)
	if err := l.Clone(t.Context(), origin, dev); err != nil {
		t.Fatal(err)
	}
	return l, dir
}

// requireOnlyDev falla si el clon tiene alguna rama local que no sea la de desarrollo.
func requireOnlyDev(t *testing.T, dir string) {
	t.Helper()
	if branches := setupGit(t, dir, "for-each-ref", "--format=%(refname:short)", "refs/heads/"); branches != dev {
		t.Errorf("ramas locales = %q, se esperaba solo %q", branches, dev)
	}
}
