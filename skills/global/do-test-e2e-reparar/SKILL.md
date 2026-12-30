---
name: do-test-e2e-reparar
description: Repara UN test e2e que falla (el .spec.ts) - si ya pasa, no toca nada; si no, un subagente analizador reproduce el fallo y decide de quién es - del código (la app tiene un error), y se arregla la app, o del test, y se actualiza (la funcionalidad cambió a propósito), se relaja (es demasiado estricto), se reescribe (es tautológico) o se borra con su .guion.md (la funcionalidad se eliminó a propósito). En la duda no toca nada. Si cambia el test, comprueba que sabe fallar y otro subagente verifica que no se ha debilitado. Nunca cambia el .guion.md ni los escenarios. Acaba bien (✅) cuando el test pasa, ya pasaba o se ha borrado con el visto bueno del verificador; acaba mal (❌) en cualquier otro caso. Argumento - la ruta del .spec.ts que falla. Usar cuando se pida reparar un test e2e o un .spec.ts que falla.
argument-hint: "<ruta del .spec.ts que falla>"
---

# /do-test-e2e-reparar <.spec.ts>

Repara **un** test e2e que falla: decide si el fallo es del test (la funcionalidad cambió a propósito y quedó desfasado, es
demasiado estricto o es tautológico) o del código (la app tiene un error), y arregla lo que toque. Al acabar bien, el test
pasa (o se ha borrado porque su funcionalidad ya no existe).

El skill es el **orquestador**: carga el conocimiento, asegura la app, lanza los subagentes (el **analizador**, el
**generador**, el **corrector** y el **verificador**, cada uno un subagente `general-purpose`), ejecuta los tests y decide. No
analiza ni escribe el test ni toca el código de la app él mismo; solo borra el test cuando el analizador dice que su
funcionalidad se eliminó.

Las órdenes de este skill son de bash: en Windows, lánzalas con la herramienta Bash (Git Bash), no con PowerShell.

**Nunca cambia** el `.guion.md` (solo lo borra junto a su test) ni los escenarios, ni deja ninguna nota en
ellos: quedan como historia y, desde que se repara, lo que vale es el `.spec.ts`; el guion solo se lee para saber qué tiene que
seguir comprobando un test que se relaja o se reescribe. Tampoco cambia el `justfile` ni `scripts/`, y **no hace commits** (ni él
ni sus subagentes): lo que cambien el generador o el corrector lo commitea la persona o el plan.

## Argumento

| Argumento | Ejemplo |
|---|---|
| La ruta del `.spec.ts` que falla | `front/e2e/alumnos/test-001-alta.spec.ts` |

- La ruta es relativa a la **raíz del proyecto** (donde está el `justfile`), que es la carpeta desde la que se lanza el skill, o
  absoluta. En lo que sigue, `<proyecto>` es la ruta absoluta de esa raíz.
- Si falta el argumento, el fichero no existe o no acaba en `.spec.ts`, no hace nada y dice qué falla (❌). No borra nada.
- Su `.guion.md` es el del mismo nombre base junto a él (`test-NNN-<slug>.guion.md`); puede no existir.

## 1. Cargar lo necesario

1. Carga los skills `k-test-e2e` y `k-just` (con la herramienta `Skill`; si no están en la lista de skills, lee y sigue
   `~/.claude/skills/<skill>/SKILL.md`). No cargues `playwright-cli`: el navegador lo manejan el analizador y el generador.
2. Lee de `references/` de `k-test-e2e` (en `~/.claude/skills/k-test-e2e/references/`), como dice su `SKILL.md` para reparar:
   `skills.md`, `app.md`, `ficheros.md` y `reglas-skills.md`. Las reglas del analizador, del generador, del corrector y del
   verificador las leen ellos, no tú.
