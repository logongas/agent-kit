package brain

import (
	"errors"
	"io/fs"
	"os"
	"testing"

	"github.com/google/go-cmp/cmp"

	softwarefactory "github.com/logongas/agent-kit/software-factory"
	"github.com/logongas/agent-kit/software-factory/engine/internal/agent"
)

// El paquete importa el módulo raíz solo en las pruebas: brain no lo importa en el código, así que
// no hay ciclo.

func javaAngular(t *testing.T) fs.FS {
	t.Helper()
	fsys, err := fs.Sub(softwarefactory.Brains, "brain/java-angular")
	if err != nil {
		t.Fatal(err)
	}
	return fsys
}

func TestEmbeddedJavaAngular(t *testing.T) {
	b, err := Load(javaAngular(t))
	if err != nil {
		t.Fatal(err)
	}
	if got := b.Agent(agent.Phase, "Creando tests").Skill; got != "do-factory-fase-creando-tests" {
		t.Errorf("Agent(fase, Creando tests).Skill = %q", got)
	}
}

// Los k-wiki-* del Brain son una copia de los de agent-kit (arquitectura decisión 2): en el sandbox
// no hay agent-kit.
func TestKWikiCopies(t *testing.T) {
	for _, skill := range []string{"k-wiki-read", "k-wiki-update"} {
		// La ruta es relativa a esta carpeta: ../skills/global desde la raíz del módulo.
		orig := "../../../../skills/global/" + skill
		if _, err := os.Stat(orig); errors.Is(err, fs.ErrNotExist) {
			t.Skipf("no está el original %s", orig)
		}
		copied, err := fs.Sub(javaAngular(t), "skills/"+skill)
		if err != nil {
			t.Fatal(err)
		}
		if diff := cmp.Diff(files(t, os.DirFS(orig)), files(t, copied)); diff != "" {
			t.Errorf("la copia de %s difiere del original (-original +copia):\n%s", skill, diff)
		}
	}
}

// files devuelve el contenido de cada fichero de fsys por su ruta.
func files(t *testing.T, fsys fs.FS) map[string]string {
	t.Helper()
	out := map[string]string{}
	err := fs.WalkDir(fsys, ".", func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		data, err := fs.ReadFile(fsys, path)
		out[path] = string(data)
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	return out
}
