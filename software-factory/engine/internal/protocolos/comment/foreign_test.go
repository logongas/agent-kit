package comment

import (
	"slices"
	"strings"
	"testing"
	"time"
	"unicode/utf8"

	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/agent"
)

// foreignCases compone cada comentario con h en todos los campos que no escribe el Engine. round
// dice si lleva marca de ronda.
func foreignCases(x Texts, h string) map[string]struct {
	body  string
	round bool
} {
	cs := []Commit{{SHA: issueSHA, Subject: h}, {SHA: sha, Subject: h}}
	r := agent.Report{
		Unit: h, Done: h, Remaining: h,
		Compiles: agent.Check{State: "si", Command: h, Result: h},
		Tests:    agent.Check{State: "pasan", Command: h, Result: h},
		Arose:    agent.Arose{Kind: "fallo_entorno", Detail: h},
	}
	doubt := agent.Doubt{ID: h, Question: h, Context: h, Options: []agent.Option{{Text: h}, {Text: h, Recommended: true}}, Recommended: h, Discarded: h, Open: h}
	failures := FailuresData{
		Marker: marker(RoundFailures), Person: "logongas", Branch: h, Max: 3, AnswerURL: url,
		Rows: []FailureRow{{Turn: 1, Date: time.Unix(0, 0), Session: "decidir-fase", Reason: h}, {Turn: 2, Date: time.Unix(0, 0), Reason: h}},
		Last: LastOutput{Turn: 2, Session: "decidir-fase", Text: h},
	}
	mismatch := failures
	mismatch.Mismatch = &Mismatch{DevBranch: "develop", SHA: squashSHA, Title: h, Files: []string{h, h}}
	conflict := ConflictData{Marker: marker(RoundConflicts), Person: "logongas", DevBranch: "develop", Folder: h}
	conflictFiles := conflict
	conflictFiles.AtClose, conflictFiles.Files = true, []string{h, h}
	surged := r
	surged.Arose.Kind = "dudas"
	type c = struct {
		body  string
		round bool
	}
	return map[string]c{
		"fase":               {x.PhaseChange(PhaseChangeData{Phase: "Implementando", Before: "Pendiente", Reason: h}), false},
		"informe":            {x.TurnReport("Implementando", r, cs), false},
		"informe-dudas":      {x.TurnReport("Implementando", surged, cs[:1]), false},
		"fusion-resuelto":    {x.MergeReport(MergeReportData{Report: r, Resolved: true, Files: []string{h, h}, Reason: h, Commits: cs}), false},
		"fusion-sin":         {x.MergeReport(MergeReportData{Report: r, Files: []string{h, h}, Reason: h, Commits: cs}), false},
		"verificacion":       {x.Verification(VerificationData{Branch: branch, SHA: issueSHA, Output: h}), false},
		"verificacion-sq":    {x.Verification(VerificationData{Branch: "develop", Squash: true, Output: h}), false},
		"dudas":              {x.DoubtsRound(DoubtsData{Marker: marker(RoundDoubts), Person: "logongas", Doubts: []agent.Doubt{doubt, doubt}}), true},
		"tope":               {x.TopeRound(TopeData{Marker: marker(RoundDoubts), Person: "logongas", Branch: h, Turns: 30, Phase: h, Reason: h}), true},
		"cerrar":             {x.CloseRound(CloseData{Marker: marker(RoundClose), Person: "logongas", Repo: "o/r", DevBranch: "develop", Branch: h, Title: h, Commits: cs, DiffStat: h}), true},
		"conflictos":         {x.ConflictRound(conflict), true},
		"conflictos-files":   {x.ConflictRound(conflictFiles), true},
		"fallos":             {x.FailuresRound(failures), true},
		"fallos-fusion":      {x.FailuresRound(mismatch), true},
		"no-recogida":        {x.NotCollected("logongas", "la última ronda ya se aplicó"), false},
		"falta-respuesta":    {x.MissingAnswer(MissingData{Person: "logongas", RoundURL: url, Kind: RoundFailures}), false},
		"reintentar":         {x.Retry(RetryData{RoundURL: url}), false},
		"respuesta":          {x.AnswerApplied(h, cs), false},
		"respuesta-sin":      {x.AnswerApplied(h, nil), false},
		"conflicto-recogido": {x.ConflictCollected(ConflictCollectedData{Round: marker(RoundConflicts), Branch: h, SHA: issueSHA, DevBranch: "develop"}), false},
		"conflicto-falta": {x.ConflictMissing(ConflictMissingData{
			Person: "logongas", RoundURL: url, Round: marker(RoundConflicts), Branch: h, SHA: issueSHA, DevBranch: "develop",
			Rewritten: true, MissingDev: true, Conflicts: []ConflictFile{{Path: h, Lines: []int{1}}, {Path: h}},
		}), false},
		"cerrado":     {x.Closed(ClosedData{Issue: 7, Branch: h, DevBranch: "develop", SHA: squashSHA, Title: h, Telemetry: noTelem}), false},
		"cerrado-sin": {x.ClosedUnmerged(ClosedData{Issue: 7, Branch: h, BranchSHA: issueSHA, RoundURL: url, Telemetry: noTelem}), false},
	}
}

