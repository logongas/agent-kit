package brain

import (
	"bytes"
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

func TestEmbeddedHomeTar(t *testing.T) {
	b, err := Load(javaAngular(t))
	if err != nil {
		t.Fatal(err)
	}
	extra := map[string][]byte{"factory/entrada.json": []byte("{}")}
	for _, kind := range agent.Kinds() {
		schema, err := agent.Schema(kind, b.Phases())
		if err != nil {
			t.Fatal(err)
		}
		extra["factory/esquemas/"+string(kind)+".v1.json"] = schema
	}
	var buf bytes.Buffer
	if err := b.WriteHomeTar(&buf, extra); err != nil {
		t.Fatal(err)
	}
	got := map[string]string{}
	for _, e := range readTar(t, buf.Bytes()) {
		got[e.Name] = e.Data
	}
	for _, name := range []string{
		".claude/skills/do-factory-siguiente-fase/SKILL.md",
		".claude/skills/k-wiki-read/SKILL.md",
		".claude/skills/k-wiki-update/SKILL.md",
		"factory/",
		"factory/esquemas/",
		"factory/entrada.json",
	} {
		if _, ok := got[name]; !ok {
			t.Errorf("el tar no tiene %s", name)
		}
	}
	if got["factory/esquemas/decidir-fase.v1.json"] != string(extra["factory/esquemas/decidir-fase.v1.json"]) {
		t.Error("factory/esquemas/decidir-fase.v1.json no es el esquema de decidir-fase con las fases del Brain")
	}
}
