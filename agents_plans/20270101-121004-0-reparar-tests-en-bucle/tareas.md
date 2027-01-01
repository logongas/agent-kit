---
description: do-test-reparar pasa de una sola pasada de reparación a un bucle de hasta 3 vueltas de reparar y pasar todos los tests, que se para antes si todo pasa o si no queda nada que intentar; incluye el cambio, ya hecho, que evita que el agente lance la reparación dos veces en el sandbox y en cloud.
---

# Reparar los tests en bucle

Al acabar de aplicar un plan se pasan todos los tests, se repara lo que falla y se vuelven a pasar, hasta que no falla nada
o hasta 3 vueltas.

## Intención

Hoy `/do-test-reparar` pasa los tests, hace **una sola pasada** de reparación, los pasa otra vez y, si algo sigue fallando,
acaba en ❌. Muchos de esos fallos se podrían arreglar con otra vuelta: un arreglo destapa otro fallo que antes no se veía, rompe
otro test o desbloquea lo que no se consiguió a la primera. Ahora la persona tiene que volver a lanzarlo a mano.

Se quiere que siga solo: aplicar el plan, pasar todos los tests, reparar, pasarlos otra vez... y terminar cuando no falle nada.
Pero tiene que acabar siempre, y sin que insistir lleve al agente a aflojar los tests hasta que pasen.

Además, en el sandbox y en cloud el agente que aplica el plan lanzaba a veces la reparación por su cuenta, aunque después la
lanzan `sandbox.py` o el workflow. Se reparaba dos veces; con el bucle serían dos bucles.

## Contexto

- El flujo entero está en `skills/global/do-test-reparar/SKILL.md`, en 7 pasos: 1 preparar, 2 pasar los tests, 3 entender los
  fallos, 4 reparar, 5 revisar los tests cambiados, 6 pasarlo todo otra vez y 7 acabar. `do-plan-aplicar/SKILL.md` remite a
  «las dos órdenes del paso 2», así que **ese paso no puede cambiar de número**.
- Choca con el ADR-03 de `agents_wiki/planes/ADR.md`, que descartó «*Reparar hasta que todo pase*: puede no acabar nunca. Es una
  sola pasada». El máximo de vueltas resuelve ese motivo.
- **Nombres fijos que fallarían en la segunda vuelta**: `<tmp>/copia`, `<tmp>/copia-e2e-<k>`, `<tmp>/revisar.informe` y
  `<tmp>/<nombre>.informe`. `copias.sh guardar` falla si la carpeta ya existe, y la espera de un informe daría por bueno el de la
  vuelta anterior. Los logs ya llevan el número de pasada (`<n>-<receta>.log`).
- `copias.sh` no hay que cambiarlo: admite varias copias en carpetas distintas, cada una con su índice y sus objetos.
  `deshacer` con la copia de una vuelta vuelve al estado del inicio de esa vuelta, no al original.
- Con el bucle dentro de la misma sesión `reparar`, `planes.py`, `sandbox.py` y `guardar-resultado.py` valen como están.
  Una sesión por vuelta rompería el reparto del gasto de `sandbox.py`.
- **Tiempo**: el límite de 4 horas de «Esperar a un subagente» (`do-plan-aplicar/SKILL.md`) vale hoy para las tareas y para la
  reparación. En cloud, aplicar y reparar comparten 5 h 30 min; si se corta, lo que haya se commitea igual y la sesión se cierra
  con `sin comprobar`. `sandbox.py` lanza la VM sin límite de tiempo.
- Ningún test automático comprueba el texto de los `SKILL.md`.
- **Ya hecho, sin commitear al escribir este plan**: el aviso al agente de que no lance la reparación, en
  `skills/global/do-plan-aplicar/sandbox.py` (`AVISO`), `agent-cloud/lib/ejecutar-agente.sh` (`instrucciones`),
  `agents_wiki/agent-cloud/arquitectura.md` y `agents_wiki/planes/TEMA.md`.

## Tareas

