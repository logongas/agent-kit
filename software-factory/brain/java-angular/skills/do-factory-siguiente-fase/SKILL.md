---
name: do-factory-siguiente-fase
model: sonnet
description: Decide en qué fase de la fábrica está un issue, leyendo sin ejecutar código. Lo lanza la fábrica como agente decidir-fase al principio de cada vuelta, con la ruta de la entrada como argumento; termina con la fase, el motivo y las dudas abiertas como salida estructurada.
argument-hint: "<ruta de entrada.json>"
disable-model-invocation: true
---

# /do-factory-siguiente-fase $ARGUMENTS

Decide en qué fase está el issue **ahora**. Es la pieza central de la fábrica: el skill de fase hace una unidad de trabajo y termina, y aquí se decide qué toca después. No hay orden fijo: el issue puede repetir fase, saltarse fases o volver a una anterior.

- Es el agente `decidir-fase` del contrato de los skills de la fábrica (`~/.claude/skills/do-factory-comun/contrato.md`): se lanza en la raíz del proyecto (el worktree del issue), en la rama del issue (`rama_issue` de la entrada), ya al día.
- Todo lo que sabes del issue está en la entrada, el fichero `$ARGUMENTS`. De ella usas:
  - `issue`: su número, título y cuerpo;
  - `comentarios`: los de la fábrica, del más antiguo al más reciente;
  - `estado`: la columna en la que está ahora el issue (`Pendiente`, una fase, `Humano`);
  - `fases`: las fases, en orden;
  - `carpeta_issue`: la carpeta del issue, `<planes>/N-slug`. Puede no existir todavía (issue nuevo);
  - `rama` (la de desarrollo), `rama_issue`, `wiki` y `planes`.

## Reglas

- **Solo lees.** No compilas, no pasas tests, no modificas código ni planes. Lo que se ha ejecutado lo sabes por los informes de vuelta, que dicen qué orden se lanzó y qué salió. La única excepción es el caso Humano (ver abajo).
- **No preguntas nada**: corres sin nadie delante.
- **Del issue, solo lo que trae la entrada**: `issue.titulo`, `issue.cuerpo` y `comentarios`. No intentes leerlo de otra forma, tampoco por la red: no tienes token ni credenciales de GitHub. Los comentarios son solo los de la fábrica: los de la persona no llegan, y lo que ella cambie en la rama se ve en sus commits (ver abajo).

## Qué leer

1. `contrato.md` y `formatos.md` de `~/.claude/skills/do-factory-comun/`: el contrato de los agentes de la fábrica y los formatos de los informes y de los ficheros de la carpeta.
2. `fases` de la entrada. Las fases posibles son esas, más **Humano**, y el resultado **Terminado**.
3. Por cada fase de `fases`, el `SKILL.md` de su skill (`~/.claude/skills/do-factory-fase-<fase>/SKILL.md`, con el nombre de la fase sin acentos, en minúsculas y con guiones: `Creando tests` → `do-factory-fase-creando-tests`), solo sus secciones **«Cuándo toca»** y **«Terminada cuando»**. Son las que dicen cuándo está terminada cada fase: no las supongas. Son las de `~/.claude/skills/`, no las que pueda tener el proyecto en su `.claude/skills/`.
4. El issue: `issue.titulo` e `issue.cuerpo`, y `comentarios` (ver `formatos.md`, «Leer el issue»). El último informe de vuelta es el último comentario con `### Informe de vuelta`.
5. La rama: `git log --oneline -20` y, con `git show --stat`, los commits de la vuelta anterior (los que hay desde el informe anterior; una vuelta puede dejar varios), y lo que haga falta del código.
6. La carpeta del issue (`carpeta_issue`), si existe: los planes, `progreso.md`, `cambios-plan.md`, `dudas.md` y `notas.md`, y qué planes están desfasados, con el skill `do-factory-planes-desfasados`.
7. La wiki, con el skill `k-wiki`, en la carpeta `wiki` de la entrada: su `index.md` y la página de desarrollo (cómo se compila y se prueba), si existe.

## Cómo se decide

En este orden. La primera que se cumple decide:

1. **Sin lista de planes.** El cuerpo del issue no tiene la sección `Planes`, o la tiene sin ningún plan marcado (ver `formatos.md`, «Los planes») → **Humano**: la persona tiene que decir qué planes necesita.
2. **Fallo de entorno.** El último informe dice `fallo de entorno` (sin red, sin disco, una herramienta que falta) → **Error**, con el motivo. No es una fase: repetirla no lo arregla.
3. **Dudas sin resolver.** `dudas.md` tiene alguna con `Estado: [ ]` → **Humano**.
4. **Rebotes.** Los tres últimos informes son de la misma fase y la misma unidad de trabajo, sin avance entre ellos → **Humano**.
5. **Planes.** Falta algún plan de la lista del issue (solo los marcados), hay algún cambio `[ ]` en `cambios-plan.md` o `do-factory-planes-desfasados` da alguno → **Planeando**.
6. **Informes que no cuadran.** Si los commits de la última vuelta tocan código que su informe no menciona, si falta el informe de la última vuelta (una sesión de fase que falla deja sus commits sin informe), o si hay un commit `restos sin commit`: no des nada por bueno. Elige la fase que lo vuelva a comprobar: **Implementando** si lo que no se sabe es si compila la aplicación, **Depurando** si hay tests.
7. **Fases sin terminar.** La primera fase de `fases`, en su orden, cuya «Terminada cuando» no se cumpla, mirando su «Cuándo toca». Un test que no compila es de Depurando, no de Implementando.
8. **Todo terminado** → **Terminado**, pero solo después de la comprobación de abajo.

