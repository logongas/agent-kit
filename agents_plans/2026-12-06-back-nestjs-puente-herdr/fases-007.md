---
description: Fase 7 del back - comandos start y stop con el fichero de estado .human-markdown.json, y prueba de extremo a extremo del CLI con un herdr falso.
sources:
  - resource: fases.md
---

# Fase 7 · Ciclo de vida

Que Claude levante y pare el servidor con un comando, sin dejar procesos sueltos.

Fase de [fases.md](fases.md) (sus reglas mandan). Se aplica con `/do-plan-aplicar` sobre este fichero; cada tarea se
programa con `/do-programar` sobre su fichero y su check lo marca quien la lanza. **Preguntas**: no se le pregunta al
usuario; se toma la respuesta recomendada y se apunta en el resumen.

## Intención

Quien maneja el back es Claude (decisión 2 de [back.md](back.md)): necesita `start` y `stop` que funcionen en segundo
plano, digan la URL y fallen con mensajes claros.

## Contexto

- [back.md](back.md) › «Comandos» y decisiones 11 y 12; decisiones 9, 12 y 21 de [fases.md](fases.md).
- `cli.ts` con `main(argv)` y `build` (tarea 2.9); configuración por variables `HM_*` (tarea 1.4); `HerdrService.agente`
  (tarea 5.1); `GET /api/spec/version` (3.3) para saber que ya responde.
- Parar procesos: por PID, nunca `pkill -f` (`/.claude/skills/nestjs/SKILL.md`). Apagado limpio con
  `app.enableShutdownHooks()` (`nestjs-production`).

## Tareas

- [✅] [7.1 · Comando `start`](fases-007-001.md)
- [✅] [7.2 · Comando `stop`](fases-007-002.md)
- [✅] [7.3 · Prueba de extremo a extremo del CLI](fases-007-003.md)

## Comprobación de la fase

Tests en verde, y a mano: `node back/dist/cli.js start --spec <copia>/spec.json --panel <panel real con claude>` imprime
la URL, `curl` con el token responde, `stop` lo para y borra `.human-markdown.json`.

## Decisiones

Las de [fases.md](fases.md) (9, 12, 21, log en `.human-markdown.log`, `stop` sin servidor sale con 0) y
[back.md](back.md) (11, 12).

## Documentación

- `back/arquitectura.md`: comandos `start`/`stop`, `.human-markdown.json` (pid, port, url, token),
  `.human-markdown.log`.
- `comun/arquitectura.md`: el flujo de comandos de Claude (start → build → stop) y el diagrama de [back.md](back.md) ›
  «Modelo de funcionamiento».
- `back/glosario.md`: fichero de estado.

## Dudas pendientes

Ninguna.

## Descartado

Puerto libre aleatorio; estado en el directorio temporal del sistema (lo de [back.md](back.md)).

## Fuera de alcance

Empaquetar como binario o publicar el paquete; arrancar al iniciar sesión.
