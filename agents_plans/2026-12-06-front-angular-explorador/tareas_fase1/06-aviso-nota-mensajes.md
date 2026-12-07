---
description: Tarea 06 de la Fase 1 - mlt-aviso (con tonos), mlt-nota y mlt-mensajes, los textos de aviso, nota discreta y lista de mensajes de error.
---

# 06 · `mlt-aviso`, `mlt-nota` y `mlt-mensajes`

## Objetivo

Los pequeños bloques de texto que el prototipo escribía a mano con clases sueltas (`hint`, `nocov`, `todo-sent`). Las citas con
borde de color («Si no: …») son de `mlt-llamada` (tarea 11); el chip clicable es `mlt-chip` (tarea 09).

## Ficheros a crear o modificar

En `front/src/app/shared/ui/componentes/`:

- `nota/nota.ts` / `.html` / `.spec.ts`
- `aviso/aviso.ts` / `.html` / `.spec.ts`
- `mensajes/mensajes.ts` / `.html` / `.spec.ts`

Sin `.scss`. Usa el tipo `Tono` de `shared/ui/tono.ts` (lo crea el orquestador antes del grupo A).

## Contrato

**`mlt-nota`** (`Nota`): nota discreta; también el mensaje de «vacío». Contenido proyectado en un `<p>`. Sin inputs. BEM `c-nota`.
(`.hint` del prototipo, ~16 usos entre notas y estados vacíos.)

**`mlt-aviso`** (`Aviso`): aviso que llama la atención («⚠️ No existe en la spec», «sin cubrir», «enviado»). Contenido proyectado
en un `<p>`. Input `tono = input<Tono>('aviso')` (usos: `peligro` para `.nocov`, `exito` para `.todo-sent`, `aviso` para
`.pg-cambio`); `role="alert"` solo si el tono es `peligro`. BEM `c-aviso`, `c-aviso--<tono>`.

**`mlt-mensajes`** (`Mensajes`): lista de mensajes de error de una operación o de una carga (lo que devuelve `mensajesError()`
de `api/`).

- Input `mensajes = input<string[]>([])`. No pinta nada si no hay mensajes; si los hay, un `<ul role="alert">` con
  `@for (…; track $index)`. BEM `c-mensajes`, `c-mensajes__item`.

## Referencia del prototipo

`src/A-explorador.html` (las líneas de los análisis no coinciden entre sí: localizar por nombre de clase): `.hint`, `.nocov`,
`.todo-sent`, `.pg-cambio`. Frases de «vacío» que usarán las páginas con `mlt-nota`: «No hay nada que mostrar.», «No hay
requisitos con esta prioridad.», «No hay reglas de este tipo.», «Este actor no tiene casos de uso.», «Este caso de uso todavía no
tiene escenarios.», «No hay entidades con estados.», «Ningún caso de uso pasa por esta pantalla.», «Sin validaciones ni reglas.».

## Criterios de aceptación

- `mlt-aviso` lleva `c-aviso--<tono>`; con `peligro` tiene `role="alert"`, con otros no. `mlt-nota` no.
- `mlt-mensajes` sin mensajes no pinta nada; con mensajes pinta uno por elemento.
- Solo imports de Angular y de `shared/ui`.

## Tests esperados

- «Se crea» de los tres (`setInput`: `tono`, `mensajes`).
- `mlt-aviso`: clase por tono y `role` solo con `peligro`. `mlt-mensajes`: vacío y con dos mensajes.

## Fuera de alcance de la tarea

Todo el CSS (colores, negrita), el contenido de las frases de vacío y cualquier uso en páginas.
