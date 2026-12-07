---
description: Fase 5 del back - mandar las peticiones de cambio al agente por herdr (HerdrService, POST /api/Peticion) y decir al front qué agente las recibe (GET /api/Agente).
sources:
  - resource: fases.md
---

# Fase 5 · Agente

Que la petición que escribe la persona llegue al panel de herdr que recibió el back al arrancar.

Fase de [fases.md](fases.md) (sus reglas mandan). Se aplica con `/do-plan-aplicar` sobre este fichero; cada tarea se
programa con `/do-programar` sobre su fichero y su check lo marca quien la lanza. **Preguntas**: no se le pregunta al
usuario; se toma la respuesta recomendada y se apunta en el resumen.

## Intención

El navegador no puede ejecutar `herdr`; el back lo hace por él. El panel lo fija el arranque (decisión 9 de
[back.md](back.md)); el front deja de pedirlo.

## Contexto

- herdr 0.9.5 (`~/.local/bin/herdr`):
  - `herdr agent prompt <panel> <texto> [--wait]`: si el agente espera un permiso, rechaza con `agent_blocked` antes de
    enviar. El help no documenta códigos de salida; los errores salen por stderr.
  - `herdr agent get <panel>`: JSON real `{"result":{"agent":{"agent":"claude","agent_status":"idle","pane_id":…},
    "type":"agent_info"}}` (el nombre está en `result.agent.agent`, el estado en `result.agent.agent_status`). Un panel
    inexistente y uno sin agente dan lo mismo: código 1 y `{"error":{"code":"agent_not_found"}}` por stderr.
- Prototipo: `/home/logongas/Documentos/desarrollo/human-spec/enviar-prompt.js` (`execFile('herdr', ['agent','prompt',
  panel, texto, '--wait'])`); aquí **sin** `--wait` (fuera de alcance de [back.md](back.md)).
- El mensaje lo construye el front (`front/src/app/core/peticion/peticion.ts`); el back lo reenvía tal cual.
- Front: `PeticionNueva {panel?, mensaje}`, `PeticionEnviada {aviso?}` (`front/src/app/api/peticion/peticion.model.ts`).

## Tareas

- [✅] [5.1 · `HerdrService`](fases-005-001.md)
- [✅] [5.2 · `POST /api/Peticion`](fases-005-002.md)
- [✅] [5.3 · `GET /api/Agente`](fases-005-003.md)

## Comprobación de la fase

Tests en verde (sin prompts reales a herdr).

## Decisiones

Las de [fases.md](fases.md) (19, 20, 21) y [back.md](back.md) (9).

## Documentación

- `comun/api.md`: `POST /api/Peticion` (`{mensaje}` → `{aviso?}`, 409, 502) y `GET /api/Agente`.
- `comun/arquitectura.md`: el back llama a `herdr agent prompt` sin esperar y `herdr agent get` para comprobar el panel.
- `back/arquitectura.md`: módulo `peticion/`, `HerdrService`.
- `back/glosario.md`: panel, agente.

## Dudas pendientes

Ninguna.

## Descartado

500 genérico para los fallos de herdr (decisión 19 de [fases.md](fases.md)).

## Fuera de alcance

Esperar a que el agente termine (`--wait`), leer su salida, listar paneles.
