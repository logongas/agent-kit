# Contrato de los skills de la fábrica

Lo siguen todos los skills `do-factory-*` que la fábrica lanza como agente: el de decidir la fase
(`decidir-fase`), los de cada fase (`fase`), el de fusionar la rama de desarrollo (`fusionar`) y
los que aplican las respuestas de la persona (`respuestas-dudas` y `respuestas-cerrar`). Cada
`SKILL.md` cuenta solo lo propio de su agente. Los formatos están en [formatos.md](formatos.md).

## Cómo se lanzan

```
/<skill> <ruta absoluta de entrada.json>
```

En una máquina virtual (el sandbox) nueva, solo de esta sesión, en la raíz del proyecto (el
worktree del issue) y en la rama del issue (`rama_issue` de la entrada), sin nadie delante y con un
tiempo máximo. El argumento es la ruta de la entrada: todo lo que el agente puede saber del issue
está ahí.

## La entrada

`entrada.json`, el fichero que llega como argumento del skill. Está fuera del proyecto (no entra en
git) y es de solo lectura. Su formato, en [formatos.md](formatos.md), «La entrada». Los campos:

| Campo | Para qué tipos | Qué es |
| --- | --- | --- |
| `version`, `tipo` | todos | La versión de la entrada (1) y el tipo de agente |
| `issue` | todos | `repositorio`, `numero`, `titulo`, `cuerpo` y `url` del issue |
| `comentarios` | todos | Los comentarios de la fábrica, del más antiguo al más reciente, cada uno con su `fecha` y su `texto`, sin marcas. Los demás no llegan |
| `estado` | `decidir-fase` | La columna en la que está el issue: Pendiente, una fase... |
| `fases` | `decidir-fase` | Las fases, en orden |
| `fase`, `motivo` | `fase` | La fase que se trabaja y por qué la ha elegido `decidir-fase`, tal cual |
| `carpeta_issue` | todos | La carpeta del issue, `<planes>/<N>-<slug>`. Puede no existir todavía: la crea quien escriba primero en ella |
| `rama` | todos | La rama de desarrollo, de la que sale la del issue y a la que se fusiona |
| `rama_issue` | todos | La rama del issue, `issue_N_slug`: en la que se trabaja |
| `wiki` | todos | La carpeta de la wiki del proyecto |
| `planes` | todos | La carpeta de los planes |
| `persona` | `respuestas-*` | La cuenta a la que se menciona en el comentario (`@<persona>`) |
| `ronda` | `respuestas-*` | La ronda que ha respondido la persona: `tipo`, `sha`, `url`, `texto` y `posteriores` |
| `desarrollo` | `fusionar` | `commit` de la rama de desarrollo que se trae e `issues` que trae (título y cuerpo de cada uno) |
| `vuelta` | todos | El número de la vuelta |

## Al empezar, leer

1. **La entrada**, el fichero que llega como argumento. No hay otra forma de leer el issue: el
   agente no tiene token ni credenciales de GitHub, y no intenta leerlo por la red, aunque el
   repositorio sea público.
2. **[formatos.md](formatos.md)**: los formatos de todo lo que se lee y se escribe.
3. **`AGENTS.md`** del proyecto, en su raíz.
4. **La wiki**, con el skill `k-wiki`: lo que dice para leerla y para escribirla. La carpeta de la
   wiki es la del campo `wiki` de la entrada, no la que diga la configuración del proyecto.
5. **Los planes** de la carpeta del issue, los que pide la lista de planes del cuerpo del issue
   ([formatos.md](formatos.md), «Los planes»), en su orden y enteros. Lo que manda es su
   **Intención**: si un paso choca con la realidad, se decide pensando en el porqué.
6. **`notas.md`**: lo que intentaron las vueltas anteriores. No se repite un intento que ya falló sin
   un motivo nuevo.
7. **`progreso.md`, `cambios-plan.md` y `dudas.md`**, si existen.

## Compilar y probar

Con el skill **`do-software-factory-build`** del proyecto (`.claude/skills/do-software-factory-build/`), desde la raíz del
proyecto:

```
sh .claude/skills/do-software-factory-build/proyecto.sh compilar
sh .claude/skills/do-software-factory-build/proyecto.sh test [filtro]
```

- Sale con 0 si va bien; con cualquier otro código, ha fallado, y su salida dice por qué. Las
  órdenes se sacan de ahí, no de memoria ni de la wiki.
- Qué prueba `test` y qué admite como `filtro` (con filtro solo pasan los tests que casan) lo dice
  el `SKILL.md` de `do-software-factory-build`, que es de cada proyecto: se lee antes de usarlo.
- `verificar` es la red de seguridad: la lanza la fábrica en un sandbox limpio cuando el issue está
  terminado. Los agentes usan `compilar` y `test`.
- **`.claude/skills/do-software-factory-build/` no se toca nunca**, ni para arreglarlo: es la red de seguridad. Un
  commit que lo cambie hace que se descarte la sesión entera. Si `proyecto.sh` falla por el entorno
  (sin red, sin disco, una herramienta que falta) y no por el código, se dice en el informe como
  `fallo_entorno` y se termina, sin arreglar el script ni el código.

## Mientras se trabaja

