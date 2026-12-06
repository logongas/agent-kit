package brain

import (
	"io/fs"
	"regexp"
	"testing"
	"testing/fstest"
)

func templateHash(t *testing.T, fsys fs.FS) string {
	t.Helper()
	b, err := Load(fsys)
	if err != nil {
		t.Fatal(err)
	}
	_, hash, err := b.Template()
	if err != nil {
		t.Fatal(err)
	}
	return hash
}

func TestTemplateContext(t *testing.T) {
	b, err := Load(brainFS(t, validManifest()))
	if err != nil {
		t.Fatal(err)
	}
	ctx, hash, err := b.Template()
	if err != nil {
		t.Fatal(err)
	}
	if !regexp.MustCompile(`^[0-9a-f]{12}$`).MatchString(hash) {
		t.Errorf("hash = %q, quiero 12 hexadecimales", hash)
	}
	if err := fstest.TestFS(ctx, "Dockerfile"); err != nil {
		t.Error(err)
	}
	if _, err := fs.Stat(ctx, "brain.json"); err == nil {
		t.Error("el contexto de la plantilla incluye brain.json")
	}
}

func TestTemplateHash(t *testing.T) {
	base := templateHash(t, brainFS(t, validManifest()))
	cases := []struct {
		name    string
		change  func(fsys fstest.MapFS)
		changes bool
	}{
		{"cambiar un skill", func(fsys fstest.MapFS) {
			fsys["skills/do-factory-fusionar/SKILL.md"].Data = []byte("otro\n")
		}, false},
		{"añadir un skill", func(fsys fstest.MapFS) {
			fsys["skills/otro/SKILL.md"] = &fstest.MapFile{Data: []byte("otro\n")}
		}, false},
		{"cambiar el Dockerfile", func(fsys fstest.MapFS) {
			fsys["plantilla/Dockerfile"].Data = []byte("FROM debian\n")
		}, true},
		{"añadir un fichero a plantilla/", func(fsys fstest.MapFS) {
			fsys["plantilla/entrypoint.sh"] = &fstest.MapFile{}
		}, true},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			fsys := brainFS(t, validManifest())
			c.change(fsys)
			if got := templateHash(t, fsys); (got != base) != c.changes {
				t.Errorf("hash %s, el de antes %s; quiero que cambie: %v", got, base, c.changes)
			}
		})
	}
}

// Sin la longitud de cada fichero, a = "xb\x00y" daría los mismos bytes que a = "x" y b = "y".
func TestTemplateHashSeparatesFiles(t *testing.T) {
	hash := func(files map[string]string) string {
		fsys := brainFS(t, validManifest())
		for name, data := range files {
			fsys["plantilla/"+name] = &fstest.MapFile{Data: []byte(data)}
		}
		return templateHash(t, fsys)
	}
	if hash(map[string]string{"a": "xb\x00y"}) == hash(map[string]string{"a": "x", "b": "y"}) {
		t.Error("un fichero y dos ficheros con los mismos bytes seguidos dan el mismo hash")
	}
}
