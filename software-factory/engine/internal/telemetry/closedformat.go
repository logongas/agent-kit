package telemetry

import (
	"fmt"
	"math"
	"strconv"
	"strings"
)

// Los formatos de las tablas de «Cerrado», los de telemetria.sh: miles con espacio, 0,18 $,
// 1 min 05 s y — para lo que no se sabe.

const unknown = "—"

// thousands separa los miles con un espacio.
func thousands(n int64) string {
	s := strconv.FormatInt(n, 10)
	var b strings.Builder
	for i, r := range s {
		if i > 0 && (len(s)-i)%3 == 0 {
			b.WriteByte(' ')
		}
		b.WriteRune(r)
	}
	return b.String()
}

func formatNumber[T int | int64](n *T) string {
	if n == nil {
		return unknown
	}
	return thousands(int64(*n))
}

func formatCost[T float64 | jqFloat](usd *T) string {
	if usd == nil {
		return unknown
	}
	cents := int64(math.Round(float64(*usd) * 100))
	return fmt.Sprintf("%s,%02d $", thousands(cents/100), cents%100)
}

func formatDuration(ms *int64) string {
	if ms == nil {
		return unknown
	}
	s := int64(math.Round(float64(*ms) / 1000))
	return fmt.Sprintf("%d min %02d s", s/60, s%60)
}

func bold(s string) string {
	if s == unknown {
		return s
	}
	return "**" + s + "**"
}

// jqFloat es un número del JSON plegado, que se escribe como jq escribe un número calculado.
type jqFloat float64

// MarshalJSON escribe f con las cifras justas para volver a leerlo, como jq 1.7: en notación
// científica (1.2e-05) si la primera cifra significativa está en la cuarta decimal o más allá, o si
// el número tiene más de 15 ceros detrás de sus cifras. encoding/json escribiría 0.000012.
func (f jqFloat) MarshalJSON() ([]byte, error) {
	e := strconv.FormatFloat(float64(f), 'e', -1, 64)
	mantissa, exp, _ := strings.Cut(e, "e")
	x, err := strconv.Atoi(exp)
	if err != nil {
		return nil, fmt.Errorf("número no representable en JSON: %s", e)
	}
	digits := len(strings.TrimPrefix(strings.Replace(mantissa, ".", "", 1), "-"))
	if point := x + 1; point <= -4 || point > digits+15 {
		return []byte(e), nil
	}
	return []byte(strconv.FormatFloat(float64(f), 'f', -1, 64)), nil
}
