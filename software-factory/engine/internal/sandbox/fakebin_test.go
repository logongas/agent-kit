package sandbox

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/logongas/agent-kit/software-factory/engine/internal/config"
	"github.com/logongas/agent-kit/software-factory/engine/internal/proc"
)

// fakeScript es el sbx o el docker falso, según el nombre con que se le llame. En $SF_FAKE_DIR
// apunta en calls una línea con su nombre y sus argumentos, copia la entrada a <nombre>.stdin si
// el último argumento es «-», escribe en stdout <nombre>.stdout y en stderr <nombre>.stderr y sale
// con <nombre>.code, si están. Además hace lo que hacen los de verdad con el fichero de la imagen:
// docker image save -o lo crea y sbx template load falla si no existe.
const fakeScript = `#!/bin/sh
name=$(basename "$0")
printf '%s\n' "$name $*" >>"$SF_FAKE_DIR/calls"
last=
for a in "$@"; do last=$a; done
if [ "$last" = - ]; then cat >"$SF_FAKE_DIR/$name.stdin"; fi
if [ "$name $1 $2 $3" = "docker image save -o" ]; then echo imagen >"$4"; fi
if [ "$name $2 $3" = "sbx template load" ] && [ ! -f "$4" ]; then
	echo "no existe $4" >&2
	exit 3
fi
if [ -f "$SF_FAKE_DIR/$name.stdout" ]; then cat "$SF_FAKE_DIR/$name.stdout"; fi
if [ -f "$SF_FAKE_DIR/$name.stderr" ]; then cat "$SF_FAKE_DIR/$name.stderr" >&2; fi
if [ -f "$SF_FAKE_DIR/$name.code" ]; then exit "$(cat "$SF_FAKE_DIR/$name.code")"; fi
exit 0
`

// fakeBins son un sbx y un docker falsos (fakeScript) por delante en el PATH: la arquitectura no
// deja usar un proc falso, así que se lanzan de verdad con proc.New(). Así nunca se lanza el sbx
// ni el docker de verdad.
type fakeBins struct {
	dir string // $SF_FAKE_DIR: las órdenes que se han lanzado y lo que tienen que hacer
}

// newFakeBins pone sbx y docker falsos por delante en el PATH mientras dura la prueba.
func newFakeBins(t *testing.T) *fakeBins {
	t.Helper()
	dir := t.TempDir()
	bin := filepath.Join(dir, "bin")
	if err := os.Mkdir(bin, 0o750); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"sbx", "docker"} {
		path := filepath.Join(bin, name)
		if err := os.WriteFile(path, []byte(fakeScript), 0o600); err != nil {
			t.Fatal(err)
		}
		info, err := os.Stat(path)
		if err != nil {
			t.Fatal(err)
		}
		if err := os.Chmod(path, info.Mode()|0o100); err != nil {
			t.Fatal(err)
		}
	}
	t.Setenv("PATH", bin+string(os.PathListSeparator)+os.Getenv("PATH"))
	t.Setenv("SF_FAKE_DIR", dir)
	return &fakeBins{dir: dir}
}

// fakeSandboxes devuelve unos sandboxes que lanzan las órdenes de verdad con proc, que con
// newFakeBins son las falsas.
func fakeSandboxes() Sandboxes {
	return New(proc.New(), config.Repo{Owner: "ejemplo", Name: "proyecto"}, testWorkspace, nil)
}

// fail hace que prog (sbx o docker) salga con 1 tras escribir stderr en su salida de error.
func (f *fakeBins) fail(t *testing.T, prog, stderr string) {
	t.Helper()
	f.write(t, prog+".code", "1\n")
	if stderr != "" {
		f.write(t, prog+".stderr", stderr)
	}
}

func (f *fakeBins) write(t *testing.T, name, content string) {
	t.Helper()
	if err := os.WriteFile(filepath.Join(f.dir, name), []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
}

// calls devuelve las órdenes lanzadas, una por línea: el nombre y los argumentos.
func (f *fakeBins) calls(t *testing.T) []string {
	t.Helper()
	data, err := os.ReadFile(filepath.Clean(filepath.Join(f.dir, "calls")))
	if os.IsNotExist(err) {
		return nil
	}
	if err != nil {
		t.Fatal(err)
	}
	return strings.Split(strings.TrimSuffix(string(data), "\n"), "\n")
}

// dockerStdin devuelve lo que ha recibido por la entrada la última orden de docker con «-» al
// final (docker build).
func (f *fakeBins) dockerStdin(t *testing.T) []byte {
	t.Helper()
	data, err := os.ReadFile(filepath.Clean(filepath.Join(f.dir, "docker.stdin")))
	if err != nil {
		t.Fatal(err)
	}
	return data
}
