package config

import (
	"crypto/sha256"
	"encoding/hex"
	"testing"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
)

func TestSlug(t *testing.T) {
	sum := sha256.Sum256([]byte("logongas/prueba.repo"))
	want := "logongas-prueba-repo-" + hex.EncodeToString(sum[:])[:SlugHashLen]
	if got := Slug(github.Repo{Owner: "Logongas", Name: "Prueba.Repo"}); got != want {
		t.Errorf("Slug = %q, quiere %q", got, want)
	}
}

// Al sanear, estos repositorios dan el mismo nombre: el hash los separa.
func TestSlugDistinct(t *testing.T) {
	pairs := [][2]github.Repo{
		{{Owner: "a-b", Name: "c"}, {Owner: "a", Name: "b-c"}},
		{{Owner: "x", Name: "my.repo"}, {Owner: "x", Name: "my-repo"}},
	}
	for _, p := range pairs {
		a, b := Slug(p[0]), Slug(p[1])
		if a == b {
			t.Errorf("%s y %s dan el mismo slug %q", p[0], p[1], a)
		}
		if a[:len(a)-SlugHashLen] != b[:len(b)-SlugHashLen] {
			t.Errorf("%q y %q tendrían que diferir solo en el hash", a, b)
		}
	}
}

// GitHub no distingue mayúsculas: Owner/Repo y owner/repo son la misma factoría.
func TestSlugIgnoresCase(t *testing.T) {
	a := Slug(github.Repo{Owner: "Logongas", Name: "Prueba"})
	b := Slug(github.Repo{Owner: "logongas", Name: "prueba"})
	if a != b {
		t.Errorf("Slug = %q y %q, quiere el mismo", a, b)
	}
}
