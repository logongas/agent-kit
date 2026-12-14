package comment

import (
	"slices"
	"strings"
	"time"
	"unicode"

	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/agent"
)

// DoubtsData es la ronda dudas.
type DoubtsData struct {
	Marker Marker
	Person string
	Doubts []agent.Doubt // las de decidir-fase
}

// TopeData es la ronda del tope de vueltas, de tipo dudas.
type TopeData struct {
	Marker Marker
	Person string
	// Branch es la rama del issue; vacía, los comentarios la nombran issue_<N>_*.
	Branch string
	Turns  int // tope_vueltas
	// Phase y Reason son la fase y el motivo del último «### Fase» de la fábrica. Se sanean los
	// dos: se leen de un comentario de GitHub.
	Phase, Reason string
}

// CloseData es la ronda cerrar.
type CloseData struct {
	Marker    Marker
	Person    string
	Repo      string // dueño/repo
	DevBranch string
	Branch    string   // la rama del issue
	Title     string   // el del issue, que lleva el mensaje de la fusión
	Commits   []Commit // origin/<desarrollo>..<rama del issue>
	DiffStat  string   // git diff --stat origin/<desarrollo>...<rama del issue>
}

// ConflictData es la ronda conflictos. La marca lleva los dos SHA.
type ConflictData struct {
	Marker    Marker
	Person    string
	DevBranch string
	Branch    string // la rama del issue
	Folder    string // carpeta_issue, donde está notas.md
	// AtClose: el conflicto ha salido al cerrar, donde no hay agente fusionar.
	AtClose bool
	// Files son los ficheros en conflicto, al cerrar o con un merge descartado por sus bloques de
	// conflicto. Sin ellos, el comentario remite a notas.md.
	Files []string
}

// FailuresData es la ronda fallos.
type FailuresData struct {
	Marker Marker
	Person string
	Branch string // la rama del issue; vacía si no tiene ninguna o tiene varias
	Max    int    // fallos_max
	Rows   []FailureRow
	// AnswerURL es la ronda cuyas respuestas no se han podido aplicar, si fallaba al aplicarlas.
	AnswerURL string
	Last      LastOutput
	// Mismatch es la fusión ya subida que no cuadra: sustituye al primer párrafo y a la tabla.
	Mismatch *Mismatch
}

// FailureRow es una vuelta fallida de la tabla de la ronda fallos.
type FailureRow struct {
	Turn    int
	Date    time.Time
	Session string
	Reason  string // el motivo de la línea de vuelta; puede llevar un mensaje de GitHub
}

// LastOutput es lo último de la salida de la última sesión (su .txt o, si no hay, su .err). Sin
// Text no sale.
type LastOutput struct {
	Turn    int
	Session string
	Text    string
}

// Mismatch es la fusión ya subida a la rama de desarrollo que no cuadra al comprobarla.
type Mismatch struct {
	DevBranch string
	SHA       string // el del squash subido
	Title     string // el del issue
	// Files son los ficheros en que se diferencian el squash y la rama del issue. Sin ellos, lo que no cuadra
	// es que el squash ya no está en la historia de origin/<rama>.
	Files []string
}

// doubtView es una duda como la enseña la plantilla: las opciones ya ordenadas, con la recomendada
// primero.
type doubtView struct {
	ID, Question, Context        string
	Options                      []string
	Recommended, Discarded, Open string
}

func (x *texts) DoubtsRound(d DoubtsData) string {
	// El límite de los campos de varias líneas se reparte entre las dudas, para que muchas dudas
	// largas no empujen fuera de MaxLen las casillas de las últimas.
	limit := textMax / max(1, len(d.Doubts))
	doubts := make([]doubtView, len(d.Doubts))
	for i, q := range d.Doubts {
		doubts[i] = doubtView{
			ID:          line(q.ID),
			Question:    line(q.Question),
			Context:     paragraph(q.Context, limit, ownLine),
			Options:     options(q.Options),
			Recommended: paragraph(q.Recommended, limit, afterPrefix),
			Discarded:   paragraph(q.Discarded, limit, afterPrefix),
			Open:        paragraph(q.Open, limit, afterPrefix),
		}
	}
	return Round(d.Marker, "Dudas: falta tu respuesta", d.Person, x.render("dudas", doubts))
}

// options son las casillas de una duda, con las recomendadas primero y «(recomendada)».
func options(opts []agent.Option) []string {
	opts = slices.Clone(opts)
	slices.SortStableFunc(opts, func(a, b agent.Option) int {
		switch {
		case a.Recommended == b.Recommended:
			return 0
		case a.Recommended:
			return -1
		}
		return 1
	})
	out := make([]string, len(opts))
	for i, o := range opts {
		out[i] = line(o.Text)
		if o.Recommended {
			out[i] += " (recomendada)"
		}
	}
	return out
}

func (x *texts) TopeRound(d TopeData) string {
	// La plantilla cierra la frase del motivo con su punto: el que traiga el motivo sobraría.
	d.Phase, d.Reason = line(d.Phase), strings.TrimSuffix(strings.TrimRightFunc(line(d.Reason), unicode.IsSpace), ".")
	return Round(d.Marker, "Tope de vueltas", d.Person, x.render("tope", d))
}

func (x *texts) CloseRound(d CloseData) string {
	d.Title = line(d.Title)
	d.Commits = commits(d.Commits)
	d.DiffStat = diffStat(d.DiffStat)
	return Round(d.Marker, "Terminado: falta tu revisión", d.Person, x.render("cerrar", d))
}

func (x *texts) ConflictRound(d ConflictData) string {
	d.Folder = line(d.Folder)
	d.Files = eachLine(d.Files)
	return Round(d.Marker, "Conflicto: falta tu ayuda", d.Person, x.render("conflictos", d))
}

func (x *texts) FailuresRound(d FailuresData) string {
	rows := make([]FailureRow, len(d.Rows))
	for i, r := range d.Rows {
		r.Reason = cell(r.Reason)
		rows[i] = r
	}
	d.Rows = rows
	d.Last.Text = lastLines(d.Last.Text, 20)
	if d.Mismatch != nil {
		m := *d.Mismatch
		m.Title, m.Files = line(m.Title), eachLine(m.Files)
		d.Mismatch = &m
	}
	return Round(d.Marker, "Fallos: falta tu ayuda", d.Person, x.render("fallos", d))
}
