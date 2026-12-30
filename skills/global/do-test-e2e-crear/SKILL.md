---
name: do-test-e2e-crear
description: Crea el .spec.ts de UN test e2e a partir de su .guion.md (el que dejó do-test-e2e-depurar) - un subagente generador lo escribe junto al .guion.md manejando la app con playwright-cli; el skill lo ejecuta solo, comprueba que sabe fallar (invierte su última aserción y espera rojo), un subagente verificador distinto comprueba que es fiel al .guion.md, y lo ejecuta junto a los demás tests de su carpeta; si algo falla vuelve a lanzar el generador con el motivo, hasta 3 intentos. Acaba bien (✅) cuando existe el .spec.ts, verde y verificado; acaba mal (❌) si se agotan los intentos, y entonces borra el .spec.ts. Nunca toca el código de la app ni el .guion.md. Argumento - la ruta del .guion.md (test-NNN-<slug>.guion.md). Lo lanza normalmente un check de un plan de tareas con fases de e2e, y la persona también a mano. Usar cuando se pida crear el test e2e de un .guion.md o escribir un .spec.ts.
argument-hint: "<ruta del .guion.md (test-NNN-<slug>.guion.md)>"
---

# /do-test-e2e-crear <.guion.md>

Crea el `.spec.ts` de **un** test e2e a partir de su `.guion.md`, y deja el test escrito, verde, capaz de fallar y fiel al
`.guion.md`.

El skill es el **orquestador**: carga el conocimiento, asegura la app, lanza los subagentes (el **generador** y el
**verificador**, cada uno un subagente `general-purpose`), ejecuta los tests y decide. No escribe el `.spec.ts` él mismo.

Las órdenes de este skill son de bash: en Windows, lánzalas con la herramienta Bash (Git Bash), no con PowerShell.

**Nunca toca el código de la app** (cuando se crea, la app ya está depurada: si el test falla, el problema está en el test y
se vuelve a crear, no se «sana»), ni el `.guion.md`, ni los escenarios, ni el `justfile` ni `scripts/`, y **no
hace commits** (ni él ni sus subagentes): el `.spec.ts` lo commitea la persona o el plan.

## Argumento

| Argumento | Ejemplo |
|---|---|
| La ruta del `.guion.md` | `front/e2e/alumnos/test-001-alta.guion.md` |

- La ruta es relativa a la **raíz del proyecto** (donde está el `justfile`), que es la carpeta desde la que se lanza el skill, o
  absoluta. En lo que sigue, `<proyecto>` es la ruta absoluta de esa raíz.
- Si falta el argumento, el fichero no existe o no acaba en `.guion.md`, no hace nada y dice qué falla (❌). No borra nada.
- El `.spec.ts` que se crea es el que dice el `**File:**` del `.guion.md` (`test-NNN-<slug>.spec.ts`, junto a él). Si ya
  existe, es de un intento anterior: el generador lo sobrescribe.

## 1. Cargar lo necesario

1. Carga los skills `k-test-e2e` y `k-just` (con la herramienta `Skill`; si no están en la lista de skills, lee y sigue
   `~/.claude/skills/<skill>/SKILL.md`). No cargues `playwright-cli`: el navegador lo maneja el generador.
2. Lee de `references/` de `k-test-e2e` (en `~/.claude/skills/k-test-e2e/references/`), como dice su `SKILL.md` para crear:
   `skills.md`, `app.md`, `ficheros.md` y `reglas-skills.md`. Las reglas del generador y las del verificador las leen ellos, no tú.
3. Lee el `.guion.md`: de él sacas la ruta del **Seed** y la del **File** (el `.spec.ts`), relativas a la raíz del proyecto.
4. Anota el commit actual (`git rev-parse HEAD`) para el aviso final si algún subagente ha commiteado.
5. **Localiza el config** sin escribir nada: el `playwright.config.ts` está en la carpeta de los e2e (la que contiene la
   subcarpeta del `.guion.md`) o por encima (`ficheros.md`). Léelo para saber **qué variable de entorno lee para la URL de la
   app** (`app.md`). Si no hay seed ni config, o el seed del `.guion.md` no existe, el proyecto no está preparado para e2e: acaba
   mal (❌), diciendo que hay que prepararlo (`preparar.md`). Todavía no ha empezado ningún generador, así que no borra nada.
