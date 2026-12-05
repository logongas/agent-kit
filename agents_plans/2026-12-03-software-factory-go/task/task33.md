---
type: tecnico
title: Tarea 33 · Parada por señal y limpieza
description: abandon completo para la parada limpia con SIGTERM/SIGINT (matar el grupo, sbx stop, deshacer el merge y el squash sin subir, quitar la etiqueta, línea cortada, salir con 0) y para cualquier error de turn, vuelta cortada por una caída, y limpieza de restos al arrancar y en cada vuelta sin subir nada de los sandboxes.
---

# Tarea 33 · Parada por señal y limpieza de sandboxes

## Objetivo

Que el Engine se pueda parar en cualquier momento sin dejar procesos ni etiquetas colgando, y que recoja lo que haya quedado a medias **sin subir nunca nada de un sandbox** (especificación §4.7, caso 4):

- al arrancar, lo de una caída;
- en cada vuelta, los sandboxes de issues que ya no están en el bucle.

## Depende de

Tarea 32.

## Qué hay que hacer

En `cleanup.go`:

1. **`abandon`** completo (arquitectura §8 «Parada»; la tarea 25 dejó una primera versión): deshacer la vuelta a medias. `Run` la llama **siempre** que `turn` acaba con error o se cancela `ctx`: parada por señal, `errWouldWait` de `--run-once`, `errQuota` y cualquier error antes de elegir issue (tarea 25):
   - con `cleanup := context.WithoutCancel(ctx)` y un límite de 2 minutos;
   - `boxes.Stop` del sandbox en curso, porque lo de dentro no muere al matar `sbx exec`;
   - `MergeAbort` y `SwitchDev` si había un merge en HEAD separado (traer la rama de desarrollo o paso 1 del cierre, arquitectura §3.9);
   - `ResetHard origin/<rama>` si había un squash sin subir (cierre cortado antes del push);
   - quitar la etiqueta del issue en curso (`f.current`);
   - si la vuelta tiene su línea `iniciada` sin final, escribir la **línea final `cortada`**, que no cuenta para el tope ni para los fallos ni corta sus cuentas (especificación §9.3). Con `errQuota` la línea final ya es `cuota`, y sin issue elegido no hay vuelta abierta: no escribe nada;
   - **no sube nada** (especificación §4.7, caso 4). Lo que quede en el sandbox lo deshace la limpieza del arranque siguiente o el `Prepare` de la vuelta siguiente.
2. **Parada** (especificación §6.10):
   - Al cancelarse `ctx`, `proc` ya mata el grupo de la orden en curso.
   - `Run` ve `ctx.Err()` y llama a `abandon`.
   - `Run` devuelve nil, `main` suelta los cerrojos y sale con 0.
   - Con `--run-once` y `errWouldWait`, la misma `abandon`; `Run` devuelve el error y `main` sale con 1.
3. **Vuelta cortada por una caída** (especificación §6.2 paso 12, §9.3, decisión 49): no hay código nuevo en `factory`. La `iniciada` sin final la cuenta `telemetry.ConsecutiveFailures` como `fallo` «vuelta cortada» (tarea 10). Aquí se prueba de punta a punta.
4. **Limpieza al arrancar** (especificación §6.1 paso 10; arquitectura §6 «Arranque» paso 5), al final de `Start`. **Nunca se sube nada de un sandbox** y la telemetría no se toca:
   - `RemoveLabelEverywhere("agente trabajando")`.
   - Para cada sandbox de `boxes.Ours()`, clasificado con `sandbox.ParseName(sandbox.Prefix(cfg.Repo), name)` (tarea 20; si da `ok` false, se deja como está):
     - de issue en el bucle (abierto y en Pendiente o en una fase): se conserva y se devuelve a `origin/issue-N` con `boxes.ResetTo(name, "issue-N", <SHA de origin/issue-N>)` (cancela operaciones a medias, `reset --hard` y `clean -dx`; también lo que ignora git dentro del clon; las cachés de fuera se quedan);
     - de issue en el bucle **sin `origin/issue-N`** (la rama ya no existe): `Remove`; el paso 7 de la vuelta crea la rama otra vez desde `origin/<rama>`;
     - de issue fuera del bucle (cerrado, Backlog, Humano, Respondido o Hecho): `Remove` con sus reglas de red;
     - de verificación: `Remove`.
   - La limpieza del clon (`MergeAbort`, `ResetHard` de un squash sin subir) ya la hace `Start` antes (tarea 24).
