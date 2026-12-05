package config

import (
	"crypto/sha256"
	"encoding/hex"
	"testing"
)

func TestRepoString(t *testing.T) {
	if got := (Repo{Owner: "logongas", Name: "prueba"}).String(); got != "logongas/prueba" {
		t.Errorf("String = %q, quiere \"logongas/prueba\"", got)
	}
}

func TestRepoSlug(t *testing.T) {
	sum := sha256.Sum256([]byte("logongas/prueba.repo"))
	want := "logongas-prueba-repo-" + hex.EncodeToString(sum[:])[:6]
	if got := (Repo{Owner: "Logongas", Name: "Prueba.Repo"}).Slug(); got != want {
		t.Errorf("Slug = %q, quiere %q", got, want)
	}
}

// Al sanear, estos repositorios dan el mismo nombre: el hash los separa.
func TestRepoSlugDistinct(t *testing.T) {
	pairs := [][2]Repo{
		{{Owner: "a-b", Name: "c"}, {Owner: "a", Name: "b-c"}},
		{{Owner: "x", Name: "my.repo"}, {Owner: "x", Name: "my-repo"}},
	}
	for _, p := range pairs {
		a, b := p[0].Slug(), p[1].Slug()
		if a == b {
			t.Errorf("%s y %s dan el mismo slug %q", p[0], p[1], a)
		}
		if a[:len(a)-6] != b[:len(b)-6] {
			t.Errorf("%q y %q tendrían que diferir solo en el hash", a, b)
		}
	}
}

// GitHub no distingue mayúsculas: Owner/Repo y owner/repo son la misma factoría.
func TestRepoSlugIgnoresCase(t *testing.T) {
	a, b := Repo{Owner: "Logongas", Name: "Prueba"}.Slug(), Repo{Owner: "logongas", Name: "prueba"}.Slug()
	if a != b {
		t.Errorf("Slug = %q y %q, quiere el mismo", a, b)
	}
}

func TestRepoURL(t *testing.T) {
	if got := (Repo{Owner: "logongas", Name: "prueba"}).URL(); got != "https://github.com/logongas/prueba.git" {
		t.Errorf("URL = %q, quiere \"https://github.com/logongas/prueba.git\"", got)
	}
}

func TestRepoSameURL(t *testing.T) {
	repo := Repo{Owner: "Logongas", Name: "Prueba"}
	for _, tc := range []struct {
		url  string
		want bool
	}{
		{"https://github.com/Logongas/Prueba.git", true},
		{"https://github.com/logongas/prueba.git", true},
		{"https://github.com/logongas/prueba", true},
		{"https://GitHub.com/LOGONGAS/PRUEBA.GIT", true},
		{"git@github.com:logongas/prueba.git", false},
		{"https://gitlab.com/logongas/prueba.git", false},
		{"https://github.com/logongas/otro.git", false},
		{"https://github.com/otra/prueba.git", false},
		{"/tmp/prueba.git", false},
		{"", false},
	} {
		if got := repo.SameURL(tc.url); got != tc.want {
			t.Errorf("SameURL(%q) = %v, quiere %v", tc.url, got, tc.want)
		}
	}
}
