package config

import (
	"crypto/sha256"
	"encoding/hex"
	"strings"
)

// Repo es un repositorio de GitHub.
type Repo struct{ Owner, Name string }

// String devuelve "dueño/nombre".
func (r Repo) String() string {
	return r.Owner + "/" + r.Name
}

// Slug devuelve "<dueño>-<repo>-<hash>", el nombre del cerrojo de la factoría y el prefijo de sus
// sandboxes (especificación §8.1). Al sanear, dos repositorios distintos pueden dar el mismo
// nombre (a-b/c y a/b-c, my.repo y my-repo), así que lleva siempre 6 hexadecimales del SHA-256 de
// dueño/repo. Ese hash va en minúsculas porque GitHub no las distingue: Owner/Repo y owner/repo son
// el mismo repositorio y tienen que coger el mismo cerrojo.
func (r Repo) Slug() string {
	sum := sha256.Sum256([]byte(strings.ToLower(r.String())))
	return sanitize(r.Owner) + "-" + sanitize(r.Name) + "-" + hex.EncodeToString(sum[:3])
}

// sanitize deja solo [a-z0-9-], lo que vale a la vez en un nombre de sandbox de sbx y de cerrojo.
func sanitize(s string) string {
	return strings.Map(func(c rune) rune {
		if c >= 'a' && c <= 'z' || c >= '0' && c <= '9' || c == '-' {
			return c
		}
		return '-'
	}, strings.ToLower(s))
}
