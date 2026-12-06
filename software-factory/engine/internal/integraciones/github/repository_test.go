package github

import "testing"

func TestRepoString(t *testing.T) {
	if got := (Repo{Owner: "logongas", Name: "prueba"}).String(); got != "logongas/prueba" {
		t.Errorf("String = %q, quiere \"logongas/prueba\"", got)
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