3. Lee el `.spec.ts`. Si hay `.guion.md`, léelo también: de él sacas la ruta del **Seed**.
4. Anota el commit actual (`git rev-parse HEAD`) para el aviso final si algún subagente ha commiteado.
5. **Localiza el config y el seed** sin escribir nada: el `playwright.config.ts` está en la carpeta de los e2e (la que contiene
   la subcarpeta del `.spec.ts`) o por encima, y el `seed.spec.ts`, en la carpeta de los e2e (`ficheros.md`). Léelo para saber
   **qué variable de entorno lee para la URL de la app** (`app.md`). Si no los hay, el proyecto no está preparado para e2e: acaba
   mal (❌), diciendo que hay que prepararlo (`preparar.md`).
6. **Crea una carpeta temporal** con `mktemp -d` y apunta su ruta: es `<tmp>` en lo que sigue (cada llamada a Bash es un shell
   nuevo: escribe siempre la ruta entera). **Guarda en ella una copia del `.spec.ts` original**, `<tmp>/original`: sirve para que el
   verificador vea el diff aunque el fichero no esté en git, y para comprobar que el corrector no lo toca. `<tmp>` se borra al
   acabar, salga como salga.

## 2. Asegurar la app

Lo dice `app.md`, con `k-just`: desde `<proyecto>`, `just info`.

- Si **todos** los servicios que lista tienen `running` verdadero, úsala tal cual.
- Si no, `just start` (vuelve cuando la app responde).
- Si `just` no está instalado, `info` o `start` fallan o están `sin_implementar`, **acaba mal (❌)** diciéndolo, sin intentar
  arrancar la app de otra forma (ver el paso 8). Todavía no ha empezado ningún subagente, así que no toca nada.

La URL de la app **no se escribe en ningún fichero ni en el prompt de ningún subagente**: se saca de `just info` cada vez que se
ejecuta un test (`app.md`: `services.front.url`, o `services.back.url` si no hay `front`), y cada subagente la pide a `just
info`.

## 3. ¿Ya pasa?

Ejecuta el `.spec.ts` solo, como dice `app.md` («Ejecutar un test suelto»): desde la carpeta del `playwright.config.ts`, con la
URL de `just info` en la variable que lea el config, `PLAYWRIGHT_HTML_OPEN=never` y **su propio `--output`** (una carpeta
temporal nueva, que se borra al acabar). Lo llamaremos «ejecutarlo solo»:

```bash
cd <carpeta del playwright.config.ts>
salida=$(mktemp -d)
<VARIABLE>=<url de just info> PLAYWRIGHT_HTML_OPEN=never pnpm exec playwright test <el .spec.ts> --output="$salida"
rm -rf "$salida"
```

- **Sale con 0**: el test ya pasa (por ejemplo, porque la reparación de un test anterior ya ha arreglado este).
  **Acaba bien (✅)** sin tocar nada (paso 8).
- **Sale con otro código**: guarda lo que dice Playwright (el paso y la aserción que fallan): es el síntoma que recibe el
  analizador. Sigue en el paso 4. Esta ejecución, la de antes de arreglar nada, no cuenta para «dos fallos seguidos».

## 4. El analizador

Lanza un subagente `general-purpose` y espéralo, como dice «Lanzar un subagente y esperarlo» de `reglas-skills.md` (vale para los
cuatro). Plantilla:

```
Eres el ANALIZADOR de do-test-e2e-reparar. Un test e2e falla y decides por qué: si el fallo es del TEST (la funcionalidad cambió a
propósito y el test quedó desfasado, es demasiado estricto o es tautológico) o del CÓDIGO de la app (la app tiene un error). Solo
dictaminas; no arreglas nada.

Proyecto (raíz, donde está el justfile): <proyecto>
.spec.ts que falla: <ruta absoluta del .spec.ts>   (su .guion.md, solo para leerlo, si existe: <ruta absoluta del .guion.md>)
Config de Playwright: <ruta absoluta de playwright.config.ts>   ·   variable que lee para la URL: <VARIABLE>
Plan recién aplicado, que da la intención de los cambios: <el que haya dado quien lanza el skill, o «ninguno»>
Lo que dijo Playwright al ejecutarlo (el síntoma):
<la salida que falla, recortada a lo útil: el paso, la aserción y la línea del .spec.ts>

Antes de nada:
1. Carga los skills k-test-e2e y playwright-cli con la herramienta Skill (si no están en la lista, lee y sigue
   <HOME>/.claude/skills/<skill>/SKILL.md). Carga también k-just.
2. Lee de <HOME>/.claude/skills/k-test-e2e/references/: reglas-analizador.md (tus reglas: síguelas todas),
   playwright-cli.md (el mecanismo de playwright-cli que funciona: manda sobre lo que diga el skill playwright-cli) y app.md.
3. Lee el .spec.ts entero (y el .guion.md, si existe).

Qué haces: la app se usa con `just` desde la raíz del proyecto (app.md): mira `just info` y, si no está todo en running,
`just start`; la URL es la de just info. Reproduce el fallo como dice playwright-cli.md, pero lanzando el propio .spec.ts que
falla con --debug=cli (en vez del seed) y parándolo con pause-at en la línea que falla (-s=tw-XXXX en todas las órdenes, resume
al acabar): mira ahí el snapshot y la consola. Después decide con las reglas del analizador, mirando la intención de los cambios en
`git log` y `git diff` (del código de la app, de la wiki y de los planes: dicen si un cambio fue intencionado y qué quiso).

Límites: no cambies ningún fichero (solo lees; los temporales que crees, bórralos); no pares la app ni la reinicies; no hagas
commits ni git add; no hagas preguntas a la persona: lo que no esté claro, anótalo en tu respuesta.

Devuelve, al acabar, EXACTAMENTE esto:
- Veredicto, uno de estos seis:
  · «Del test»: la funcionalidad cambió a propósito y lo que el test comprueba ya no es así.
  · «Demasiado estricto»: falla por algo que el escenario no pide (un texto exacto, un orden, un tiempo), y la app sí hace todo
    lo que pide el .guion.md.
  · «Tautológico»: falla porque comprueba cómo está hecho el código y no lo que ve la persona, y la app sí hace todo lo que pide
    el .guion.md.
  · «Borrar»: un cambio intencionado eliminó la funcionalidad que el test comprueba.
  · «Del código»: la app tiene un error (no hay ningún cambio intencionado que explique el fallo, y no es ninguno de los dos casos
    de arriba).
  · «No se puede decidir»: lo que hay a favor de cada cosa.
- El síntoma: el paso y la línea del .spec.ts que fallan, y lo que viste ahí (snapshot, consola) al reproducirlo.
- El cambio intencionado que lo explica (commit y qué hizo), o «ninguno». Sin él, el veredicto no puede ser «Del test» ni «Borrar»;
  «Demasiado estricto» y «Tautológico» no lo necesitan.
- Según el veredicto:
  · «Del test»: qué cambió en la funcionalidad y qué hay que cambiar en el test (sin escribirlo).
  · «Demasiado estricto»: la línea del .spec.ts que lo demuestra, qué exige de más, qué dice el .guion.md de eso (cítalo) y qué
    hay que dejar de exigir y qué se tiene que seguir comprobando (sin escribirlo).
  · «Tautológico»: la línea del .spec.ts que lo demuestra, qué dice el .guion.md (cita los `- expect:`) y qué comportamiento hay
    que comprobar en su lugar (sin escribirlo).
  · «Del código»: qué hace mal la app, dónde mirar y qué debería hacer según el test.
  · «Borrar»: qué cambio eliminó la funcionalidad y por qué ya no hay nada que comprobar.
- Confirmación de que no queda ningún proceso tuyo vivo (comprueba con ps que no queda ninguna sesión de playwright-cli tuya) y
  de que no has cambiado ningún fichero.
```

Al volver:

- **«No se puede decidir»** → **acaba mal (❌) sin tocar nada**, diciendo el síntoma y lo que hay a favor de cada cosa; decide la
  persona (paso 8).
