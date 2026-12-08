---
description: Solo el back decide si un paso es una acción de la persona, con la lista larga de verbos del front (esAccionDePersona en pantalla-del-paso.ts), y lo manda en spec.json como esAccion; el árbol del caso de uso lo lee y deja de interpretar el texto.
sources:
  - resource: problemas.md
---

# Una sola regla para saber si un paso es una acción de la persona

Llevar al back la decisión de si un paso es algo que hace la persona, con una sola lista de verbos, y
que el front la lea de `spec.json` en vez de deducirla del texto.

## Intención

La de [problemas.md](problemas.md) (§1). El back y el front deciden por separado si un paso es una
acción de la persona, cada uno con su lista de verbos, así que en un mismo paso pueden contradecirse. En
el ejemplo, el back hace ocurrir «Elige la cuenta -> P-04» en P-04 y `build` le pide a P-04 que declare la
operación, pero el árbol lo dibuja como una acción hecha en P-02. Es la misma regla en dos sitios, justo
lo que la ADR-05 quería evitar.

Al acabar:

- la regla está solo en `back/src/conversion/pantalla-del-paso.ts`, con una lista;
- el back la usa para calcular `ocurreEn` y la escribe en cada paso como `esAccion`;
- el árbol del caso de uso solo lee `esAccion`.

El árbol se sigue viendo igual, porque la lista que se queda es la que ya usaba el front.

## Contexto

Las rutas son relativas a `human-markdown/` salvo que se diga otra cosa. `B` = `back/src/conversion`,
`F` = `front/src/app`, `A` = `F/features/caso-uso/componentes/caso-arbol/arbol.ts`.

**Back**

- `B/pantalla-del-paso.ts`:
  - l.12-13: `export const ACCION_PANTALLA = /\b(pulsa|toca|selecciona)\b/i;` (solo se usa en este
    fichero).
  - l.34-41: la función privada `regla(inicial, pasos, i)`. Parte de `inicial`, avanza por los
    `-> P-nn` de los pasos anteriores y devuelve `p.screen` si el paso lleva `-> P-nn` y **no** casa con
    `ACCION_PANTALLA`; si no, la pantalla vigente.
  - l.47-95: `pantallaDelPaso`, `pantallaDeAlternativa`, `pantallasDePasos`, `pantallasDeAlternativas` y
    `pantallasDeEscenario`.
- Tests: `B/pantalla-del-paso.spec.ts`. En l.97-107 están «toca» y «selecciona», y en l.109-118 las
  mayúsculas y la palabra entera. Ninguno usa `elige`, `escribe`, `rellena`, `marca`, `introduce` ni
  `pestaña`.
- Armado: `B/markdown-to-spec.service.ts`.
  - l.181-196: `const paso = (p, ocurreEn) => ({ n, texto, pantalla, ocurreEn, operacion, reglas })` y
    `zip(pasos, ocurren)`.
  - l.304, 305 y 312: se llama a `zip` para los pasos, las alternativas y los pasos de escenario.
  - `limpiar` quita las claves `null` y `undefined`. Los tests de `ocurreEn` están en
    `B/markdown-to-spec.service.spec.ts` l.611-760.
- `spec.json` se escribe a mano en tres sitios, que cambian juntos (ADR-04 del back):
  - el schema, `back/schema/spec.schema.json`. En `$defs.paso`, l.313 es `ocurreEn` y l.312 es
    `pantalla`, cuya descripción repite la lista corta («si el paso no es pulsar/tocar/seleccionar»);
  - `B/spec.model.ts`, `SpecPaso` (l.154-168);
  - `F/api/spec/spec.model.ts`, `SpecPaso` (l.101-109).
- La semántica (`B/spec-semantica.service.ts` l.598, 607 y 632) usa `pantallasDe*`: cambiar la lista
  cambia sus errores de «P-nn no la declara».

**Front**

- `A` l.28-32: `const USER_ACT = /\b(pulsa|toca|selecciona|elige|escribe|rellena|marca|introduce|pestaña)\b/i;`
  y `export const esAccionDeUsuario = (texto) => USER_ACT.test(texto);`. Fuera de `A` y de su spec no se
  usan.
