package sandboxes

import (
	"fmt"
	"os"
	"testing"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/git"
)

// Las pruebas de integración lanzan git real en el host: sin quitar antes las variables heredadas,
// un go test lanzado desde un gancho de git haría commits en ese repositorio.
func TestMain(m *testing.M) {
	if _, err := git.ClearInheritedRepo(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	os.Exit(m.Run())
}
