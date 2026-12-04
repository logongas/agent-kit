---
type: tecnico
title: El contrato con los agentes (paquete agent)
description: Qué hay que respetar al tocar los esquemas JSON de los agentes y sus structs (todo required, vacíos explícitos, if con required, la plantilla de decidir-fase), cómo se comporta jsonschema/v6 y qué falta comprobar de --json-schema.
tags: []
sources:
  - resource: /software-factory/engine/internal/agent/
  - resource: /agents_plans/2026-12-03-software-factory-go/arquitectura.md
  - resource: /agents_plans/2026-12-03-software-factory-go/especificacion.md
  - resource: ADR.md
---

# El contrato con los agentes (paquete `agent`)

Qué recibe y qué devuelve cada tipo de agente está en especificación §4.3-4.6 y arquitectura §3.6;
el contrato en sí son los esquemas de
[`/software-factory/engine/internal/agent/schemas/`](/software-factory/engine/internal/agent/schemas/)
(ver `doc.go`). Aquí va lo que no se ve ahí.

## Reglas al tocar los esquemas y los structs

- **Un fichero por tipo y versión** (`<tipo>.v1.json`), aunque dos tipos tengan el mismo esquema:
  `respuestas-dudas` y `respuestas-cerrar` son iguales salvo el `title` y se cambian a la vez
  (ADR-14 de [ADR.md](ADR.md)).
- **Todas las propiedades de todos los objetos son `required`**, salvo `opciones[].recomendada`;
  los vacíos se escriben explícitos (`[]`, `""`) y el `informe` de `fusionar` no admite `version`
  (ADR-16). Un campo nuevo entra en `required` salvo que haya un motivo como el de `recomendada`.
- **Cada `if` lleva `required`** de la propiedad que mira (`"if": {"required": ["fase"], …}`): sin
  él, el `if` se cumple cuando falta la propiedad y salen errores contradictorios.
- **Los `testdata/<tipo>.valid.json` no pueden llevar `"recomendada": false`**: el `omitempty` del
  struct lo quita al volver a codificar y la prueba de ida y vuelta falla. Lo mismo para cualquier
  campo `omitempty` que se ponga a su valor cero.
- **La plantilla de `decidir-fase`** lleva `"enum": "__FASES__"` (entre comillas, para que el
  fichero siga siendo JSON válido) y `Schema` lo sustituye como texto por la lista de fases. El
  hueco tiene que aparecer una sola vez en el fichero, y el fichero se escribe pensando en que lo
  lee el agente en el sandbox tal cual (ADR-15).
- **El título de `Humano` va anclado y el `not` de `Pendiente` no**: con `Humano` la primera línea
  es exactamente `### Falta algo en tu respuesta`; con `Pendiente` se rechaza todo lo que empiece
  por ese texto, aunque siga la línea. No se «arregla» anclando el `not` (ADR-18).
- **El `motivo` de `decidir-fase`** lo comprueba el esquema (`minLength: 1`) y Go solo mira que sea
  de una línea. Un motivo solo de espacios pasa (ADR-19).
- **El error de validación no se reformatea**: se envuelve tal cual (ADR-17).

## `entrada.json`

- `Comments`, `RoundInput.Replies` y `DevInput.Issues` a `nil` salen como `null`, no como `[]`. Si
  el agente tiene que ver una lista vacía, quien monta el `Input` (`factory`) la crea vacía.

## Cómo se comporta `jsonschema/v6`

- Un campo de más se informa en el objeto padre, no en el campo: `at '/informe': additional
  properties 'version' not allowed`, no `at '/informe/version'`.
- El error es multilínea y ya nombra el campo (`at '/fase': …`). En el log no rompe la línea porque
  el handler escapa los saltos (ADR-09).
- La URL con la que se añade el esquema es `esquemas:///<tipo>.v1.json`. Con una ruta relativa la
  biblioteca la convierte en `file://<cwd>/…` y esa ruta del host acaba en el mensaje de error.
- Trae los metaesquemas (draft 2020-12) dentro: compilar no necesita red.

## A comprobar en las tareas 07 y 22

- Que el `--json-schema` de Claude Code acepta `if/then`, `allOf`, `not` y `pattern` (especificación
  §4.4). Si no, los esquemas tienen que cambiar.
- Que existe `--json-schema` y Claude Code hace corregir al modelo un campo `required` que falta. Si
  hay que usar la alternativa del fichero de salida (especificación §4.4), hay que revisar ADR-16.

## Cómo se prueba

```bash
go test ./engine/internal/agent/...
```

Cada tipo tiene un ejemplo válido en `testdata/<tipo>.valid.json` (los de especificación §4.6) que
pasa el esquema, se decodifica al struct y, codificado otra vez, sale igual: es lo que comprueba que
esquema y struct no se separan. Al cambiar un esquema o un struct se cambia también su ejemplo.
