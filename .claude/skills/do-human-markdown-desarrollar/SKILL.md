---
name: do-human-markdown-desarrollar
description: Desarrollo en vivo de la app human-markdown de este kit - la persona tiene la app en marcha y te va pidiendo cambios (sobre todo visuales) que tienes que hacer en el código fuente de human-markdown/lib/front (y human-markdown/lib/back si hace falta) y dejar compilados para que los vea al recargar, sin dejar de usarla. Usar cuando se pida desarrollar, cambiar o probar human-markdown en directo, ir viendo los cambios en la app o cuando, trabajando en human-markdown, se pida un cambio en cómo se ve o se comporta la app.
---

# Desarrollar human-markdown en directo

La persona está **usando** la app (`human-markdown.sh start`, en `http://127.0.0.1:3000`) y te va pidiendo cambios
uno a uno. Tú los haces en el **código fuente** del kit, los compilas y los dejas en `human-markdown/lib/app`, que es
lo que sirve su servidor, para que los vea al recargar la pestaña **sin reiniciar nada**.

| Qué | Dónde |
| --- | --- |
| Código del front (Angular) | `human-markdown/lib/front/src` |
| Código del back (NestJS) | `human-markdown/lib/back/src` |
| Donde compila el front (fuera de git) | `human-markdown/lib/back/public` |
| Lo que sirve el servidor de la persona (en git) | `human-markdown/lib/app` |

Antes de tocar nada lee, con el skill `k-wiki`, `agents_wiki/human-markdown/comun/arquitectura.md`: qué partes hay, cómo
se compilan y cómo se prueban. Si el cambio no es trivial, lee también lo que toque de `agents_wiki/human-markdown/`
(el `ADR.md` y la `arquitectura.md` de `front/` o de `back/`). El front tiene reglas de CSS propias (tokens, BEM
`c-*`, flex y grid solo en los `l-*` salvo excepción justificada con comentario): sigue las que veas en los ficheros
que tocas.

## Al empezar

Si faltan los `node_modules` de `human-markdown/lib/front` o `human-markdown/lib/back`, `pnpm install --frozen-lockfile` en la que falte. No se
para ni se arranca su servidor, ni se le pide que lo haga.

## Cada cambio

1. **Busca** el componente: lo más rápido es buscar en `human-markdown/lib/front/src` un texto que se ve en pantalla.
2. **Cambia** el código fuente. Nunca edites ficheros compilados.
3. **Compila** el front y cópialo a la app. Si la compilación falla, arréglalo antes de seguir:

   ```bash
   cd human-markdown/lib && (cd front && pnpm exec ng build) && rm -rf app/back/public && cp -r back/public app/back/public
   ```

4. **Comprueba** que se ve como se pidió con el skill `playwright-cli`: abre `http://127.0.0.1:3000/<ruta>`
   (el puerto lo da `ss -ltnp | grep node`), haz una captura, mírala y cierra el navegador. El navegador de
   playwright-cli es otro: no molesta a la pestaña de la persona.
5. **Dile** qué has cambiado (ficheros) y que **recargue la pestaña**. Hay que recargar: los nombres de los
   ficheros compilados cambian y una pestaña sin recargar puede pedir uno que ya no existe.

No hace falta reiniciar el servidor por un cambio del front: el back lee `index.html` y los ficheros del disco
en cada petición.

## Si el cambio toca el back

El código del back lo carga el servidor al arrancar, así que este es el único caso en el que hace falta reiniciarlo.
Compila toda la app con `human-markdown/lib/compilar-app` y **pide a la persona** que reinicie. No lo pares por tu
cuenta: está trabajando con él.

## Lo que no se hace

- No se commitea: los cambios se quedan en el código fuente y en `lib/app/` hasta que la persona lo pida (skill
  `do-git-commit`). Al commitear en `master`, el hook recompila `lib/app/` y la mete en el commit.
- No se pasan los tests en cada cambio, para que vaya rápido. Antes de commitear sí:
  `cd human-markdown/lib/front && pnpm exec ng test --watch=false` (los del back los pasa el hook).
- Si se descartan los cambios del código fuente, se descartan también los de la app:
  `git restore human-markdown/lib/app && git clean -fdq human-markdown/lib/app/back/public`.
