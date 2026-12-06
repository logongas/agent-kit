---
name: do-programar
description: Programa una tarea de principio a fin, con su verificación y sus tests, hasta que todo pasa. Usar cuando se pida programar o implementar una tarea.
argument-hint: "[texto de la tarea o ruta de un .md con la tarea]"
---

# /do-programar [tarea]

Hace **una** tarea de programación de principio a fin: programarla, comprobar que lo hecho es lo que pide la tarea,
escribir sus tests y pasarlos, y volver a programar con la lista de fallos hasta que no quede ninguno o se agoten las
vueltas.

Cada paso lo hace un **subagente independiente** (`general-purpose`), nuevo en cada vuelta. Sus instrucciones están en
la carpeta `subagents/` de este skill, un fichero por subagente:

| Subagente      | Fichero                                                      | Qué hace                                          | Toca ficheros                                |
|----------------|--------------------------------------------------------------|---------------------------------------------------|----------------------------------------------|
| Programar      | [`subagents/programar.md`](subagents/programar.md)           | Programa la tarea o arregla lo que dice el JSONL  | Sí: código y, si el fallo es del test, tests |
| Verificar      | [`subagents/verificar.md`](subagents/verificar.md)           | Comprueba que lo programado coincide con la tarea | **No**                                       |
| Escribir tests | [`subagents/escribir-tests.md`](subagents/escribir-tests.md) | Escribe los tests de la tarea                     | Sí: solo tests                               |
| Probar         | [`subagents/probar.md`](subagents/probar.md)                 | Compila y pasa los tests y diagnostica cada fallo | **No**                                       |

Verificar y Probar devuelven un **JSONL** (ver «El JSONL de problemas»): una línea por cosa a arreglar.

**Nunca se toca la wiki** del proyecto, ni aquí ni en los subagentes: se lee, pero la actualiza quien lanzó la tarea
(el paso 4 de `do-plan-aplicar`) o el usuario.

## 1. La tarea

- **Con argumento**: si es la ruta de un fichero que existe, la tarea es su contenido (si es un plan con varias tareas,
  preguntar con `AskUserQuestion` cuál). Si no, la tarea es el texto del argumento.
- **Sin argumento**: pedir la tarea en texto y esperar.
- Si la tarea no es de programar (documentar, investigar, configurar algo fuera del código), decirlo y parar.
- Si la tarea tiene una duda que solo puede resolver el usuario (qué hacer en un caso, dónde va algo, qué
  comportamiento se quiere), preguntarla **antes** de empezar, con `AskUserQuestion` y la respuesta recomendada la
  primera. Lo que tenga una respuesta obvia se decide y se dice en el resumen final. Los subagentes no preguntan: todo
  lo que necesiten tiene que ir ya resuelto en su prompt.

## 2. Preparar

Lo hace el agente principal, sin subagentes:

- Leer las instrucciones del proyecto (`AGENTS.md`, `CLAUDE.md`) y, si el proyecto tiene wiki, cargar el skill `k-wiki`
  y leer las páginas que afecten a la tarea (arquitectura, convenciones, cómo se compila y se prueba).
- Averiguar **cómo se compila y cómo se pasan los tests** (wiki, `package.json`, `pom.xml`, `Makefile`...) y apuntarlo
  como los **comandos de prueba**. Si el proyecto no tiene tests ni forma de pasarlos, preguntar al usuario si se
  monta o se para.
- Redactar el **contexto común** que llevará cada subagente: la tarea tal cual, las decisiones tomadas en el paso 1,
  las instrucciones del proyecto y páginas de la wiki que debe leer (rutas), los ficheros relevantes que se conozcan y
  los comandos de prueba.
- **Línea base**: lanzar el subagente Probar con `modo: línea base` para saber qué falla **antes** de tocar nada. Lo que
  devuelva son fallos ajenos a la tarea: se guardan y se pasan a cada Probar posterior para que no los cuente. Si el
  proyecto ni siquiera compila, parar y decirlo (no se programa sobre una base rota).

## 3. Lanzar un subagente

Un subagente no ve esta conversación. Su prompt es:

1. «Lee y sigue las instrucciones de `~/.claude/skills/do-programar/subagents/<fichero>.md`.»
2. Los **datos** que pide la sección «Lo que recibes» de ese fichero, cada uno con su título: el contexto común y lo
   propio de la vuelta (número de vuelta, JSONL de la vuelta anterior, ficheros cambiados...).

Al volver, si un subagente devuelve un JSONL que no se puede leer (una línea que no es JSON o le faltan campos), se le
pide que lo repita con `SendMessage`; no se adivina.

## 4. El bucle

Cada vuelta, por este orden:

1. **Programar**. En la vuelta 1, con la tarea. Desde la vuelta 2, con la tarea **y el JSONL de la vuelta anterior**,
   para que arregle cada línea (en el código o en el test, según su campo `culpable`). Devuelve los ficheros que ha
   cambiado, qué ha hecho con cada problema y si compila. Si dice que **no compila**, su error es el problema de la
   vuelta (`origen: "compilar"`, `culpable: "codigo"`) y se salta directamente a **Decidir**.
