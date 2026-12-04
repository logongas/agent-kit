package agent

import (
	"encoding/json"
	"time"
)

// Kind es el tipo de agente del Brain que lanza el Engine (especificación §4.3).
type Kind string

// Los tipos de agente.
const (
	DecidePhase   Kind = "decidir-fase"
	Phase         Kind = "fase"
	Merge         Kind = "fusionar"
	AnswersDoubts Kind = "respuestas-dudas"
	AnswersClose  Kind = "respuestas-cerrar"
)

// Kinds devuelve los tipos de agente: los que tiene que declarar todo Brain.
func Kinds() []Kind {
	return []Kind{DecidePhase, Phase, Merge, AnswersDoubts, AnswersClose}
}

// Input es ~/factory/entrada.json: lo que el agente puede leer de su sesión (especificación §4.5).
type Input struct {
	Version     int         `json:"version"`
	Kind        Kind        `json:"tipo"`
	Issue       Issue       `json:"issue"`
	Comments    []Comment   `json:"comentarios"`
	State       string      `json:"estado,omitempty"`
	Phases      []string    `json:"fases,omitempty"`
	Phase       string      `json:"fase,omitempty"`
	Reason      string      `json:"motivo,omitempty"`
	Folder      string      `json:"carpeta_issue"`
	DevBranch   string      `json:"rama"`
	IssueBranch string      `json:"rama_issue"`
	Wiki        string      `json:"wiki"`
	Plans       string      `json:"planes"`
	Person      string      `json:"persona,omitempty"`
	Round       *RoundInput `json:"ronda,omitempty"`
	Dev         *DevInput   `json:"desarrollo,omitempty"`
	Turn        int         `json:"vuelta"`
}

// Issue es un issue de GitHub tal como lo ve el agente.
type Issue struct {
	Repo   string `json:"repositorio"`
	Number int    `json:"numero"`
	Title  string `json:"titulo"`
	Body   string `json:"cuerpo"`
	URL    string `json:"url"`
}

// Comment es un comentario del issue, sin marcas.
type Comment struct {
	Date   time.Time `json:"fecha"`
	Author string    `json:"autor,omitempty"`
	Body   string    `json:"texto"`
}

// RoundInput es la ronda que responde la persona, para los agentes respuestas-*.
type RoundInput struct {
	Kind    string    `json:"tipo"`
	SHA     string    `json:"sha"`
	URL     string    `json:"url"`
	Body    string    `json:"texto"`
	Replies []Comment `json:"posteriores"`
}

// DevInput es lo que trae la rama de desarrollo, para el agente fusionar.
type DevInput struct {
	Commit string  `json:"commit"`
	Issues []Issue `json:"issues"`
}

// JSON devuelve el contenido de entrada.json, indentado para que lo lea el agente.
func (in Input) JSON() ([]byte, error) {
	return json.MarshalIndent(in, "", "  ")
}
