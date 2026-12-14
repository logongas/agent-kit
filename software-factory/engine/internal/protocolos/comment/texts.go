package comment

import (
	"embed"
	"fmt"
	"strconv"
	"strings"
	"text/template"
)

//go:embed templates/*.md.tmpl
var templateFiles embed.FS

// Commit es lo que un comentario enseña de un commit. comment no puede importar git: factory
// convierte los git.Commit.
type Commit struct{ SHA, Subject string }

// Límites de Sanitize para los campos que no escribe el Engine y no van dentro de una valla: así
// un campo enorme no empuja fuera de MaxLen las líneas del Engine que van detrás (las casillas). Lo
// que va dentro de una valla se recorta a MaxLen: fit acorta antes los bloques de código.
const (
	lineMax = 1000
	textMax = 10000
)

// Dónde va un texto de varias líneas (paragraph): en su propia línea o detrás de un prefijo del
// Engine, en la misma línea.
const (
	ownLine     = false
	afterPrefix = true
)

type texts struct{ t *template.Template }

var _ Texts = (*texts)(nil)

// New compila las plantillas de templates/. Un error aquí es de una plantilla y es fatal al
// arrancar.
func New() (Texts, error) {
	funcs := template.FuncMap{"short": short, "fence": fenceFor, "branch": branchName}
	t, err := template.New("").Funcs(funcs).ParseFS(templateFiles, "templates/*.md.tmpl")
	if err != nil {
		return nil, fmt.Errorf("plantillas de los comentarios: %w", err)
	}
	return &texts{t: t}, nil
}

// render ejecuta la plantilla name con data, sin el salto de línea del final del fichero.
func (x *texts) render(name string, data any) string {
	var b strings.Builder
	if err := x.t.ExecuteTemplate(&b, name+".md.tmpl", data); err != nil {
		// Solo falla una plantilla mal escrita, y los goldens las ejecutan todas: antes que tumbar
		// el Engine o perder el comentario, se publica lo que haya salido y el porqué.
		b.WriteString("\n\n(No se ha podido componer el resto de este comentario: " + err.Error() + ")")
	}
	return strings.TrimRight(b.String(), "\n")
}

// short es el SHA corto, el que enseña GitHub.
func short(sha string) string {
	if len(sha) > 7 {
		return sha[:7]
	}
	return sha
}

// branchName es el nombre con el que un comentario nombra la rama del issue: branch, saneada, o, sin
// ella (factory no sabe cuál es: el issue no tiene ninguna o tiene varias), issue_<N>_*.
func branchName(branch string, issue int) string {
	if branch == "" {
		return "issue_" + strconv.Itoa(issue) + "_*"
	}
	return line(branch)
}

// line sanea un texto ajeno que va en un sitio de una sola línea (título, casilla, elemento de
// lista, campo del informe) y lo deja en una línea: un salto de línea podría añadir una casilla o
// abrir una valla.
func line(s string) string {
	return strings.ReplaceAll(Sanitize(s, lineMax), "\n", " ")
}

// cell es line para una celda de tabla: una | partiría la fila.
func cell(s string) string {
	return strings.ReplaceAll(line(s), "|", `\|`)
}

// paragraph sanea un texto ajeno de varias líneas que va fuera de una valla, lo recorta a limit
// caracteres y cierra la valla que deje abierta, sin pasar del límite con ella. inline es el de
// closeFences.
func paragraph(s string, limit int, inline bool) string {
	text := trimEnd(Sanitize(s, limit))
	closed := closeFences(text, inline)
	if extra := len(closed) - len(text); extra > 0 {
		text = trimEnd(Sanitize(s, limit-extra))
		closed = closeFences(text, inline)
	}
	return closed
}

// trimEnd quita los blancos del final de s sin entrar en su primera línea: en AnswerApplied es el
// título, y tiene que salir igual se recorte el texto donde se recorte.
func trimEnd(s string) string {
	t := strings.TrimRight(s, " \t\n")
	if first, _, _ := strings.Cut(s, "\n"); t != "" && len(t) < len(first) {
		return first
	}
	return t
}

// lastLines son las n últimas líneas de una salida, saneadas, para ir dentro de una valla.
func lastLines(s string, n int) string {
	lines := strings.Split(strings.TrimRight(s, "\r\n"), "\n")
	return Sanitize(strings.Join(lines[max(0, len(lines)-n):], "\n"), MaxLen)
}

// statLines son las líneas de ficheros del diff --stat de la ronda cerrar.
const statLines = 200

// diffStat es el diff --stat saneado, para ir dentro de una valla: si pasa de statLines líneas de
// ficheros, las primeras, «… N líneas más» y la del resumen, que es la última. Se sanea después
// de elegir las líneas, para que el recorte de Sanitize no parta la del resumen.
func diffStat(s string) string {
	lines := strings.Split(strings.TrimRight(s, "\r\n"), "\n")
	if len(lines) > statLines+1 {
		lines = append(lines[:statLines], moreLines(len(lines)-statLines-1), lines[len(lines)-1])
	}
	return Sanitize(strings.Join(lines, "\n"), MaxLen)
}

func eachLine(ss []string) []string {
	out := make([]string, len(ss))
	for i, s := range ss {
		out[i] = line(s)
	}
	return out
}

func commits(cs []Commit) []Commit {
	out := make([]Commit, len(cs))
	for i, c := range cs {
		out[i] = Commit{SHA: c.SHA, Subject: line(c.Subject)}
	}
	return out
}