- `A` l.50-98, `construirArbol`. El único uso en producción es la l.67:
  - si no es una acción, nota `{ entera: true, destino: null }`, que no abre rama;
  - si lo es, calcula el destino (`pasos[i+1].ocurreEn ?? p.llevaA ?? en`), abre una rama si cambia de
    pantalla y, si no cambia, mira la pestaña (`pestanaDelPaso`).
  - Las alternativas (l.90-95) **no** pasan por la regla: siempre `entera: false`.
- `entera` lo consumen `caso-arbol.ts` l.185 (la flecha va al marco entero) y `caso-arbol.html` l.72
  (clase `c-caso-arbol__nota--entera`).
- `pestanaDelPaso` y `objetivosDelPaso` (`A` l.34-46 y l.132-158) también leen el texto, pero lo comparan
  con los nombres de las pestañas y las etiquetas del boceto, no con verbos. No cambian.
- `Paso` (`F/core/spec/modelo.ts` l.84-93) tiene `n, text, llevaA, rules, accion, ocurreEn`, y `pasoDe`
  (l.652-661) lo monta desde `SpecPaso`. La huella de revisión quita `ocurreEn` con `sinOcurreEn`
  (l.643-649), porque lo calcula el back. Las `espera` de un escenario ponen `ocurreEn: null` (l.326).
- Tests: `A.spec`:
  - l.9 y l.62-78: `describe('esAccionDeUsuario')`;
  - l.16 y l.21: los ayudantes `pasoModelo` y `pasoEn`;
  - l.109-277: `construirArbol`.
- Tests: `caso-arbol.spec.ts`:
  - l.25-80: fixtures con `ocurreEn` explícito;
  - l.230-234: la nota «entera».
- Tests: `F/core/spec/modelo.spec.ts` l.492-499 comprueba que la huella no cambia con `ocurreEn`.

**Impacto de la lista larga**

- En el fixture `back/test/fixtures/banco-cuentas/spec.md` (que es también
  `skills/global/human-markdown/references/ejemplo-spec.md`) **no cambia ningún `ocurreEn`**: se ha
  recalculado en los 73 pasos con las dos listas. Los pasos con `pestaña` sin `pulsa` (l.465, 478, 495,
  508, 521, 698 y 709) son primeros pasos y ya ocurren en `pantallas[0]`. Su `spec.json` de referencia sí
  cambia, porque gana `esAccion`.
- En `proyecto-daw/agents_plans/2026-12-07-especificacion-banco/spec.md` cambian de pantalla 9 primeros
  pasos de escenario (l.1267, 1280, 1645, 1659, 1672, 1685, 1712, 1725 y 2083). El de ESC-46 (l.2083,
  «Escribe admin@… pulsando «Entrar» [Trabajador.Entrar] -> P-04») pasaría a ocurrir en P-01, que no
  declara `Trabajador.Entrar`: `build` daría error. Queda fuera de alcance.

**Documentación que habla de la regla**

- `skills/global/human-markdown/references/formato.md`:
  - l.292-297: la regla, con «no diga `pulsa`, `toca` ni `selecciona`»;
  - l.299 y l.328-329: los ejemplos de casos de uso y de escenarios.
- `agents_wiki/human-markdown/back/conversion.md`:
  - l.80-95: la sección «En qué pantalla ocurre un paso», con la lista corta y `ACCION_PANTALLA` (l.87-88);
  - l.150-152: `ocurreEn` en el armado.
- `agents_wiki/human-markdown/back/ADR.md`, ADR-05: l.102 («el front solo lo lee») y l.126 (la regla
  está solo en `pantalla-del-paso.ts`). Las dos ya no se cumplían por `USER_ACT`.
- `agents_wiki/human-markdown/front/arquitectura.md` l.113-115: «En qué pantalla ocurre cada paso no se
  calcula en el front: se lee de `ocurreEn`».

**Comandos**: `cd human-markdown/back && npm run build && npm test && npm run test:e2e`;
`cd human-markdown/front && npx ng build && npx ng test --watch=false`.

## Diseño

### La regla (back)

En `B/pantalla-del-paso.ts`:

