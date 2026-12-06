package git

// Author es el autor de los commits que hace el Engine en el host.
type Author struct {
	Name  string `json:"nombre"`
	Email string `json:"correo"`
}
