package telemetry

import (
	"testing"
	"time"

	"github.com/google/go-cmp/cmp"
)

// turn es la línea de vuelta n de tipo kind con resultado result.
func turn(n int, kind, result string) Line {
	return Line{Issue: 1, Turn: n, Session: SessionTurn, TurnKind: kind, Result: result}
}

// failed es la línea final de la vuelta normal n con fallo.
func failed(n int) Line {
	l := turn(n, KindNormal, ResultFailed)
	l.Reason = "push rechazado"
	return l
}

// cut es lo que da ConsecutiveFailures por la iniciada sin final de la vuelta normal n.
func cut(n int) Line {
	l := turn(n, KindNormal, ResultFailed)
	l.Reason = ReasonCut
	return l
}

// session es una línea de sesión de agente de la vuelta n.
func session(n int, result string) Line {
	return Line{Issue: 1, Turn: n, Session: "decidir-fase", Where: "sandbox", Result: result}
}

// safetyNet es la línea de una red de seguridad de la vuelta n, que lleva resultado bien o mal
// como una vuelta.
func safetyNet(n int, result string) Line {
	return Line{Issue: 1, Turn: n, Session: "red de seguridad", Where: "verificar", Result: result, InsideSession: new(false)}
}

// ended es la vuelta normal n entera: su iniciada, una sesión y su línea final final.
func ended(n int, final Line) []Line {
	return []Line{turn(n, final.TurnKind, ResultStarted), session(n, "success"), final}
}

func TestNextTurn(t *testing.T) {
	cases := []struct {
		name  string
		lines []Line
		want  int
	}{
		{"vacío", nil, 1},
		{"vueltas 3 y 7", []Line{session(3, "success"), turn(7, KindNormal, ResultOK), session(7, "success")}, 8},
		{"última iniciada sin final", []Line{turn(7, KindNormal, ResultOK), turn(8, KindNormal, ResultStarted)}, 9},
	}
	for _, c := range cases {
		if got := NextTurn(c.lines); got != c.want {
			t.Errorf("%s: NextTurn = %d, quiere %d", c.name, got, c.want)
		}
	}
}

func TestStarted(t *testing.T) {
	now := time.Date(2026, 12, 4, 10, 30, 15, 987654321, time.FixedZone("CET", 3600))
	got := Started(12, 4, KindAnswer, now)
	want := Line{
		Date:     now,
		StartMs:  now.UnixMilli(),
		Issue:    12,
		Turn:     4,
		Session:  SessionTurn,
		TurnKind: KindAnswer,
		Result:   ResultStarted,
	}
	if diff := cmp.Diff(want, got); diff != "" {
		t.Errorf("Started (-quiere +da):\n%s", diff)
	}
}

func TestEnded(t *testing.T) {
	now := time.Date(2026, 12, 4, 10, 30, 15, 987654321, time.FixedZone("CET", 3600))
	got := Ended(12, 4, KindNormal, ResultFailed, "sin esquema", now)
	want := Line{
		Date:     now,
		StartMs:  now.UnixMilli(),
		Issue:    12,
		Turn:     4,
		Session:  SessionTurn,
		TurnKind: KindNormal,
		Result:   ResultFailed,
		Reason:   "sin esquema",
	}
	if diff := cmp.Diff(want, got); diff != "" {
		t.Errorf("Ended (-quiere +da):\n%s", diff)
	}
}

func TestConsecutiveFailures(t *testing.T) {
	for _, c := range failureCases() {
		if diff := cmp.Diff(c.want, ConsecutiveFailures(c.lines)); diff != "" {
			t.Errorf("%s: ConsecutiveFailures (-quiere +da):\n%s", c.name, diff)
		}
	}
}

type failureCase struct {
	name  string
	lines []Line
	want  []Line
}

