---
name: do-test-reparar
description: Pasa todos los tests del proyecto con just (build, test-offline-fast, test-offline-slow y test-online-slow) y, si algo falla, lo repara en un bucle de hasta 3 vueltas de reparar y pasarlos todos otra vez, que se para antes si todo pasa o no queda nada que intentar - arregla el código o el test (lo actualiza, lo relaja o lo reescribe) según la intención de los cambios, propone borrar un test sin borrarlo y, si no está claro, no toca nada; los e2e los repara con do-test-e2e-reparar y los tests cambiados los revisa otro agente con do-test-revisar. No pregunta ni commitea. Con la ruta de un plan recién aplicado, guarda además el resultado en su .aplicado.json. Acaba bien (✅) si todo pasa o no hace falta pasarlo; acaba mal (❌) si algo sigue fallando o no se ha podido comprobar. Usar cuando se pida pasar y reparar los tests, cuando falle la suite o al acabar de aplicar un plan.
argument-hint: "[ruta de un plan recién aplicado]"
---

# /do-test-reparar [plan]

Deja los tests del proyecto pasando: los pasa todos, repara lo que falla y los vuelve a pasar, hasta que no falla nada o
**hasta 3 vueltas**. Lo que no se consigue reparar se cuenta.

Una **vuelta** son los pasos 3, 4, 5 y 6: entender los fallos, reparar, revisar los tests cambiados y pasarlo todo otra vez.
`<v>` es su número: 1, 2 o 3. La primera vez que se pasan los tests (paso 2) no es una vuelta.

Las órdenes de este skill son de bash: en Windows, lánzalas con la herramienta Bash (Git Bash), no con PowerShell.

Reglas que valen siempre:

- **No preguntes nada**: puede no haber nadie. Lo que no esté claro no se toca y se cuenta en el informe.
- **No cambies** el `justfile`, `scripts/` ni los planes, y no hagas commits, `git add`, `stash`, `checkout` ni `reset`:
  suele haber cambios sin commitear que no son tuyos.
- **No omitas ni borres ningún test** (`skip`, comentarlo, quitarlo de la suite...).
- **No acabes tu turno hasta llegar al paso 7**: si algo está en segundo plano, espéralo.

## 1. Preparar

Carga el skill `k-just` y trabaja desde la raíz del repositorio (`git rev-parse --show-toplevel`). Crea una carpeta
temporal con `mktemp -d` y apunta su ruta: es `<tmp>` en lo que sigue. Cada llamada a Bash es un shell nuevo, así que
escribe siempre las rutas enteras.

**Sin plan**: si no hay `justfile` o `just` no está instalado, dilo y acaba con ❌. Si no, sigue en el paso 2.

**Con plan** (`<plan>`), en este orden. Cada orden con `planes.py` lleva delante, en la misma llamada, la línea `py=`:

```bash
py="$(for p in python3 python py; do "$p" -c '' >/dev/null 2>&1 && { echo "$p"; break; }; done)"
"$py" "$HOME/.claude/skills/do-plan/planes.py" sesion-inicio <plan> --tipo reparar
```

1. Si no existe su `.aplicado.json` definitivo (`tareas.aplicado.json` junto a `tareas.md`), el plan no está aplicado:
   dilo y acaba con ❌ sin hacer nada más.
2. **Abre la sesión** con la orden de arriba. Si da error, dilo y acaba con ❌. Desde aquí, pase lo que pase, se acaba por
   el paso 7, que la cierra.
3. `planes.py solo-md`: si escribe `sí`, ve al paso 7 con `no hacen falta`. Si escribe `no`, sigue. Si da error, no se
   sabe: sigue también, y dilo en el informe.
4. Si no hay `justfile` o `just` no está instalado, ve al paso 7 con `sin comprobar`.

## 2. Pasar los tests

Se lanzan **de una en una** y en este orden: `build`, `test-offline-fast`, `test-offline-slow`, la app (abajo) y
`test-online-slow`. Si falla un test se sigue con las demás recetas. Si falla `build`, no se lanza ninguna más: probarían
otro código.

**Cada receta, suelta**, porque puede durar más que el máximo de la herramienta Bash (10 minutos). Lánzala con esta orden, en
una llamada normal, sin `run_in_background` (en agent-cloud no existe). `<n>` dice qué pasada es y no se repite nunca con la
misma receta, porque la espera daría por bueno el resultado de otra:

