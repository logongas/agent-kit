---
description: Lo que cuesta y tarda un issue pequeño llevado de Pendiente a cerrado en un recorrido real contra GitHub y Claude (coste, sesiones, vueltas, turnos y la espera del bucle)
---

# Medido en un recorrido real

Hechos de un recorrido a mano con una factoría de prueba (un repositorio de una cuenta personal,
sin `git_autor` ni `persona` distinta del token), con el Engine en bucle y sin `--run-once`. No son
reglas, y dan el orden de magnitud: el coste y los tiempos cambian con el modelo y con el proyecto.

- **Un issue pequeño llevado de Pendiente a cerrado** (Planeando, Implementando, Creando tests y
  Depurando, Terminado, ronda `cerrar` y cierre; sin ronda `dudas`): 3,63 $ (estimado a precio de
  lista: 2,53 $ de opus y 1,10 $ de sonnet), 7 min 37 s de sesiones, 12 sesiones (10 de agente y 2
  de la red de seguridad), 6 vueltas y 55 turnos, según el bloque de «Cerrado».
- **De reloj pasaron unos 16 min 26 s**, de los que unos 5 min son la espera del Engine tras
  «Respondido»: con el Engine en bucle y sin issues, `Run` espera `espera_min` (5 por defecto,
  «no hay issues espera=5m0s» en el log) antes de ver la respuesta.
