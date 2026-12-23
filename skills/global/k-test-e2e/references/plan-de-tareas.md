# Las fases de e2e de un plan de tareas

Lo lee quien escribe un plan de tareas con tests e2e (`/do-plan`) y quien aplica un plan con fases
de e2e (`/do-plan-aplicar`, `do-test-e2e-reparar-todos`). Para saber qué hace cada skill que lanzan
los checks, ver [`skills.md`](skills.md).

## Dónde van

Las fases de e2e van **al final del mismo plan de tareas** que implementa la funcionalidad (una
especificación da un solo plan de tareas, y `/do-plan-aplicar` aplica las fases seguidas). Se
escriben **siempre en fases** (`tareas-001.md`, `tareas-002.md`...), porque son muchos checks.
Orden: **primero se depuran todos los escenarios y después se crean todos los tests**.

## La plantilla

```
Fase: preparar (solo si el proyecto aún no tiene e2e)
- [ ] Preparar el proyecto para tests e2e, en <carpeta de los e2e>
- [ ] Actualizar la wiki (carpeta de los tests y config)

Fase: depurar la app
- [ ] Depurar ESC-01 de <fichero de escenarios> → <carpeta>/test-001-alta.guion.md
- [ ] Depurar ESC-02 de <fichero de escenarios> → <carpeta>/test-002-....guion.md
- [ ] ...
- [ ] Comprobar: just build, just test-offline-fast y, levantando la app si hace falta, just test-online-slow
- [ ] Actualizar la wiki

Fase: crear los tests
- [ ] Crear <carpeta>/test-001-alta.spec.ts
- [ ] Crear <carpeta>/test-002-....spec.ts
- [ ] ...
- [ ] Suite: levantar la app si hace falta y just test-online-slow
- [ ] Actualizar la wiki
```

### Cómo se escribe

- **Cada check es una línea con un título y, debajo, su explicación sin check**, como en cualquier plan
  de `/do-plan`: la plantilla de arriba muestra solo las líneas de los checks. Debajo de cada una va,
  sangrada, la explicación de la tarea (la ruta del skill, los datos con que se lanza y cómo se sabe
  que está hecha), sin `- [ ]`: `/do-plan-aplicar` hace una vez la tarea con el título y su explicación.
- **Un check por escenario** al depurar y otro al crear su test. Cada uno lanza el skill sobre ese
  escenario (o su test), y `/do-plan-aplicar` lo marca, así el progreso se ve en el plan y en
  agent-progress:

  | Check | Lanza | Con |
  |---|---|---|
  | Depurar ESC-NN | `do-test-e2e-depurar` | El fichero de escenarios, el `ESC-nn` y la ruta del `.guion.md` de destino |
  | Crear `<test>.spec.ts` | `do-test-e2e-crear` | La ruta del `.guion.md` (el `.spec.ts` se escribe junto a él) |

  El check de depurar lleva escritos esos tres datos (fichero de escenarios, `ESC-nn` y destino),
  para que se entienda solo. El de crear lleva la ruta del `.spec.ts` (el `.guion.md` es el mismo
  nombre base con la extensión `.guion.md`). La ruta del fichero de escenarios se escribe como en
  cualquier plan (con `/` inicial si parte de la raíz del repositorio).
- **La fase «preparar» solo se escribe si el proyecto aún no tiene e2e**: sin `playwright.config.*`,
  sin `@playwright/test` o sin `seed.spec.ts` y `fixtures.ts`. Lo comprueba quien escribe el plan
  leyendo el proyecto. El check lleva la **carpeta de los e2e** (la que contiene las subcarpetas de
  tests y donde van `seed.spec.ts` y `fixtures.ts`). Cómo se prepara, en [`preparar.md`](preparar.md).
- **El check de comprobar** acaba la fase de depurar: que lo corregido no ha roto nada. Lanza
  `just build`, `just test-offline-fast` y la suite e2e que ya había, con `just test-online-slow`.
  Si `test-offline-fast` no está implementada (falla con «no está implementado»), se salta. Si
  falla `build` o los tests de `test-offline-fast`, ❌ y el plan se para, como cualquier check.
- **Los checks que pasan la suite levantan antes la app si hace falta** (ver [`app.md`](app.md)),
  porque `test-online-slow` nunca la arranca: así el plan se puede retomar en ese check con la app
  parada.
