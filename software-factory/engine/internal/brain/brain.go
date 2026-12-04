package brain

import (
	"time"

	"github.com/logongas/agent-kit/software-factory/engine/internal/agent"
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
}
