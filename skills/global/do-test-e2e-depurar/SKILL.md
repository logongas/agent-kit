---
name: do-test-e2e-depurar
description: Depura la app para UN test e2e - un subagente observador recorre la app con playwright-cli siguiendo los pasos de ese test (Test NNN del fichero de tests, normalmente el anexo spec/spec.test-e2e.md de una especificación) y escribe el .plan.md con lo que la app hace de verdad; si no coincide con lo que el test dice que debe hacer (resultado distinto, elemento sin nombre accesible estable, console.error o 4xx/5xx que el test no provoca), un subagente corrector arregla el código de la app, la reinicia con just y se vuelve a observar, hasta 5 vueltas. Acaba bien (✅) cuando existe el .plan.md de la app ya arreglada; acaba mal (❌) si se agotan las vueltas o el corrector dice que el test no se puede cumplir con código (sin gastar vueltas), y entonces borra el .plan.md. Nunca cambia el test. Argumentos - el fichero de los tests, el Test NNN y la ruta del .plan.md de destino (test-NNN-<slug>.plan.md). Lo lanza normalmente un check de un plan de tareas con fases de e2e, y la persona también a mano. Usar cuando se pida depurar la app para un test e2e o crear el .plan.md de un test.
argument-hint: "<fichero de los tests (spec/spec.test-e2e.md)> <Test NNN> <ruta del .plan.md de destino>"
---

# /do-test-e2e-depurar <fichero de los tests> <Test NNN> <.plan.md de destino>

Depura la app para **un** test e2e: comprueba que la app hace lo que el test dice y, si no, arregla su código. Al acabar bien
deja el `.plan.md` del test, que es lo que luego lee `do-test-e2e-crear` para escribir el `.spec.ts`.

El skill es el **orquestador**: carga el conocimiento, asegura la app, lanza los subagentes (el **observador** y el
**corrector**, cada uno un subagente `general-purpose`) y decide. No recorre la app ni toca el código él mismo.

Las órdenes de este skill son de bash: en Windows, lánzalas con la herramienta Bash (Git Bash), no con PowerShell.

**Nunca cambia el test del anexo** (ni el fichero de los tests ni nada de la especificación), ni el `justfile` ni `scripts/`, y
**no hace commits** (ni él ni sus subagentes): el `.plan.md` y los cambios del corrector los commitea la persona o el plan.

## Argumentos

| Argumento | Ejemplo |
|---|---|
| El fichero de los tests | `agents_plans/20261201-101500-0-alumnos/spec/spec.test-e2e.md` |
| El `Test NNN` de ese fichero | `Test 001` |
| La ruta del `.plan.md` de destino | `front/e2e/alumnos/test-001-alta.plan.md` |

- Las rutas son relativas a la **raíz del proyecto** (donde está el `justfile`), que es la carpeta desde la que se lanza el skill, o
  absolutas. En lo que sigue, `<proyecto>` es la ruta absoluta de esa raíz.
- El nombre del `.plan.md` es `test-MMM-<slug>.plan.md`. Su `.spec.ts` (que no crea este skill) será `test-MMM-<slug>.spec.ts`,
  junto a él. El número `MMM` del proyecto puede no ser el `NNN` del anexo.
- Si falta algún argumento, el fichero de los tests o su `Test NNN` no existe, o el `.plan.md` no acaba en `.plan.md`, no hace
  nada y dice qué falta (❌). No borra nada.

## 1. Cargar lo necesario

1. Carga los skills `k-test-e2e` y `k-just` (con la herramienta `Skill`; si no están en la lista de skills, lee y sigue
   `~/.claude/skills/<skill>/SKILL.md`). No cargues `playwright-cli`: el navegador lo maneja el observador.
2. Lee de `references/` de `k-test-e2e` (en `~/.claude/skills/k-test-e2e/references/`), como dice su `SKILL.md` para depurar:
   `skills.md`, `app.md`, `ficheros.md`, `formato.md` y `reglas-skills.md`. Las reglas del observador y las del corrector las leen
   ellos, no tú.