```ts
/** Verbos de un paso que es algo que hace la persona en la pantalla en la que está. */
const ACCION_DE_PERSONA = /\b(pulsa|toca|selecciona|elige|escribe|rellena|marca|introduce|pestaña)\b/i;

/** El paso es algo que hace la persona (y no lo que ve o lo que pasa). */
export function esAccionDePersona(texto: string): boolean { return ACCION_DE_PERSONA.test(texto); }
```

- Sustituye a `ACCION_PANTALLA`, que desaparece. `regla` usa `esAccionDePersona(p.text)`.
- Solo valen las palabras tal cual (la forma de la persona del presente, como hoy), sin gerundios ni
  otras formas: «pulsando» no casa.
- La regla de en qué pantalla ocurre un paso no cambia; solo cambia la lista.

### `spec.json`

- Cada paso de un caso de uso, de una alternativa y de un escenario lleva `esAccion: true` si
  `esAccionDePersona(texto)`. Si no, la clave no sale (`limpiar`). Las líneas `espera` no lo llevan.
- Schema: `esAccion` en `$defs.paso`, `{ "const": true }`, con descripción: «El paso es algo
  que hace la persona (pulsa, toca, selecciona, elige, escribe, rellena, marca, introduce, pestaña),
  calculado por el back. Falta si no lo es.». La descripción de `pantalla` (l.312) deja de repetir la
  lista: «-> P-nn: a qué pantalla lleva (o en cuál ocurre, si el paso no es una acción de la persona, ver
  `esAccion`)».
- `SpecPaso` gana `esAccion?: true`, en `B/spec.model.ts` y en `F/api/spec/spec.model.ts`.

### Front

- `Paso` (`F/core/spec/modelo.ts`) gana `esAccion: boolean`, con un comentario como el de `ocurreEn`.
  `pasoDe` pone `!!p.esAccion` y las `espera` (l.326) ponen `false`.
- La huella de revisión ignora `esAccion` igual que `ocurreEn`: se amplía `sinOcurreEn` (y se renombra si
  hace falta, por ejemplo a `sinCalculadoPorElBack`).
- `construirArbol` (`A` l.67) usa `p.esAccion` en vez de `esAccionDeUsuario(p.text)`. Se borran `USER_ACT`,
  `esAccionDeUsuario` y su `describe`. Se actualiza el comentario de l.28-29 para decir que lo calcula el
  back. Las alternativas se siguen dibujando como hoy (sin la regla).
- Un `spec.json` anterior a este cambio no trae `esAccion`, así que todos los pasos se dibujan como «lo que
  se ve» hasta que se regenera. No hay plan B en el front.

## Tareas

- [✅] **Back: la regla.** En `B/pantalla-del-paso.ts`, sustituir `ACCION_PANTALLA` por
  `ACCION_DE_PERSONA`, con la lista larga del Diseño, y exportar `esAccionDePersona(texto)`. `regla` la
  usa, y el comentario de cabecera ya no dice que la lista se copió tal cual del front. En
  `B/pantalla-del-paso.spec.ts`:
  - tests de `esAccionDePersona`: un caso por verbo, mayúsculas, palabra entera («Pulsar», «pulsando» y
    «Repulsado» no casan) y textos que no son acción;
  - para cada verbo nuevo, que un paso con ese verbo y `-> P-nn` ocurre en la pantalla vigente y no en
    `P-nn`.

  Hecho: `npm test` del back pasa (si algún test existente dependía de la lista corta, se ajusta y se dice
  en el resumen).
- [✅] **Back: `spec.json` y schema.** En el armado (`B/markdown-to-spec.service.ts` l.181-196), la función
  `paso` añade `esAccion: esAccionDePersona(p.text) || undefined`, para los pasos, las alternativas y los
  pasos de escenario. Añadir `esAccion` a `SpecPaso` en `B/spec.model.ts` y a `$defs.paso` en
  `back/schema/spec.schema.json`, y cambiar la descripción de `pantalla` (l.312), las dos como dice el
  Diseño. Tests en `B/markdown-to-spec.service.spec.ts`:
  - `esAccion` sale en un paso de acción, en una alternativa y en un paso de escenario;
  - no sale en un paso que no lo es;
  - no sale en `espera`.

  Regenerar el `spec.json` de referencia del fixture `back/test/fixtures/banco-cuentas/` con el build del
  back y revisar el diff: solo debe aparecer `esAccion`, sin ningún cambio de `ocurreEn`. Hecho:
  `npm run build && npm test && npm run test:e2e` del back pasan.
