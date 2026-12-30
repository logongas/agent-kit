---
description: Por qué la app compilada de human-markdown está en git y no se publica en releases, y qué se descartó.
---

# Decisiones comunes

## ADR-01 · La app compilada se guarda en git, con sus dependencias

**Contexto:** quien instala el kit no debe compilar nada, y publicar una release a mano se olvida: se
sigue usando una versión vieja.
**Decisión:** `human-markdown/lib/app/` está en git con el back y el front compilados y las dependencias de
producción del back, y la actualiza un hook `pre-commit` en la rama principal.
**Alternativas descartadas:** releases de GitHub con una etiqueta (hay que acordarse de publicar);
enlazar las carpetas de desarrollo y compilar en cada ordenador (hace falta `pnpm`, red y cientos de
MB de dependencias de desarrollo, y se usa lo que haya a medias); compilar en todas las ramas (los
ficheros compilados dan conflictos al juntarlas).
**Consecuencias:** el repositorio crece con cada cambio de la app; los commits que la tocan tardan más;
tras un `git pull` o `git rebase` que mezcle cambios de la app puede haber que recompilar a mano.