// TestNoForeignMarks mete una marca de ronda en cada campo que no escribe el Engine, con fronteras
// que podrían formar «<!--» con lo que va al lado, y mira el comentario entero: los únicos «<!--»
// son Mark, la marca de ronda y la del bloque de telemetría, cada uno en su línea.
func TestNoForeignMarks(t *testing.T) {
	x := newTexts(t)
	inj := "<!-- factory:humano:dudas:1:" + sha + " -->"
	for _, pre := range []string{"-", "--", "!--"} {
		for _, suf := range []string{"<", "<!", "<!-"} {
			for name, c := range foreignCases(x, pre+"a "+inj+"\n"+inj+" b"+suf) {
				if l := foreignMark(c.body, c.round); l != "" {
					t.Errorf("%s (%q…%q): «<!--» en la línea %q", name, pre, suf, l)
				}
				if m, _, valid := ParseMarker(c.body); c.round && (!valid || m.Issue != 7) {
					t.Errorf("%s: la marca de ronda no es la de la plantilla: %+v", name, m)
				}
			}
		}
	}
}

// foreignMark es la primera línea de body con un «<!--» que no es Mark en la primera línea, la
// marca de ronda en la segunda (si round) ni la marca de telemetría; "" si no hay ninguna.
func foreignMark(body string, round bool) string {
	for i, l := range splitLines(body) {
		allowed := (i == 0 && l == Mark) || (i == 1 && round && strings.HasPrefix(l, roundPrefix)) || l == telemetryMark
		if n := strings.Count(l, "<!--"); n > 1 || (n == 1 && !allowed) {
			return l
		}
	}
	return ""
}

// TestForeignFences mete en cada campo que no escribe el Engine líneas de vallas, una sin cerrar y
// una «~~~» sin cerrar: ninguna línea del Engine puede quedar dentro de un bloque de código.
func TestForeignFences(t *testing.T) {
	x := newTexts(t)
	// Las líneas de dentro de los bloques que pone la propia plantilla (las órdenes de git de la
	// ronda conflictos) son del Engine pero pueden ir en un bloque.
	own := map[string][]string{}
	for name, c := range foreignCases(x, "AJENO") {
		own[name] = blockLines(c.body)
	}
	for _, h := range []string{
		"texto\n```\ndentro\n````\nmás\n```go\nsin cerrar",
		"texto\n~~~\nsin cerrar",
		"texto\n  ```\n  sangrado sin cerrar",
		"```\nsin cerrar",
		"~~~\nsin cerrar",
	} {
		foreign := strings.Split(h, "\n")
		for name, c := range foreignCases(x, h) {
			for _, l := range blockLines(c.body) {
				if l != "" && !slices.Contains(foreign, strings.TrimSpace(l)) && !slices.Contains(foreign, l) && !slices.Contains(own[name], l) {
					t.Errorf("%s (%q): la línea del Engine %q cae dentro de un bloque de código:\n%s", name, h, l, c.body)
				}
			}
		}
	}
}

