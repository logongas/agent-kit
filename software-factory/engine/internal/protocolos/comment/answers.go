package comment

import (
	"strings"
	"unicode/utf8"
)

// MissingData es «Falta algo en tu respuesta» de una ronda fallos o conflictos.
type MissingData struct {
	Person   string
	RoundURL string
	Kind     RoundKind // RoundFailures o RoundConflicts
	Both     bool      // las dos casillas marcadas; si no, ninguna
}

// RetryData es «Reintentar» aplicado.
type RetryData struct {
	RoundURL string
}

// ConflictCollectedData es «Conflicto recogido».
type ConflictCollectedData struct {
	Round     Marker // la marca de la ronda conflictos
	Branch    string // la rama del issue
	SHA       string // el de la rama, con el merge de la persona
	DevBranch string
}

// ConflictMissingData es «Falta algo en tu conflicto»: lo que falta en la rama del issue.
type ConflictMissingData struct {
	Person    string
	RoundURL  string
	Round     Marker // la marca de la ronda conflictos
	Branch    string // la rama del issue
	SHA       string // el de la rama ahora
	DevBranch string
	// Rewritten: la rama ya no parte del SHA de la ronda.
	Rewritten bool
	// MissingDev: la rama no contiene el DevSHA de la ronda.
	MissingDev bool
	Conflicts  []ConflictFile // ficheros con bloques de conflicto
}

// ConflictFile es un fichero con bloques de conflicto y las líneas donde están.
type ConflictFile struct {
	Path  string
	Lines []int
}

func (x *texts) NotCollected(person, reason string) string {
	return Publish(x.render("no-recogida", struct{ Person, Reason string }{person, reason}))
}

func (x *texts) MissingAnswer(d MissingData) string {
	return Publish(x.render("falta-respuesta", d))
}

func (x *texts) Retry(d RetryData) string {
	return Publish(x.render("reintentar", d))
}

func (x *texts) AnswerApplied(text string, cs []Commit) string {
	type answer struct {
		Text    string
		Commits []Commit
	}
	cs = commits(cs)
	// El texto se recorta a lo que deja libre lo que pone el Engine, para que el recorte final de
	// Publish no se lleve los commits, que van detrás.
	// Siempre cabe su primera línea, el título, que tiene que ser el mismo con commits y sin ellos:
	// se reserva el doble y un salto, por si es una valla y paragraph le añade la de cierre.
	room := MaxLen - utf8.RuneCountInString(Publish(x.render("respuesta", answer{Commits: cs})))
	title, _, _ := strings.Cut(Sanitize(text, MaxLen), "\n")
	room = max(room, 2*utf8.RuneCountInString(title)+1)
	return Publish(x.render("respuesta", answer{paragraph(text, room, ownLine), cs}))
}

func (x *texts) ConflictCollected(d ConflictCollectedData) string {
	return Publish(x.render("conflicto-recogido", d))
}

func (x *texts) ConflictMissing(d ConflictMissingData) string {
	files := make([]ConflictFile, len(d.Conflicts))
	for i, f := range d.Conflicts {
		files[i] = ConflictFile{Path: line(f.Path), Lines: f.Lines}
	}
	d.Conflicts = files
	return Publish(x.render("conflicto-falta", d))
}
