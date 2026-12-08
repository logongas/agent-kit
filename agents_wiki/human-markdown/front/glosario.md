---
description: Las palabras propias del front (artefacto, funcionalidad, página, diálogo, marco, detalle, flash, vista partida, token de sistema, token de diseño, token de la API, versión, estado privado, global, layout…) y qué significan
---

# Glosario del front

- **Área**: hijo de un bloque de layout (`l-flex__area`, `l-extremo__area-izquierda`). Es lo que el layout coloca.
- **Artefacto**: una [pieza](../dominio/glosario.md) de la especificación de un tipo concreto (validación, operación, entidad…) vista como algo que se enseña con sus propios componentes: uno singular y otro plural. Ver [Artefactos](arquitectura.md#artefactos).
- **Bloque de layout**: clase `l-` que solo coloca a sus áreas con flex o grid, sin tocar su aspecto.
- **Componente**: en `shared/ui/componentes/` o en `features/<funcionalidad>/componentes/`, componente de Angular reutilizable con selector `mlt-*`. En CSS, bloque `c-`.
- **Componente de contenido**: el componente de un diálogo que pinta lo de dentro de la ventana, envuelto en `mlt-dialogo`.
- **Detalle**: la ficha de un elemento (entidad o pantalla) abierta desde un diagrama. Su URL es el diagrama con un parámetro de consulta (ADR-08 de [ADR.md](ADR.md)).
- **Diálogo**: ventana modal hecha con `MatDialog`. Son dos piezas: un componente de contenido y un servicio con `open()`, que es el único sitio desde el que se abre.
- **Estado privado**: variables `--<componente>-privateState-*` con lo que le toca ahora al componente según sus modificadores. Solo lo cambian los modificadores; desde fuera no se toca.
- **Flash**: destacado temporal (clase global `g--flash`, ~1,2 s) del elemento al que se llega por la URL. Lo hace `FlashService` de `core/navegacion/` y lo piden las páginas.
- **Funcionalidad**: una opción del menú, con su carpeta en singular en `features/`. Si tiene partes con opción propia en el menú, cada una es una **subfuncionalidad**.
- **Marco**: lo que rodea a todas las páginas (cabecera, menú lateral, pie), en `shared/common/main-layout`. El marco de un diálogo es `mlt-dialogo`.
- **Modificador global**: clase `g--` que cambia una sola propiedad con un token de sistema y `!important`, con versiones `@tablet`, `@desktop` y `@fulldesktop`.
- **Página**: componente que crea el router, en `features/<funcionalidad>/paginas/`. Sin selector y sin `.scss`: pide datos a `api/` y coloca componentes.
- **Token de diseño**: variable `--<componente>-*` con una decisión del diseñador sobre un componente. Tiene un único valor, que por defecto es un token de sistema.
- **Token de la API**: texto del `<meta name="hm-token">` que el back pone en el `index.html`. `TokenService` lo lee y `tokenInterceptor` lo manda en `X-HM-Token`; no tiene que ver con los tokens de sistema ni de diseño de SASS. Ver [Token](../back/glosario.md).
- **Token de sistema**: variable `--mlt-sys-*`, global, con uno de los valores permitidos (colores, fuentes, tamaños, espacios). Se genera desde las escalas de SASS.
- **Versión**: texto opaco que dice cuándo ha cambiado `spec.json`. `SpecService` la consulta cada 2 s (`GET /api/spec/version`) y solo la compara con la última que conoce; si cambia, recarga (ADR-11 de [ADR.md](ADR.md)). Ver [Versión](../back/glosario.md).
- **Vista partida**: página con la lista de elementos a la izquierda y el panel del elegido a la derecha (`mlt-vista-partida`). El elemento activo viene de la URL.