- [✅] **Front: el árbol lee `esAccion`.** Hacer el apartado Front del Diseño:
  - `esAccion?` en `SpecPaso` de `F/api/spec/spec.model.ts`;
  - `esAccion: boolean` en `Paso`, en `pasoDe` y en las `espera` de `F/core/spec/modelo.ts`;
  - la huella ignora `esAccion`;
  - `construirArbol` usa `p.esAccion`;
  - borrar `USER_ACT` y `esAccionDeUsuario`.

  Actualizar los tests:
  - `arbol.spec.ts`: quitar el `describe('esAccionDeUsuario')` y poner `esAccion` en `pasoModelo`, en
    `pasoEn` y en los pasos de acción, para que los casos de `construirArbol` sigan dando lo mismo;
  - `caso-arbol.spec.ts`: `esAccion: true` en los pasos de acción de sus fixtures;
  - `modelo.spec.ts`: la huella no cambia con `esAccion`, y `pasoDe` lo lee.

  Añadir un test de `construirArbol` en el que manda `esAccion` y no el texto: un paso «Ve la lista» con
  `esAccion: true` es una acción, y un «Pulsa Guardar» sin `esAccion` no lo es. Hecho: `npx ng build` y
  `npx ng test --watch=false` pasan, y no queda en `front/src` ninguna regex de verbos sobre el texto de
  un paso (`grep -rn "pulsa|toca" front/src` solo da textos de ayuda).
- [✅] **Formato del skill.** En `skills/global/human-markdown/references/formato.md`:
  - l.292-297: la regla, con la lista larga («salvo que el paso lleve `-> P-nn` y no diga ninguna de
    estas palabras: `pulsa`, `toca`, `selecciona`, `elige`, `escribe`, `rellena`, `marca`, `introduce`,
    `pestaña`…»). Añadir que solo cuentan esas palabras tal cual («pulsando» no cuenta).
  - Revisar que los ejemplos de l.299 y l.328-329 sigan siendo ciertos.
  - En `skills/global/human-markdown/SKILL.md`, si dice algo de la regla, ajustarlo.

  Hecho: lo escrito casa con `pantalla-del-paso.ts` y con el fixture.
- [✅] **Wiki.** Lo que dice la sección Documentación, siguiendo el skill `k-wiki`. Hecho: las páginas
  dicen lo mismo que el código.

## Decisiones

- **Solo el back decide si un paso es una acción de la persona**, con `esAccionDePersona(texto)` en
  `B/pantalla-del-paso.ts`. La misma función sirve para calcular `ocurreEn` y `esAccion`, y el front solo
  lee el resultado. Candidata a ADR: se añade al ADR-05 de `agents_wiki/human-markdown/back/ADR.md`.
- **Se queda la lista larga**: `pulsa, toca, selecciona, elige, escribe, rellena, marca, introduce,
  pestaña`, la del front. Así el árbol se sigue viendo igual y «Escribe X -> P-nn» es algo que la persona
  hace donde está. En el fixture no cambia ningún `ocurreEn`. Candidata a ADR (dentro del ADR-05).
- **Solo las palabras tal cual**, sin gerundios ni otras formas.
- **`esAccion: true`, opcional**: sale solo cuando es verdadero, como las demás claves que `limpiar` quita.
- **Se calcula en todos los pasos** (casos de uso, alternativas y escenarios), como `ocurreEn`. El front
  solo lo usa donde ya decidía con el texto: las alternativas del árbol se dibujan como hoy.
- **La huella de revisión ignora `esAccion`**, como `ocurreEn`: regenerar `spec.json` no da por cambiados
  los casos de uso ya revisados.
- **Un `spec.json` antiguo no tiene plan B en el front**: se regenera. Un plan B volvería a poner la regla
  en dos sitios.
- **Al fixture no se le añaden pasos**: el cambio se prueba con tests unitarios, y del fixture solo se
  regenera su `spec.json` de referencia.

## Documentación

Páginas de `agents_wiki/human-markdown/`:

