package agent

// PhaseDecision es lo que devuelve decidir-fase.
type PhaseDecision struct {
	Version int     `json:"version"`
	Phase   string  `json:"fase"`
	Reason  string  `json:"motivo"`
	Doubts  []Doubt `json:"dudas"`
}

// Doubt es una duda abierta, con la que el Engine compone la ronda dudas.
type Doubt struct {
	ID          string   `json:"id"`
	Question    string   `json:"pregunta"`
	Context     string   `json:"contexto"`
	Options     []Option `json:"opciones"`
	Recommended string   `json:"respuesta_recomendada"`
	Discarded   string   `json:"descartado"`
	Open        string   `json:"abierto"`
}

// Option es una opción de una duda.
type Option struct {
	Text        string `json:"texto"`
	Recommended bool   `json:"recomendada,omitempty"`
}

// Report son los campos del informe de vuelta: lo que devuelve fase y el informe de fusionar.
type Report struct {
	Version   int    `json:"version,omitempty"` // 1 en fase; no va en el informe de fusionar
	Unit      string `json:"unidad"`
	Done      string `json:"hecho"`
	Remaining string `json:"queda"`
	Compiles  Check  `json:"compila"` // estado: si | no | no_probado
	Tests     Check  `json:"tests"`   // estado: pasan | fallan | no_ejecutados
	Arose     Arose  `json:"ha_surgido"`
}

// Check es cómo ha ido compilar o pasar los tests: la orden exacta y lo que salió.
type Check struct {
	State   string `json:"estado"`
	Command string `json:"orden"`
	Result  string `json:"resultado"`
}

// Arose es lo que ha surgido en la sesión.
type Arose struct {
	Kind   string `json:"tipo"` // nada | dudas | cambio_plan | nada_que_hacer | fallo_entorno
	Detail string `json:"detalle"`
}

// MergeResult es lo que devuelve fusionar.
type MergeResult struct {
	Version int      `json:"version"`
	Result  string   `json:"resultado"` // resuelto | cancelado
	Files   []string `json:"ficheros"`
	Reason  string   `json:"motivo"`
	Report  Report   `json:"informe"`
}

// Answer es lo que devuelven respuestas-dudas y respuestas-cerrar.
type Answer struct {
	Version int    `json:"version"`
	Result  string `json:"resultado"` // Pendiente | Humano | Cerrar
	Comment string `json:"comentario"`
}