- [ ] Convertir la reparación de do-test-reparar en un bucle de hasta 3 vueltas
  En `skills/global/do-test-reparar/SKILL.md`, sin renumerar el paso 2. Una **vuelta** son los pasos 3, 4, 5 y 6: entender los
  fallos, reparar, revisar los tests cambiados y pasar **todos** los tests otra vez, desde `build` y con la app reiniciada. La
  primera vez que se pasan los tests no es una vuelta: como mucho, la suite se pasa 4 veces.
  Después de cada vuelta:
  1. Si todo pasa, paso 7 con `pasan`.
  2. Si algo falla y se cumple una de estas, paso 7 con `fallan`: era la tercera vuelta; la vuelta no ha dejado ningún
     cambio (`copias.sh cambios` con la copia de esa vuelta); o todo lo que falla es de lo que no se reintenta.
  3. Si no, otra vuelta.
  Mantener lo que ya dice el paso 6: si no ha quedado nada cambiado y ningún fallo era intermitente, no hace falta repetir
  los tests.
  Qué se hace con cada fallo en la vuelta siguiente:
  - **No se reintenta**: lo que no estaba claro, los tests cuyo cambio rechazó `do-test-revisar` (o no se pudo revisar) y los que
    se propone borrar. Quedan para la persona, en el informe.
  - **Se reintenta de otra forma**: lo que se intentó y no se consiguió, también los e2e que acabaron en ❌. Hay que saber qué se
    probó ya; a `do-test-e2e-reparar` se le dice en el prompt de su subagente.
  - **Un test que antes pasaba y ahora falla** es un fallo más, sabiendo que lo ha causado la reparación. Si al acabar las vueltas
    sigue fallando, se cuenta en el informe y no se deshace nada.
  Para eso hay que llevar apuntado, de una vuelta a otra, cada fallo con lo que se probó, sus ficheros y si se puede reintentar.
  Cada vuelta usa nombres propios, con su número, para la copia, las copias de los e2e, los informes de los subagentes y los
  logs (ver Contexto). A `do-test-revisar` se le pasan los tests cambiados en esa vuelta y, en `--antes`, la copia
  del inicio de esa vuelta. Si en una vuelta no se consigue arreglar `build`, valen las mismas reglas.
  El informe final añade cuántas vueltas ha habido, qué se arregló en cada una y por qué se paró. Cambiar también la
  `description` de la cabecera, la introducción, el título del paso 4 y todo lo que diga «una sola pasada», «pasada 2» o
  «no se vuelve a reparar».
  Está hecho cuando, leyendo el skill de principio a fin, los casos «falla y se arregla en la vuelta 2», «sigue fallando tras 3»,
  «una vuelta sin cambios» y «solo queda lo no claro» acaban donde dice esta tarea, y ningún fichero de una vuelta pisa
  al de otra.
- [ ] Subir a 8 horas el límite de la reparación en do-plan-aplicar
  En «Esperar a un subagente» de `skills/global/do-plan-aplicar/SKILL.md`, el límite de 4 horas vale para todo. Dejarlo en 4 horas
  para las tareas y ponerlo en 8 para la reparación del paso 8. Revisar en «La reparación» y «El resumen» que nada contradiga el
  bucle; el resumen cuenta también cuántas vueltas ha habido.
- [ ] Comprobar que el agente del sandbox y el de cloud no lanzan la reparación
  El cambio ya está hecho (ver Contexto). Comprobar que sigue en los dos prompts (`AVISO` de `sandbox.py` e `instrucciones` de
  `ejecutar-agente.sh`) y que coincide con el paso 8 de `do-plan-aplicar/SKILL.md`. Si falta, hacerlo. Está hecho cuando pasan
  `just build` y `just test-offline-fast`, que incluyen `test_sandbox.py` y los tests de agent-cloud.
- [ ] Contar el bucle en el README
  En la sección `/do-test-reparar` de `README.md`, «Lo intenta una vez, lo pasa todo de nuevo y te cuenta qué ha hecho y qué sigue
  fallando» pasa a decir que repara y vuelve a pasarlo todo hasta que no falla nada, 3 veces como mucho. Es para el
  usuario: sin detalles internos.
