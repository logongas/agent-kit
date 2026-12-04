---
type: tecnico
title: Tarea 07 · Paquete agent (salida de Claude Code)
description: ParseOutput, Session y QuotaExhausted, con salidas reales de claude -p guardadas en testdata y comprobación a mano de structured_output.
---

# Tarea 07 · Paquete `agent`: leer la salida de Claude Code

## Objetivo

Sacar de la salida de `claude -p --output-format json` el resultado estructurado y los datos de telemetría, y reconocer la cuota agotada. Antes hay que **comprobar con un Claude Code real** lo que la arquitectura deja abierto: que el JSON validado llega en `structured_output` (lo dice la documentación; falta verlo con el Claude Code de la plantilla) y cómo aparece la cuota agotada.

## Depende de

Tarea 06.

## Qué hay que hacer

1. **Comprobación a mano** (arquitectura «Contexto / Claude Code» y «Sin comprobar todavía»):
   - Crear un sandbox de usar y tirar con la base `docker/sandbox-templates:claude-code` sobre una carpeta vacía, y hacer `claude update` dentro.
   - Lanzar `claude -p "Devuelve fase Implementando con motivo prueba" --model sonnet --output-format json --json-schema '<Schema(DecidePhase, fases)>'`, con la entrada estándar sin terminal.
   - Confirmar que el JSON validado llega en `structured_output` y que `result` es el texto. Si no es así, apuntarlo en «Resultado» y aplicar la alternativa de especificación §4.4 (el agente escribe el JSON en la ruta `salida` de la entrada).
   - Guardar en `testdata/` salidas reales:
     - un objeto suelto con éxito;
     - un array de eventos (con `--verbose`, si da array);
     - una sin `structured_output`;
     - una con `subtype` `error_max_turns` (`--max-turns 1` con una tarea larga);
     - si se puede provocar o se encuentra en `~/.local/state/factory/sesiones/`, una de cuota agotada.
   - Se quitan de esas salidas los datos personales que no hagan falta.
   - Borrar el sandbox y sus reglas de red.
2. **Código** (arquitectura §3.6):
   ```go
   type Session struct {
       Subtype string; IsError bool; Result string
       Structured json.RawMessage // structured_output
       Usage Usage; Models map[string]ModelUsage
       CostUSD *float64; Turns *int; DurationMs, DurationAPIMs *int64
       ID string; PermissionDenials *int; Subagents *int // PermissionDenials nil si la salida no trae permission_denials
   }
   var ErrNoResult = errors.New("sin resultado")
   func ParseOutput(stdout []byte) (Session, error) // último "type":"result", suelto o en un array
   func (s Session) QuotaExhausted() bool
   ```
   - `Usage` y `ModelUsage` llevan los campos de tokens que usa la telemetría: entrada, salida, caché leída, caché escrita y razonamiento si existe. Hay que mirar `formatos.md` «Telemetría» en `/home/logongas/Documentos/desarrollo/bucle-ralph/prueba-bucle-ralph/factory/formatos.md:307-344` para saber qué se necesita.
   - `QuotaExhausted` es la **única** función que sabe cómo sale la cuota agotada. Se escribe según lo visto en la comprobación.
   - Lo que no viene queda `nil` (será `null` en la telemetría).

## Fuera de esta tarea

- Lanzar claude desde el Engine (tarea 26).

## Cómo se prueba que está hecha

```bash
go test ./engine/internal/agent/...
golangci-lint run
```

- [ ] La comprobación a mano está apuntada en «Resultado»: campo real del JSON validado y forma de la cuota agotada.
- [ ] `ParseOutput` sobre cada salida de `testdata/`: objeto suelto, array (coge el **último** `result`), sin resultado (`ErrNoResult`), `error_max_turns` (subtype leído) y cuota (`QuotaExhausted` true).
- [ ] La salida con éxito da `Structured` que pasa `Decode` de la tarea 06.
- [ ] Coste, turnos, duraciones, `session_id`, denegaciones, subagentes y modelos se leen; los campos puntero (coste, turnos, duraciones, subagentes, denegaciones), si faltan, son `nil`.

## Resultado

_(Se rellena al hacer la tarea: campo de la salida estructurada y forma de la cuota agotada.)_

## Referencias

- `../especificacion.md` §4.4.
- `../arquitectura.md` §3.6, «Contexto / Claude Code», «Sin comprobar todavía», §13 (`agent`).
- https://code.claude.com/docs/en/headless

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
