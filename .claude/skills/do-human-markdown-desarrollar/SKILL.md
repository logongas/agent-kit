---
name: do-human-markdown-desarrollar
description: Desarrollo en vivo de la app human-markdown de este kit - la persona tiene la app instalada en marcha y te va pidiendo cambios (sobre todo visuales) que tienes que hacer en el código fuente de human-markdown/front (y human-markdown/back si hace falta) y dejar compilados en la app instalada ($HOME/.local/share/human-markdown/app) para que los vea al recargar, sin dejar de usarla. Usar cuando se pida desarrollar, cambiar o probar human-markdown en directo, ir viendo los cambios en la app instalada o cuando, trabajando en human-markdown, se pida un cambio en cómo se ve o se comporta la app.
---

# Desarrollar human-markdown en directo

La persona está **usando** la app instalada (`human-markdown start`, en `http://127.0.0.1:3000`) y te va pidiendo
cambios uno a uno. Tú los haces en el **código fuente** del kit y los dejas compilados en la app instalada, para que
los vea al recargar la pestaña sin parar nada.

| Qué | Dónde |
| --- | --- |
| Código del front (Angular) | `human-markdown/front/src` |
| Código del back (NestJS) | `human-markdown/back/src` |
| App instalada (la que usa la persona) | `$HOME/.local/share/human-markdown/app` |
| Front que sirve la app instalada | `$HOME/.local/share/human-markdown/app/back/public/browser/` |

Antes de tocar nada lee `human-markdown/README.md` y, si el cambio no es trivial, la parte de human-markdown de la
wiki del kit (skill `k-wiki`). El front tiene reglas de CSS propias (tokens, BEM `c-*`, flex y grid solo en los `l-*`
salvo excepción justificada con comentario): sigue las que veas en los ficheros que tocas.

## Al empezar

1. Si no existe, haz una copia de seguridad del front instalado para poder volver atrás:
   `cp -a $HOME/.local/share/human-markdown/app/back/public/browser /tmp/hm-browser-backup`.
2. Si falta `human-markdown/front/node_modules`, `cd human-markdown/front && npm ci`.

## Cada cambio

1. **Busca** el componente: lo más rápido es buscar en `human-markdown/front/src` un texto que se ve en pantalla.
2. **Cambia** el código fuente. Nunca edites los ficheros compilados de la app instalada.
3. **Compila** el front a una carpeta temporal (así no se toca `human-markdown/back/public` del kit) y **cópialo**
   a la app instalada:

   ```bash
   cd human-markdown/front \
     && npx ng build --output-path /tmp/hm-front-build \
     && rsync -a --delete /tmp/hm-front-build/browser/ $HOME/.local/share/human-markdown/app/back/public/browser/
   ```

   Si la compilación falla, arréglalo antes de copiar: nunca se copia un front a medias.
4. **Comprueba** que se ve como se pidió con el skill `playwright-cli`: abre `http://127.0.0.1:3000/<ruta>`
   (el puerto lo da `ss -ltnp | grep node`), haz una captura, mírala y cierra el navegador. El navegador de
   playwright-cli es otro: no molesta a la pestaña de la persona.
5. **Dile** qué has cambiado (ficheros) y que **recargue la pestaña**. Hay que recargar: los nombres de los
   ficheros compilados cambian y una pestaña sin recargar puede pedir uno que ya no existe.

No hace falta reiniciar el servidor por un cambio del front: el back lee `index.html` y los ficheros del disco
en cada petición.

## Si el cambio toca el back

El servidor que está en marcha ejecuta `$HOME/.local/share/human-markdown/app/back/dist`, así que un cambio en el
back no se ve hasta que se reinicia:

```bash
cd human-markdown/back && npm run build \
  && rsync -a --delete dist/ $HOME/.local/share/human-markdown/app/back/dist/
```

Si además cambian las dependencias del back (`package.json`), avisa: hay que instalarlas en la app instalada.
Después **pide a la persona** que reinicie el servidor (`human-markdown stop` y `start` con su `--spec` y su
`--panel`), o hazlo tú si te lo pide. No lo pares por tu cuenta: está trabajando con él.

## Lo que no se hace

- No se commitea ni se publica una release: los cambios se quedan en el código fuente hasta que la persona pida
  commitear (skill `do-git-commit`) o publicar (ver `human-markdown/README.md`).
- No se pasan los tests en cada cambio, para que vaya rápido. Antes de commitear sí:
  `cd human-markdown/front && npx ng test --watch=false` (y los del back si se ha tocado).
- Al acabar, recuerda que la app instalada lleva un front que no es el de su release: para volver a él,
  `rsync -a --delete /tmp/hm-browser-backup/ $HOME/.local/share/human-markdown/app/back/public/browser/` o volver
  a lanzar `agent-kit-install.sh`.