- **Los checks no llevan la URL**: cada skill la pide a `just info`. Así el mismo plan vale en otra
  máquina, en otro worktree o con otro `.env`.
- **Las tareas «Actualizar la wiki»** escriben dónde están los tests y el config del proyecto, con
  `k-wiki`. La wiki **no** lista los tests ni dice qué prueba cada uno (para eso está la carpeta de
  los tests) y **no** dice cómo se arranca la app ni su URL: eso es el `justfile`.

### La carpeta de los tests y los nombres

- **`<carpeta>` la decide quien escribe el plan de tareas** y va escrita en los checks. La primera
  vez que el proyecto tiene e2e, la elige él, donde la arquitectura de la app diga que van los
  tests e2e; las siguientes, la que diga la wiki del proyecto.
- Los tests se organizan en **subcarpetas, una por fichero de escenarios**, nunca todos juntos.
  `<carpeta>` de los checks es esa subcarpeta, y quien escribe el plan le da **un nombre que dé
  sentido a todos los tests que van dentro** (por ejemplo, `comunidades-autonomas`).
- **El plan de tareas no asigna números**: el nombre de cada test es `test-NNN-<slug>`, con `NNN` el
  número del `ESC-nn` a tres cifras (`ESC-07` → `test-007-<slug>`). Como el `ESC-nn` es único
  dentro de un fichero de escenarios y cada fichero tiene su carpeta, el nombre no se repite dentro
  de una carpeta. El `<slug>` es corto, en minúsculas y con guiones.

## Los estados de los checks

El estado de cada check se lee en el plan y lo confirman los ficheros, con las marcas de
`/do-plan-aplicar` (`[ ]`, `[✅]` y `[❌]`), sin ninguna nueva:

| Check | `[✅]` | `[❌]` |
|---|---|---|
| Depurar | Existe su `.guion.md` | No hay `.guion.md` |
| Crear | Existe su `.spec.ts`, verde y verificado | No hay `.spec.ts` |
| Reparar | Reparado, ya pasaba, o borrado con el visto bueno del verificador | No reparado |

- **Solo se deja lo que ha salido bien**: si `depurar` acaba mal, borra el `.guion.md`; si `crear`
  acaba mal, borra el `.spec.ts`. Así ningún test a medias rompe la suite y los ficheros nunca
  contradicen al plan. Lo que el corrector haya cambiado en el código no se deshace: la persona lo
  ve en el diff.
- **Si un escenario no se consigue depurar o su test crear, ❌ y el plan se para**, como cualquier check de
  `/do-plan-aplicar`: no se sigue con los demás. La persona lee el motivo, lo arregla (el
  código, o el escenario si estaba mal pedido), vuelve a dejar ese check como `- [ ]` y vuelve
  a aplicar el plan, que sigue donde se quedó. Con un check en ❌, `/do-plan-aplicar` no hace nada.
- **Si un check de la suite falla por un test anterior** (la funcionalidad nueva lo ha dejado
  desfasado o ha roto algo), también ❌. El check de la suite no repara solo: la persona lanza
  `/do-test-e2e-reparar-todos`, revisa qué se ha dado por desfasado, vuelve a dejar ese check como
  `- [ ]` y vuelve a aplicar el plan, que lo repite.

## `do-test-e2e-reparar-todos`

Escribe él mismo un plan de tareas, con las mismas marcas y estados:

- un `tareas.md` nuevo en la carpeta de planes (la ruta la da `planes.py nueva`), con un check por
  cada `.spec.ts` que falla («Reparar `<fichero>`», que lanza `do-test-e2e-reparar`) y uno final
  con `just test-online-slow`;
- lo aplica con `/do-plan-aplicar`. Un test que no se consigue reparar para el plan; se retoma
  dejando su check como `- [ ]` y volviendo a aplicarlo.

## Sin plan

La persona puede hacer lo mismo a mano, sin plan:

1. Escribe los escenarios con el formato de [`formato.md`](formato.md), donde quiera (en un
   `spec.md` o en un fichero suelto; no tiene por qué haber un plan).
2. Pide preparar el proyecto si hace falta (el agente sigue [`preparar.md`](preparar.md)).
3. Lanza ella `do-test-e2e-depurar` y después `do-test-e2e-crear`, escenario a escenario y en ese orden,
   eligiendo la carpeta de cada `.guion.md` (el número es el del `ESC-nn`).

Sin plan no hay progreso en agent-progress ni se retoma donde se quedó.