5. **Limpieza en cada vuelta** (especificación §6.2.4), con la misma lectura del tablero y **sin subir nada**, junto al cierre de los issues abiertos en Hecho de la tarea 25:
   - sandboxes de issues cerrados, en Backlog, Humano, Respondido o Hecho → `Remove`.
   - Fuera de una vuelta un sandbox no tiene nada pendiente de subir: lo que hubiera sería de una vuelta cortada.

## Fuera de esta tarea

- Nada más del bucle: con esta tarea el Engine está completo.

## Cómo se prueba que está hecha

```bash
go test ./engine/internal/factory/...
golangci-lint run
```

Con fakes:

- [x] **Parada a mitad de agente**:
  - cancelar `ctx` mientras el «agente» del fake está corriendo;
  - `Stop` del sandbox llamado, etiqueta quitada, `Run` devuelve nil;
  - aunque el «agente» ya haya hecho commits, `origin/issue-N` no cambia;
  - no se publica nada más y la línea final de la vuelta es `cortada`.
- [x] **Parada a mitad de un cierre**, con el squash hecho y sin subir: `<rama>` local = `origin/<rama>`.
- [x] **Parada con un merge en HEAD separado** (traer la rama de desarrollo): `MergeAbort`, `SwitchDev` y el clon en la rama de desarrollo.
- [x] **`--run-once` con una espera** (`errWouldWait`): la misma limpieza que la parada, línea final `cortada`, y `Run` devuelve el error (`main` sale con 1).
- [x] Las vueltas `cortada` no cuentan para el tope ni para los fallos.
- [x] **Vuelta cortada por una caída**: una `iniciada` sin final (se simula escribiéndola y relanzando el Engine) → la vuelta siguiente la cuenta como fallo «vuelta cortada»; con `fallos_max` caídas seguidas, ronda `fallos`.
- [x] **Limpieza al arrancar**:
  - tres sandboxes (issue en el bucle con commits sin subir, cambios sin commit y un rebase a medias, issue en Humano con commits sin subir, verificación vieja) más uno de otra factoría;
  - el primero se conserva y queda en `issue-N` en `origin/issue-N`, sin sus commits ni sus cambios ni el rebase; un fichero ignorado por git dentro del clon (`target/`) ya no está;
  - se borran el segundo y el tercero;
  - el de otra factoría no se toca;
  - `origin/issue-N` de los dos issues no ha cambiado: no se ha subido nada;
  - la etiqueta se quita de todos los issues, también los cerrados;
  - un sandbox de un issue en el bucle cuya `origin/issue-N` ya no existe se borra.
- [x] **Limpieza en la vuelta**: un sandbox de un issue que la persona ha pasado a Backlog se borra sin subir nada.

A mano:

- [ ] `software-factory --config F` en marcha y Ctrl+C mientras corre un agente:
  - sale con 0;
  - `ps` no muestra `sbx exec` ni `claude` colgados;
  - el sandbox está parado (`sbx ls`);
  - la etiqueta ya no está en el issue;
  - `origin/issue-N` no tiene nada de la vuelta cortada;
  - `issues/<N>/telemetria.jsonl` acaba en una línea `vuelta` `cortada`.

Pendiente: se comprueba en los escenarios de goal.md.

## Cambios respecto al plan

