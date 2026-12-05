package sandbox

import (
	"archive/tar"
	"bytes"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/google/go-cmp/cmp"
)

const testTag = "software-factory-ejemplo:0123456789ab"

// testContext es un contexto de plantilla con un fichero en una subcarpeta.
func testContext() fstest.MapFS {
	return fstest.MapFS{
		"Dockerfile":         {Data: []byte("FROM docker/sandbox-templates:claude-code\nCOPY conf/ /etc/ejemplo/\n")},
		"conf/settings.json": {Data: []byte("{\"ejemplo\": true}\n")},
	}
}

// tarFiles devuelve los ficheros normales del tar data, ruta y contenido.
func tarFiles(t *testing.T, data []byte) map[string]string {
	t.Helper()
	files := map[string]string{}
	r := tar.NewReader(bytes.NewReader(data))
	for {
		h, err := r.Next()
		if errors.Is(err, io.EOF) {
			return files
		}
		if err != nil {
			t.Fatal(err)
		}
		if h.Typeflag != tar.TypeReg {
			continue
		}
		content, err := io.ReadAll(r)
		if err != nil {
			t.Fatal(err)
		}
		files[h.Name] = string(content)
	}
}

// checkEmpty falla si en dir queda algo.
func checkEmpty(t *testing.T, dir string) {
	t.Helper()
	entries, err := os.ReadDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	if len(entries) != 0 {
		t.Errorf("en %s queda %v", dir, entries)
	}
}

// checkBuildCalls comprueba que BuildTemplate ha lanzado docker build, docker image save y sbx
// template load, en orden, con el tar de la imagen en tmpDir y el mismo en save y en load.
func checkBuildCalls(t *testing.T, f *fakeBins, tmpDir string) {
	t.Helper()
	calls := f.calls(t)
	if len(calls) != 3 {
		t.Fatalf("órdenes %q, quiere 3", calls)
	}
	save := strings.Fields(calls[1])
	if len(save) != 6 {
		t.Fatalf("docker image save = %q", calls[1])
	}
	path := save[4]
	if filepath.Dir(path) != tmpDir || !strings.HasSuffix(path, ".tar") {
		t.Errorf("el tar de la imagen %s no es un .tar de %s", path, tmpDir)
	}
	want := []string{
		"docker build --pull --no-cache -t " + testTag + " -",
		"docker image save -o " + path + " " + testTag,
		"sbx --no-input template load " + path,
	}
	if diff := cmp.Diff(want, calls); diff != "" {
		t.Errorf("órdenes (-quiere +hay):\n%s", diff)
	}
}

func TestBuildTemplate(t *testing.T) {
	f := newFakeBins(t)
	tmpDir := t.TempDir()
	if err := fakeSandboxes().BuildTemplate(t.Context(), testTag, testContext(), tmpDir); err != nil {
		t.Fatal(err)
	}
	checkBuildCalls(t, f, tmpDir)
	want := map[string]string{}
	for name, file := range testContext() {
		want[name] = string(file.Data)
	}
	if diff := cmp.Diff(want, tarFiles(t, f.dockerStdin(t))); diff != "" {
		t.Errorf("contexto de docker build (-quiere +hay):\n%s", diff)
	}
	checkEmpty(t, tmpDir)
}

// Si falla sbx template load, el tar de la imagen se borra igual.
func TestBuildTemplateLoadFails(t *testing.T) {
	f := newFakeBins(t)
	f.fail(t, "sbx", "error: no se puede cargar\n")
	tmpDir := t.TempDir()
	if err := fakeSandboxes().BuildTemplate(t.Context(), testTag, testContext(), tmpDir); !errors.Is(err, ErrUnavailable) {
		t.Errorf("BuildTemplate con sbx template load fallando: %v, quiere ErrUnavailable", err)
	}
	checkBuildCalls(t, f, tmpDir)
	checkEmpty(t, tmpDir)
}

// Si falla docker build, no se guarda ni se carga nada.
func TestBuildTemplateBuildFails(t *testing.T) {
	f := newFakeBins(t)
	f.fail(t, "docker", "ERROR: failed to solve\n")
	tmpDir := t.TempDir()
	if err := fakeSandboxes().BuildTemplate(t.Context(), testTag, testContext(), tmpDir); !errors.Is(err, ErrUnavailable) {
		t.Errorf("BuildTemplate con docker build fallando: %v, quiere ErrUnavailable", err)
	}
	want := []string{"docker build --pull --no-cache -t " + testTag + " -"}
	if diff := cmp.Diff(want, f.calls(t)); diff != "" {
		t.Errorf("órdenes (-quiere +hay):\n%s", diff)
	}
	checkEmpty(t, tmpDir)
}

// Si no se puede crear el tar de la imagen (tmpDir no existe), es infraestructura y no se guarda
// la imagen.
func TestBuildTemplateNoTmpDir(t *testing.T) {
	f := newFakeBins(t)
	tmpDir := filepath.Join(t.TempDir(), "no-existe")
	if err := fakeSandboxes().BuildTemplate(t.Context(), testTag, testContext(), tmpDir); !errors.Is(err, ErrUnavailable) {
		t.Errorf("BuildTemplate con tmpDir que no existe: %v, quiere ErrUnavailable", err)
	}
	want := []string{"docker build --pull --no-cache -t " + testTag + " -"}
	if diff := cmp.Diff(want, f.calls(t)); diff != "" {
		t.Errorf("órdenes (-quiere +hay):\n%s", diff)
	}
}