3. Lee el `Test NNN` del fichero de los tests (solo ese test, hasta el siguiente `# Test` o `# Not covered`): es lo que la app
   **debe** hacer y contra lo que compararás.
4. Anota el commit actual (`git rev-parse HEAD`) para el aviso final si algún subagente ha commiteado.
5. **Localiza el seed y el config** sin escribir nada: el `seed.spec.ts` es el de la carpeta de los e2e (la que contiene la
   subcarpeta del `.plan.md`); el `playwright.config.ts` está en esa carpeta o por encima (`ficheros.md`). Si no los hay, el
   proyecto no está preparado para e2e: acaba mal (❌), diciendo que hay que prepararlo (`preparar.md`).

## 2. Asegurar la app

Lo dice `app.md`, con `k-just`: desde `<proyecto>`, `just info`.

- Si **todos** los servicios que lista tienen `running` verdadero, úsala tal cual.
- Si no, `just start` (vuelve cuando la app responde).
- Si `just` no está instalado, `info` o `start` fallan o están `sin_implementar`, **acaba mal (❌)** diciéndolo, sin intentar
  arrancar la app de otra forma. Todavía no ha empezado ningún observador, así que no toca el `.plan.md` (ver el paso 5).

La URL de la app **no se escribe en ningún fichero ni en el prompt**: cada subagente la pide a `just info` (`app.md`).

## 3. Las vueltas

Una **vuelta** es un observador y, si no coincide, un corrector. **Como máximo 5 vueltas con corrector**: tras la quinta corrección
se observa una vez más, solo para comprobarla, y si todavía no coincide, ❌.

### 3.1 El observador

Lanza un subagente `general-purpose` (con la herramienta `Agent`), en primer plano, **uno solo a la vez**. Un subagente no ve esta
conversación: su prompt lleva todo lo necesario, con **rutas absolutas** (las de `~` ya resueltas). Plantilla, rellenando lo que va
entre `<>`:

```
Eres el OBSERVADOR de do-test-e2e-depurar. Recorres una app con playwright-cli siguiendo UN test e2e y escribes el .plan.md
con lo que la app HACE de verdad (aunque no sea lo que el test espera). No arreglas nada.

Proyecto (raíz, donde está el justfile): <proyecto>
Fichero de los tests: <ruta absoluta del anexo>   ·   tu test: <Test NNN> (solo ese; los demás no te importan)
.plan.md que tienes que escribir: <ruta absoluta del .plan.md>   (si ya existe, sobrescríbelo entero: describe la app tal como está AHORA)
Seed: <ruta absoluta del seed.spec.ts>   ·   Config de Playwright: <ruta absoluta de playwright.config.ts>
En el .plan.md, las rutas de **Seed:** y **File:** van relativas a la raíz del proyecto: Seed = <ruta del seed relativa>, File = <ruta del .spec.ts relativa>.

Antes de nada:
1. Carga los skills k-test-e2e y playwright-cli con la herramienta Skill (si no están en la lista, lee y sigue
   <HOME>/.claude/skills/<skill>/SKILL.md). Carga también k-just.
2. Lee de <HOME>/.claude/skills/k-test-e2e/references/: reglas-observador.md (tus reglas: síguelas todas),
   playwright-cli.md (el mecanismo de playwright-cli que funciona: manda sobre lo que diga el skill playwright-cli),
   ficheros.md (el formato del .plan.md), app.md y formato.md.
3. Lee tu Test NNN del fichero de los tests.

Qué haces: la app se usa con `just` desde la raíz del proyecto (app.md): mira `just info` y, si no está todo en running,
`just start`; la URL es la de just info. Recorre la app con playwright-cli como dice playwright-cli.md (lanzas el seed con
--debug=cli, te enganchas, pause-at/step-over y no resume, -s=tw-XXXX en todas las órdenes, snapshot tras recargar, resume al
acabar, y comprueba con ps que no queda ningún proceso tuyo) siguiendo solo los pasos de tu test, y escribe el .plan.md con el
formato de ficheros.md (un grupo, un escenario, **Seed:**, **File:**, y en «Application Overview» de dónde sale: la ruta del
anexo y el Test NNN).

Límites: no cambies código de la app, ni el anexo, ni el justfile ni scripts/, ni crees otros ficheros que el .plan.md (los
temporales que crees, bórralos); no pares la app; no hagas commits (ni git add); no hagas preguntas a la persona: lo que no esté
claro, anótalo en tu respuesta.

Devuelve, al acabar, EXACTAMENTE esto:
- Si has podido completar el recorrido o no. Si no (no sale la sesión tw-XXXX, el seed falla, la app no responde...), di por qué
  y qué has visto en el log; no escribas un .plan.md a medias.
- La lista «No coincide»: una viñeta por cada discrepancia entre lo que la app hace y lo que dice el test (resultado distinto, un
  elemento que el test necesita y no tiene nombre accesible estable, un console.error o un 4xx/5xx que el test no provoca a
  propósito...), con el paso del test, lo que dice el test y lo que hace la app. Si no hay ninguna, di «No coincide: ninguna».
  Las discrepancias NO se escriben en el .plan.md.
- Confirmación de que el .plan.md está escrito (con su ruta) y de que no queda ningún proceso tuyo vivo.
```