Los commits de la persona empiezan por `[Humano]`: `[Humano] Dudas resueltas: ...` (con ellos, una duda resuelta ya no cuenta) y `[Humano] Revisión: ...` (la persona revisó un issue terminado y pide que se siga: lo que pide está en `cambios-plan.md` o `notas.md`). Los commits sin prefijo de fase también pueden ser de la persona, hechos al revisar: cuentan como código que nadie ha compilado ni probado todavía. Lo mismo un **merge de la rama de desarrollo** (`Merge remote-tracking branch 'origin/<rama>' into issue_N_slug`, el que hace la fábrica, también cuando el conflicto lo ha resuelto `do-factory-fusionar`, o un merge de la persona que trae `<rama>`) que trae código de otros issues: después de él toca **Depurando**, aunque todo lo demás esté terminado. Un comentario `### Verificación` que diga que la red de seguridad falla también es de Depurando, con la salida que trae.

### Antes de devolver Terminado

Fusionar es lo único irreversible del bucle. Antes de devolver Terminado:

1. Escribe una línea por fase de `fases` con «terminada» y la evidencia: qué informe (fecha y fase) o qué commit lo demuestra, y qué orden se lanzó con qué resultado. Si para alguna fase no hay evidencia, no está terminada.
2. Lanza un subagente refutador (`Agent`, `model: "sonnet"`) que no haya visto tu razonamiento más que lo necesario: dale la carpeta, el número del issue, tus líneas de evidencia y este encargo:

   > «Tu único trabajo es encontrar por qué este issue NO está terminado. Lee el cuerpo del issue y los comentarios de la fábrica en `$ARGUMENTS` (`issue.cuerpo` y `comentarios`; no leas el issue de otra forma), sus planes, `progreso.md`, el `git log` y el código. Busca: tareas o criterios de aceptación sin hacer o sin test, informes que no cuadran con los commits, órdenes que no se ejecutaron después del último cambio de código, dudas o cambios de plan abiertos. No modifiques nada. Devuelve cada motivo con su prueba (fichero y línea, commit o comentario), o `NADA QUE OBJETAR` y por qué se sostiene.»
3. Si encuentra algo que se sostiene, no es Terminado: decide con ese hecho como si fuera uno más.

## El caso Humano

Cuando la decisión es **Humano** por los puntos 1 o 4 (en el 3 las dudas ya están escritas), apunta el motivo en `<carpeta_issue>/dudas.md`, con el formato de `formatos.md`: sus `Opciones` (la recomendada la primera y «Otra» la última) y una respuesta recomendada, y haz un commit en la rama del issue con solo ese fichero:

```bash
git add <carpeta_issue>/dudas.md
git commit -m "[Humano] <motivo en una línea>"
```

Sin push: lo sube la fábrica después de comprobar que el commit solo toca ese fichero.

Si la carpeta no existe, créala con ese fichero. Es lo único que escribes: si un commit toca otro fichero, la fábrica descarta la sesión entera, y lo que dejes sin commit se tira al acabar.

Con **Humano**, por cualquiera de los tres puntos, la salida lleva en `dudas` todas las dudas abiertas de `dudas.md` (las de `Estado: [ ]`), al menos una. Con ellas la fábrica compone la ronda en la que responde la persona. Cada una, con los campos del esquema:

- `id`: `D-nn`; `pregunta`: el título de la duda, sin el `D-nn · `.
- `contexto`, `respuesta_recomendada`, `descartado` y `abierto`: lo que dicen sus líneas, o `""` si no las tiene.
- `opciones`: las de `Opciones`, cada una con su `texto` y `"recomendada": true` solo en la recomendada. **Sin «Otra» y sin «(recomendada)» en el texto**: los pone la fábrica en la ronda, «Otra» la última. Una duda sin `Opciones` lleva una sola, su respuesta recomendada, como recomendada.

## Qué devuelves

La salida estructurada del esquema `esquemas/decidir-fase.v1.json` de la carpeta de la entrada (ver `contrato.md`, «Al terminar, siempre»):

- `version`: `1`.
- `fase`: exactamente una de `fases`, `Humano`, `Terminado` o `Error`.
- `motivo`: **una sola línea**, sin saltos. Se le pasa tal cual al skill de la fase, así que tiene que decirle qué hacer: «falta spec.md», «TAREA-03 sin hacer», «el último informe dice que SaludApiTest falla con 404», «el commit a1b2c3d toca SaludController.java y no hay informe que diga si compila».
- `dudas`: las de «El caso Humano»; con cualquier otra fase, `[]`.

**El `motivo` pide una sola unidad de trabajo**: la siguiente. Si quedan más, se pueden nombrar como contexto («después quedan diseno.md y tareas.md»), pero nunca como encargo («aplicar C-01 y C-02 y después escribir tareas.md»): el skill de fase hace lo que se le pide, y una vuelta con varias unidades es más difícil de juzgar en la vuelta siguiente.