- **No ha podido reproducir el fallo** (no sale la sesión `tw-XXXX`, la app no responde...) o la respuesta no sigue el formato:
  ❌ con lo que dice, sin tocar nada. Un test que falla de forma intermitente es también «no puedo decidir» si el analizador no
  encuentra la causa.
- **Cualquier otro veredicto**: sigue con el paso 5.1 («Borrar»), el 5.2 («Del test», «Demasiado estricto» o «Tautológico») o el
  6 («Del código»). Es «No se puede decidir» si dice «Del test» o «Borrar» sin dar ningún cambio intencionado, o «Demasiado
  estricto» o «Tautológico» sin la línea que lo demuestra o sin lo que dice el `.guion.md` (o si no hay `.guion.md`).

## 5. El fallo es del test

### 5.1 «Borrar»

Lo hace el propio skill, sin lanzar el generador: borra el `.spec.ts` y su `.guion.md` si existe (`rm -f`) y pasa al
verificador (paso 7.1). Si la funcionalidad no se ha eliminado de verdad, el verificador lo rechaza.

### 5.2 «Del test», «Demasiado estricto» o «Tautológico»: el generador

Antes del primer intento, ejecuta una vez la carpeta del `.spec.ts` (como en la comprobación 3 de abajo) y apunta qué otros
tests fallan ya: no son cosa de este arreglo. Esta ejecución tampoco cuenta para «dos fallos seguidos».

Un **intento** es un generador y las tres comprobaciones que le siguen. **Como máximo 3 intentos.** Un intento acaba bien si
pasan las tres; en cuanto una falla, el intento acaba mal con su motivo y, si quedan intentos, se lanza otro generador con ese
motivo. Al **primer** fallo no se sigue con las demás.

Lanza un subagente `general-purpose` y espéralo. Plantilla:

