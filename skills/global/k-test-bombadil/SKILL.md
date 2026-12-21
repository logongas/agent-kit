---
name: k-test-bombadil
description: Cómo se hacen los tests exploratorios (sin guion, de horas) de la receta test-online-long-running con Bombadil, de Antithesis (property-based testing de interfaces web) - qué es, cómo se escribe la especificación (propiedades, extractores, acciones y acciones propias), cómo se guía la exploración por la pantalla para llegar a los flujos largos (una spec por rol, valores al azar con semilla, objetivo con eventually), los tropiezos ya resueltos (login, clics en elementos no semánticos, SPA lenta, React), cómo queda la receta en el proyecto (plantilla de scripts) y cómo se investiga una violación (bombadil trace, decidir si es de la app o de la spec). Cargar SIEMPRE antes de implementar la receta test-online-long-running, de escribir o cambiar una especificación de Bombadil (src/test/bombadil/) y de investigar o arreglar una violación que ha encontrado Bombadil.
---

# k-test-bombadil

[Bombadil](https://github.com/antithesishq/bombadil) recorre la app al azar con un Chrome que maneja
él y comprueba en cada estado unas **propiedades** que la app tiene que cumplir siempre (ninguna
respuesta 5xx, nada en la consola con nivel error, el «Guardando...» desaparece...). No hay casos
escritos: encuentra lo que nadie pensó en probar.

En el kit es lo que hace la receta **`just test-online-long-running`** (tests exploratorios, sin
guion, contra la app arrancada). Complementa a los e2e de `k-test-e2e` (`test-online-slow`): esos
comprueban que un caso da el resultado esperado; Bombadil, que nada se rompe por el camino.

Las órdenes de este skill son de bash: en Windows, lánzalas con la herramienta Bash (Git Bash), no con PowerShell.

## Lo que no cambia

- **Se lanza con `just test-online-long-running`**, sin argumentos (cargar `k-just`). Nunca arranca
  la app: antes `just info` y, si no está arrancada, `just start`.
- **Sale con 0 solo si no hay ninguna violación.** Lo que deja (log y traza de cada vuelta) va en
  `.run/bombadil/`.
- **Bombadil va en las dependencias de desarrollo del proyecto con la versión fijada**: una traza
  solo se reproduce con la misma versión y las mismas opciones.
- **La especificación es del proyecto**, en `src/test/bombadil/` (o la carpeta de tests del front):
  `spec.ts` para la exploración libre y una `spec-<rol>.ts` por cada rol cuyo flujo hay que recorrer.
- **Una violación se arregla en el código de la app.** Solo se cambia la especificación si la
  violación es un falso positivo demostrado (ver [`violaciones.md`](references/violaciones.md)), y
  nunca quitando o relajando una propiedad para que pase.
- **El `justfile` y `scripts/` solo se cambian si la tarea lo pide** (por ejemplo, «implementar
  `test-online-long-running`»), como dice `k-just`.

## Qué leer

Las referencias están en [`references/`](references/). Cada uno lee solo lo suyo.

| Fichero | Qué dice | Quién lo lee |
|---|---|---|
| [`especificacion.md`](references/especificacion.md) | El módulo de la spec: valores por defecto, extractores, propiedades (`always`, `eventually`, `now`), acciones, acciones propias, imports | Quien escribe o cambia una spec |
| [`explorar.md`](references/explorar.md) | Cómo se consigue que la exploración llegue lejos: specs por rol guiadas por la pantalla, semillas, objetivo, y los tropiezos ya resueltos | Quien escribe o cambia una spec; quien investiga por qué la exploración se atasca |
| [`receta.md`](references/receta.md) | Cómo queda `test-online-long-running` en el proyecto: instalación, scripts de [`plantilla/`](plantilla/), variables, salida | Quien implementa la receta o la cambia |
| [`violaciones.md`](references/violaciones.md) | Investigar una violación: `bombadil trace`, `--reproduce`, `inspect`, y decidir si es de la app o de la spec | Quien investiga o arregla una violación |

Para el manual completo (todas las opciones y acciones): <https://antithesishq.github.io/bombadil/>.