- **De la tarea 24**:
  - La carpeta temporal de `BuildTemplate` es `<carpeta_trabajo>`: un `SIGKILL` mientras se construye la plantilla deja allí un `plantilla-*.tar` que nadie borra. La limpieza al arrancar lo borra.
  - Si `Start` arregla el clon roto (vacía `<carpeta>/clon` y vuelve a clonar), borra con `Remove` todos los sandboxes de `Ours` justo después de `waitReady`, antes de la etiqueta y la plantilla (decisión de la persona en la tarea 24). La limpieza del punto 4 los encuentra ya borrados: no tiene caso especial por el arreglo. Hueco aceptado: si el proceso muere entre el reclonado y ese borrado, el arranque siguiente ve un clon sano y aplica la limpieza normal; `ResetTo` va por `sbx exec`, que vuelve a poner el remoto `sandbox-<n>`.
- **De la tarea 25**:
  - `abandon` ya tiene el límite de 2 min, deja el clon en la rama de desarrollo con `cleanClone` (`MergeAbort` de un merge a medias, `SwitchDev` y `ResetHard origin/<rama>`) y escribe `cortada` si la vuelta (`f.current`, un `*turnCtx`) sigue abierta. Falta el `Stop` del sandbox en curso.
  - La etiqueta no la quita `abandon`: la quita el `defer` de la vuelta, que corre antes, en toda salida (también con la parada).
  - Pasa aquí, ampliando «`--run-once` con una espera», la prueba de la tarea 25 de un error de GitHub con `RunOnce` dentro de `work` con la etiqueta ya puesta (p. ej. un `github.ErrUnavailable` en el `Comment` del fake): `errWouldWait`, la etiqueta quitada y la línea final `cortada`.
- **Precisado en la tarea 33** (decidido por el `decididor`; la especificación no cambia, pero sí el texto del punto 4, que dice «con `ResetTo`»; arquitectura §6 «Arranque» paso 5 ya está corregido):
  - El sandbox de un issue en el bucle se devuelve a `origin/issue-N` con `Prepare(name, "issue-N", "refs/remotes/origin/issue-N")`, no con `ResetTo(name, "issue-N", <SHA>)`. `ResetTo` no trae nada al sandbox: si la persona ha subido a `issue-N` con el Engine parado, el sandbox no tiene ese SHA, `ResetTo` falla con `ErrUnavailable` y `Start` esperaría para siempre. `Prepare` trae la ref del clon del Engine y acaba en el mismo `ResetTo`. Por eso la limpieza va después de `ensureTemplate`: si el sandbox desaparece entre `Ours` y `Prepare`, `Prepare` lo crea entero, sin error.
  - «Sin `origin/issue-N`» se mira en el clon recién traído con `git.Repo.HasCommit("refs/remotes/origin/issue-N")` (salida 1 = no existe; cualquier otro error es del clon y espera), que es la fuente de la que trae `Prepare`. `HasCommit` acepta ahora un SHA o una ref.
  - Cada `Prepare` o `Remove` de un sandbox de la limpieza (al arrancar y en cada vuelta) pasa por `boxErr` dentro de la operación de `waitAtStart`/`infra`: con sbx vivo, el sandbox se deja como está con un WARN y la limpieza sigue con los demás, sin telemetría (como `closeCut`, ADR-107); con sbx caído, espera (con `--run-once`, `errWouldWait`). Un sandbox sucio nunca llega a una sesión: su vuelta pasa antes por `Prepare`.
  - Los `plantilla-*.tar` se borran al principio de `Start`, antes de construir la plantilla: con el disco lleno la construcción fallaría y el arranque esperaría para siempre. Un fallo al borrarlos es un WARN. El patrón es la constante `sandbox.TemplateTar`, que usa también `BuildTemplate`.
  - `abandon` deja primero el clon (`cleanClone`) y después hace el `Stop` del sandbox en curso, sin el cerrojo del daemon, fuera de `infra` y sin `boxErr` (un fallo es un WARN). Va en ese orden porque comparten los 2 min: con sbx colgado, el `Stop` se los comería, y con `errQuota` `Run` sigue sin pasar por `Start`, así que el clon tiene que quedar limpio. Para el sandbox siempre que haya vuelta en curso, también con `errQuota` y `errWouldWait`. Una vuelta que acaba bien deja de estar en curso (`turn` vacía `f.current` al terminar; con error lo vacía `abandon`): si la vuelta siguiente falla antes de elegir issue, la limpieza no para el sandbox ocioso de la anterior.
  - Un issue está «en el bucle» si su tarjeta no está cerrada y su columna es Pendiente o una fase (`inLoop`); todo lo demás (también sin tarjeta, sin columna o en una columna que ya no es fase) está fuera.
