package factory

import (
	"log/slog"

	"github.com/logongas/agent-kit/software-factory/engine/internal/github"
)

// factory es la factoría de un repositorio (arquitectura §3.12).
type factory struct {
	gh    github.Client
	log   *slog.Logger
	board github.Board
}