6. **Crea una carpeta temporal** con `mktemp -d` y apunta su ruta: es `<tmp>` en lo que sigue (cada llamada a Bash es un shell
   nuevo: escribe siempre la ruta entera). Ahí dejan su informe los subagentes. Se borra al acabar, salga como salga.

## 2. Asegurar la app

Lo dice `app.md`, con `k-just`: desde `<proyecto>`, `just info`.

- Si **todos** los servicios que lista tienen `running` verdadero, úsala tal cual.
- Si no, `just start` (vuelve cuando la app responde).
- Si `just` no está instalado, `info` o `start` fallan o están `sin_implementar`, **acaba mal (❌)** diciéndolo, sin intentar
  arrancar la app de otra forma (ver el paso 5).

La URL de la app **no se escribe en ningún fichero ni en el prompt del generador**: se saca de `just info` cada vez que se
ejecuta un test (`app.md`: `services.front.url`, o `services.back.url` si no hay `front`).

## 3. Los intentos

Un **intento** es un generador y las cuatro comprobaciones que le siguen. **Como máximo 3 intentos.** Un intento acaba bien si
pasan las cuatro; en cuanto una falla, el intento acaba mal con su motivo y, si quedan intentos, se lanza otro generador con ese
motivo (3.1). Al **primer** fallo de la comprobación no se sigue con las demás.

### 3.1 El generador

Lanza un subagente `general-purpose` y espéralo, como dice «Lanzar un subagente y esperarlo» de `reglas-skills.md` (vale para los
dos). Plantilla:

```
Eres el GENERADOR de do-test-e2e-crear. Escribes el .spec.ts de UN test e2e a partir de su .guion.md, manejando la app con
playwright-cli. No arreglas la app ni cambias el .guion.md.

Proyecto (raíz, donde está el justfile): <proyecto>
.guion.md (lo que la app HACE y lo que hay que comprobar; solo para leerlo, no lo toques): <ruta absoluta del .guion.md>
.spec.ts que tienes que escribir: <ruta absoluta del .spec.ts>   (si ya existe, es de un intento anterior: arréglalo o reescríbelo)
Seed: <ruta absoluta del seed.spec.ts>   ·   Config de Playwright: <ruta absoluta de playwright.config.ts>
<Solo a partir del segundo intento:>
Intento <n> de 3. El anterior falló así (arréglalo, sin relajar ninguna aserción):
<el motivo: la salida de Playwright que falla, o lo que dijo el verificador, o «el test seguía en verde con la última aserción invertida: no comprueba nada»>

Antes de nada:
1. Carga los skills k-test-e2e y playwright-cli con la herramienta Skill (si no están en la lista, lee y sigue
   <HOME>/.claude/skills/<skill>/SKILL.md). Carga también k-just.
2. Lee de <HOME>/.claude/skills/k-test-e2e/references/: reglas-generador.md (tus reglas: síguelas todas),
   playwright-cli.md (el mecanismo de playwright-cli que funciona: manda sobre lo que diga el skill playwright-cli),
   ficheros.md (el formato del .guion.md y dónde va cada fichero), app.md y preparar.md (para fixtures.ts).
3. Lee tu .guion.md entero.

Qué haces: la app se usa con `just` desde la raíz del proyecto (app.md): mira `just info` y, si no está todo en running,
`just start`; la URL es la de just info. Recorre la app con playwright-cli como dice playwright-cli.md (lanzas el seed con
--debug=cli, te enganchas, pause-at/step-over y no resume, -s=tw-XXXX en todas las órdenes, snapshot tras recargar, resume al
acabar) siguiendo los pasos del .guion.md, y escribe el .spec.ts en la ruta de arriba con las reglas del generador. Cuando creas
que está, ejecútalo tú una vez para comprobarlo, como dice app.md («Ejecutar un test suelto»), con tu propio --output.

Límites: no cambies código de la app, ni el .guion.md, ni los escenarios, ni el justfile ni scripts/, ni crees otros ficheros que el
.spec.ts (los temporales que crees, bórralos); no pares la app; no hagas commits (ni git add); no hagas preguntas a la persona:
lo que no esté claro, anótalo en tu respuesta.

Devuelve, al acabar, EXACTAMENTE esto:
- Si has podido escribir el .spec.ts o no. Si no (no sale la sesión tw-XXXX, el seed falla, la app no responde, el .guion.md
  no se corresponde con lo que ves...), di por qué y qué has visto en el log.
- La ruta del .spec.ts y, en pocas líneas, qué comprueba y qué trampas has resuelto.
- Confirmación de que no queda ningún proceso tuyo vivo (comprueba con ps que no queda ninguna sesión de playwright-cli tuya).
```

