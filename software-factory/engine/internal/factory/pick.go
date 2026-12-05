package factory

import (
	"fmt"
	"slices"
	"strconv"
	"strings"

	"github.com/logongas/agent-kit/software-factory/engine/internal/github"
)

// Filter es el filtro de -i (especificación §2.1): solo el issue Issue o, si es 0, solo los issues
// cuyo autor es Author, sin distinguir mayúsculas. El vacío no filtra nada.
type Filter struct {
	Issue  int
	Author string
}

// ParseFilter lee el valor de -i: un número positivo es un issue; si no, la cuenta del autor. Con
// 0 como issue, Filter no filtraría nada.
func ParseFilter(s string) Filter {
	if n, err := strconv.Atoi(s); err == nil && n > 0 {
		return Filter{Issue: n}
	}
	return Filter{Author: s}
}

func (f Filter) match(issue github.Issue) bool {
	switch {
	case f.Issue != 0:
		return issue.Number == f.Issue
	case f.Author != "":
		return strings.EqualFold(issue.Author, f.Author)
	}
	return true
}

// choice es el issue que coge la vuelta, con su tarjeta. Sin candidatos, el vacío (issue.Number 0).
type choice struct {
	issue  github.Issue
	card   github.Card
	answer bool // está en Respondido: vuelta de respuesta (especificación §6.3)
}

// skip es un issue que se saltaría aunque pasa el filtro y está fuera de Backlog, Humano y Hecho, con
// el motivo para el log.
type skip struct {
	issue  int
	reason string
}

// pick elige el issue de la vuelta entre los abiertos, con las tarjetas de la misma lectura del
// tablero (especificación §6.2, paso 5). Son candidatos, del más antiguo al más nuevo, los que pasan
// f, están en Respondido, Pendiente o una fase (isPhase), no tienen bloqueos abiertos y su autor
// tiene permiso de escritura (canWrite). Gana el primero en Respondido; si no hay, el primero de los
// demás. Sin tarjeta es Backlog. Una tarjeta sin columna o en una columna que no es una fase ni de
// la fábrica (una fase que ya no está en el Brain) se salta, como un bloqueo o la falta de permiso,
// y va a los skip: no se coge hasta que la persona la mueva (especificación §6.1, paso 7).
func pick(cards []github.Card, issues []github.Issue, f Filter, canWrite func(string) bool, isPhase func(string) bool) (choice, []skip) {
	byIssue := make(map[int]github.Card, len(cards))
	for _, c := range cards {
		byIssue[c.Issue] = c
	}
	issues = slices.SortedStableFunc(slices.Values(issues), func(a, b github.Issue) int {
		return a.Created.Compare(b.Created)
	})
	var answer, loop choice
	var skips []skip
	for _, issue := range issues {
		card, ok := byIssue[issue.Number]
		if !ok || !f.match(issue) {
			continue
		}
		reason := ""
		switch {
		case card.Column == colBacklog || card.Column == colHuman || card.Column == colDone:
			continue
		case card.Column == "":
			reason = "tarjeta sin columna"
		case card.Column != colAnswered && card.Column != colPending && !isPhase(card.Column):
			reason = fmt.Sprintf("columna %q, que no es una fase ni un estado", card.Column)
		case issue.BlockedBy > 0:
			reason = fmt.Sprintf("bloqueado por %d issues abiertos", issue.BlockedBy)
		case !canWrite(issue.Author):
			reason = fmt.Sprintf("su autor, %s, no tiene permiso de escritura", issue.Author)
		}
		if reason != "" {
			skips = append(skips, skip{issue: issue.Number, reason: reason})
			continue
		}
		c := choice{issue: issue, card: card, answer: card.Column == colAnswered}
		switch {
		case c.answer && answer.issue.Number == 0:
			answer = c
		case !c.answer && loop.issue.Number == 0:
			loop = c
		}
	}
	if answer.issue.Number != 0 {
		return answer, skips
	}
	return loop, skips
}