### 3.2 Comparar

Al volver el observador:

- **Si dice que no ha podido completar el recorrido**, no hay corrector que valga (el fallo no es de la app que el test describe, o
  es del entorno): acaba mal (❌) con su motivo.
- Si no, lee el `.plan.md` y comprueba que existe y que tiene el formato de `ficheros.md` (un grupo, un escenario, `**Seed:**`,
  `**File:**` con la ruta del `.spec.ts` de destino, el origen en «Application Overview», y los resultados en viñetas `- expect:`).
  Si no lo tiene, es un fallo del observador, no de la app: vuelve a lanzar el observador con lo que falta, y cuenta como una
  vuelta más (sin corrector).
- **Compara el `.plan.md` con el `Test NNN`**: cada paso del test tiene su paso en el `.plan.md`, y cada resultado que el test
  espera (**Then**, «Expected result») está en un `- expect:` con lo que la app hace de verdad, y coincide. El observador devuelve
  su lista «No coincide»; **la lista que vale es la suya más lo que añadas tú** al comparar (un paso que falta, un resultado
  distinto que no ha marcado).
- **Sin ninguna discrepancia → ✅**: el `.plan.md` que hay es el final. Salta al paso 4.
- **Con alguna**: si ya se han hecho las 5 correcciones, ❌ (paso 5). Si no, el corrector.

### 3.3 El corrector

Lanza un subagente `general-purpose`, en primer plano. Plantilla:

