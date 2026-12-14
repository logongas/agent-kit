---
description: Por qué el clon, las ramas de issue y los commits de las rondas se tratan como se hace y qué se descartó.
---

# Decisiones del workspace

Cada decisión lleva un número `ADR-NN` correlativo que no se reutiliza.

## ADR-01 · Todo error de git sin clase al preparar el clon del arranque es un clon roto, y antes de arreglarlo se mira otra vez la rama en GitHub

**Contexto:** un clon roto se arregla una vez vaciando la carpeta y volviendo a clonar, y con él
puede fallar cualquier orden del paso del clon (`OriginURL`, `Fetch`, `RevParse`). Git da también
errores sin clase que no son del clon: un `fetch` de una rama que ya no existe en el remoto (ver
[git.md](../../integraciones/git/git.md#errores)).
**Decisión:** `classifyClone`
(`/software-factory/engine/internal/managers/workspace/clone.go`, que usa `Prepare`) no mira de qué
orden viene el error: todo lo que no es `*git.RemoteError`, `git.ErrLimit`, la parada o un fallo que
el arreglo no arregla (un `origin` de otro repositorio, no poder vaciar la carpeta) es un clon roto.
Antes de arreglarlo se vuelve a mirar si la rama existe (el `devOnGitHub` que `factory` pasa a
`Prepare`, con `RemoteSHAByURL`): si la rama de desarrollo ya no existe en GitHub, se espera, también
después del arreglo.
**Alternativas descartadas:**
- *Una lista cerrada de órdenes que llevan al arreglo*: un `Fetch` o un `RevParse` sobre un clon roto
  sería fatal sin intentar arreglarlo, y cada orden nueva obligaría a decidir.
- *Arreglar sin volver a mirar la rama*: una rama borrada en GitHub justo después de la primera mirada
  deja el clon sin `origin/<rama>`, se tomaría por clon roto y el segundo intento sería fatal.

**Consecuencias:** una orden nueva en el paso del clon que falle por algo del remoto tiene que dar
`*git.RemoteError` o `git.ErrLimit`; si no, se toma por clon roto, y la segunda vez en el mismo
`Start` es fatal con los dos errores.

## ADR-02 · La carpeta del clon se crea con 0700 justo antes de clonar, y no se corrigen los permisos de las que ya existen

**Contexto:** las carpetas de la carpeta de trabajo son solo para la persona (0700).
`git clone` crea la carpeta de destino con la umask: el clon real quedó en 0775.
`os.MkdirAll` no cambia los permisos de una carpeta que ya existe.
**Decisión:** antes de clonar, `cloneRepo`
(`/software-factory/engine/internal/managers/workspace/clone.go`) crea `clon` con
`os.Mkdir(…, 0o700)` (`git clone` funciona en una carpeta vacía que ya existe). `dirs.create` de
`factory` crea la raíz, `logs` e `issues`, pero no `clon`: que `clon` exista es lo que dice que ya
hay un clon. Una carpeta que ya existe (la raíz, `logs`, `issues`, un `clon` sano o el que vacía el
arreglo) se queda con los permisos que tenga.
**Alternativas descartadas:**
- *Un `os.Chmod(clon, 0o700)` en cada arranque*: si `clon` es un enlace (se usa si apunta a un clon
  sano) cambiaría los permisos de su destino, y `gosec` G302 rechaza un `os.Chmod` con 0700, sin
  poder usar `//nolint` (ver [compilar y probar](../../comun/compilar-y-probar.md)).
- *Crear `clon` en `dirs.create`*: el arranque encontraría una carpeta vacía, la tomaría por un clon y
  acabaría en el arreglo en cada primer arranque.

**Consecuencias:** lo que protege los ficheros es la raíz en 0700; un `clon` con más permisos dentro
de ella no los deja ver a otros. Un clon hecho antes con la umask (0775) se corrige a mano con
`chmod 700` o borrándolo.

## ADR-03 · Tras `start` se trae el clon, y lo subido se toma de lo que dice el push, no de `origin/<rama>` del clon

**Contexto:** si la respuesta de un `git push` se pierde, el push ha llegado a GitHub pero git no
mueve `origin/<rama>` en el clon. El reintento ve la rama ya subida, no sube nada y la ref sigue
como estaba hasta el siguiente `Fetch`.
**Decisión:**
- `Start` hace `Fetch` después del `start` de git-manager, dentro de `Retry`, y solo entonces mira si
  `origin/<rama>` existe.
- El SHA de lo que se acaba de subir es el que devuelven `Push`, `Update` y `Continue`.

**Alternativas descartadas:** confiar en que el push mueve la ref de seguimiento: lo hace cuando la
respuesta llega. Con la respuesta perdida en `start`, una rama recién creada se tomaría por borrada
en GitHub (ADR-07) y se volvería a crear.
**Consecuencias:** un `Fetch` más por `Start`. Todo código nuevo que lea `origin/<rama>` después de
subir necesita su `Fetch` delante.

## ADR-04 · En `fusionar`, lo que no puede tocar el agente se mira solo en los ficheros que no llegan tal cual de la rama de desarrollo

**Contexto:** con el merge a medias, el worktree difiere del `HEAD` de la rama del issue en todos los
ficheros que trae la rama de desarrollo, además de los que toca el agente al resolver. Entre los que
llegan puede haber un cambio de la persona en `.claude/skills/do-software-factory-build/`, que está
permitido.
**Decisión:** `MergeChanges` da los ficheros que no están ni como en el `HEAD` ni como en el commit de
la rama de desarrollo que se fusiona, y `factory` aplica `forbidden` solo a esos. git-manager hace lo
mismo con los bloques de conflicto de `status`: quita los ficheros que están como en la base.
**Alternativas descartadas:** mirar todos los cambios desde el `HEAD`: un cambio de la persona en
`do-software-factory-build` descartaría todos los merges. No se pierde nada al estrechar: un fichero
resuelto a mano nunca está como en ninguno de los dos.
**Consecuencias:** quien cambia lo que puede tocar `fusionar` lo cambia sobre esa lista, no sobre
`ChangedFiles`.

## ADR-05 · En la entrada `desarrollo` de `fusionar`, `feat(#M):` vale con o sin espacio, y un issue M que GitHub no da se salta

**Contexto:** la entrada `desarrollo` lleva los issues `feat(#M)` que trae la rama de desarrollo.
Los commits que deja `do-git-issue-close` van sin espacio tras los dos puntos
(`feat(#37):Vuelta…`). M puede ser un issue borrado o transferido, o un número que no es un issue.
**Decisión** (`featIssue` y `devInput` en
`/software-factory/engine/internal/factory/devbranch.go`): el asunto se reconoce con o sin espacio
tras `feat(#M):`. Un M que GitHub no da (`issues.Manager.Issue` devuelve `found` false) se salta con
un WARN en el log; los demás errores siguen la clase de siempre.
**Alternativas descartadas:**
- *Exigir `feat(#M): ` con espacio*: se perderían los issues de los cierres de la persona.
- *Tratarlo como un fallo de la vuelta*: no es el issue de la vuelta, y cada vuelta que trajera ese
  commit fallaría.

**Consecuencias:** a `fusionar` le puede faltar el contexto de un issue que ya no existe.

## ADR-06 · Un commit de ronda que el clon no tiene no desciende: se mira con `HasCommit` antes de `IsAncestor`, que sigue dando error con un rev que no existe

**Contexto:** las rondas `cerrar` y `fallos` valen si la rama del issue está en el SHA de la marca o
en un descendiente. Si la persona ha reescrito la rama y el clon es nuevo (se ha vuelto a clonar),
el SHA de la marca no está en el clon, y `git merge-base --is-ancestor` sale con 128, no con 1. Sería
un error del issue, no un «no»: la vuelta acabaría en `fallo` y contaría para la ronda `fallos` en
vez de dar «Respuesta no recogida».
**Decisión:**
- `Manager.Contains` (`/software-factory/engine/internal/managers/workspace/commits.go`) llama a
  `HasCommit` (`rev-parse --verify --quiet <sha>^{commit}`, con el 1 como «no») antes de
  `IsAncestor`. Tras el `Fetch`, un commit que el clon no tiene no está en la historia de ninguna
  rama de origin, así que no desciende y el motivo es «ya no parte de». Los demás errores de git
  siguen siendo errores.
- `descends` solo se calcula donde lo usa `roundProblem`: en `cerrar` y `fallos` con un HEAD distinto
  del de la marca.

**Alternativas descartadas:**
- *Que `IsAncestor` dé false con un rev que no existe*: taparía errores, como un nombre de ref mal
  escrito.
- *Calcular `descends` siempre*: en `dudas`, que exige el mismo SHA, el 128 saldría sin hacer falta.

**Consecuencias:** todo `IsAncestor` nuevo sobre un SHA que viene de un comentario va detrás de
`HasCommit`.

## ADR-07 · Una rama de issue borrada en GitHub se vuelve a crear desde la rama de desarrollo

**Contexto:** la persona puede borrar en GitHub la rama de un issue que la factoría tiene en su
carpeta de trabajo. git-manager sube solo las ramas que no se han subido nunca, así que esa se
quedaría en local para siempre.
**Decisión:** si tras `start` y `Fetch` no está `origin/<rama>`, `Start` borra el worktree y la rama
local (`Remove` con `keepRemote`), apunta un WARN con el commit que se tira y crea la rama de nuevo
desde la rama de desarrollo, con el slug del título de ahora.
**Alternativas descartadas:**
- *Volver a subir lo local*: resucita lo que la persona ha borrado.
- *Fallar la vuelta*: la persona tendría que limpiar a mano la carpeta de trabajo de la factoría.

**Consecuencias:** borrar la rama en GitHub es la forma de empezar un issue de cero.
