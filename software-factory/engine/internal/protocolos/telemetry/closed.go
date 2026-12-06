package telemetry

import (
	"bytes"
	"cmp"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"time"
)

// El bloque de «Cerrado» sigue al pie de la letra a factory/telemetria.sh de la versión en bash
// (ver formato-telemetria.md de la wiki): las mismas líneas dan los mismos bytes.
const (
	closedMarker = "<!-- factory:telemetria -->"
	// closedLimit son los bytes que puede ocupar el bloque, para que el comentario no pase de los
	// 65 536 caracteres de GitHub.
	closedLimit = 60000

	closedHead = closedMarker + "\n#### Telemetría por sesión\n\n" +
		"| Vuelta | Fecha | Fase | Sesión | Modelo | Duración | Turnos | Entrada | Salida | Caché leída | Caché escrita | Coste* |\n" +
		"| ---: | --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |"
	closedNote = "\\* Coste estimado con el precio de lista de la API; no es lo que se paga con suscripción."
)

// ClosedBlockOf es ClosedBlock con las líneas que lee de log, la telemetría del issue de la vuelta
// que cierra o descarta: se compone ahora, con la sesión de respuesta y la red del cierre, y la línea
// final de la vuelta se escribe después y solo queda en issues/<N>/.
func ClosedBlockOf(log Log, folder string) (string, error) {
	lines, err := log.Lines()
	if err != nil {
		return "", fmt.Errorf("leer la telemetría del issue: %w", err)
	}
	return ClosedBlock(lines, folder), nil
}

// ClosedBlock es el bloque de telemetría del comentario «Cerrado» (o «Cerrado sin fusionar») con
// lines: la marca, las tablas por sesión, por fase y por modelo, la nota del coste y los mismos
// datos en JSON, plegados, en como mucho 60 000 bytes. folder es la carpeta del issue en el
// repositorio, que se cita si las sesiones no caben. Las líneas de vuelta no son sesiones y no
// cuentan. Acaba en un salto de línea, como la salida de telemetria.sh.
func ClosedBlock(lines []Line, folder string) string {
	sessions := closedSessions(lines)
	if len(sessions) == 0 {
		return closedMarker + "\n_(No hay telemetría de este issue.)_\n"
	}
	sum := summarize(sessions)
	foot := footer(sum)
	rows := make([]string, len(sessions))
	for i, l := range sessions {
		rows[i] = sessionRow(l)
	}
	var jsonl *string
	where := "el jsonl del issue"
	if folder != "" {
		path := folder + "/telemetria.jsonl"
		jsonl, where = &path, "`"+path+"`"
	}
	data, err := jsonDetails(sum, sessions, jsonl, closedSize(append([]string{closedHead, foot}, rows...)))
	if err != nil {
		return closedMarker + "\n_(No se ha podido generar la telemetría.)_\n"
	}
	room := closedLimit - len(closedHead) - len(foot) - len(data) - 2
	visible := fitRows(rows, room, where)
	return strings.Join(append(append([]string{closedHead}, visible...), foot), "\n") + data + "\n"
}

// closedSessions son las líneas de sesión y de red de seguridad, por inicio_ms.
func closedSessions(lines []Line) []Line {
	var sessions []Line
	for _, l := range lines {
		if l.Session != SessionTurn {
			sessions = append(sessions, l)
		}
	}
	slices.SortStableFunc(sessions, func(a, b Line) int { return cmp.Compare(a.StartMs, b.StartMs) })
	return sessions
}

// closedSize son los bytes de textos puestos uno por línea.
func closedSize(texts []string) int {
	n := 0
	for _, t := range texts {
		n += len(t) + 1
	}
	return n
}