Al volver, si dice que **no ha podido** escribir el `.spec.ts`, o este no existe, el intento acaba mal con ese motivo.

### 3.2 Ejecutarlo solo

Lo dice `app.md` («Ejecutar un test suelto»): desde la carpeta del `playwright.config.ts`, con la URL de `just info` en la
variable que lea el config, `PLAYWRIGHT_HTML_OPEN=never` y **su propio `--output`** (una carpeta temporal nueva, que se borra al
acabar):

```bash
cd <carpeta del playwright.config.ts>
salida=$(mktemp -d)
<VARIABLE>=<url de just info> PLAYWRIGHT_HTML_OPEN=never pnpm exec playwright test <el .spec.ts> --output="$salida"
rm -rf "$salida"
```

Si sale con un código distinto de 0, el intento acaba mal: el motivo es lo que dice Playwright (el paso y la aserción que fallan).

### 3.3 Comprobar que sabe fallar

Un test en verde no prueba que compruebe algo. Con el test en verde:

1. Guarda una copia del `.spec.ts` **fuera de la carpeta de los tests** (`copia=$(mktemp)` y `cp`).
2. Cambia **la última aserción** del `.spec.ts` por la contraria (`toBeVisible` por `not.toBeVisible`, `toHaveText('x')` por
   `not.toHaveText('x')`, `toHaveCount(1)` por `toHaveCount(0)`...). Si el test acaba en un `afterEach`, la última aserción es
   la última del cuerpo del test, no la de la limpieza.
3. Ejecútalo como en 3.2 y **espera rojo**.
4. **Restaura el `.spec.ts` desde la copia** (`cp "$copia" <el .spec.ts>`) y borra la copia, **pase lo que pase en el paso
   anterior** (también si la ejecución se ha interrumpido). Comprueba que la restauración es idéntica (`cmp`).

Si sigue en verde, el intento acaba mal: «el test no comprueba nada: con su última aserción invertida seguía en verde». Que dé
rojo es lo esperado y no cuenta como fallo del test (tampoco para «dos fallos seguidos»).

### 3.4 El verificador

Lanza un subagente `general-purpose`, **distinto del generador** (uno nuevo, que no ve nada de su trabajo), y espéralo
igual. Plantilla:

```
Eres el VERIFICADOR de do-test-e2e-crear. Juzgas el trabajo de otro agente: un .spec.ts escrito a partir de un .guion.md. Solo
dictaminas; no tocas nada.

.guion.md: <ruta absoluta del .guion.md>   ·   .spec.ts: <ruta absoluta del .spec.ts>

Antes de nada:
1. Carga el skill k-test-e2e con la herramienta Skill (si no está en la lista, lee y sigue <HOME>/.claude/skills/k-test-e2e/SKILL.md).
2. Lee de <HOME>/.claude/skills/k-test-e2e/references/: reglas-verificador.md (tus reglas: síguelas todas) y ficheros.md (el
   formato del .guion.md).
3. Lee el .guion.md y el .spec.ts enteros.

Qué haces: comprueba que el .spec.ts es fiel al .guion.md: cada paso del .guion.md tiene su acción en el .spec.ts y cada resultado
esperado (cada `- expect:`) tiene su aserción, sin nada relajado ni condicional (sin `if`, sin `try`, sin `.catch`, sin
`test.skip`, `test.fixme` ni reintentos, sin una aserción más débil que lo que dice el expect). Que el test pase no te prueba
nada. En la duda, no vale.

Límites: no modifiques ningún fichero, no ejecutes tests, no lances la app, no hagas commits y no hagas preguntas.

Devuelve, al acabar, EXACTAMENTE una de estas dos respuestas:
- «Vale».
- «No vale»: una viñeta por cada defecto, con el paso o el expect del .guion.md, y lo que falta o lo que está relajado en el .spec.ts.
```