- `1`, la primera vez.
- `<v>` + 1, la del paso 6: `2` en la vuelta 1, `3` en la 2 y `4` en la 3.
- `v<v>-<i>`, lo que se vuelve a lanzar dentro del paso 4, con `<i>` = 1, 2, 3... en cada lanzamiento de la vuelta: `v1-1`,
  `v1-2`...

```bash
set -m
bash -c 'just <receta> > "<tmp>/<n>-<receta>.log" 2>&1; echo $? > "<tmp>/<n>-<receta>.codigo"' > /dev/null 2>&1 < /dev/null &
echo $!
```

Vuelve enseguida y escribe el PID de la receta, que sigue corriendo; apúntalo. Con `set -m`, la receta y todo lo que lanza
van en su propio grupo de procesos, y así se puede parar entera. Sin `nohup`: los tests heredarían SIGHUP ignorado, y fallarían
los que prueban señales.

Y espera en primer plano, con `timeout` de 200000. Repite esta orden, tantas veces como haga falta, mientras diga
`sin acabar`:

```bash
f="<tmp>/<n>-<receta>.codigo"
for i in $(seq 85); do [ -s "$f" ] && break; sleep 2; done
cat "$f" 2>/dev/null || echo "sin acabar"
```

El fichero tiene el código de salida: 0 es que va bien. Si a las 2 horas no ha acabado, o su proceso ha terminado sin dejar
el fichero (`kill -0 <pid>` falla), párala con `kill -- -<pid>` (con el guion delante del PID) y cuenta como que falla.

**No implementada**: una receta que falla y cuyo log tiene la línea `ERROR: <receta>.sh no está implementado`, o que no
existe en el `justfile`, no es un fallo. Se salta y se cuenta en el informe. Que un test diga «no está implementado» en
otra línea sí es un fallo.

**La app**, antes de `test-online-slow`. Mira `just info` la primera vez y apunta si estaba arrancada, para dejarla igual al
acabar.

- Si no lo está, `just start`.
- Si ya lo está, `just stop` y `just start`: puede llevar el código de antes de los cambios.
- Si `info` no está implementada, cuenta con que no estaba arrancada.
- Si `start` no está implementada, lanza `test-online-slow` igual. Si dice que la app no está arrancada, cuenta como no
  implementada: el proyecto aún no tiene cómo pasarla.
- Si `start` falla de otra forma, es un fallo más que reparar, y `test-online-slow` no se lanza.

Al acabar la primera pasada:

- **Todo va bien** → paso 7 con `pasan`. Si no se ha llegado a pasar ninguna receta de test, porque ninguna está
  implementada, con `sin comprobar`.
- **Algo falla** → paso 3, que empieza la vuelta 1.

## 3. Entender los fallos

**Guarda antes una copia de todo**, sin haber tocado nada en esta vuelta:

```bash
"$HOME/.claude/skills/do-test-reparar/copias.sh" guardar "<tmp>/copia-<v>"
```

Esa es la copia del inicio de la vuelta. Con `cambios <copia>` se ve qué ha cambiado desde entonces, y con
`deshacer <copia> <fichero>...` se dejan esos ficheros como estaban, con lo que ya tuvieran sin commitear y lo reparado en las
vueltas anteriores, y se borran los que ha creado esta. Usa siempre la copia de la vuelta en la que estás, menos con los e2e,
que tienen la suya (paso 4). Si `guardar` falla, no repares nada más: ve al paso 7 con `fallan`. Lo reparado en las vueltas
anteriores se queda.

Saca de los logs de la última pasada qué falla y busca **la intención** de los cambios:

- Con plan: el plan entero, con sus partes y los de su `sources`.
- Lo que ha cambiado: `git diff "${AGENT_KIT_SHA_BASE:-HEAD}"` y los ficheros nuevos de `git status`. Si no hay nada, los
  últimos commits. Ahí salen también tus arreglos de las vueltas anteriores: no son la intención de nadie y no justifican
  cambiar un test.
- La historia del test: `git log -p --follow -- <test>`.

Lee el test y el código que prueba, y decide cada fallo por su causa (varios tests pueden fallar por lo mismo):

| Qué ha pasado | Qué se hace |
|---|---|
| Se ha roto algo que debía seguir igual | Arreglar el código |
| El comportamiento cambió a propósito | Actualizar el test |
| El test es demasiado estricto: exige algo que nadie pide (un texto exacto, un orden, un tiempo) | Relajar solo eso, sin dejar de comprobar lo importante |
| El test es tautológico: copia el código en vez de comprobar lo que hace | Reescribirlo para que compruebe el comportamiento |
| El test no aporta nada, o lo que prueba se ha eliminado a propósito | **Proponer** borrarlo en el informe, sin tocarlo |
| No está claro | No tocar nada y contarlo |