// jsonDetails es el JSON plegado. Va con las sesiones si con ellas el bloque cabe (size son los
// bytes del resto del bloque, uno por línea); si no, sin ellas y con dónde están (jsonl, que puede
// ser nil).
func jsonDetails(sum summary, sessions []Line, jsonl *string, size int) (string, error) {
	full, err := marshalJQ(struct {
		summary
		Sessions []sessionData `json:"sesiones"`
	}{sum, sessionsData(sessions)})
	if err != nil {
		return "", err
	}
	if size+len(details(full))+1 <= closedLimit {
		return details(full), nil
	}
	short, err := marshalJQ(struct {
		summary
		Sessions   []sessionData `json:"sesiones"`
		SessionsIn *string       `json:"sesiones_en"`
	}{sum, nil, jsonl})
	return details(short), err
}

func details(data string) string {
	return "\n\n<details><summary>Los datos en JSON</summary>\n\n```json\n" + data + "\n```\n\n</details>"
}

// marshalJQ codifica v en una línea como jq: sin escapar <, > ni &.
func marshalJQ(v any) (string, error) {
	var b bytes.Buffer
	enc := json.NewEncoder(&b)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(v); err != nil {
		return "", err
	}
	return strings.TrimSuffix(b.String(), "\n"), nil
}

// fitRows son las últimas filas que caben en room bytes, detrás de una fila que dice cuántas
// faltan y dónde están. Si caben todas, van todas.
func fitRows(rows []string, room int, where string) []string {
	if closedSize(rows) <= room {
		return rows
	}
	left := room - len(cutRow(len(rows), where)) - 1
	k := len(rows)
	for k > 0 && left >= len(rows[k-1])+1 {
		left -= len(rows[k-1]) + 1
		k--
	}
	return append([]string{cutRow(k, where)}, rows[k:]...)
}

func cutRow(n int, where string) string {
	return fmt.Sprintf("| … | | | %s (en %s) | | | | | | | | |", plural(n, "sesión anterior", "sesiones anteriores"), where)
}

func plural(n int, one, many string) string {
	if n == 1 {
		return "1 " + one
	}
	return fmt.Sprintf("%d %s", n, many)
}

func sessionRow(l Line) string {
	name := l.Session + failure(l)
	duration := formatDuration(&l.DurationMs)
	if inside(l) {
		name += " (dentro de la sesión)"
		duration = "(" + duration + ")"
	}
	model := unknown
	if m, ok := mainModel(l); ok {
		model = strings.TrimPrefix(m, "claude-")
	}
	c := sessionTokens(l)
	return fmt.Sprintf("| %s | %s | %s | %s | %s | %s | %s | %s | %s | %s | %s | %s |",
		thousands(int64(l.Turn)), l.Date.Format("02-01 15:04"), l.Phase, name, model, duration,
		formatNumber(l.Turns), formatNumber(c.field(tokenInput)), formatNumber(c.field(tokenOutput)),
		formatNumber(c.field(tokenCacheRead)), formatNumber(c.field(tokenCacheWrite)), formatCost(l.CostUSD))
}

// failure es lo que ha ido mal en la sesión, entre paréntesis, o "" si ha ido bien.
func failure(l Line) string {
	rc := 0
	if l.RC != nil {
		rc = *l.RC
	}
	if (l.Error == nil || !*l.Error) && rc == 0 {
		return ""
	}
	switch {
	case l.Result != "success":
		return " (" + l.Result + ")"
	case rc != 0:
		return fmt.Sprintf(" (rc %d)", rc)
	default:
		return " (error)"
	}
}

func inside(l Line) bool {
	return l.InsideSession != nil && *l.InsideSession
}

