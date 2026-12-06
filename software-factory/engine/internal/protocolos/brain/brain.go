package brain

import (
	"io"
	"io/fs"
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/agent"
)

// Brain es un Brain cargado y válido. Lo usan main y factory.
type Brain interface {
	// Name devuelve el nombre del Brain (nombre de brain.json).
	Name() string
	// Phases devuelve las fases en el orden de brain.json.
	Phases() []string
	// VerifyTimeout devuelve el tiempo máximo de cada orden de la red de seguridad.
	VerifyTimeout() time.Duration
	// Agent devuelve el skill, el modelo y el tiempo máximo del agente kind. En el skill, {fase}
	// se sustituye por el Slug de phase; phase solo cuenta si el skill lo lleva.
	Agent(kind agent.Kind, phase string) Spec
	// IsPhase dice si name es una de las fases del Brain.
	IsPhase(name string) bool
	// WriteHomeTar escribe en w un tar para descomprimir en el home del sandbox: los skills en
	// .claude/skills/, los subagentes en .claude/agents/ (si el Brain los tiene) y cada entrada de
	// extra en su ruta. Lleva las carpetas, 0755 a las carpetas y los .sh y 0644 al resto, y los
	// mismos bytes para el mismo contenido. Da error si una ruta de extra no es relativa o lleva
	// «..», si choca con un fichero del Brain o si una ruta es a la vez fichero y carpeta.
	WriteHomeTar(w io.Writer, extra map[string][]byte) error
	// Template devuelve plantilla/, el contexto de construcción de la imagen, y su hash corto (12
	// hexadecimales) para la etiqueta software-factory-<brain>:<hash>. Solo cambia si cambia
	// plantilla/.
	Template() (fs.FS, string, error)
}