Que un test haya empezado a fallar con el cambio no dice quién tiene la culpa: para cambiar el test hace falta poder señalar
qué lo justifica (el plan, un commit o lo que el test exige de más). Un fallo del entorno (falta un programa, no hay red) o
uno intermitente, que al lanzarlo suelto pasa, es de «No está claro».

**Desde la vuelta 2**, mira antes en `<tmp>/apuntes.md` (paso 4) qué se hizo ya con cada fallo:

- **No se reintenta**, ni por el test ni por el código: lo que no estaba claro, los tests cuyo cambio rechazó la revisión
  del paso 5 (o no se pudo revisar) y los que propones borrar. Quedan para la persona.
- **Se reintenta de otra forma** lo que se intentó y no se consiguió, también los e2e que acabaron en ❌ (salvo los de
  «No está claro»). Si sigue puesto un arreglo de una vuelta anterior que no ha servido, quítalo a mano: la copia de esta
  vuelta ya lo lleva.
- **Un test que antes pasaba y ahora falla** es un fallo más, pero lo ha causado la reparación, si no es intermitente: mira
  primero tus arreglos.

## 4. Reparar

En cada vuelta, un intento por causa, en este orden:

1. **`build`**, si es lo que ha fallado. Repáralo y vuelve a lanzarlo. Si pasa, lanza las recetas que faltaban (paso 2) y
   sigue con lo que falle en ellas, que se decide como en el paso 3, sin guardar otra copia. Si no pasa, deja solo los
   cambios que hayan quitado algún error, deshaz los demás y ve al paso 5.
2. **Todo lo que no sean e2e**, tú mismo, con el cambio más pequeño que lo arregle. Comprueba cada arreglo lanzando suelto
   el test. Si no lo consigues, deshaz lo que hayas cambiado para ese fallo.
3. **Los e2e**, los `.spec.ts` de Playwright que falla `test-online-slow` (los unitarios de Angular también acaban en
   `.spec.ts`, y no lo son). De uno en uno, porque comparten la app:
   1. Si ha cambiado el código desde que se arrancó la app, `just stop`, `just build` y `just start`.
   2. Guarda otra copia, `<tmp>/copia-<v>-e2e-<k>`, con `<k>` = 1, 2, 3... por cada e2e de la vuelta.
   3. Lanza un subagente `general-purpose` con el prompt de abajo y espéralo.
   4. Mira los `cambios` desde esa copia. Si ha acabado en ❌, deshaz todo lo que ha tocado. Si ha borrado el test, porque
      su funcionalidad ya no existe, restaura el `.spec.ts` y su `.guion.md` y propón borrarlos.

Apunta en `<tmp>/apuntes.md`, sin borrar lo de las vueltas anteriores, la vuelta y, para cada causa, también las que no has
tocado: qué tests fallaban, qué has hecho o probado y por qué, **qué ficheros has tocado** (hace falta para deshacer), cómo
ha acabado y si se puede reintentar. Un e2e en ❌ se puede, salvo que su informe diga que no se ha podido decidir de quién es
el fallo: eso es «No está claro».

```
Repara un test e2e que falla: carga el skill do-test-e2e-reparar con la herramienta Skill (si no está en la lista, lee
<HOME>/.claude/skills/do-test-e2e-reparar/SKILL.md) y síguelo entero con este argumento: <ruta del .spec.ts>
Raíz del proyecto: <raíz>
Plan recién aplicado, que da la intención de los cambios: <plan, o «ninguno»>
Lo que ha salido al fallar:
<la parte útil del log>
Lo que ya se ha probado en otras vueltas y no ha servido (prueba otra cosa y díselo a tus subagentes):
<lo apuntado y si está deshecho, o «nada»>

No hagas preguntas ni commits. No acabes tu turno hasta terminarlo. Lo último que haces es escribir el informe final del
skill, entero, en <tmp>/e2e-<v>-<k>.informe, y devolverlo también como respuesta.
```

**Esperar a un subagente**: si la herramienta `Agent` te devuelve el control antes de que acabe, espera a su fichero
`.informe` con la misma orden que a una receta. Si acaba sin escribirlo o pasan 2 horas, cuenta como ❌.

## 5. Revisar los tests cambiados

