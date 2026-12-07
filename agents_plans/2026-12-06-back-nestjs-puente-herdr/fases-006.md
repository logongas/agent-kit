---
description: Fase 6 del back - proteger /api con un token por arranque y la comprobación de Origin y Host, y servir el front compilado en back/public con el token inyectado en index.html.
sources:
  - resource: fases.md
---

# Fase 6 · Seguridad y front estático

Que solo la página que sirve el propio back pueda usar la API, y que el back sirva el front en el mismo puerto.

Fase de [fases.md](fases.md) (sus reglas mandan). Se aplica con `/do-plan-aplicar` sobre este fichero; cada tarea se
programa con `/do-programar` sobre su fichero y su check lo marca quien la lanza. **Preguntas**: no se le pregunta al
usuario; se toma la respuesta recomendada y se apunta en el resumen.

## Intención

El back ejecuta `herdr` y escribe ficheros: cualquier web abierta en el navegador podría llamarlo en `127.0.0.1`. Se
protege con un token aleatorio por arranque que solo conoce la página servida por el back, y con `Origin`/`Host` (contra
DNS rebinding). El front va en el mismo puerto, sin CORS (decisiones 8 y 10 de [back.md](back.md)).

## Contexto

- Decisiones 11, 14 y 15 de [fases.md](fases.md): `<meta name="hm-token">` + cabecera `X-HM-Token`; front compilado en
  `back/public/browser` con `outputPath: ../back/public` en `front/angular.json`.
- `front/angular.json` (proyecto `front`, builder `@angular/build:application`) no tiene `outputPath`: hoy sale en
  `front/dist/front/browser/`. `<base href="/">` en `front/src/index.html`. Los assets de `front/public` se copian al
  build (incluido el mock `api/spec.json`, que se borra en 8.8).
- Los skills de Nest **no** cubren ficheros estáticos: consultar `https://docs.nestjs.com/llms.txt` (`@nestjs/serve-static`
  o `useStaticAssets`), como dice `/.claude/skills/nestjs/SKILL.md`.
- Guards globales como `APP_GUARD` con `useExisting` para poder sustituirlos en tests (`nestjs-testing`).

## Tareas

- [✅] [6.1 · Guard del token](fases-006-001.md)
- [✅] [6.2 · Guard de `Origin` y `Host`](fases-006-002.md)
- [✅] [6.3 · Servir el front con el token inyectado](fases-006-003.md)

## Comprobación de la fase

Tests en verde; `cd front && npx ng build` deja `back/public/browser/index.html`; con el back arrancado, el navegador
abre `http://127.0.0.1:3000/` y el `index.html` lleva el token.

## Decisiones

Las de [fases.md](fases.md) (11, 14, 15) y [back.md](back.md) (8, 10).

## Documentación

- `comun/api.md`: token (`X-HM-Token`, 401) y `Origin`/`Host` (403).
- `comun/arquitectura.md`: un solo puerto; el back sirve el front.
- `back/arquitectura.md`: `seguridad/`, `front/`, `HM_FRONT`.
- `front/arquitectura.md`: el build sale en `back/public`; desarrollo con `ng build --watch` + el back.
- `back/glosario.md`: token.

## Dudas pendientes

Ninguna.

## Descartado

Sin seguridad o solo 127.0.0.1; token en variable global; servir `front/dist` o copiarlo con un script.

## Fuera de alcance

Que el front mande el token (fase 8); autenticación de usuarios.
