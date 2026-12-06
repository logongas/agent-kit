---
description: Por qué el cliente de sbx y docker lanza, falla y se limita como lo hace y qué se descartó.
---

# Decisiones del cliente de sbx

Cada decisión lleva un número `ADR-NN` correlativo que no se reutiliza.

## ADR-01 · `Remove` busca las reglas en el listado global y `Stop` de un sandbox que no existe da `nil`

**Contexto:** `sbx policy ls <n>`, `sbx stop` y `sbx rm` fallan con rc 1 si el sandbox no existe,
igual que si falla sbx (medido con sbx 0.55). `Remove` tiene que quitar las reglas de red de un
sandbox aunque ya no exista, y la limpieza y los errores pueden llamar a
`Stop` o a `Remove` sobre un sandbox que alguien ha borrado a mano.
**Decisión:**
- `Remove` lee `sbx policy ls --json` global y quita, una a una por id con `--force`, las reglas con
  `applies_to` `sandbox:<n>`, de red y `editable` (las del kit no lo son). Después lanza
  `sbx rm --force` solo si el sandbox existe según `sbx ls`.
- `Stop` mira antes `Exists` y, si no existe, devuelve `nil` sin lanzar `sbx stop`, como la versión
  en bash.

**Alternativas descartadas:** `sbx policy ls <n> --json`: falla si el sandbox no existe y entonces
sus reglas no se quitarían.
**Consecuencias:** `Remove` es idempotente (un segundo `Remove` da `nil`) y cada `Stop` y `Remove`
lanza un `sbx ls` más. Un fallo de sbx sigue siendo error con `ErrUnavailable`.

## ADR-02 · Todo fallo de `Copy` y de los guiones de git envuelve `ErrUnavailable`; en `Run`, solo el 125 o no poder lanzar sbx

**Contexto:** `infra` reconoce `ErrUnavailable` (y `BoxErr`, de `managers/sandboxes`, pregunta a `Exists`) si es infraestructura o un
fallo del issue. sbx también sale con 1 por errores suyos, así que el
código de un `sbx exec` no dice si ha fallado sbx o la orden de dentro. En `Run`, en cambio, la
orden de dentro es la del agente o la de `verificar`, y su código es un dato.
**Decisión:**
- Cualquier código distinto de 0 de `Copy` y de los guiones de git (`Head`, `GitState`,
  `CommitLeftovers`, `ResetTo`, `StartMerge`, `MergeInProgress`, `AbortMerge` y `Script`, que
  lanza el guion de git de `Prepare`), y una salida de `GitState` que no se entiende, envuelven `ErrUnavailable`, como los
  fallos del CLI. Todos pasan por `short` y `cliError`
  ([`client.go`](/software-factory/engine/internal/integraciones/sbx/client.go),
  [`errors.go`](/software-factory/engine/internal/integraciones/sbx/errors.go)).
- `Run` queda fuera: el código de dentro vuelve en `Exit.Code` sin error, y solo el 125 o no poder
  lanzar sbx dan `ErrUnavailable`.
- Con el `ctx` cancelado, ninguno lleva `ErrUnavailable`: es una parada del Engine.

**Alternativas descartadas:**
- Que un código distinto de 0 de un guion sea un error sin `ErrUnavailable`, tomado como fallo del
  issue: un fallo de sbx con 1 se tomaría por culpa del issue.
- En `Run`, tratar el 1 como `ErrUnavailable`: el agente o `verificar` saliendo con 1 serían
  infraestructura. El 1 que da sbx al recibir SIGTERM nunca llega a `Exit.Code`, porque antes se
  miran `LimitHit` y el `ctx` cancelado.
- En `Run`, devolver a la vez `Exit` y un error: quien llama tendría que mirar los dos.

**Consecuencias:** tras un error de `Copy` o de un guion, la vuelta siempre pregunta a `Exists` (con `BoxErr`):
si sbx responde, es un fallo del issue. `Prepare` falla sin `ErrUnavailable` en dos casos que no son
de sbx (no hay plantilla, o el sandbox con su nombre es de otro clon), y quien lo llama pasa
igualmente todo error suyo por `Exists`.