2. **Verificar**, con la tarea, los ficheros cambiados y el `git diff`. Si devuelve **algún problema**, esos son los
   problemas de la vuelta y se salta directamente a **Decidir**: no se escriben ni se pasan tests sobre código
   que se va a cambiar.
3. **Escribir tests**, con la tarea y los ficheros cambiados. En las vueltas siguientes completa los tests que falten
   por lo que se haya cambiado, sin rehacer los que ya hay. Si dice que **no compila**, su error es el problema de la
   vuelta (`origen: "compilar"`, `culpable: "test"`) y se salta directamente a **Decidir**.
4. **Probar**, con los comandos de prueba y los fallos de la línea base. Su JSONL son los problemas de la vuelta.
5. **Decidir**, con los problemas de la vuelta (de quien sea):
   - **Si hay alguno**: se empieza otra vuelta, es decir, se vuelve al punto 1 (Programar) con ese JSONL.
   - **Si no hay ninguno**: la tarea está hecha. Se sale del bucle y se pasa a «5. Al terminar».

### Ir contando los fallos

El usuario sigue el trabajo desde la consola, pero no ve lo que dicen los subagentes: solo ve lo que **escribe el
agente principal como texto** (no dentro de una herramienta). Por eso, cada vez que vuelve **Verificar** o **Probar**,
el principal escribe sus fallos, uno por línea, sacados de su JSONL:

```
Vuelta 2 · Probar → 3 fallos
  T1 código  src/precio.ts:42       calcularTotal no aplica el IVA
  T2 test    src/precio.spec.ts:18  espera un error con cantidad 0 y la tarea dice que devuelve 0
  T3 código  src/precio.ts:57       redondea antes de sumar
```

Si no hay ninguno: `Vuelta 3 · Probar → 0 fallos`.

Si Programar o Escribir tests devuelven que no compila tras sus 3 intentos, también se escribe, con el error debajo:

```
Vuelta 2 · Programar → no compila tras 3 intentos
  src/precio.ts:42  Cannot find name 'iva'
```

Si un fallo ya salió en la vuelta anterior (mismo fichero y misma causa), se marca al final de su línea con
`(se repite)`: es la señal de que el bucle se ha atascado.

En el resumen final va una tabla con los fallos de cada vuelta:

| Vuelta | Verificar   | Probar               |
|--------|-------------|----------------------|
| 1      | 2 (falta 2) | —                    |
| 2      | 0           | 3 (código 2, test 1) |
| 3      | 0           | 0                    |

El número de fallos va repartido por `culpable`, y `—` es que ese paso no se lanzó en esa vuelta (Verificar encontró
fallos y no se pasaron los tests). Si la vuelta se cortó porque Programar o Escribir tests no consiguieron compilar,
en la casilla del primer paso que no se lanzó va `no compila (Programar)` o `no compila (Escribir tests)`.

### Máximo de vueltas

El subagente Programar se lanza **como mucho 10 veces** en total. Antes de lanzarlo, si ya se ha lanzado 10 veces, no
se lanza: se sale del bucle sin terminar y se pasa a «5. Al terminar».

## 5. Al terminar

- **Si ha terminado bien**: repasar el `git diff` completo (que no haya cambios fuera de la tarea, tests borrados o
  debilitados, ni código de depuración olvidado).
- **Si se ha parado sin terminar**: no se deshace nada; se deja el código como está para que el usuario lo vea.
- **Nunca se hace commit**: si ha terminado bien, sugerir `do-git-commit`.

Resumen para el usuario:

- Qué se ha hecho y en qué ficheros, y qué tests se han añadido.
- La tabla de vueltas y por qué se ha parado.
- Si no ha terminado: el JSONL de la última vuelta explicado en texto (qué falla, dónde y qué se recomienda).
- Las decisiones tomadas sin preguntar, lo que se haya visto fuera del alcance de la tarea y los fallos de la línea
  base, que ya estaban antes.

## El JSONL de problemas

Lo devuelven Verificar y Probar, dentro de un bloque ` ```jsonl `. Una línea por problema, cada una un objeto JSON con:

| Campo | Valor |
|---|---|
| `id` | Identificador corto y estable del problema (`"V1"`, `"T3"`...). |
| `origen` | `"verificar"`, `"compilar"` o `"test"`. |
| `culpable` | `"codigo"` (falla la funcionalidad), `"test"` (el test está mal escrito o no coincide con la tarea) o `"falta"` (algo que la tarea pide y no está hecho). |
| `fichero` | Ruta desde la raíz del repositorio. |
| `linea` | Número de línea, o `null`. |
| `problema` | Qué pasa, con el mensaje de error si lo hay. |
| `arreglo` | Qué hay que cambiar, en concreto. |

```jsonl
{"id":"T1","origen":"test","culpable":"codigo","fichero":"src/precio.ts","linea":42,"problema":"calcularTotal no aplica el IVA: esperado 121, recibido 100","arreglo":"Multiplicar por (1 + iva) antes de redondear"}
{"id":"T2","origen":"test","culpable":"test","fichero":"src/precio.spec.ts","linea":18,"problema":"El test espera que lance error con cantidad 0, pero la tarea dice que devuelve 0","arreglo":"Cambiar el test para que espere 0"}
```

Si no hay ningún problema, el bloque va vacío.
