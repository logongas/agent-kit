---
description: Qué tiene que respetar quien lanza una orden con proc (entrada, daemons, límite vencido, stderr), cómo se comportan de verdad os/exec, sbx y git al matar el grupo, y cómo se prueban los procesos reales.
---

# Lanzar órdenes del host con proc

Qué hace `proc` y por qué (grupo de procesos, SIGTERM y SIGKILL al grupo, `WaitDelay`, `/dev/null`
como entrada) está en los comentarios de
[`/software-factory/engine/internal/primitivas/proc/`](/software-factory/engine/internal/primitivas/proc/), sobre todo en
`doc.go`. Aquí va lo que no se ve ahí: lo que hay que respetar, lo descartado y lo medido.

## Reglas para quien lanza una orden

- **Un `Stdin` que no sea nil no puede bloquearse en `Read`**: `Run` espera a la copia de la
  entrada aunque venza `Limit` o se cancele `ctx`, y `WaitDelay` no la corta. Con un `io.Pipe` sin
  nadie que escriba, `Run` no vuelve nunca. Un lector infinito que no se bloquea no cuelga: cuando
  la orden muere, la copia recibe `EPIPE`.
- **Lo que tenga que seguir vivo sale del grupo**: al volver, `Run` manda SIGKILL al grupo de la
  orden. Un daemon que se quede en el grupo muere con ella.
- **El límite vencido no es `*ExitError`**: es un error sin tipo, sea cual sea el código (una orden
  puede salir con 0 o 143 tras SIGTERM), y solo `Result.LimitHit` lo distingue. `infra.Classify` no ve
  el `Result`: cada paquete de borde lo convierte en un error que reconozca (en `git`,
  `git.ErrLimit`: ver [git](../../integraciones/git/git.md#errores)).
- **La orden hereda el entorno del proceso**: `Cmd.Env` se añade a `os.Environ()`, así que lo que
  no deba llegar a la orden se quita del proceso al arrancar (como las variables `GIT_*` de
  [git](../../integraciones/git/git.md)).
- **`ExitError` recorta stderr por líneas (20), no por bytes**: una línea puede ser enorme. Quien
  lo publique en GitHub lo recorta antes.
- **Lo que se acepta**: si `Limit` vence mientras se espera a las tuberías de una orden que ya
  acabó, sale el error de límite; y una orden que acaba bien dejando un hijo con las tuberías
  abiertas tarda hasta `max(Grace, 1 s)` en volver, y ese hijo muere.

## Lo que no se cambia

- **El límite vencido es siempre error**, con `Result` y `LimitHit`, como un `ctx` cancelado. Se
  descartó dejarlo solo en `LimitHit` con `err == nil` cuando la orden sale con 0 tras SIGTERM
  (hay programas que lo hacen, sbx entre ellos): sería un éxito falso para quien se olvide de mirar `LimitHit`. También se
  descartó `*ExitError` con código distinto de 0 y error de límite con 0: la clase del error
  dependería de cómo reacciona cada programa a SIGTERM. No envuelve `context.DeadlineExceeded`,
  que es del `ctx` de quien llama, ni es un tipo nuevo.
- **`WaitDelay` no se fija a 1 s**: es `max(Grace, 1 s)` para que un hijo que limpia tras SIGTERM,
  con el padre ya muerto, tenga `Grace` entero y su salida llegue.
- **No se mata al grupo solo al ver `exec.ErrWaitDelay`**: con un código distinto de 0, exec lo
  esconde tras `*exec.ExitError`. Por eso el SIGKILL al grupo va siempre al volver `Wait`.
- **`exec.CommandContext(context.WithoutCancel(ctx), …)`, no `exec.Command`** (lo prohíbe `noctx`,
  que no se silencia). Tampoco `os.StartProcess` con tuberías propias: mucho código para lo
  mismo. Hay que mirar `ctx.Err()` antes de `Start` (ver abajo).

## Cómo se comporta de verdad

- **`context.WithoutCancel`**: su `Done()` es nil, así que exec no lanza la goroutine que vigila el
  contexto ni mata nada; la cancelación es solo de `proc`. Pero también quita lo que hace `Start`
  con un `ctx` ya cancelado (no lanzar): sin la comprobación previa de `ctx.Err()`, la orden
  arrancaría igual (un `git push`, o se comería el `Grace` de la parada).
- **`exec.ErrWaitDelay` solo sale si la orden acabó con 0**, con la salida entera: no es un error.
- **`Wait` espera a que se cierren las tuberías capturadas**: un hijo vivo que se las queda
  (`sleep &`, o uno que salió del grupo con `setsid`) colgaba `Run` aunque vencieran `Limit` o
  `ctx`, y daba `LimitHit` falsos. Para eso está `WaitDelay`.
- **El daemon real de sbx** (`sbx daemon start`, que puede arrancar lo que lanza `agent-sandbox.sh`) tiene su propia sesión y la entrada y las salidas
  en `/dev/null`: sobrevive al SIGKILL final sin hacer nada. `git gc --auto` también se separa
  del grupo.

## Pruebas con procesos reales

Las de `proc_test.go` lanzan `sh -c` con `proc.New().Run`. Para que no den falsos aprobados ni
fallen por tiempos:

- **Sincronizar con la primera escritura del script**, no con esperas fijas: se cancela o se
  comprueba cuando el script ya ha escrito su marca (`echo $$`, que es además el pgid).
- **Para ver que una señal llega al grupo y no solo al líder**, los hijos se lanzan antes de la
  marca, con la salida a `/dev/null` o quedándose las tuberías, y se acota `Elapsed`: si la señal
  solo llega al líder, con las tuberías abiertas el fallo se ve como un `WaitDelay` de más, no
  como un hijo vivo.
- **`pgrep -g <pgid>`** puede listar unos milisegundos un hijo ya matado que aún es zombi: se
  reintenta con un plazo.
- **`go test` puede tener ya `/dev/null` como entrada**: para ver que `Run` no hereda `os.Stdin`,
  se pone una tubería en `os.Stdin` y el script mira `readlink /proc/$$/fd/0`.
- **`setsid` no hace fork si quien lo lanza no es líder de grupo**: en `setsid sleep 30 & echo $!`,
  `$!` es el propio `sleep`.
