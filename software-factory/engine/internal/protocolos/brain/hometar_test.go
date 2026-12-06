package brain

import (
	"archive/tar"
	"bytes"
	"errors"
	"io"
	"io/fs"
	"maps"
	"slices"
	"testing"
	"testing/fstest"

	"github.com/google/go-cmp/cmp"
)

// tarEntry es lo que se comprueba de cada entrada del tar.
type tarEntry struct {
	Name     string
	Typeflag byte
	Mode     int64
	ModTime  int64
	Data     string
}

// readTar devuelve las entradas del tar en su orden.
func readTar(t *testing.T, data []byte) []tarEntry {
	t.Helper()
	var out []tarEntry
	tr := tar.NewReader(bytes.NewReader(data))
	for {
		hdr, err := tr.Next()
		if errors.Is(err, io.EOF) {
			return out
		}
		if err != nil {
			t.Fatal(err)
		}
		content, err := io.ReadAll(tr)
		if err != nil {
			t.Fatal(err)
		}
		out = append(out, tarEntry{Name: hdr.Name, Typeflag: hdr.Typeflag, Mode: hdr.Mode, ModTime: hdr.ModTime.Unix(), Data: string(content)})
	}
}

func homeTar(t *testing.T, fsys fs.FS, extra map[string][]byte) []byte {
	t.Helper()
	b, err := Load(fsys)
	if err != nil {
		t.Fatal(err)
	}
	var buf bytes.Buffer
	if err := b.WriteHomeTar(&buf, extra); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func TestWriteHomeTar(t *testing.T) {
	fsys := brainFS(t, validManifest())
	// embed da 0444 a todo: el modo del tar no sale del Brain.
	fsys["skills/do-factory-fusionar/scripts/check.sh"] = &fstest.MapFile{Data: []byte("#!/bin/sh\n"), Mode: 0o444}
	fsys["agents/revisor.md"] = &fstest.MapFile{Data: []byte("# revisor\n"), Mode: 0o444}
	extra := map[string][]byte{
		"factory/entrada.json":                  []byte(`{"version":1}`),
		"factory/esquemas/decidir-fase.v1.json": []byte(`{}`),
	}

	dir := func(name string) tarEntry { return tarEntry{Name: name, Typeflag: tar.TypeDir, Mode: 0o755} }
	file := func(name string, mode int64, data string) tarEntry {
		return tarEntry{Name: name, Typeflag: tar.TypeReg, Mode: mode, Data: data}
	}
	skill := func(name string) []tarEntry {
		return []tarEntry{
			dir(".claude/skills/" + name + "/"),
			file(".claude/skills/"+name+"/SKILL.md", 0o644, "# "+name+"\n"),
		}
	}
	want := []tarEntry{
		dir(".claude/"),
		dir(".claude/agents/"),
		file(".claude/agents/revisor.md", 0o644, "# revisor\n"),
		dir(".claude/skills/"),
	}
	want = append(want, skill("do-factory-cerrar")...)
	want = append(want, skill("do-factory-dudas")...)
	want = append(want, skill("do-factory-fase-creando-tests")...)
	want = append(want, skill("do-factory-fase-planeando")...)
	want = append(want, skill("do-factory-fusionar")...)
	want = append(want,
		dir(".claude/skills/do-factory-fusionar/scripts/"),
		file(".claude/skills/do-factory-fusionar/scripts/check.sh", 0o755, "#!/bin/sh\n"),
	)
	want = append(want, skill("do-factory-siguiente-fase")...)
	want = append(want,
		dir("factory/"),
		file("factory/entrada.json", 0o644, `{"version":1}`),
		dir("factory/esquemas/"),
		file("factory/esquemas/decidir-fase.v1.json", 0o644, `{}`),
	)

	if diff := cmp.Diff(want, readTar(t, homeTar(t, fsys, extra))); diff != "" {
		t.Errorf("tar del home (-quiero +tengo):\n%s", diff)
	}
}

// Los mapas se recorren en otro orden en cada llamada: el tar no puede depender de él.
func TestWriteHomeTarSameBytes(t *testing.T) {
	fsys := brainFS(t, validManifest())
	extra := map[string][]byte{"factory/entrada.json": []byte("{}"), "factory/esquemas/fase.v1.json": []byte("{}")}
	first := homeTar(t, fsys, extra)
	for range 10 {
		if !bytes.Equal(first, homeTar(t, fsys, extra)) {
			t.Fatal("dos tar del mismo Brain y los mismos extra dan bytes distintos")
		}
	}
}

func TestWriteHomeTarBadExtra(t *testing.T) {
	b, err := Load(brainFS(t, validManifest()))
	if err != nil {
		t.Fatal(err)
	}
	for _, extra := range []map[string][]byte{
		{"../fuera": nil},
		{"/etc/passwd": nil},
		{"factory/../../fuera": nil},
		{".": nil},
		{"": nil},
		{".claude/skills/do-factory-cerrar/SKILL.md": nil},
		{".claude": nil},
		{"factory": nil, "factory/entrada.json": nil},
	} {
		if err := b.WriteHomeTar(io.Discard, extra); err == nil {
			t.Errorf("WriteHomeTar con los extra %q no da error", slices.Collect(maps.Keys(extra)))
		}
	}
}