func footer(sum summary) string {
	t := sum.Total
	out := []string{
		fmt.Sprintf("| **Total** | | | **%s** | | %s | %s | %s | %s | %s | %s | %s |",
			plural(t.Sessions, "sesión", "sesiones"), bold(formatDuration(t.DurationMs)), bold(formatNumber(t.Turns)),
			bold(formatNumber(t.Input)), bold(formatNumber(t.Output)), bold(formatNumber(t.CacheRead)),
			bold(formatNumber(t.CacheWrite)), bold(formatCost(t.CostUSD))),
		"",
		"#### Telemetría por fase",
		"",
		"| Fase | Vueltas | Sesiones | Duración | Entrada | Salida | Coste* |",
		"| --- | ---: | ---: | ---: | ---: | ---: | ---: |",
	}
	for _, p := range sum.ByPhase {
		out = append(out, fmt.Sprintf("| %s | %d | %d | %s | %s | %s | %s |", p.Phase, p.TurnCount, p.Sessions,
			formatDuration(p.DurationMs), formatNumber(p.Input), formatNumber(p.Output), formatCost(p.CostUSD)))
	}
	out = append(out, fmt.Sprintf("| **Total** | **%d** | **%d** | %s | %s | %s | %s |", t.TurnCount, t.Sessions,
		bold(formatDuration(t.DurationMs)), bold(formatNumber(t.Input)), bold(formatNumber(t.Output)),
		bold(formatCost(t.CostUSD))), "")
	if len(sum.ByModel) > 0 {
		out = append(out, "#### Telemetría por modelo", "",
			"| Modelo | Duración | Entrada | Salida | Caché leída | Caché escrita | Coste* |",
			"| --- | ---: | ---: | ---: | ---: | ---: | ---: |")
		for _, m := range sum.ByModel {
			name := "Sin modelo"
			if m.Model != nil {
				name = strings.TrimPrefix(*m.Model, "claude-")
			}
			out = append(out, fmt.Sprintf("| %s | %s | %s | %s | %s | %s | %s |", name, formatDuration(m.DurationMs),
				formatNumber(m.Input), formatNumber(m.Output), formatNumber(m.CacheRead), formatNumber(m.CacheWrite),
				formatCost(m.CostUSD)))
		}
		out = append(out, fmt.Sprintf("| **Total** | %s | %s | %s | %s | %s | %s |", bold(formatDuration(t.DurationMs)),
			bold(formatNumber(t.Input)), bold(formatNumber(t.Output)), bold(formatNumber(t.CacheRead)),
			bold(formatNumber(t.CacheWrite)), bold(formatCost(t.CostUSD))), "")
	}
	return strings.Join(append(out, closedNote), "\n")
}

// sessionData es una sesión en el JSON plegado, con los campos en el orden de telemetria.sh.
type sessionData struct {
	Turn       int      `json:"vuelta"`
	Date       string   `json:"fecha"`
	Phase      string   `json:"fase"`
	Session    string   `json:"sesion"`
	Where      *string  `json:"donde"`
	Result     string   `json:"resultado"`
	RC         *int     `json:"rc"`
	Error      *bool    `json:"error"`
	Inside     bool     `json:"dentro_de_sesion"`
	Model      *string  `json:"modelo"`
	DurationMs int64    `json:"duracion_ms"`
	Turns      *int     `json:"turnos"`
	Input      *int64   `json:"entrada"`
	Output     *int64   `json:"salida"`
	CacheRead  *int64   `json:"cache_leida"`
	CacheWrite *int64   `json:"cache_escrita"`
	CostUSD    *jqFloat `json:"coste_usd"`
}

func sessionsData(sessions []Line) []sessionData {
	out := make([]sessionData, len(sessions))
	for i, l := range sessions {
		c := sessionTokens(l)
		d := sessionData{
			Turn: l.Turn, Date: l.Date.Format(time.RFC3339Nano), Phase: l.Phase, Session: l.Session,
			Result: l.Result, RC: l.RC, Error: l.Error, Inside: inside(l), DurationMs: l.DurationMs, Turns: l.Turns,
			Input: c.field(tokenInput), Output: c.field(tokenOutput),
			CacheRead: c.field(tokenCacheRead), CacheWrite: c.field(tokenCacheWrite),
		}
		if l.Where != "" {
			d.Where = &l.Where
		}
		if m, ok := mainModel(l); ok {
			d.Model = &m
		}
		if l.CostUSD != nil {
			cost := round6(*l.CostUSD)
			d.CostUSD = &cost
		}
		out[i] = d
	}
	return out
}