```
Eres el CORRECTOR de do-test-e2e-depurar. Arreglas el CÓDIGO de la app para que haga lo que dice un test e2e. Nunca arreglas el test.

Proyecto (raíz, donde está el justfile): <proyecto>
Fichero de los tests: <ruta absoluta del anexo>   ·   el test: <Test NNN> (lo que la app DEBE hacer)
.plan.md del observador (lo que la app HACE ahora; solo para leerlo, no lo toques): <ruta absoluta del .plan.md>

Discrepancias que hay que arreglar (lista «No coincide»):
<la lista, vuelta <n> de 5>

Antes de nada:
1. Carga los skills k-test-e2e y k-just con la herramienta Skill (si no están en la lista, lee y sigue
   <HOME>/.claude/skills/<skill>/SKILL.md).
2. Lee de <HOME>/.claude/skills/k-test-e2e/references/: reglas-corrector.md (tus reglas: síguelas todas), app.md, formato.md y
   ficheros.md. Lee tu Test NNN del fichero de los tests.
3. Para saber cómo está hecha la app, mira la wiki del proyecto (skill k-wiki) y el código.

Qué haces: cambia el código de la app para que cada discrepancia desaparezca, con el cambio más pequeño que lo consiga (un
elemento sin nombre accesible estable lleva un aria-label, o un data-testid si no tiene sentido accesible). Después deja la app en marcha CON el código nuevo, siempre con estas tres órdenes y en este orden, desde la raíz del proyecto:
`just stop`, `just build`, `just start`. Si alguna falla, no lo intentes de otra forma: devuelve el fallo.

Si el test no se puede cumplir cambiando código (se contradice a sí mismo o choca con el resto de la especificación): NO toques
nada y devuelve «No se puede cumplir» con lo que hay que cambiar en el test.

Límites: no cambies el test del anexo ni el .plan.md, ni el justfile ni scripts/ (solo se cambian si la tarea lo pide, y no
para que pase algo); no hagas commits ni git add; no pares la app más que con el stop/build/start de arriba; no hagas preguntas.

Devuelve, al acabar, EXACTAMENTE una de estas tres respuestas:
- «Hecho»: qué has cambiado en cada fichero (ruta y qué cambia, y a qué discrepancia responde) y que `just info` ya dice que
  todos los servicios están running con el código nuevo.
- «No se puede cumplir»: por qué, y qué hay que cambiar en el test del anexo. No has tocado nada.
- «Falló»: qué orden de las tres ha fallado y su salida (el log del servicio está en .run/<servicio>.log).
```

Al volver:

- **«No se puede cumplir»** → **acaba mal (❌) ya, sin gastar las vueltas** que queden, diciendo qué hay que cambiar en el test
  (paso 5).
- **«Falló»** → ❌, con lo que dice (paso 5). Lo que haya cambiado el corrector no se deshace.
- **«Hecho»** → comprueba con `just info` que todos los servicios están `running` (si no, ❌), anota lo que ha cambiado (para el
  informe final) y **vuelve a 3.1** con la vuelta siguiente.

## 4. Acaba bien (✅)

Existe el `.plan.md` final, el de la ronda sin discrepancias. **No lo commitea**: queda para quien commitee. **No para la app**
(`app.md`: cada uso posterior mira `just info` antes de arrancarla), aunque la haya arrancado este skill.

## 5. Acaba mal (❌)

Es **❌** si: falta un argumento o no existe el test, el proyecto no está preparado, la app no arranca, el observador no puede
completar el recorrido, el corrector dice «No se puede cumplir» o «Falló», se acaban las 5 vueltas (tras la quinta corrección, la
última observación sigue sin coincidir) o `just info` dice que la app no está arrancada tras corregir.

- **Borra el `.plan.md`** de destino (`rm -f`): solo existe el de un test depurado. Lo borra siempre que ya se haya lanzado algún
  observador (que lo escribe o lo sobrescribe), aunque lo que falle sea otra cosa. Si acaba mal antes de eso (argumentos, proyecto
  sin preparar, la app no arranca), no hay nada que borrar y no toca el `.plan.md` que hubiera.
- **No deshace** lo que el corrector haya cambiado en el código: la persona lo ve en el diff.
- No para la app.

## 6. Informe final

Termina con un resumen corto, en español, que empiece por **✅** o **❌** (es lo que lee `/do-plan-aplicar` para marcar el
check) y diga qué ha hecho:

- el test (fichero y `Test NNN`) y el `.plan.md` de destino (y si existe o se ha borrado);
- **cuántas vueltas** se han hecho y, de cada una, qué discrepancias dio el observador;
- **qué cambió el corrector**, fichero a fichero (o que no hizo falta ningún cambio);
- si acaba mal, el motivo y qué hay que hacer (por ejemplo, qué cambiar en el test del anexo);
- si el commit actual no es el del paso 1, que algún subagente ha commiteado (no debía).
