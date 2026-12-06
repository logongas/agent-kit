package telemetry

import (
	"cmp"
	"maps"
	"math"
	"slices"
)

// summary son las cuentas del bloque de «Cerrado», que se hacen siempre con todas las sesiones.
// Los campos van en el orden del JSON de telemetria.sh.
type summary struct {
	Version int         `json:"version"`
	Total   total       `json:"total"`
	ByPhase []phaseSums `json:"por_fase"`
	ByModel []modelSums `json:"por_modelo"`
}

type total struct {
	sums
	Sessions  int  `json:"sesiones"`
	TurnCount int  `json:"vueltas"`
	Turns     *int `json:"turnos"`
}

type phaseSums struct {
	Phase     string `json:"fase"`
	TurnCount int    `json:"vueltas"`
	Sessions  int    `json:"sesiones"`
	sums
}

// modelSums son las sumas de un modelo; Model es nil en la fila «Sin modelo».
type modelSums struct {
	Model *string `json:"modelo"`
	sums
}

// sums son las sumas de un grupo de sesiones. Lo que no tiene ninguna sesión del grupo va a nil.
type sums struct {
	DurationMs *int64   `json:"duracion_ms"`
	Input      *int64   `json:"entrada"`
	Output     *int64   `json:"salida"`
	CacheRead  *int64   `json:"cache_leida"`
	CacheWrite *int64   `json:"cache_escrita"`
	CostUSD    *jqFloat `json:"coste_usd"`
}

func (s *sums) add(durationMs *int64, c *tokenCounts, cost *float64) {
	s.DurationMs = addOpt(s.DurationMs, durationMs)
	s.Input = addOpt(s.Input, c.field(tokenInput))
	s.Output = addOpt(s.Output, c.field(tokenOutput))
	s.CacheRead = addOpt(s.CacheRead, c.field(tokenCacheRead))
	s.CacheWrite = addOpt(s.CacheWrite, c.field(tokenCacheWrite))
	s.CostUSD = addOpt(s.CostUSD, (*jqFloat)(cost))
}

// round deja el coste con 6 decimales, como se publica.
func (s *sums) round() {
	if s.CostUSD != nil {
		r := round6(float64(*s.CostUSD))
		s.CostUSD = &r
	}
}

// addOpt suma como add de jq: nil no cuenta, y nil más nil es nil.
func addOpt[T int | int64 | jqFloat](sum, v *T) *T {
	if v == nil {
		return sum
	}
	r := *v
	if sum != nil {
		r += *sum
	}
	return &r
}

func round6(f float64) jqFloat {
	return jqFloat(math.Round(f*1e6) / 1e6)
}

func summarize(sessions []Line) summary {
	t := total{sums: sumSessions(sessions), Sessions: len(sessions), TurnCount: countTurns(sessions)}
	for _, l := range sessions {
		t.Turns = addOpt(t.Turns, l.Turns)
	}
	var phases []phaseSums
	for _, g := range byPhase(sessions) {
		phases = append(phases, phaseSums{
			Phase: g[0].Phase, TurnCount: countTurns(g), Sessions: len(g), sums: sumSessions(g),
		})
	}
	return summary{Version: 1, Total: t, ByPhase: phases, ByModel: byModel(sessions)}
}

// byPhase agrupa las sesiones por fase, con las fases en el orden en que aparecen.
func byPhase(sessions []Line) [][]Line {
	var groups [][]Line
	index := map[string]int{}
	for _, l := range sessions {
		i, ok := index[l.Phase]
		if !ok {
			i = len(groups)
			index[l.Phase] = i
			groups = append(groups, nil)
		}
		groups[i] = append(groups[i], l)
	}
	return groups
}

func countTurns(sessions []Line) int {
	turns := map[int]bool{}
	for _, l := range sessions {
		turns[l.Turn] = true
	}
	return len(turns)
}

func sumSessions(sessions []Line) sums {
	var s sums
	for _, l := range sessions {
		s.add(sessionDuration(l), sessionTokens(l), l.CostUSD)
	}
	s.round()
	return s
}

// sessionDuration es la duración que suma la sesión: ninguna si es una red de seguridad lanzada
// dentro de otra sesión, que ya la cuenta.
func sessionDuration(l Line) *int64 {
	if inside(l) {
		return nil
	}
	return &l.DurationMs
}

// byModel es una fila por modelo, de más a menos coste (a igual coste, por nombre), y al final
// «Sin modelo» con las sesiones que no traen modelos, si alguna tiene algún dato. Los tokens y el
// coste son los de cada modelo en todas las sesiones; la duración de una sesión va entera a su
// modelo principal. Así cada columna suma lo mismo que el total.
func byModel(sessions []Line) []modelSums {
	named := map[string]*sums{}
	var none sums
	for _, l := range sessions {
		main, ok := mainModel(l)
		if !ok {
			none.add(sessionDuration(l), sessionTokens(l), l.CostUSD)
			continue
		}
		for name, m := range l.Models {
			if named[name] == nil {
				named[name] = &sums{}
			}
			var d *int64
			if name == main {
				d = sessionDuration(l)
			}
			c := tokenCounts{m.Input, m.Output, m.CacheRead, m.CacheWrite}
			named[name].add(d, &c, &m.CostUSD)
		}
	}
	out := make([]modelSums, 0, len(named)+1)
	for _, name := range slices.Sorted(maps.Keys(named)) {
		s := named[name]
		s.round()
		out = append(out, modelSums{Model: &name, sums: *s})
	}
	slices.SortStableFunc(out, func(a, b modelSums) int { return cmp.Compare(costOrZero(b.CostUSD), costOrZero(a.CostUSD)) })
	none.round()
	if none != (sums{}) {
		out = append(out, modelSums{sums: none})
	}
	return out
}

func costOrZero(c *jqFloat) jqFloat {
	if c == nil {
		return 0
	}
	return *c
}

// mainModel es el modelo de más coste de la sesión (con el prefijo claude-); a igual coste, el
// último por nombre, que es el que elige jq con las claves en el orden en que las escribe Append.
// ok es false si la sesión no trae modelos.
func mainModel(l Line) (name string, ok bool) {
	var best float64
	for n, m := range l.Models {
		if !ok || m.CostUSD > best || (m.CostUSD == best && n > name) {
			name, best, ok = n, m.CostUSD, true
		}
	}
	return name, ok
}

// tokenCounts son los tokens de entrada, salida, caché leída y caché escrita.
type tokenCounts [4]int64

const (
	tokenInput = iota
	tokenOutput
	tokenCacheRead
	tokenCacheWrite
)

// sessionTokens son los tokens de la sesión: la suma de los de sus modelos (subagentes incluidos),
// como el coste, o, si no trae modelos, los de tokens. nil si no trae ninguno de los dos.
func sessionTokens(l Line) *tokenCounts {
	if len(l.Models) > 0 {
		var c tokenCounts
		for _, m := range l.Models {
			c[tokenInput] += m.Input
			c[tokenOutput] += m.Output
			c[tokenCacheRead] += m.CacheRead
			c[tokenCacheWrite] += m.CacheWrite
		}
		return &c
	}
	if l.Tokens != nil {
		return &tokenCounts{l.Tokens.Input, l.Tokens.Output, l.Tokens.CacheRead, l.Tokens.CacheWrite}
	}
	return nil
}

// field es el valor i de c, o nil si c es nil.
func (c *tokenCounts) field(i int) *int64 {
	if c == nil {
		return nil
	}
	v := c[i]
	return &v
}