```
Eres el GENERADOR de do-test-e2e-reparar. Un test e2e falla y la culpa es del test, no de la app: arreglas su .spec.ts manejando
la app con playwright-cli. No arreglas la app ni cambias el .guion.md.

Veredicto del analizador, que dice qué puedes cambiar: <«Del test», «Demasiado estricto» o «Tautológico»>
- «Del test»: la funcionalidad cambió a propósito. Cambia solo lo que ese cambio obliga a cambiar.
- «Demasiado estricto»: relaja solo lo que el analizador dice que se exige de más.
- «Tautológico»: reescribe lo que comprueba cómo está hecho el código para que compruebe el comportamiento del .guion.md.
En los dos últimos, el test tiene que seguir comprobando todo lo que pide el .guion.md.

Proyecto (raíz, donde está el justfile): <proyecto>
.spec.ts que tienes que arreglar: <ruta absoluta del .spec.ts>   (si ya lo tocó un intento anterior, parte de lo que hay)
.guion.md (solo para leerlo, no lo toques), si existe: <ruta absoluta del .guion.md>
Seed: <ruta absoluta del seed.spec.ts>   ·   Config de Playwright: <ruta absoluta de playwright.config.ts>
Lo que dijo Playwright al ejecutar el test sin arreglar: <el síntoma>
Lo que dice el analizador (por qué falla y qué hay que cambiar en el test):
<el informe del analizador, entero>
<Solo a partir del segundo intento:>
Intento <n> de 3. El anterior falló así (arréglalo, sin relajar nada más que lo que permite el veredicto):
<el motivo: la salida de Playwright que falla, o «el test seguía en verde con la última aserción invertida: no comprueba nada», o
qué test de la carpeta falla y si es el tuyo o uno que ya había>

Antes de nada:
1. Carga los skills k-test-e2e y playwright-cli con la herramienta Skill (si no están en la lista, lee y sigue
   <HOME>/.claude/skills/<skill>/SKILL.md). Carga también k-just.
2. Lee de <HOME>/.claude/skills/k-test-e2e/references/: reglas-generador.md (tus reglas: síguelas todas, sobre todo «Al
   reparar»), playwright-cli.md (el mecanismo de playwright-cli que funciona: manda sobre lo que diga el skill playwright-cli),
   ficheros.md, app.md y preparar.md (para fixtures.ts).
3. Lee el .spec.ts entero (y el .guion.md, si existe).

Qué haces: la app se usa con `just` desde la raíz del proyecto (app.md): mira `just info` y, si no está todo en running,
`just start`; la URL es la de just info. Recorre la app con playwright-cli como dice playwright-cli.md (lanzas el seed con
--debug=cli, te enganchas, pause-at/step-over y no resume, -s=tw-XXXX en todas las órdenes, snapshot tras recargar, resume al
acabar) para ver cómo es ahora la funcionalidad, y arregla el .spec.ts en su sitio: cambia solo lo que permite el veredicto, y
deja el resto como está (las trampas nuevas que veas van como comentarios en el .spec.ts, no en el
.guion.md). Cuando creas que está, ejecútalo tú una vez para comprobarlo, como dice app.md («Ejecutar un test suelto»), con tu
propio --output.

Límites: no cambies código de la app, ni el .guion.md, ni los escenarios, ni el justfile ni scripts/, ni toques otros ficheros que
este .spec.ts (los temporales que crees, bórralos); no quites ni relajes ninguna aserción más allá de lo que permite el
veredicto; ni test.skip, test.fixme, test.fail ni reintentos; no pares la app; no hagas commits (ni git add); no hagas
preguntas a la persona: lo que no esté claro, anótalo en tu respuesta.

Devuelve, al acabar, EXACTAMENTE esto:
- Si has podido arreglar el .spec.ts o no. Si no (no sale la sesión tw-XXXX, el seed falla, la app no responde, lo que dice el
  analizador no se corresponde con lo que ves...), di por qué y qué has visto en el log.
- Qué has cambiado en el .spec.ts (cada cambio y qué lo explica: el cambio intencionado, lo que se exigía de más o lo que era
  tautológico) y qué trampas has resuelto.
- Confirmación de que no queda ningún proceso tuyo vivo (comprueba con ps que no queda ninguna sesión de playwright-cli tuya).
```

Al volver, si dice que **no ha podido** arreglarlo, el intento acaba mal con ese motivo. Si no, las tres comprobaciones, **en
este orden**:

1. **Ejecutarlo solo** (paso 3). Si sale con un código distinto de 0, el intento acaba mal: el motivo es lo que dice Playwright.
2. **Ver fallar el test** (`reglas-skills.md`). Con el test en verde: guarda una copia del `.spec.ts` **fuera de la carpeta de
   los tests** (`copia=$(mktemp)` y `cp`); cambia **la última aserción** del cuerpo del test (no la de un `afterEach`) por la
   contraria (`toBeVisible` por `not.toBeVisible`, `toHaveText('x')` por `not.toHaveText('x')`, `toHaveCount(1)` por
   `toHaveCount(0)`...); ejecútalo solo y **espera rojo**; y **restaura el `.spec.ts` desde la copia** (`cp "$copia" <el
   .spec.ts>`) y borra la copia, **pase lo que pase** (también si la ejecución se ha interrumpido), comprobando con `cmp` que la
   restauración es idéntica. Si sigue en verde, el intento acaba mal: «el test no comprueba nada: con su última aserción
   invertida seguía en verde». Que dé rojo es lo esperado y no cuenta como fallo del test (tampoco para «dos fallos seguidos»).
3. **Junto a los demás** (`reglas-skills.md`): ejecuta **la carpeta del `.spec.ts`** (`pnpm exec playwright test <carpeta>`, con la
   URL, `PLAYWRIGHT_HTML_OPEN=never` y su propio `--output`, como en el paso 3). Si falla (también un test que no es el suyo), el
   intento acaba mal: el motivo es lo que dice Playwright, indicando qué test falla y si es el reparado o uno que ya había.
   **Excepción**: si el test reparado pasa y todos los que fallan ya fallaban antes de arreglar nada (lo apuntado antes del primer
   intento), el intento acaba bien: cada test se repara aparte y no se gastan intentos por los que no son este. Dilo en el
   informe.

