package github

import (
	"strings"
)

// Repo es un repositorio de GitHub.
type Repo struct{ Owner, Name string }

// String devuelve "dueño/nombre".
func (r Repo) String() string {
	return r.Owner + "/" + r.Name
}

// URL devuelve la URL de GitHub del repositorio, la del origin del clon del Engine.
func (r Repo) URL() string {
	return "https://github.com/" + r.String() + ".git"
}

// SameURL dice si u es la URL de GitHub del repositorio: sin distinguir mayúsculas, como GitHub, y
// con o sin el .git final. Una URL ssh o de otro servidor no lo es.
func (r Repo) SameURL(u string) bool {
	norm := func(u string) string { return strings.TrimSuffix(strings.ToLower(u), ".git") }
	return norm(u) == norm(r.URL())
}