func failureCases() []failureCase {
	return []failureCase{
		{"vacío", nil, nil},
		{
			"sin fallos",
			join(ended(1, turn(1, KindNormal, ResultOK)), ended(2, turn(2, KindNormal, ResultOK))),
			nil,
		},
		{
			"dos fallos tras una bien",
			join(ended(1, failed(1)), ended(2, turn(2, KindNormal, ResultOK)), ended(3, failed(3)), ended(4, failed(4))),
			[]Line{failed(3), failed(4)},
		},
		{
			"una respuesta bien en medio (Reintentar): solo los de después",
			join(ended(1, failed(1)), ended(2, failed(2)), ended(3, turn(3, KindAnswer, ResultOK)), ended(4, failed(4))),
			[]Line{failed(4)},
		},
		{
			"cuota y cortada ni cuentan ni cortan",
			join(ended(1, failed(1)), ended(2, turn(2, KindNormal, ResultQuota)), ended(3, turn(3, KindNormal, ResultCut)), ended(4, failed(4))),
			[]Line{failed(1), failed(4)},
		},
		{
			"iniciada sin final en medio: fallo en su sitio",
			join(ended(1, failed(1)), []Line{turn(2, KindNormal, ResultStarted), session(2, "success")}, ended(3, failed(3))),
			[]Line{failed(1), cut(2), failed(3)},
		},
		{
			"la última iniciada sin final es la vuelta en curso",
			join(ended(1, failed(1)), []Line{turn(2, KindNormal, ResultStarted), session(2, "timeout")}),
			[]Line{failed(1)},
		},
		{
			"las sesiones y la red de seguridad no cuentan ni cortan",
			join(ended(1, failed(1)), []Line{session(2, "timeout"), safetyNet(2, ResultOK), safetyNet(2, "mal")}, ended(3, failed(3))),
			[]Line{failed(1), failed(3)},
		},
	}
}

func TestTurnsSinceAnswer(t *testing.T) {
	normalOK := func(n int) []Line { return ended(n, turn(n, KindNormal, ResultOK)) }
	cases := []struct {
		name  string
		lines []Line
		want  int
	}{
		{"vacío", nil, 0},
		{"sin respuestas, desde el principio", join(normalOK(1), normalOK(2), normalOK(3)), 3},
		{"a cero tras una respuesta bien", join(normalOK(1), normalOK(2), ended(3, turn(3, KindAnswer, ResultOK)), normalOK(4)), 1},
		{"una respuesta con fallo no la pone a cero", join(normalOK(1), ended(2, turn(2, KindAnswer, ResultFailed)), normalOK(3)), 2},
		{
			"iniciada, fallo, cuota y cortada no cuentan",
			join(
				normalOK(1),
				ended(2, failed(2)),
				ended(3, turn(3, KindNormal, ResultQuota)),
				ended(4, turn(4, KindNormal, ResultCut)),
				[]Line{turn(5, KindNormal, ResultStarted)},
				normalOK(6),
				[]Line{turn(7, KindNormal, ResultStarted)},
			),
			2,
		},
	}
	for _, c := range cases {
		if got := TurnsSinceAnswer(c.lines); got != c.want {
			t.Errorf("%s: TurnsSinceAnswer = %d, quiere %d", c.name, got, c.want)
		}
	}
}

// TestFileOrder comprueba que las cuentas siguen el orden del fichero y no inicio_ms: con el reloj
// cambiado hacia atrás, ordenar por inicio_ms daría otro resultado.
func TestFileOrder(t *testing.T) {
	at := func(l Line, ms int64) Line {
		l.StartMs = ms
		return l
	}
	failures := []Line{at(failed(1), 300), at(turn(2, KindNormal, ResultOK), 200), at(failed(3), 100)}
	if diff := cmp.Diff([]Line{at(failed(3), 100)}, ConsecutiveFailures(failures)); diff != "" {
		t.Errorf("ConsecutiveFailures no sigue el orden del fichero (-quiere +da):\n%s", diff)
	}
	turns := []Line{at(turn(1, KindAnswer, ResultOK), 300), at(turn(2, KindNormal, ResultOK), 200), at(turn(3, KindNormal, ResultOK), 100)}
	if got := TurnsSinceAnswer(turns); got != 2 {
		t.Errorf("TurnsSinceAnswer = %d, quiere 2 (orden del fichero)", got)
	}
}

func join(parts ...[]Line) []Line {
	var out []Line
	for _, p := range parts {
		out = append(out, p...)
	}
	return out
}