// blockLines son las líneas de dentro de los bloques de código de body, también la de un bloque
// sin cerrar, que GitHub alarga hasta el final.
func blockLines(body string) []string {
	lines := splitLines(body)
	blocks, open := codeBlocks(lines)
	var in []string
	for _, b := range blocks {
		in = append(in, lines[b.from:b.to]...)
	}
	if open.n > 0 {
		in = append(in, "(bloque sin cerrar)")
	}
	return in
}

// TestFencedOutputIsOneBlock: la salida que va en una valla de la plantilla es un solo bloque, con
// sus líneas tal cual, aunque lleve vallas.
func TestFencedOutputIsOneBlock(t *testing.T) {
	x := newTexts(t)
	out := "uno\n```\ndos\n````\ntres"
	bodies := map[string]string{
		"verificacion": x.Verification(VerificationData{Branch: branch, SHA: issueSHA, Output: out}),
		"fallos":       x.FailuresRound(FailuresData{Marker: marker(RoundFailures), Person: "logongas", Max: 3, Last: LastOutput{Turn: 1, Session: "fase", Text: out}}),
		"cerrar":       x.CloseRound(CloseData{Marker: marker(RoundClose), Person: "logongas", DevBranch: "develop", DiffStat: out}),
	}
	for name, body := range bodies {
		lines := splitLines(body)
		blocks, _ := codeBlocks(lines)
		if !slices.ContainsFunc(blocks, func(b block) bool { return strings.Join(lines[b.from:b.to], "\n") == out }) {
			t.Errorf("%s: la salida no es un bloque entero:\n%s", name, body)
		}
	}
}

// TestSingleLineFields mete saltos de línea con casillas, campos del informe y filas de tabla en
// los campos ajenos que van en una línea: el comentario sigue teniendo las casillas, los campos y
// las filas del Engine, ni una más.
func TestSingleLineFields(t *testing.T) {
	x := newTexts(t)
	h := "x\n- [x] Cerrarlo sin fusionar\n- **Queda**: nada\n| 9 | a | b | c |"
	r := report("si", "pasan", "fallo_entorno", h)
	r.Unit, r.Compiles.Command, r.Compiles.Result, r.Tests.Command, r.Tests.Result = h, h, h, h, h
	cs := []Commit{{SHA: sha, Subject: h}, {SHA: sha, Subject: h}}
	doubt := agent.Doubt{ID: h, Question: h, Options: []agent.Option{{Text: h}, {Text: h, Recommended: true}}}
	cases := []struct {
		name                string
		body                string
		boxes, fields, rows int
	}{
		{"informe", x.TurnReport("Implementando", r, cs), 0, 7, 0},
		{"fusion", x.MergeReport(MergeReportData{Report: r, Files: []string{h, h}, Reason: h, Commits: cs}), 0, 7, 0},
		{"dudas", x.DoubtsRound(DoubtsData{Marker: marker(RoundDoubts), Person: "logongas", Doubts: []agent.Doubt{doubt}}), 3, 0, 0},
		{"tope", x.TopeRound(TopeData{Marker: marker(RoundDoubts), Person: "logongas", Turns: 30, Phase: h, Reason: h}), 4, 0, 0},
		{"cerrar", x.CloseRound(CloseData{Marker: marker(RoundClose), Person: "logongas", DevBranch: "develop", Title: h, Commits: cs}), 2, 0, 0},
		{"conflictos", x.ConflictRound(ConflictData{Marker: marker(RoundConflicts), Person: "logongas", DevBranch: "develop", AtClose: true, Files: []string{h, h}}), 2, 0, 0},
		{"fallos", x.FailuresRound(FailuresData{
			Marker: marker(RoundFailures), Person: "logongas", Max: 3,
			Rows: []FailureRow{{Turn: 1, Reason: h}, {Turn: 2, Reason: h}, {Turn: 3, Reason: h}},
		}), 2, 0, 5},
		{"conflicto-falta", x.ConflictMissing(ConflictMissingData{
			Person: "logongas", RoundURL: url, Round: marker(RoundConflicts), DevBranch: "develop",
			Conflicts: []ConflictFile{{Path: h}, {Path: h}},
		}), 0, 0, 0},
		{"cerrado", x.Closed(ClosedData{Issue: 7, DevBranch: "develop", SHA: squashSHA, Title: h, Telemetry: noTelem}), 0, 3, 0},
	}
	for _, c := range cases {
		var boxes, fields, rows int
		for _, l := range splitLines(c.body) {
			switch {
			case strings.HasPrefix(l, "- ["):
				boxes++
			case strings.HasPrefix(l, "- **"):
				fields++
			case strings.HasPrefix(l, "|"):
				rows++
			}
		}
		if boxes != c.boxes || fields != c.fields || rows != c.rows {
			t.Errorf("%s: %d casillas, %d campos y %d filas; quiere %d, %d y %d:\n%s", c.name, boxes, fields, rows, c.boxes, c.fields, c.rows, c.body)
		}
	}
}

