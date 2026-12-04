package telemetry

// NextTurn es el número de la siguiente vuelta: 1 + la mayor vuelta de lines, contando también
// las iniciada, para que una vuelta cortada no repita número.
func NextTurn(lines []Line) int {
	last := 0
	for _, l := range lines {
		last = max(last, l.Turn)
	}
	return last + 1
}

// ConsecutiveFailures devuelve las vueltas falladas desde la última vuelta bien (de cualquier
// tipo), en el orden del fichero, para compararlas con fallos_max. Una vuelta cortada por una
// caída (una iniciada sin final) cuenta en el sitio de su iniciada, que se devuelve como fallo con
// ReasonCut. Las cuota y cortada ni cuentan ni cortan la cuenta. Se llama con la iniciada de la
// vuelta en curso ya escrita: la última iniciada sin final es esa y no cuenta.
func ConsecutiveFailures(lines []Line) []Line {
	var failures []Line
	for _, l := range turnLines(lines) {
		switch l.Result {
		case ResultOK:
			failures = nil
		case ResultFailed:
			failures = append(failures, l)
		}
	}
	return failures
}

// TurnsSinceAnswer cuenta las vueltas normal y bien desde la última vuelta respuesta y bien (o
// desde el principio), para compararlas con tope_vueltas. Los fallos, las cuota, las cortada y
// las vueltas cortadas no cuentan.
func TurnsSinceAnswer(lines []Line) int {
	n := 0
	for _, l := range turnLines(lines) {
		if l.Result != ResultOK {
			continue
		}
		switch l.TurnKind {
		case KindAnswer:
			n = 0
		case KindNormal:
			n++
		}
	}
	return n
}

// turnLines devuelve, en el orden del fichero, las líneas de vuelta que cuentan: las finales y, en
// lugar de cada iniciada sin final salvo la última (la vuelta en curso), un fallo con ReasonCut.
func turnLines(lines []Line) []Line {
	ended := map[int]bool{}
	current := -1
	for i, l := range lines {
		if l.Session != SessionTurn {
			continue
		}
		if l.Result == ResultStarted {
			current = i
		} else {
			ended[l.Turn] = true
		}
	}
	var out []Line
	for i, l := range lines {
		if l.Session != SessionTurn {
			continue
		}
		switch {
		case l.Result != ResultStarted:
			out = append(out, l)
		case !ended[l.Turn] && i != current:
			l.Result = ResultFailed
			l.Reason = ReasonCut
			out = append(out, l)
		}
	}
	return out
}
