---
description: Tarea 10 de la Fase 2 - componentes base de reglas y operaciones que usan casi todos los demás - features/regla (mlt-regla-fila, mlt-grupo-reglas) y features/entidad (mlt-operacion, mlt-operacion-enlace).
---

# 10 · `mlt-regla-fila`, `mlt-grupo-reglas`, `mlt-operacion` y `mlt-operacion-enlace`

## Objetivo

Los cuatro componentes que desbloquean al resto (ficha de entidad, ficha de pantalla, requisito, escenario, árbol del caso). Port de
`ruleRow`, `ruleGroup`, `accionEl` y `accLink` de `A-explorador.html`. Se hacen en el grupo B porque usan `core/spec/enlaces.ts` (03)
y `propietarioDeRegla` (02).

## Ficheros a crear

- `front/src/app/features/regla/componentes/regla-fila/regla-fila.{ts,html,spec.ts}`
- `front/src/app/features/regla/componentes/grupo-reglas/grupo-reglas.{ts,html,spec.ts}`
- `front/src/app/features/entidad/componentes/operacion/operacion.{ts,html,spec.ts}`
- `front/src/app/features/entidad/componentes/operacion-enlace/operacion-enlace.{ts,html,spec.ts}`

## Contrato

### `mlt-operacion-enlace` (`OperacionEnlace`)

`entidad = input.required<string>()`, `nombre = input.required<string>()`. Un `mlt-chip` neutro con `[enlace]="rutaDeEntidad(entidad())"`,
texto `«Entidad › Nombre»`, `titulo` «Acción X de Y». Es el `accLink` del prototipo.

### `mlt-regla-fila` (`ReglaFila`)

`regla = input.required<Regla>()`, `conPropietario = input(false)`. Selector `mlt-regla-fila`.

- Atributos del raíz: `[attr.id]="regla().id"` (ancla del `flash` de la Fase 3) y `[attr.data-ask]`: `«<NOMBRES_TIPO[tipo] en minúsculas> <id> «<texto>»»`
  (por ejemplo `validación VAL-04 «…»`).
- Columna 1 (`l-flex`): `mlt-revision-check [clave]="regla().id"` y `mlt-ref [id]="regla().id"`.
- Columna 2:
  - CC: `<b>campo</b>` + « · » + `mlt-texto-enlazado [texto]="cuando"`; el resto: `mlt-texto-enlazado [texto]="texto"`.
  - CC con `calculo`: `mlt-nota` con «= » y el cálculo enlazado.
  - Si hay `mensaje`: `mlt-llamada [tono]="'peligro'" [cita]="true" prefijo="Si no:"` con el mensaje.
  - Un `mlt-llamada [mono]="true" prefijo="p. ej."` por cada ejemplo (el texto va enlazado con `mlt-texto-enlazado`).
  - Con `conPropietario`: línea con `mlt-chip` neutro `enlace` al propietario — RUI → `['/pantallas', regla.pantalla]` con `titulo` «Ver la pantalla»;
    resto → `rutaDeEntidad(regla.entidad)` con `titulo` «Ver la entidad X»; el texto del chip es `propietarioDeRegla(regla)` — y un `mlt-ref`
    por cada requisito.
- Reutiliza `l-flex`/`l-columns` para colocar; no escribe `display:flex/grid`.

### `mlt-grupo-reglas` (`GrupoReglas`)

`tipo = input.required<'val' | 'rn' | 'res' | 'cc'>()`, `reglas = input.required<Regla[]>()`. Si no hay reglas **no pinta nada**. Si hay: un
`mlt-etiqueta-seccion [como]="'h4'"` con título y `nota` fijos y después un `mlt-regla-fila` por regla:

| tipo | título | nota | tono |
|------|--------|------|------|
| `val` | ✋ Antes comprueba | si algo falla, no cambia nada y se ve el mensaje | `peligro` |
| `rn` | ⚙ Después hace | automáticamente, una vez aceptada | `acento` |
| `res` | 🔒 Siempre se cumple | en todas sus acciones | `neutro` |
| `cc` | 🧮 Lo calcula el sistema | nadie lo escribe | `neutro` |

### `mlt-operacion` (`Operacion` — nombrar la clase `OperacionFicha` para no chocar con la interfaz `Operacion` del modelo)

`operacion = input.required<Operacion>()` (de `core/spec/modelo.ts`), `conEntidad = input(false)`, `sinId = input(false)`.

- Título: `conEntidad ? «Entidad › nombre» : nombre`, en negrita. `[attr.id]="operacion().key"` salvo `sinId`.
- Check de revisado: `mlt-revision-check [clave]="'accion:' + operacion().key"`.
- **No permitida** (`no` o `implicita`): `mlt-tarjeta [discontinua]="true"`, `data-ask` `«operación <nombre> de <entidad>»`, contenido: check, título y
  « 🚫 no se permite» + (si `no`) « — » + `mlt-texto-enlazado` con el motivo. Nada más.
- **Normal**: `mlt-tarjeta`, `data-ask` `«acción <nombre> de <entidad>»`:
  - Cabecera (`l-extremo`/`l-flex`): check, título, si hay `actor` «👤 » + `mlt-texto-enlazado`, y a la derecha un `mlt-ref` por cada `requisitos`.
  - Si hay `alcance`: `mlt-nota` «Ve: » + texto enlazado.
  - Si `tieneEnvia`: `mlt-nota` «Puede enviar: » + un `mlt-chip [mono]="true"` por cada `enviaCampos`; si no hay campos, `enviaNota` o «nada»
    (si hay campos y también `enviaNota`, los chips y después la nota).
  - `mlt-grupo-reglas tipo="val" [reglas]="valida"` y `tipo="rn" [reglas]="hace"`.
  - Si no hay `valida`, `hace` ni `alcance`: `mlt-nota` «Sin validaciones ni reglas.»

## Referencia del prototipo

`A-explorador.html` (localizar por nombre): `ruleRow` (≈ 411), `ruleGroup` (≈ 422), `accionEl` (≈ 425), `accLink` (≈ 406), `chip()`.
`hs-core.js`: `HS.ruleOwner`, `TYPE_NAMES`. Capturas: `A-explorador_reglas-VAL-04.png`, `A-explorador_datos-Transferencia.png`.

## Criterios de aceptación

- `mlt-regla-fila` pone `id` y `data-ask`; con `conPropietario` enseña el enlace al propietario y los requisitos; sin él, no.
- `mlt-grupo-reglas` con lista vacía no deja nada en el DOM.
- `mlt-operacion` distingue permitida y no permitida; las implícitas (`implicita: true`) salen como no permitidas **sin** motivo.
- Los enlaces salen de `core/spec/enlaces.ts`; ningún componente construye una ruta a mano.

## Tests esperados

(Los escribe el paso de tests; `provideRouter([])`, `RevisionService` falso.) «Se crea» de los cuatro; `regla-fila`: VAL con mensaje y
ejemplos, CC con `cuando`/`calculo`, RUI con propietario (enlace a `/pantallas/P-04`), `data-ask` e `id`; `grupo-reglas`: título por tipo
y vacío; `operacion`: no permitida con motivo, implícita, normal con chips de campos, «nada», actor y requisitos; `operacion-enlace`:
`href` `/entidades/Cuenta` y texto.

## Fuera de alcance de la tarea

La ficha de entidad (19); el título de sección «Operaciones básicas»/«Otras operaciones» (19); estilos.
