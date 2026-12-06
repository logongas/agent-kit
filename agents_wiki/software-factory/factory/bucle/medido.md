---
description: Lo medido en un recorrido real contra GitHub, sbx y Claude con la factoría de prueba (coste, tiempos y sesiones de un issue pequeño llevado de Pendiente a cerrado, el commit del cierre, el Ctrl+C a mitad de una sesión y el arranque siguiente, el issue status visto en vivo)
---

# Medido en un recorrido real contra GitHub, sbx y Claude

Hechos de un recorrido a mano con la factoría de prueba (prueba-bucle-ralph, una cuenta personal,
sin `git_autor` ni `persona` distinta del token), con el Engine en bucle y sin `--run-once`. No son
reglas.

- **Un issue pequeño llevado de Pendiente a cerrado** (Planeando, Implementando, Creando tests y
  Depurando, Terminado, ronda `cerrar` y cierre; sin ronda `dudas`): 3,63 $ (estimado a precio de
  lista: 2,53 $ de opus y 1,10 $ de sonnet), 7 min 37 s de sesiones, 12 sesiones (10 de agente y 2
  de la red de seguridad), 6 vueltas y 55 turnos, el bloque de «Cerrado». De reloj pasaron unos
  16 min 26 s, de los que unos 5 min son la espera del Engine tras «Respondido»: con el Engine en
  bucle y sin issues, `Run` espera `espera_min` (5 por defecto, «no hay issues espera=5m0s» en el
  log) antes de ver la respuesta.
- **El cierre** dejó un solo commit nuevo en la rama de desarrollo, `feat(#N): <título>` con la
  `telemetria.jsonl` del issue, encima de un commit que la persona había metido en esa rama antes
  (el Engine lo trajo a `issue-N` con «rama de desarrollo fusionada en el host»). El autor del
  squash fue la cuenta del token, porque esa factoría no tenía `git_autor`; con `git_autor` no se
  ha probado.
- **Ctrl+C (SIGINT) a mitad de una sesión de Planeando**: el Engine sale con 0 en unos 2 s (SIGTERM
  en el bucle, en 1 s), sin ningún `sbx` hijo vivo; `origin/issue-N` no se mueve, la línea final de
  la vuelta es `cortada` y el issue queda sin etiqueta. La sesión cortada deja su `.json` vacío y
  un `.err` con «Error: context canceled», y no escribe línea de sesión en la telemetría (solo la
  `cortada` de la vuelta). Al arrancar otra vez, la limpieza del arranque lo dice en el log
  («sandbox limpio sin subir nada», «devolverlo a refs/remotes/origin/issue-N»), el sandbox vuelve
  a `origin/issue-N` y la fábrica repite la vuelta, que acaba `bien`.
- **El issue status** no se miró a mano en cada fase: en vivo solo se vieron *Todo* (Pendiente),
  *In progress* tras Respondido y *In review* en Humano; el de las fases lo cubre `TestStatusFor`.