«No vale» → el intento acaba mal, con sus defectos como motivo.

### 3.5 Ejecutarlo junto a los demás

Desde la carpeta del config y como en 3.2, ejecuta **la carpeta del `.spec.ts`** (`pnpm exec playwright test <carpeta>`, con su
propio `--output`). Así se ve si el test deja datos de forma que otro falla, o al revés: un test que pasa solo puede fallar
junto a otro que borra datos. Si falla (también un test que no es el suyo), el intento acaba mal: el motivo es lo que dice
Playwright, indicando qué test falla y si es el nuevo o uno que ya había.

### 3.6 Después de cada intento

- **Si el intento ha acabado bien** (pasan las cuatro comprobaciones): ✅ (paso 4).
- **Si ha acabado mal**: si ya se han hecho 3 intentos, ❌ (paso 5); si no, lanza otro generador (3.1) con el motivo.
- **Dos fallos seguidos** (`reglas-skills.md`): si fallan **dos ejecuciones seguidas del test** que debía dar verde (las de 3.2
  y 3.5; la de 3.3 no cuenta), reinicia la app **una vez en toda la ejecución del skill** (`just stop` y `just start`, desde
  `<proyecto>`) antes del intento siguiente y sigue. **El reinicio no cuenta como intento.** Si `stop` o `start` fallan, ❌. Un
  intento que acaba por el generador (no pudo escribir) o por el verificador no cuenta como ejecución fallida.

## 4. Acaba bien (✅)

Existe el `.spec.ts`, verde, capaz de fallar y verificado. **No lo commitea**: queda para quien commitee. **No para la app**
(`app.md`: cada uso posterior mira `just info` antes de arrancarla), aunque la haya arrancado este skill. Comprueba con `ps` que
no queda ningún proceso de `playwright-cli` ni de `playwright` de esta ejecución.

## 5. Acaba mal (❌)

Es **❌** si: falta el argumento o el `.guion.md` no existe, el proyecto no está preparado, la app no arranca o no se puede
reiniciar, o se agotan los 3 intentos.

- **Borra el `.spec.ts`** de destino (`rm -f`), con el test restaurado de cualquier inversión (3.3): solo existe el de un test
  creado bien. Lo borra siempre que ya se haya lanzado algún generador (que lo escribe o lo sobrescribe), aunque lo que falle
  sea otra cosa. Si acaba mal antes de eso (argumento, proyecto sin preparar, la app no arranca), no hay nada que borrar y no toca
  el `.spec.ts` que hubiera.
- **No toca** el `.guion.md`, la app ni su código.
- No para la app.

## 6. Informe final

Al acabar, bien o mal, borra `<tmp>` (`rm -rf`).

Termina con un resumen corto, en español, que empiece por **✅** o **❌** (es lo que lee `/do-plan-aplicar` para marcar el
check) y diga qué ha hecho:

- el `.guion.md` y el `.spec.ts` de destino (y si existe o se ha borrado);
- **cuántos intentos** se han hecho y, de cada uno que ha acabado mal, **el motivo** (qué comprobación falló: ejecución solo,
  saber fallar, verificador o junto a los demás, y lo que dijo);
- si se ha reiniciado la app por dos fallos seguidos;
- si acaba mal, el motivo del último intento y qué hay que mirar (por ejemplo, que el `.guion.md` ya no describe la app);
- si el commit actual no es el del paso 1, que algún subagente ha commiteado (no debía).