**Después de cada intento**: si ha acabado bien, sigue con el verificador (paso 7). Si ha acabado mal: con 3 intentos hechos, ❌
(paso 8) **sin borrar el `.spec.ts` ni deshacer nada**; si no, otro generador con el motivo.

**Dos fallos seguidos** (`reglas-skills.md`): si fallan **dos ejecuciones seguidas del test** que debía dar verde (las de
«ejecutarlo solo» y «junto a los demás»; la de «ver fallar» no cuenta, ni la del paso 3 anterior a cualquier arreglo),
reinicia la app **una vez en toda la ejecución del skill** (`just stop` y `just start`, desde `<proyecto>`) antes del intento
siguiente y sigue. **El reinicio no cuenta como intento.** Si `stop` o `start` fallan, ❌. Un intento que acaba por el generador
(no pudo arreglarlo) no cuenta como ejecución fallida.

## 6. El fallo es del código: el corrector

Una **vuelta** es un corrector y la ejecución del test que le sigue. **Como máximo 3 vueltas.**

Lanza un subagente `general-purpose` y espéralo. Plantilla:

```
Eres el CORRECTOR de do-test-e2e-reparar. Un test e2e falla porque la app tiene un error: arreglas el CÓDIGO de la app para que
haga lo que dice el test. Nunca arreglas el test.

Proyecto (raíz, donde está el justfile): <proyecto>
Test que falla (lo que la app DEBE hacer; solo para leerlo, no lo toques): <ruta absoluta del .spec.ts>   (su .guion.md, si existe: <ruta absoluta del .guion.md>)
Lo que dijo Playwright al ejecutarlo: <el síntoma; en las vueltas siguientes, el fallo de la última ejecución>
Lo que dice el analizador (qué hace mal la app, dónde mirar y qué debería hacer): <el informe del analizador>
<Solo a partir de la segunda vuelta:>
Vuelta <n> de 3. Ya has cambiado esto (sigue fallando, con el fallo nuevo de arriba): <lo que cambió el corrector en las vueltas anteriores>

Antes de nada:
1. Carga los skills k-test-e2e y k-just con la herramienta Skill (si no están en la lista, lee y sigue
   <HOME>/.claude/skills/<skill>/SKILL.md).
2. Lee de <HOME>/.claude/skills/k-test-e2e/references/: reglas-corrector.md (tus reglas: síguelas todas), app.md y ficheros.md.
3. Lee el .spec.ts entero (y el .guion.md, si existe). Para saber cómo está hecha la app, mira la wiki del proyecto (skill k-wiki)
   y el código.

Qué haces: cambia el código de la app para que haga lo que el test comprueba, con el cambio más pequeño que lo consiga. Después
deja la app en marcha CON el código nuevo, siempre con estas tres órdenes y en este orden, desde la raíz del proyecto:
`just stop`, `just build`, `just start`. Si alguna falla, no lo intentes de otra forma: devuelve el fallo.

Si el test no se puede cumplir cambiando código (se contradice a sí mismo o choca con el resto de la especificación): NO toques
nada y devuelve «No se puede cumplir» con lo que hay que cambiar en el test.

Límites: no cambies el .spec.ts, ni el .guion.md, ni los escenarios, ni el justfile ni scripts/ (solo se cambian si la tarea lo pide, y
no para que pase algo); no hagas commits ni git add; no pares la app más que con el stop/build/start de arriba; no hagas preguntas.

Devuelve, al acabar, EXACTAMENTE una de estas tres respuestas:
- «Hecho»: qué has cambiado en cada fichero (ruta y qué cambia) y que `just info` ya dice que todos los servicios están running
  con el código nuevo.
- «No se puede cumplir»: por qué, y qué hay que cambiar en el test. No has tocado nada.
- «Falló»: qué orden de las tres ha fallado y su salida (el log del servicio está en .run/<servicio>.log).
```