- **Corregido en la tarea 33 para cumplir la especificación** (decisión de la persona; §6.2 paso 12, §6.9 y decisión 49 mandan sobre la frase «sin código nuevo en `factory`» de esta tarea). Una vuelta que tumba el Engine cada vez no llegaba nunca a la ronda `fallos`: la ronda solo la abre `recordTurn` tras una línea `fallo`, y las vueltas cortadas nunca pasan por él. Ahora, decidido por el `decididor` por consenso:
  - `labeled`, después de `startTurn` y de `AddLabel` y antes de `work`/`respond` (y así antes de `resumeCut` y de `topeRound`), llama a `afterCut` (`failures.go`). Si `ConsecutiveFailures` llega a `fallos_max` **y el último de esos fallos es una vuelta cortada**, devuelve `*failure{reasonAfterCut}` («no se lanza el agente: la vuelta anterior se cortó con fallos_max fallos seguidos») y no lanza nada. `recordTurn` hace lo de siempre: línea `fallo` y después `failuresRound` → `openRound`, con las filas de los fallos más la de esta vuelta, sin sesión.
  - No se abre dos veces: después de cualquier ronda `fallos` el último fallo es una línea `fallo`. La vuelta que aplica «Reintentar» o una tarjeta movida a mano a Pendiente no la vuelven a abrir; solo un fallo nuevo, como con `recordTurn`. El motivo es distinto de `vuelta cortada`, para que la vuelta siguiente no vea otra cortada al final.
  - No choca con ADR-131: la línea es `fallo` y no `bien`, así que `closedLater` sigue viendo el cierre cortado y el tope no se pone a cero. La ronda `fallos` encima del corte no lo tapa (`scanRounds`), y con «Reintentar» la vuelta siguiente lo termina con `resumeCut`.
  - Descartados: abrir la ronda antes de escribir la línea, con filas solo de las cortadas (va contra ADR-132, y una caída entre la publicación y la línea la publicaría dos veces); `bien` en las vueltas `normal` (inconsistente, y pondría a cero la cuenta y el tope); mirar en GitHub si ya hay una ronda posterior (otra lectura, relojes, y los fallos se cuentan con la telemetría); disparar solo con la cuenta (reabriría la ronda en la vuelta que aplica «Reintentar»).
  - Huecos aceptados: una ronda abierta así para vueltas de respuesta cortadas no dice «Tus respuestas a … no se han aplicado» (`t.roundURL` solo lo pone `respond`, ADR-133). Sin `issue-N`, la marca lleva la rama de desarrollo (como `failuresRound`). Si la ronda no se puede abrir en esa vuelta (error del issue, parada o `errWouldWait` dentro de `failuresRound`, o una caída entre la línea y la ronda), la línea `fallo` ya está escrita y la vuelta siguiente lanza el agente: la ronda la abre la siguiente que falle o se caiga, como en ADR-132.

## Referencias

- `../especificacion.md` §2.1 (`--run-once`), §4.7 (caso 4), §6.1 paso 10, §6.2 pasos 4 y 12, §6.10, §8.8, §9.3, decisiones 23, 42 y 49.
- `../arquitectura.md` §3.7 (`ConsecutiveFailures`), §3.11 (`ResetTo`), §3.12 (`cleanup.go`), §6 «Arranque» paso 5 y «Vuelta», §7 (`errWouldWait`), §8 «Parada», «Descartado» (subir lo que quede en un sandbox), decisiones 28 y 36.

## Al terminar

- `go test ./...` y `golangci-lint run` en verde.
- `/do-git-commit` y marcar la tarea en `../task.md`.