## ADR-03 · Los commits que hace el Engine dentro del sandbox van con `--no-verify`

**Contexto:** el Engine hace commits mecánicos dentro del sandbox: los restos que deja una sesión
(`CommitLeftovers`) y el merge de la rama de desarrollo (`StartMerge`). Un hook del proyecto
(husky, por ejemplo) puede fallar o necesitar cosas que no están instaladas.
**Decisión:** `git commit --no-verify` y `git merge --no-verify` en
[`clone.go`](/software-factory/engine/internal/integraciones/sbx/clone.go).
**Alternativas descartadas:** dejar que pasen los hooks: un hook roto se convertiría en un fallo
del issue en un commit que no ha escrito nadie.
**Consecuencias:** lo que comprobaría el hook lo comprueba después `decidir-fase`.

## ADR-04 · `ResetTo` y `AbortMerge` abortan sin atascarse: `reset --hard` si `merge --abort` falla, y `cherry-pick --quit`

**Contexto:** medido con git 2.53 dentro del sandbox: `merge --abort` y `cherry-pick --abort` salen
con 128 si se ha cambiado un fichero que el merge trajo sin conflicto; `reset --hard` no quita
`.git/sequencer` (una secuencia de cherry-pick o un revert) y con ella `switch` se niega;
`rebase --abort` falla con un `git am` a medias. Los guiones van con `set -e`.
**Decisión:** en [`clone.go`](/software-factory/engine/internal/integraciones/sbx/clone.go):
- `ResetTo` hace `rebase --abort || am --abort`, `merge --abort || true` y
  `cherry-pick --abort || cherry-pick --quit`, y después `reset --hard`, `clean -dx` y `switch`.
- `AbortMerge` hace `merge --abort || reset --hard`.
- `GitState` cuenta `rebase-apply` (también de `am`) como `rebase`, y `REVERT_HEAD` y `sequencer`
  como `cherry-pick`.

**Alternativas descartadas:** parar el guion en el primer `--abort` que falla: el sandbox quedaría
atascado en cada vuelta sin culpa del issue.
**Consecuencias:** los cambios que se hicieron sobre un merge a medias se descartan, igual que
cuando la fusión no está resuelta. Tras `ResetTo` el clon queda en el commit pedido, sin nada a
medias; lo prueba `TestPrepareIT` con un rebase, un merge, un cherry-pick, una secuencia de
cherry-pick y un `git am` a medias.

## ADR-05 · `Secrets` solo da los secretos globales de sbx

**Contexto:** el Engine mira los secretos de sbx al arrancar: que esté `anthropic` (el login de
Claude) y que no haya `github`. Un secreto de ámbito
sandbox no da el login a los sandboxes nuevos de la factoría ni lo pone el proxy en todos.
**Decisión:** `Secrets` lanza `sbx secret ls -g --json` y devuelve solo los `name` de `secrets`
([`daemon.go`](/software-factory/engine/internal/integraciones/sbx/daemon.go),
[`parse.go`](/software-factory/engine/internal/integraciones/sbx/parse.go)). El campo `secret` no se lee.
**Alternativas descartadas:** listar sin filtro: un `anthropic` de un solo sandbox daría un falso
«hay login», y un `github` de un solo sandbox, un aviso falso.
**Consecuencias:** un secreto de ámbito sandbox no cuenta para el Engine, ni para bien ni para mal.

## ADR-06 · Los fallos de docker y del tar de la imagen envuelven `ErrUnavailable`

**Contexto:** `BuildTemplate` lanza `docker build`, `docker image save` y `sbx template load`, y
deja la imagen en un tar en `tmpDir`. `ErrUnavailable` era solo de sbx y de las órdenes del Engine
en el sandbox, y docker se lanza en el host. Se llama sin issue elegido, así que no hay issue al
que echarle la culpa.
**Decisión:** por decisión de la persona, `ErrUnavailable` cubre también docker, con el texto
«sbx, docker o una orden del Engine en el sandbox ha fallado»:
- un fallo de docker, también su límite vencido (`LimitHit`), pasa por `cliError`
  ([`errors.go`](/software-factory/engine/internal/integraciones/sbx/errors.go));