Al volver:

- **«No se puede cumplir»** → ❌ ya, sin gastar las vueltas que queden, diciendo qué hay que cambiar en el test (paso 8).
- **«Falló»** → ❌, con lo que dice (paso 8). Lo que haya cambiado el corrector no se deshace.
- **«Hecho»** → comprueba con `just info` que todos los servicios están `running` (si no, ❌), anota lo que ha cambiado (para el
  informe) y **comprueba con `cmp` contra `<tmp>/original` que el `.spec.ts` no ha cambiado** (si el corrector lo tocó, restáuralo
  desde la copia y dilo en el informe: el fallo es de la app, no se «arregla» el test). Después **ejecuta el test solo** (paso 3):
  - Si pasa: sigue con el paso 7 (no hay diff del test que verificar: el verificador no se lanza si no se ha tocado el test).
  - Si sigue en rojo: si ya se han hecho las 3 vueltas, ❌ (paso 8); si no, otra vuelta con el fallo nuevo.

**Dos fallos seguidos** no se aplica aquí: el corrector ya reinicia la app en cada vuelta.

## 7. Verificar y volver a ejecutar

### 7.1 El verificador

Solo si **se ha arreglado o borrado el test** (el camino del paso 5). Lanza un subagente `general-purpose`, **distinto del
generador** (uno nuevo, que no ve nada de su trabajo), y espéralo. Plantilla:

```
Eres el VERIFICADOR de do-test-e2e-reparar. Juzgas el trabajo de otro agente: un test e2e que fallaba y se ha arreglado (o
borrado) porque, según el analizador, la culpa era del test. Solo dictaminas; no tocas nada.

Veredicto del analizador: <«Del test», «Demasiado estricto», «Tautológico» o «Borrar»>
Test original, antes del arreglo (solo para leerlo): <tmp>/original
Test ahora: <ruta absoluta del .spec.ts>   («borrado» si ya no existe; su .guion.md también se ha borrado si existía)
.guion.md (lo que el test tiene que comprobar; solo para leerlo), si existe: <ruta absoluta del .guion.md>
Lo que dijo el analizador (el síntoma y lo que lo explica): <el informe del analizador, entero>

Antes de nada:
1. Carga el skill k-test-e2e con la herramienta Skill (si no está en la lista, lee y sigue <HOME>/.claude/skills/k-test-e2e/SKILL.md).
2. Lee de <HOME>/.claude/skills/k-test-e2e/references/: reglas-verificador.md (tus reglas: síguelas todas) y ficheros.md.
3. Mira lo que cambió: `diff -u` entre el original y el de ahora (o el original entero, si está borrado); para el cambio
   intencionado, `git log` y `git diff` del código de la app; y el .guion.md, si existe.

Qué haces: comprueba el arreglo con la regla de su veredicto («No se debilita», «Relajar o reescribir» o «Borrado»):
- «Del test»: cada cambio del test se explica por el cambio intencionado (ninguna aserción se ha quitado, comentado ni relajado
  sin ese motivo).
- «Demasiado estricto»: solo se ha relajado lo que el .guion.md no pide.
- «Tautológico»: solo se ha reescrito lo que comprobaba cómo está hecho el código.
- En estos dos no hace falta un cambio intencionado, pero solo valen si se sigue comprobando todo lo que pide el .guion.md:
  recorre sus `- expect:` uno a uno. Cualquier otra relajación no vale, y tampoco si el test fallaba por un error de la app.
- «Borrar»: la funcionalidad ya no existe (compruébalo en el código de la app, no te fíes de lo que dice el analizador).
En todos, no hay `test.skip`, `test.fixme`, `test.fail` ni reintentos, y solo cambia ese test. Que el test pase no te prueba
nada. En la duda, no vale.

Límites: no modifiques ningún fichero, no ejecutes tests, no lances la app, no hagas commits y no hagas preguntas.

Devuelve, al acabar, EXACTAMENTE una de estas dos respuestas:
- «Vale».
- «No vale»: una viñeta por cada defecto (el cambio del test que su veredicto no permite, lo que pide el .guion.md y ya no
  se comprueba, o por qué la funcionalidad sigue existiendo).
```