Lanza `copias.sh cambios "<tmp>/copia-<v>"`: lo que ha cambiado en esta vuelta. Si no ha cambiado ningún test ni fichero de
apoyo de los tests (fixtures, mocks, datos esperados, snapshots), pasa al paso 6. Si ha cambiado alguno, los juzga **otro
agente**: un subagente `general-purpose` nuevo, con este prompt. `cambios` ha dejado en `<tmp>/copia-<v>/antes` cómo eran.

```
Revisa los cambios en unos tests: carga el skill do-test-revisar con la herramienta Skill (si no está en la lista, lee
<HOME>/.claude/skills/do-test-revisar/SKILL.md) y síguelo entero con estos argumentos:
<rutas de los tests y ficheros de apoyo cambiados> --plan <plan, si lo hay> --antes <tmp>/copia-<v>/antes
Raíz del repositorio: <raíz>
Qué fallaba antes de cambiarlos:
<por cada test, la parte útil del log>

No modifiques nada del repositorio ni hagas preguntas. Lo último que haces es escribir el informe final del skill, entero, en
<tmp>/revisar-<v>.informe, y devolverlo también como respuesta.
```

No le expliques por qué has cambiado cada test: lo tiene que ver él.

- **Los que marca con ✅** se quedan.
- **Los que marca con ❌** se deshacen con la copia de la vuelta y cuentan como sin reparar, con su motivo. No se
  reintentan en otra vuelta.
- **Un ❌ sin viñetas, o que no haya informe**, es que no se ha podido revisar: se deshacen todos los tests cambiados en la
  vuelta, y tampoco se reintentan. Un test que no sale en las viñetas tampoco está dado por bueno.

Al deshacer un test, **el código que se cambió por la misma causa se deshace también**: era un solo arreglo. Si ese
fichero lleva además el arreglo de otra causa, no uses la copia: quita a mano solo lo de esta. El código de las demás causas se
queda.

Añade a los apuntes lo que se ha deshecho y por qué.

## 6. Pasarlo todo otra vez

Lanza `copias.sh cambios "<tmp>/copia-<v>"` y apunta si ha quedado algún cambio de esta vuelta. Si no ha quedado ninguno y
ningún fallo de la vuelta era intermitente, no hace falta repetir los tests: paso 7 con `fallan`.

Si no, todo el paso 2, desde `build` y con la app reiniciada, como pasada `<v>` + 1. Después:

1. **Todo va bien** → paso 7 con `pasan`.
2. **Algo falla** y se cumple una de estas → paso 7 con `fallan`:
   - Era la vuelta 3.
   - En esta vuelta no ha quedado ningún cambio.
   - Todo lo que falla es de lo que no se reintenta (paso 3).
3. **Algo falla** y no se cumple ninguna → paso 3, con la vuelta siguiente.

Si un arreglo ha roto otro test y te paras con ese test fallando, no deshagas nada: cuéntalo en el informe.

## 7. Acabar

Siempre, también si algo se ha torcido a medias:

1. **La app**: si no estaba arrancada al empezar y ahora lo está, `just stop`. Si lo estaba, déjala arrancada.
2. **La sesión**, si se abrió, con el valor al que se ha llegado (`pasan`, `fallan`, `sin comprobar` o `no hacen falta`).
   Si te has parado sin acabar de saberlo, es `fallan` si has visto fallar algo y `sin comprobar` si no.

   ```bash
   "$py" "$HOME/.claude/skills/do-plan/planes.py" sesion-fin <plan> --aplicado --tests "<valor>"
   ```

   Si da error o dice que quedan tareas sin hacer, cuéntalo en el informe.
3. **La carpeta temporal**: lee `<tmp>/apuntes.md`, que hace falta para el informe, y borra `<tmp>`.

El informe es corto. La primera línea empieza por **✅** (`pasan` o `no hacen falta`) o **❌** (`fallan`, `sin comprobar` o
no se ha hecho nada) y dice el valor. Después, solo lo que haya, contando todas las vueltas:

- Qué recetas se han pasado, con su último resultado, y cuáles no están implementadas.
- Cuántas vueltas ha habido, qué se arregló en cada una y por qué se paró (todo pasa, era la tercera, la última no dejó
  cambios, solo queda lo que no se reintenta o no se pudo guardar la copia).
- Qué se ha arreglado en el código, con sus ficheros.
- Qué tests se han actualizado, relajado o reescrito, y por qué.
- Qué tests propone borrar, y por qué.
- Qué sigue fallando: el error, qué se probó, si se deshizo su reparación (y por qué la rechazó la revisión), si lo ha roto un
  arreglo y qué hay que decidir.