- [ ] Actualizar la wiki
  Con el skill `k-wiki`, lo que dice «Documentación».

## Decisiones

- **Máximo de 3 vueltas**: da margen para lo que destapa un arreglo y siempre acaba. Candidata a ADR: se reescribe el ADR-03 de
  `agents_wiki/planes/ADR.md`.
- **Se para antes si no queda nada que intentar**: repetir sin cambios nuevos daría lo mismo.
- **No se reintenta lo que no está claro ni lo rechazado**: insistir empujaría al agente a aflojar el test. Candidata a ADR, en el
  mismo ADR-03.
- **Lo no conseguido se reintenta de otra forma**, también los e2e: otro arreglo puede haberlo desbloqueado.
- **Una regresión causada por un arreglo se trata en otra vuelta** y, si queda al final, no se deshace nada: deshacer obligaría a
  pasar los tests otra vez.
- **`do-test-revisar` compara con el inicio de la vuelta**. Se acepta que un test se pueda ir aflojando en varias vueltas sin que
  la revisión vea el cambio entero.
- **8 horas para la reparación en local**: da sitio a 3 vueltas con suites lentas y sigue cortando algo colgado.
- **En cloud no cambia nada**: se acepta que el límite de 5 h 30 min corte a media vuelta más a menudo.
- **El número de vueltas solo va en el informe**: no cambia el formato del `.aplicado.json`.
- **El cambio de la doble reparación va en este plan** y en el mismo commit que el bucle.

## Documentación

- `agents_wiki/planes/TEMA.md`, «La reparación»: los pasos 2 y 5 cuentan el bucle, cuándo se para, qué no se reintenta y que hay
  una copia por vuelta. Lo de la doble reparación ya está escrito.
- `agents_wiki/planes/ADR.md`, ADR-03. La alternativa descartada pasa a ser:
  «*Reparar sin límite hasta que todo pase*: puede no acabar nunca. Son 3 vueltas como mucho, y lo que siga fallando lo decide la
  persona.» Y se añaden otra alternativa y una consecuencia:
  - «*Una sola vuelta*: deja sin arreglar lo que destapa o rompe un arreglo, y hay que volver a lanzarla a mano.»
  - «Lo que no está claro y los cambios de tests que rechaza la revisión no se reintentan en otra vuelta: insistir llevaría a
    aflojar los tests hasta que pasaran. La revisión compara con el inicio de cada vuelta, así que no ve juntos los cambios de
    varias.»
- `agents_wiki/agent-cloud/arquitectura.md`: lo de la doble reparación ya está escrito. Comprobar que lo que dice del límite
  compartido sigue valiendo con varias vueltas.

## Dudas pendientes

Ninguna.

## Descartado

- **Sin máximo de vueltas**: puede no acabar nunca.
- **5 vueltas**: la suite se podría pasar 6 veces y en cloud agotaría el tiempo.
- **Parar si no bajan los fallos**: cortaría un arreglo bueno que destapa otros fallos.
- **Agotar siempre las vueltas**: gasta tiempo sin nada nuevo que probar.
- **Reintentar lo no claro o lo rechazado**, también solo por el lado del código: queda para la persona.
- **No reintentar los e2e, o nada de lo no conseguido**: otro arreglo puede haberlo desbloqueado.
- **Revisar los tests contra la versión de antes de la primera vuelta**: el usuario prefiere juzgar solo lo cambiado en cada vuelta.
- **Deshacer el arreglo que deja una regresión al final**: obligaría a pasar los tests otra vez.
- **Dejar el límite local en 4 horas**: cortaría reparaciones largas a medias.
- **En cloud, mirar el tiempo que queda antes de cada vuelta, o dar una sola**: se acepta el corte como ahora.
- **Guardar el número de vueltas en el `.aplicado.json`**: habría que cambiar `planes.py`, sus tests y el formato.

## Fuera de alcance

- El cambio de Docker en el sandbox (la base `claude-code-docker` de la plantilla), también sin commitear: va en su propio issue y
  en otro commit.
