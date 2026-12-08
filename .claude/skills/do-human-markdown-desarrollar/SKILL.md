---
name: do-human-markdown-desarrollar
description: Desarrollo en vivo de la app human-markdown de este kit - la persona tiene la app en marcha y te va pidiendo cambios (sobre todo visuales) que tienes que hacer en el código fuente de human-markdown/front (y human-markdown/back si hace falta) y dejar compilados para que los vea al recargar, sin dejar de usarla. Usar cuando se pida desarrollar, cambiar o probar human-markdown en directo, ir viendo los cambios en la app o cuando, trabajando en human-markdown, se pida un cambio en cómo se ve o se comporta la app.
---

# Desarrollar human-markdown en directo

La persona está **usando** la app (`human-markdown start`, en `http://127.0.0.1:3000`) y te va pidiendo cambios uno
a uno. Tú los haces en el **código fuente** del kit y los compilas en las carpetas de desarrollo, para que los vea al
recargar la pestaña sin parar nada.

| Qué | Dónde |
| --- | --- |
| Código del front (Angular) | `human-markdown/front/src` |
| Código del back (NestJS) | `human-markdown/back/src` |
| Lo que se compila mientras se desarrolla (fuera de git) | `human-markdown/back/public` y `human-markdown/back/dist` |
| La app de siempre (en git, no se toca aquí) | `human-markdown/app` |

Antes de tocar nada lee `human-markdown/README.md` y, si el cambio no es trivial, la parte de human-markdown de la
wiki del kit (skill `k-wiki`). El front tiene reglas de CSS propias (tokens, BEM `c-*`, flex y grid solo en los `l-*`
salvo excepción justificada con comentario): sigue las que veas en los ficheros que tocas.

## Al empezar

1. Si faltan los `node_modules` de `human-markdown/front` o `human-markdown/back`, `npm ci` en la que falte.
2. Compila las dos partes: `cd human-markdown/front && npx ng build` y `cd human-markdown/back && npm run build`.
3. El servidor de la persona tiene que usar esas carpetas, no `app/`. Si no se arrancó así (`ps` enseña la ruta de su
   `main.js`), **pídele** que lo pare y lo arranque con la variable, o hazlo tú si te lo pide:

   ```bash
   human-markdown stop --spec <carpeta>/spec.json
   HUMAN_MARKDOWN_APP=<kit>/human-markdown human-markdown start --spec <carpeta>/spec.json --panel <su panel>
   ```

## Cada cambio

1. **Busca** el componente: lo más rápido es buscar en `human-markdown/front/src` un texto que se ve en pantalla.
2. **Cambia** el código fuente. Nunca edites ficheros compilados.
3. **Compila** el front: `cd human-markdown/front && npx ng build`. Si falla, arréglalo antes de seguir.
4. **Comprueba** que se ve como se pidió con el skill `playwright-cli`: abre `http://127.0.0.1:3000/<ruta>`
   (el puerto lo da `ss -ltnp | grep node`), haz una captura, mírala y cierra el navegador. El navegador de
   playwright-cli es otro: no molesta a la pestaña de la persona.
5. **Dile** qué has cambiado (ficheros) y que **recargue la pestaña**. Hay que recargar: los nombres de los
   ficheros compilados cambian y una pestaña sin recargar puede pedir uno que ya no existe.

No hace falta reiniciar el servidor por un cambio del front: el back lee `index.html` y los ficheros del disco
en cada petición.

## Si el cambio toca el back

`cd human-markdown/back && npm run build`. El cambio no se ve hasta reiniciar el servidor: **pide a la persona** que
lo haga (con la variable, como arriba), o hazlo tú si te lo pide. No lo pares por tu cuenta: está trabajando con él.

## Lo que no se hace

- No se commitea: los cambios se quedan en el código fuente hasta que la persona lo pida (skill `do-git-commit`).
  Al commitear en `master`, el hook compila `human-markdown/app` y la mete en el commit.
- No se pasan los tests en cada cambio, para que vaya rápido. Antes de commitear sí:
  `cd human-markdown/front && npx ng test --watch=false` (los del back los pasa el hook).
- Al acabar, recuerda que su servidor usa las carpetas de desarrollo: cuando los cambios estén commiteados, que lo
  pare y lo arranque sin la variable.
