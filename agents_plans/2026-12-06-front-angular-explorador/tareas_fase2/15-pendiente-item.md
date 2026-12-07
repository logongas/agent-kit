---
description: Tarea 15 de la Fase 2 - features/pendiente/componentes/pendiente-item (mlt-pendiente-item), una fila de la vista Pendiente con Confirmar o Corregir (supuestos) o Responder (preguntas), check automático, aviso de enviado, errores de envío y Ctrl+Enter.
---

# 15 · `mlt-pendiente-item`

## Objetivo

Port de `todo(x, isQ)` de la vista `pendiente`: un supuesto (`S-nn`) o una pregunta abierta (`Q-nn`) con lo que la persona puede hacer con él. Cada
decisión se **envía al agente** (`PeticionService.enviar`, tarea 06 → `POST /api/Peticion`) y se recuerda con `PendienteService.marcar` (ya existe).

## Ficheros a crear

- `front/src/app/features/pendiente/componentes/pendiente-item/pendiente-item.{ts,html,spec.ts}`

## Contrato

```ts
// mlt-pendiente-item (class PendienteItem) — inyecta PendienteService (core/revision) y PeticionService (core/peticion)
readonly pendiente = input.required<Pendiente>();     // de core/spec/modelo.ts: { id, tipo: 'S' | 'Q', texto }
```

Raíz con `[attr.id]="pendiente().id"` (ancla del `flash`) y `[attr.data-ask]` `«supuesto S-01»` / `«pregunta abierta Q-01»`.

Estado: `decision = computed(() => pendientes.decision(pendiente()))` (ya lo da `PendienteService`; `null` si no está enviado), `aviso` = `pendientes.aviso(decision)`.
`escribiendo = signal(false)`, `texto = signal('')` (modelo del campo), `errores = signal<string[]>([])`, `enviando = signal(false)`.

Plantilla:

- `mlt-check [automatico]="true" [estado]="decision() ? 'ok' : 'no'"` con `titulo`: sin enviar, «Se marca solo al enviar la respuesta» (pregunta) o «…al
  confirmar o corregir» (supuesto); enviado, «Enviado a Claude. Lo ya enviado no se deshace.». (En el prototipo el check se puede pulsar para desmarcar, pero
  aquí el check es **automático**, no se pulsa.)
- `mlt-ref [id]`, el texto con `mlt-texto-enlazado`.
- Si `decision()`: `mlt-nota` con el aviso (`PendienteService.aviso`); texto atenuado; sin botones ni campo.
- Si no:
  - **Supuesto**: botones «Confirmar» y «Corregir» (Material, `<button matButton>`; «Confirmar» con `matButton="filled"`). «Confirmar» envía
    `Supuesto confirmado.\nDéjalo escrito donde corresponda en la spec (si aún no lo está) y quita <id> de «Supuestos».` y marca `'confirmado'`.
    «Corregir» muestra el campo (`escribiendo.set(true)`).
  - **Pregunta**: el campo siempre visible.
  - Campo: `mlt-campo-edicion [tipo]="'area'" [filas]="2" [(valor)]="texto" [etiqueta]` (`«Cómo debe ser en realidad…»` para corregir, `«Tu respuesta…»`
    para responder) y botón «Enviar corrección» / «Enviar respuesta» `[disabled]="!texto().trim() || enviando()"`. `(enviar)` (Ctrl/Cmd+Enter) hace lo mismo que el botón.
  - Mensajes: corrección → `Supuesto corregido: <texto>\nCambia la spec donde corresponda según esta corrección y quita <id> de «Supuestos».` y decisión `'corregido'`;
    respuesta → `Respuesta: <texto>\nIncorpora la respuesta donde corresponda en la spec y quita <id> de «Preguntas abiertas».` y `'respondido'`
    (`texto` con `trim()`).
- Envío (`async`): `contexto = ['vista «Pendiente»', '<pregunta abierta|supuesto> <id> «<texto del pendiente>»']`; `await peticion.enviar(contexto, pedido)`;
  si OK: `pendientes.marcar(pendiente(), decision, texto?)`, `escribiendo.set(false)`, vaciar `texto`, `errores.set([])`; si falla:
  `errores.set(mensajesError(error))` (`api/api.ts`) y **no se marca nada**. Los errores se enseñan con `mlt-mensajes`.

## Referencia del prototipo

`A-explorador.html` (localizar por nombre): `todo(x,isQ)`, `setDone`, `send`, `AVISO`, `list` (≈ líneas 977-1019), y CSS `.todo`, `.todo-in`, `.todo-sent`.
Capturas `A-explorador_pendiente.png`.

## Criterios de aceptación

- Un supuesto enviado desaparece los botones y enseña el aviso de `PendienteService.aviso`; el check queda `ok`.
- Un envío que falla enseña los mensajes y deja el pendiente sin decidir.
- El botón de enviar está deshabilitado con el texto vacío; Ctrl+Enter envía.
- Reutiliza `mlt-check`, `mlt-campo-edicion`, `mlt-ref`, `mlt-texto-enlazado`, `mlt-nota`, `mlt-mensajes`.

## Tests esperados

(Los escribe el paso de tests; `PendienteService` y `PeticionService` falsos; `provideRouter([])`.) Se crea; supuesto: «Confirmar» envía el texto exacto
y marca `confirmado`; «Corregir» muestra el campo y envía con el texto; pregunta con el campo visible y «Enviar respuesta»; envío fallido → `mlt-mensajes` y sin
`marcar`; ya decidido → aviso y sin botones; botón deshabilitado con texto vacío; `data-ask` e `id`.

## Fuera de alcance de la tarea

La página, las dos listas «Supuestos» y «Preguntas abiertas», el `flash` (Fase 3); el panel y el robot (Fase 4).