- `back/conversion.md`:
  - en «En qué pantalla ocurre un paso» (l.80-95): `esAccionDePersona` (con la lista larga, en lugar de
    `ACCION_PANTALLA`) es el único sitio que dice si un paso es una acción de la persona, y la usan la
    regla y el armado;
  - en el armado (l.150-152): cada paso de un caso de uso, alternativa o escenario lleva `esAccion: true`
    si es una acción de la persona; si no, la clave no sale; las `espera` no lo llevan;
  - si la `description` de la página nombra `ocurreEn`, añadir `esAccion`.
- `front/arquitectura.md` (l.113-115): tampoco se decide en el front si un paso es una acción de la
  persona: se lee de `esAccion`.
- `comun/api.md`: nada (no describe los pasos de `spec.json`).
- `back/ADR.md`, ADR-05: se reescribe para añadir la regla de la acción. Cambios propuestos:
  - **Decisión**, después de «…el front solo lo lee.»: «Lo mismo con si un paso es algo que hace la
    persona: lo decide solo el back, con `esAccionDePersona` y la lista `pulsa, toca, selecciona, elige,
    escribe, rellena, marca, introduce, pestaña` (solo esas palabras tal cual), y lo escribe en cada paso
    como `esAccion`. Con ella se calcula también `ocurreEn`.»
  - **Alternativas descartadas**, una línea más: «Quedarse con la lista corta (`pulsa, toca,
    selecciona`), la que tenía el back: el árbol del caso de uso, que usaba la larga, dejaría de dibujar
    como acciones los pasos de escribir, elegir o cambiar de pestaña.»; y otra: «Que el front deduzca del
    texto si un paso es una acción cuando `spec.json` no trae `esAccion`: es la regla en dos sitios; un
    `spec.json` antiguo se regenera.»
  - **Consecuencias**: «La regla de en qué pantalla ocurre un paso y la de si es una acción de la persona
    están solo en `conversion/pantalla-del-paso.ts`. Al pasar a la lista larga, algunos pasos de las
    especificaciones que ya existían cambian de pantalla (los que tienen `-> P-nn` y uno de los verbos
    nuevos, sin `pulsa`, `toca` ni `selecciona`) y pueden dejar de pasar `build`.»

## Dudas pendientes

Ninguna.

## Descartado

- **Quedarse con la lista corta** (`pulsa|toca|selecciona`): el árbol dibujaría como «lo que se ve» los
  pasos de escribir, elegir o cambiar de pestaña, y estos dejarían de abrir la pestaña.
- **Añadir gerundios u otras formas** («pulsando»…): cambia el dibujo actual y obliga a decidir cada forma.
- **`esAccion` siempre presente** (`true` o `false`): rompe la costumbre de quitar lo vacío y hace crecer
  el JSON.
- **`tipo: accion | sistema`**: hoy solo habría dos valores.
- **Calcularlo solo en los pasos de los casos de uso**: el dato quedaría a medias respecto a `ocurreEn`.
- **Dejar el nombre `ACCION_PANTALLA`**: ya no dice lo que es.
- **Que el front use su regex como plan B** con un `spec.json` sin `esAccion`: es la regla en dos sitios.
- **Que la huella de revisión cuente `esAccion`**: al regenerar, todos los casos de uso con acciones
  saldrían como cambiados.
- **Añadir al fixture un paso que cambie con la lista larga**: obliga a revisar sus pantallas y escenarios;
  basta con los tests unitarios.

## Fuera de alcance

- Adaptar `proyecto-daw/agents_plans/2026-12-07-especificacion-banco/spec.md`. Con la lista larga, 9
  primeros pasos de escenario cambian de pantalla y ESC-46 (l.2083) deja de pasar `build`, porque P-01 no
  declara `Trabajador.Entrar`.
- Que la app avise cuando carga un `spec.json` desfasado, sin `esAccion`, `ocurreEn` ni `acciones` (el
  problema 2 que se quitó de `problemas.md`).
- Que las alternativas del árbol pasen por la regla de la acción.
- `pestanaDelPaso` y `objetivosDelPaso` del árbol, que leen el texto del paso con los nombres de la
  especificación, no con verbos.
- Publicar una release `hm-v*` con el cambio.