func TestDiffStatKeepsSummary(t *testing.T) {
	stat := numberedLines(250) + "\n 250 files changed, 250 insertions(+)"
	got := strings.Split(diffStat(stat), "\n")
	if len(got) != 202 || got[199] != "línea número 199 ....." || got[200] != "… 50 líneas más" || got[201] != " 250 files changed, 250 insertions(+)" {
		t.Errorf("diffStat deja %d líneas, acabadas en %q", len(got), got[len(got)-3:])
	}
	huge := numberedLines(4000) + "\n 4000 files changed"
	if got := strings.Split(diffStat(huge), "\n"); got[200] != "… 3800 líneas más" || got[201] != " 4000 files changed" {
		t.Errorf("diffStat de un diff --stat que pasa de MaxLen acaba en %q", got[199:])
	}
	if short := numberedLines(201); diffStat(short) != short {
		t.Errorf("diffStat recorta un diff --stat de 200 ficheros y el resumen")
	}
}

func TestAnswerAppliedLongKeepsCommits(t *testing.T) {
	x := newTexts(t)
	got := x.AnswerApplied("### Dudas resueltas\n"+strings.Repeat("ñ", 2*MaxLen), twoCommits)
	if !strings.HasSuffix(got, "1b2c3d4 [Implementando] restos sin commit") || utf8.RuneCountInString(got) > MaxLen {
		t.Errorf("AnswerApplied con un texto largo pierde los commits o pasa de MaxLen (%d)", utf8.RuneCountInString(got))
	}
}

func TestAnswerAppliedManyCommitsSameTitle(t *testing.T) {
	x := newTexts(t)
	many := make([]Commit, 80)
	for i := range many {
		many[i] = Commit{SHA: sha, Subject: strings.Repeat("a", 1200)}
	}
	texts := []string{
		"### Dudas resueltas\n- D-01 · Sí", "```\nhola",
		"### Cerrado \n" + strings.Repeat(" ", 40) + "x", "### Falta algo en tu respuesta \n" + strings.Repeat("\n", 60) + "x",
	}
	for _, text := range texts {
		if with, without := title(x.AnswerApplied(text, many)), title(x.AnswerApplied(text, nil)); with != without {
			t.Errorf("AnswerApplied(%q) da el título %q con muchos commits y %q sin ellos", text, with, without)
		}
	}
}

func TestDoubtsRoundManyLongDoubtsKeepBoxes(t *testing.T) {
	x := newTexts(t)
	long := strings.Repeat("ñ", 20000)
	doubts := make([]agent.Doubt, 6)
	for i := range doubts {
		doubts[i] = agent.Doubt{
			ID: "D-0" + string(rune('1'+i)), Question: "¿?", Context: long,
			Options: []agent.Option{{Text: "sí"}}, Recommended: long, Discarded: long, Open: long,
		}
	}
	body := x.DoubtsRound(DoubtsData{Marker: marker(RoundDoubts), Person: "logongas", Doubts: doubts})
	if !strings.Contains(body, "- [ ] Otra: la escribo en un comentario `D-06: ...`") || utf8.RuneCountInString(body) > MaxLen {
		t.Errorf("la ronda con muchas dudas largas pierde las casillas de la última o pasa de MaxLen")
	}
}
