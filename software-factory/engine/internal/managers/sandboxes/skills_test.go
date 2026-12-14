package sandboxes_test

import (
	"io/fs"
	"os"
	"path/filepath"
	"testing"
	"testing/fstest"

	"github.com/google/go-cmp/cmp"
)

type brainFS struct{ fsys fs.FS }

func (b brainFS) FS() fs.FS { return b.fsys }

// extracted son los permisos y el contenido de cada fichero y carpeta de dir, por su ruta; las
// carpetas acaban en / y no tienen contenido.
func extracted(t *testing.T, dir string) map[string]string {
	t.Helper()
	out := map[string]string{}
	fsys := os.DirFS(dir)
	err := fs.WalkDir(fsys, ".", func(name string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		info, err := d.Info()
		if err != nil {
			return err
		}
		if d.IsDir() {
			out[name+"/"] = info.Mode().Perm().String()
			return nil
		}
		data, err := fs.ReadFile(fsys, name)
		out[name] = info.Mode().Perm().String() + " " + string(data)
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	return out
}

func TestExtractSkills(t *testing.T) {
	// Como embed: todo de solo lectura.
	files := fstest.MapFS{
		"brain.json":                 {Data: []byte("{}"), Mode: 0o444},
		"skills/uno/SKILL.md":        {Data: []byte("uno"), Mode: 0o444},
		"skills/uno/scripts/haz.sh":  {Data: []byte("echo"), Mode: 0o444},
		"skills/dos/SKILL.md":        {Data: []byte("dos"), Mode: 0o444},
		"agents/revisor.md":          {Data: []byte("revisor"), Mode: 0o444},
		"proyecto/.claude/nada.json": {Data: []byte("{}"), Mode: 0o444},
	}
	const dir, file, script = "-rwxr-xr-x", "-rw-r--r-- ", "-rwxr-xr-x "
	want := map[string]string{
		"./": dir, "uno/": dir, "dos/": dir, "uno/scripts/": dir, "agents/": dir,
		"uno/SKILL.md": file + "uno", "dos/SKILL.md": file + "dos", "uno/scripts/haz.sh": script + "echo",
		"agents/revisor.md": file + "revisor",
	}
	to := filepath.Join(t.TempDir(), "brain", "skills")
	m := manager(nil, false)
	if err := m.ExtractSkills(brainFS{files}, to); err != nil {
		t.Fatal(err)
	}
	if diff := cmp.Diff(want, extracted(t, to)); diff != "" {
		t.Errorf("extraído (-quiere +hay):\n%s", diff)
	}

	// Lo de antes se borra: un skill que ya no está en el Brain no se queda.
	delete(files, "skills/dos/SKILL.md")
	delete(files, "agents/revisor.md")
	for _, gone := range []string{"dos/", "dos/SKILL.md", "agents/", "agents/revisor.md"} {
		delete(want, gone)
	}
	if err := m.ExtractSkills(brainFS{files}, to); err != nil {
		t.Fatal(err)
	}
	if diff := cmp.Diff(want, extracted(t, to)); diff != "" {
		t.Errorf("extraído otra vez (-quiere +hay):\n%s", diff)
	}
}

func TestExtractSkillsWithoutSkills(t *testing.T) {
	err := manager(nil, false).ExtractSkills(brainFS{fstest.MapFS{}}, filepath.Join(t.TempDir(), "skills"))
	if err == nil {
		t.Error("ExtractSkills de un Brain sin skills/ no falla")
	}
}