- **No se pregunta nunca.** Una duda se resuelve con el skill `do-factory-decidir`. Si devuelve
  `A HUMANO`, la duda va a `dudas.md` con sus `Opciones` ([formatos.md](formatos.md), «dudas.md»)
  y la sesión termina ahí, con su commit y su salida.
- **Nunca el modelo por defecto.** La fábrica lanza cada agente con `--model`, y cada `Agent` que
  lance un skill (también los de `do-factory-decidir`) lleva su `model` explícito: `sonnet` para
  buscar, razonar y refutar; `opus` para juzgar. Sin él se hereda el modelo por defecto, que puede
  ser el más caro.
- **Lo que no es del agente no se toca**, aunque esté al lado y sea fácil. Si se ve algo que
  convendría hacer, se apunta en `notas.md`.

En los skills de fase, además:

- **Una sola unidad de trabajo** (la que diga el `SKILL.md` de la fase), y se termina. No se empieza
  la siguiente aunque sobre tiempo. **Tampoco si el motivo pide varias**: se hace la primera y el
  campo `queda` dice las demás.
- **El motivo manda**: dice qué hay que hacer aunque los ficheros digan otra cosa. Si dice que no
  compila, se comprueba aunque `progreso.md` diga que está todo hecho.
- **Los planes solo los escribe `do-factory-fase-planeando`.** Si otra fase ve que un plan está mal,
  lo apunta en `cambios-plan.md` con la prueba, y sigue con lo que pueda o termina.

## Git

- **Se trabaja en `rama_issue`** y se termina en ella. No se cambia de rama, no se hace push, no se
  fuerza nada y no se reescribe la historia: nada de rebase, de `commit --amend` ni de `reset` de
  commits ya hechos. El commit en el que acaba la sesión tiene que descender del commit con el que
  empezó.
- **Nada a medias al terminar**: ni un rebase, ni un merge, ni un cherry-pick. Si la sesión acaba en
  otra rama o con algo a medias, la fábrica la descarta entera (estado de git inválido). La excepción
  es el merge de `fusionar`, que llega a medias y se deja a medias: ese agente solo edita ficheros,
  sin `git add`, `git commit` ni `git merge --abort`, y la fábrica cierra o cancela el merge según su
  salida.
- **Lo que vale, con commit** (menos en `fusionar`). Los cambios sin commit de `decidir-fase` y de
  `respuestas-*` se tiran al acabar la sesión. Los de una fase los guarda la fábrica en un commit
  aparte (`[<Fase>] restos sin commit`), para que la vuelta siguiente lo note: mejor no dejarlos. En
  `fusionar`, lo que quede cambiado entra en el commit del merge, si la fábrica lo cierra.
- **Qué ficheros puede cambiar cada agente** (la fábrica lo comprueba en los commits, o en los
  ficheros que ha tocado `fusionar`, y, si no se cumple, lo descarta todo):

  | Tipo | Puede cambiar |
  | --- | --- |
  | `decidir-fase` | Solo `<carpeta_issue>/dudas.md` |
  | `respuestas-dudas`, `respuestas-cerrar` | Solo lo de `<carpeta_issue>/`, y sin commits si el resultado es `Humano` o `Cerrar` |
  | `fase`, `fusionar` | Cualquier fichero salvo los de `.claude/skills/do-software-factory-build/`. En `fusionar`, lo que trae el merge en esa carpeta desde la rama de desarrollo se deja como llega |

## Al terminar, siempre

Aunque no se haya podido hacer nada:

1. **`notas.md`**, en los skills de fase y en `fusionar`: añadir al final qué se intentó, qué pasó y
   qué se probaría después ([formatos.md](formatos.md), «notas.md»).
2. **Los commits** de la sesión, con el prefijo de [formatos.md](formatos.md), «Los commits de la
   vuelta». **Sin push**: los sube la fábrica cuando ha comprobado lo que tocan. En `fusionar`,
   ninguno.
3. **El resultado, como salida estructurada**: la respuesta final de la sesión es el JSON del tipo de
   agente, que Claude Code valida con el esquema que le pasa la fábrica (`--json-schema`) y que la
   fábrica lee del campo `structured_output` de la salida. No se escribe en un fichero ni se copia en
   el texto final. Lo que no cumple el esquema es un fallo de la vuelta.

Y nunca:

- **Comentar en el issue ni moverlo**: no hay token ni credenciales de GitHub. La fábrica compone y
  publica los comentarios con la salida, después de subir los commits.
- **Crear issues.**

## Los esquemas de la salida

La fábrica deja en cada sesión, en la carpeta `esquemas/` que está junto a `entrada.json`, el
esquema de la salida de cada tipo de agente: el mismo que le pasa a Claude Code con `--json-schema`
(el de `decidir-fase`, ya con las fases del proyecto). Ahí está el contrato: qué campos lleva cada
salida, cuáles son obligatorios y qué valores admiten. Los nombres de los campos van en español.

| Tipo | Esquema |
| --- | --- |
| `decidir-fase` | `esquemas/decidir-fase.v1.json` |
| `fase` | `esquemas/fase.v1.json` |
| `fusionar` | `esquemas/fusionar.v1.json` |
| `respuestas-dudas` | `esquemas/respuestas-dudas.v1.json` |
| `respuestas-cerrar` | `esquemas/respuestas-cerrar.v1.json` |