- crear, cerrar y borrar el tar de la imagen son fallos de la máquina (disco lleno, `tmpDir` que no
  existe) y también lo envuelven ([`template.go`](/software-factory/engine/internal/integraciones/sbx/template.go));
- solo el fallo al montar el contexto desde el `fs.FS` sale sin él: es del Brain.

**Alternativas descartadas:** un centinela nuevo para docker: no se quieren centinelas
de más, y para `infra` es la misma clase de error.
**Consecuencias:** un error de `BuildTemplate` con `ErrUnavailable` es infraestructura sin
preguntar a `Exists`; en los métodos que trabajan sobre un sandbox se sigue preguntando
(ADR-02).

## ADR-07 · El tar del contexto de `docker build` conserva los modos del `fs.FS`

**Contexto:** `BuildTemplate` monta el contexto en memoria con `tar.Writer.AddFS` desde la carpeta
`plantilla/` del Brain. Con `embed`, todos los ficheros tienen 0444, así que un script copiado tal
cual no se puede ejecutar.
**Decisión:** el tar lleva los modos que da el `fs.FS`; un script de `plantilla/` se copia en el
`Dockerfile` con `COPY --chmod`.
**Alternativas descartadas:** normalizar los modos al montar el tar, por ejemplo por el nombre
como el tar del home: los permisos no entran en el hash de la plantilla (ADR-07 de `protocolos/brain/ADR.md`) y ADR-08 de `protocolos/brain/ADR.md` es solo
para el tar del home. Con `COPY --chmod`, los permisos están escritos en el `Dockerfile`, cuyo
contenido sí entra en el hash.
**Consecuencias:** quien escribe el `Dockerfile` de un Brain decide los permisos con `COPY --chmod`.
Con un `--brain` local, los modos de los ficheros sí llegan al tar, pero un `chmod` sin
`COPY --chmod` no cambia la etiqueta (ADR-07 de `protocolos/brain/ADR.md`).

## ADR-08 · `DaemonNeedsRestart` mira el aviso en stdout y stderr solo si la orden falla

**Contexto:** tras actualizar sbx, con `--no-input`, toda orden falla pidiendo reiniciar el daemon.
`sbx version` no consulta el daemon, y no se sabe si el aviso sale por stdout o por stderr: no se ha
podido capturar sin actualizar sbx.
**Decisión:** `DaemonNeedsRestart` lanza `sbx ls --json` y, solo si falla, sin límite vencido y con
el `ctx` vivo, busca «needs to restart» o «sbx daemon restart», sin distinguir mayúsculas, en las
dos salidas, como la versión en bash con `2>&1`
([`daemon.go`](/software-factory/engine/internal/integraciones/sbx/daemon.go)). Si falla por otra cosa,
`ErrUnavailable`.
**Alternativas descartadas:** buscar el texto siempre, también con la orden bien: arriesga
reinicios que no hacen falta, y un reinicio para los sandboxes de todas las factorías de la
máquina.
**Consecuencias:** si una versión nueva de sbx cambia el texto, el aviso sale como `ErrUnavailable`
y no como reinicio. `testdata/sbx-daemon-restart.stderr` está reconstruido con los textos del
binario de sbx 0.55.

## ADR-09 · `imageRef` normaliza el nombre de la plantilla como Docker

**Contexto:** `sbx template ls --json` guarda el nombre normalizado de Docker (`x:v1` sale como
`docker.io/library/x` y `v1`), y `TemplateAge` tiene que encontrar la plantilla por su etiqueta.
**Decisión:** `imageRef` ([`parse.go`](/software-factory/engine/internal/integraciones/sbx/parse.go)) separa
repositorio y etiqueta (sin etiqueta, `latest`) y completa el repositorio como Docker: sin `/`,
`docker.io/library/`; con un primer tramo sin `.` ni `:` y que no es `localhost`, `docker.io/`; si
no, tal cual. Se compara `repository` y `tag` exactos.
**Alternativas descartadas:** comparar por sufijo, como la versión en bash: confundiría
`x/foo:t` con `foo:t`.
**Consecuencias:** si sbx cambiara cómo guarda los nombres, `TemplateAge` diría que la plantilla no
está y se volvería a construir.
