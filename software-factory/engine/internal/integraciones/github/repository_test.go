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
