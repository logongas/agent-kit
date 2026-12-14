package git

import (
	"fmt"
	"os"
)

// ClearInheritedRepo quita del entorno del proceso las variables que dicen a git sobre qué
// repositorio trabajar, y devuelve los nombres de las que ha quitado. Un Engine o un go test
// lanzado desde un gancho de git o un rebase -x las hereda, y con GIT_DIR puesta todas las
// órdenes irían a ese repositorio y no al clon. Vaciarlas en el entorno de cada orden no sirve
// (con GIT_DIR= vacía, git la toma como el repositorio y falla), así que hay que quitarlas, y una
// vez para todo el proceso: también las heredan las órdenes que no lanza este paquete (git-manager,
// agent-sandbox, las pruebas).
//
// Es solo para el arranque, antes de lanzar nada y de que haya goroutines: la llaman main y el
// TestMain de los paquetes que prueban con git real. Este paquete se niega a lanzar git si siguen
// puestas.
func ClearInheritedRepo() ([]string, error) {
	var cleared []string
	for _, name := range inheritedRepoVars() {
		if _, ok := os.LookupEnv(name); !ok {
			continue
		}
		if err := os.Unsetenv(name); err != nil {
			return cleared, fmt.Errorf("quitar %s del entorno: %w", name, err)
		}
		cleared = append(cleared, name)
	}
	return cleared, nil
}

// inheritedRepoVars son las variables que git quita al cambiar de repositorio (git rev-parse
// --local-env-vars, git 2.43) más GIT_NAMESPACE.
func inheritedRepoVars() []string {
	return []string{
		"GIT_ALTERNATE_OBJECT_DIRECTORIES", "GIT_CONFIG", "GIT_CONFIG_PARAMETERS", "GIT_CONFIG_COUNT",
		"GIT_OBJECT_DIRECTORY", "GIT_DIR", "GIT_WORK_TREE", "GIT_IMPLICIT_WORK_TREE", "GIT_GRAFT_FILE",
		"GIT_INDEX_FILE", "GIT_NO_REPLACE_OBJECTS", "GIT_REPLACE_REF_BASE", "GIT_PREFIX",
		"GIT_SHALLOW_FILE", "GIT_COMMON_DIR", "GIT_NAMESPACE",
	}
}

// checkNotInherited da error si sigue puesta alguna variable de inheritedRepoVars: se ha olvidado
// llamar a ClearInheritedRepo. El error lleva el nombre, nunca el valor (GIT_CONFIG_PARAMETERS
// puede llevar un token).
func checkNotInherited() error {
	for _, name := range inheritedRepoVars() {
		if _, ok := os.LookupEnv(name); ok {
			return fmt.Errorf("%s está en el entorno: falta llamar a git.ClearInheritedRepo al arrancar", name)
		}
	}
	return nil
}
