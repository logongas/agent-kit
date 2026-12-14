package comment

import (
	"strings"

	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/agent"
)

// PhaseChangeData es el comentario de cambio de fase. Phase y Before no se sanean: son una fase
// del Brain ya validada contra brain.json y una columna del tablero del Engine.
type PhaseChangeData struct {
	Phase  string
	Before string // la columna de antes
	Reason string // el motivo de decidir-fase
}

// MergeReportData es el informe de Fusionando.
type MergeReportData struct {
	Report agent.Report // el informe de fusionar
	// Resolved es lo que dice git, no la salida de fusionar.
	Resolved bool
	Files    []string // los ficheros que chocaban
	Reason   string   // el motivo de fusionar
	Commits  []Commit
}

// VerificationData es el comentario de la red de seguridad.
type VerificationData struct {
	// Branch es la rama del issue o, con Squash, la rama de desarrollo con el squash sin subir.
	Branch string
	Squash bool
	SHA    string // el commit de la rama del issue que se ha probado
	OK     bool
	Output string // la salida de proyecto.sh
}

// reportView es lo que enseña la plantilla del informe de vuelta.
type reportView struct {
	Phase, Unit, Done, Remaining string
	Compiles, Tests              checkView
	Arose                        string
	Commits                      []Commit
}

type checkView struct {
	State, Command, Result string
	Ran                    bool
}

func (x *texts) PhaseChange(d PhaseChangeData) string {
	d.Reason = line(d.Reason)
	return Publish(x.render("fase", d))
}

func (x *texts) TurnReport(phase string, r agent.Report, cs []Commit) string {
	return Publish(x.render("informe", newReportView(phase, r, arose(r.Arose), cs)))
}

func (x *texts) MergeReport(d MergeReportData) string {
	files := strings.Join(eachLine(d.Files), ", ")
	surged := "conflicto resuelto: " + files
	if !d.Resolved {
		surged = withDetail("conflicto sin resolver: "+files, d.Reason)
	}
	return Publish(x.render("informe", newReportView("Fusionando", d.Report, surged, d.Commits)))
}

func (x *texts) Verification(d VerificationData) string {
	d.Branch = line(d.Branch)
	d.Output = lastLines(d.Output, 40)
	return Publish(x.render("verificacion", d))
}

func newReportView(phase string, r agent.Report, surged string, cs []Commit) reportView {
	tests := checkView{
		Command: line(r.Tests.Command), Result: line(r.Tests.Result), Ran: r.Tests.State != "no_ejecutados",
	}
	return reportView{
		Phase:     phase,
		Unit:      line(r.Unit),
		Done:      paragraph(r.Done, textMax, afterPrefix),
		Remaining: paragraph(r.Remaining, textMax, afterPrefix),
		Compiles:  compiles(r.Compiles),
		Tests:     tests,
		Arose:     surged,
		Commits:   commits(cs),
	}
}

// compiles es «Compila»: sí, no o no se ha probado, y la orden con lo que salió si se probó.
func compiles(c agent.Check) checkView {
	v := checkView{State: line(c.State), Command: line(c.Command), Result: line(c.Result), Ran: true}
	switch c.State {
	case "si":
		v.State = "sí"
	case "no_probado":
		v.State, v.Ran = "no se ha probado", false
	}
	return v
}

// arose es el texto de «Ha surgido».
func arose(a agent.Arose) string {
	switch a.Kind {
	case "dudas":
		return withDetail("dudas", a.Detail)
	case "cambio_plan":
		return withDetail("cambio de plan", a.Detail)
	case "nada_que_hacer":
		return "nada que hacer"
	case "fallo_entorno":
		if a.Detail == "" {
			return "fallo de entorno"
		}
		return "fallo de entorno: " + line(a.Detail)
	}
	return line(a.Kind)
}

// withDetail es text con el detalle ajeno entre paréntesis, si lo hay.
func withDetail(text, detail string) string {
	if detail == "" {
		return text
	}
	return text + " (" + line(detail) + ")"
}
