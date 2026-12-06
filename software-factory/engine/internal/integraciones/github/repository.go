package github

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