«No vale» → **acaba mal (❌)** (paso 8), con sus defectos. **No se deshace nada**: el plan se para y la persona ve el diff antes de
commitear.

### 7.2 Volver a ejecutarlo

- **Si el test se ha borrado**: no hay nada que ejecutar. Comprueba que el `.spec.ts` ya no existe.
- **Si no**: «ejecutarlo solo» (paso 3). Si sale con un código distinto de 0, ❌ (paso 8). Esta ejecución se hace siempre al acabar,
  aunque la de la última comprobación ya diera verde.

Si todo va bien, ✅ (paso 8).

## 8. Acaba

Borra `<tmp>` y el resto de temporales (`rm -rf`), salga como salga.

### 8.1 Acaba bien (✅)

El test **pasa**: ya pasaba (paso 3), se ha arreglado el test o el código y pasa (paso 7.2), o se ha borrado con el visto bueno del
verificador. **No lo commitea**: queda para quien commitee. **No para la app** (`app.md`: cada uso posterior mira `just info` antes
de arrancarla), aunque la haya arrancado este skill. Comprueba con `ps` que no queda ningún proceso de `playwright-cli` ni de
`playwright` de esta ejecución.

### 8.2 Acaba mal (❌)

Es **❌** si: falta el argumento o el `.spec.ts` no existe, el proyecto no está preparado, la app no arranca o no se puede
reiniciar, el analizador no puede decidir (o no puede reproducir el fallo), el corrector dice «No se puede cumplir» o «Falló», se
agotan los 3 intentos del generador o las 3 vueltas del corrector, el verificador dice «No vale», o el test sigue en rojo al
volver a ejecutarlo.

- **No deshace nada** y **no borra** nada que no sea el test que el analizador dijo borrar: ni el `.spec.ts` (aunque el generador
  lo haya dejado a medias), ni lo que el corrector cambió en el código. La persona lo ve en el diff y decide. Si acaba mal antes de
  lanzar ningún subagente, no ha tocado nada.
- **No toca** el `.guion.md` (salvo que lo haya borrado con su test) ni los escenarios.
- No para la app.

## 9. Informe final

Termina con un resumen corto, en español, que empiece por **✅** o **❌** (es lo que lee quien lo ha lanzado, `/do-test-reparar` o
`/do-plan-aplicar`) y diga qué ha hecho:

- el `.spec.ts` y qué pasó: ya pasaba, arreglado el código, o el test actualizado, relajado, reescrito o borrado;
- **quién tenía el fallo** según el analizador (el test o el código; o que no pudo decidir, con el síntoma y lo que hay a favor de
  cada cosa) y lo que lo explica: el cambio intencionado o, si se ha relajado o reescrito, la línea que lo demuestra, qué dice el
  `.guion.md`, y qué ha dejado de exigir el test;
- **cuántos intentos** del generador (y de cada uno que acabó mal, qué comprobación falló: ejecución solo, saber fallar o junto a
  los demás, y lo que dijo) o **cuántas vueltas** del corrector, y qué cambió en cada fichero;
- qué dijo el verificador, si se lanzó (y sus defectos si dijo «No vale»);
- si se ha reiniciado la app por dos fallos seguidos;
- si acaba mal, el motivo y qué hay que mirar (por ejemplo, el diff que dejó el generador o el corrector, o qué cambiar en el
  test);
- si el commit actual no es el del paso 1, que algún subagente ha commiteado (no debía).
