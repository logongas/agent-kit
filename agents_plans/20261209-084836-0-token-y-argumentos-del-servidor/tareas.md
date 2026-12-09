---
description: Dos fases para el servidor de human-markdown - el servidor genera siempre su token (start ya no lo genera ni lo guarda) y la configuración de arranque pasa de variables HM_* a argumentos (--spec, --panel opcional, --port, --front, --token).
---

# Tareas · El token lo genera el servidor y la configuración va por argumentos

Quitar de `start` el token y dejar que el servidor lo genere siempre él, y pasar la configuración de arranque del servidor de variables de entorno `HM_*` a argumentos de `node`, con el panel opcional.

## Intención

**Por qué.** Hoy `start` genera un token, se lo pasa al servidor en `HM_TOKEN`, lo guarda en `.human-markdown.json` y lo usa para saber que el servidor ya responde. Eso obliga a que el token viaje por el entorno y por un fichero, cuando el token solo tiene sentido dentro del servidor: lo reparte él mismo al front en el `<meta name="hm-token">` de su `index.html`, y una web ajena no puede leerlo (necesitaría un `Origin` válido y el navegador no le deja leer una respuesta de otro origen; con DNS rebinding, el `Host` ajeno da 403). Nadie fuera del propio `start` y de los tests lee el token del fichero de estado.

Además, el resto de la configuración (`HM_SPEC`, `HM_PANEL`, `HM_PORT`, `HM_FRONT`) también entra por entorno, lo que obliga a que el panel sea obligatorio y a validar todo con un esquema de entorno. Se quiere que lo normal sea pasarlo como argumentos, con el panel opcional: un servidor sin panel sirve para revisar una especificación aunque no haya agente al que mandar peticiones.

**Situación de partida.**
- `start` (`human-markdown/back/src/ciclo-vida/start.ts`) genera el token con `randomBytes`, lo pasa en `HM_TOKEN` junto a `HM_SPEC`, `HM_PANEL` y `HM_PORT`, lo escribe en el estado y comprueba el arranque con `GET /api/spec/version` y la cabecera `X-HM-Token`.
- El servidor (`main.ts`, `config/arranque.config.ts`) lee `HM_*` con Zod; `main.ts` reescribe `process.env.HM_TOKEN` para que `ArranqueConfigModule`, que vuelve a cargar la configuración, vea el mismo token.
- El panel es obligatorio y `start` comprueba que hay un agente en él con `herdr agent get`. (Ya no se exige que sea `claude`: cambio hecho antes de este plan, sin commitear.)

**Qué se quiere al acabar.**
- El token nace siempre dentro del servidor y solo se fija con `--token` en los tests. `start` no lo conoce salvo que se le dé `--token`, y el estado no lo guarda.
- El servidor se lanza con `node dist/main.js --spec <ruta> [--panel <id>] [--port N] [--front <carpeta>] [--token <t>]`, sin ninguna variable `HM_*`.
- Si se pasa `--panel`, el servidor comprueba al arrancar que hay un agente en herdr y, si no, sale con código 1 y un mensaje. Sin `--panel` arranca, y las peticiones al agente dan 409.

## Contexto

- Análisis del código del token: lo leen `start.ts`, `estado.ts`, `main.ts`, `config/arranque.config.ts`, `seguridad/token.guard.ts` y `front/front.service.ts`; `stop.ts` y `cli.ts` no lo usan; el front lo lee con `core/token/token.service.ts` y lo manda `token.interceptor.ts`. Nadie lee el campo `token` del estado salvo `estado.ts` (que lo valida) y los tests.
- `OriginGuard` es global y también se aplica a las rutas `@Publico()`; el `fetch` de Node pone solo `Host: 127.0.0.1:<puerto>` y no manda `Origin`, así que `GET /` desde `start` pasa sin cabeceras. `FrontController` es `@Publico()` y devuelve el `index.html` con el meta; `start` ya comprueba antes que el front está compilado.
- `app/` (la app compilada, en git) la regenera `human-markdown/bin/compilar-app`, que lanza el hook `pre-commit`: no se edita ni se recompila a mano en este plan.
- Los tests de procesos reales (`back/test/start.e2e-spec.ts`, `cli.e2e-spec.ts`, `stop.e2e-spec.ts`, helper `test/helpers/procesos.ts`) usan `dist/`: hace falta `npm run build` antes de lanzarlos (`npx vitest run --config vitest.config.e2e.ts`). Los tests unitarios: `npx vitest run`, y `npx tsc --noEmit -p .` tiene hoy dos errores previos en `stop.spec.ts` (líneas 41-42, `c` implícito) que no son de este plan.
- Los comandos del back se lanzan desde `human-markdown/back`.

## Cuerpo

Fases (se aplican en orden y cada una deja el proyecto compilando y con sus tests pasando):

1. [Fase 1 · El servidor genera siempre su token](tareas-001.md): `start` deja de generar y guardar el token, comprueba el arranque con `GET /` y acepta `--token` opcional; `HM_TOKEN` sigue como entrada opcional del servidor.
2. [Fase 2 · La configuración va por argumentos](tareas-002.md): el servidor recibe `--spec`, `--panel`, `--port`, `--front` y `--token`; desaparecen las `HM_*`; el panel es opcional y, si se pasa, el servidor comprueba el agente al arrancar; `cargarArranqueConfig` se ejecuta una sola vez por proceso.

## Decisiones

Todas las ha tomado o confirmado el usuario.

- **Dos fases**: primero el token y después los argumentos.
- **El token lo genera siempre el servidor.** `start` no lo genera, no lo guarda y no lo usa para comprobar el arranque; comprueba con `GET /` (público, 200), que no prueba que `spec.json` se lea.
- **`--token` opcional** en el servidor y en `start` (que lo reenvía tal cual si se le da), pensado para que los tests lo fijen. Si falta, el servidor genera uno de 32 bytes en hexadecimal. Un token dado como argumento queda visible en `ps` y en el historial del shell: es solo para tests. **Candidata a ADR** (`agents_wiki/human-markdown/back/ADR.md`).
- **Entre las dos fases**, `HM_TOKEN` sigue como variable opcional del servidor; en la fase 2 pasa a `--token`.
- **Estado viejo**: un `.human-markdown.json` con campo `token` (de un servidor arrancado con la versión anterior) se trata como ilegible. Consecuencia aceptada: `stop` no parará ese servidor y hay que cerrarlo a mano una vez; `start` borrará ese estado y arrancará otro.
- **Argumentos del servidor**: `--spec` (obligatorio), `--panel` (opcional), `--port` (opcional, 3000 por defecto), `--front` (opcional, la carpeta por defecto de hoy) y `--token`; los mismos nombres que usa `start`, que los reenvía con rutas absolutas. Desaparecen todas las `HM_*`, también `HM_FRONT`. **Candidata a ADR** (misma página): la configuración de arranque va por argumentos, no por entorno.
- **Panel opcional**, en `start` y en el servidor. Si se pasa, el servidor comprueba al arrancar que hay un agente (cualquiera, no solo `claude`) y, si no, sale con código 1 y mensaje; `start` solo lanza y espera, y cuando el servidor muere al arrancar cuenta las últimas líneas del log como hoy.
- **Sin panel**: `POST /api/Peticion` y `GET /api/Agente` responden 409 con `{ mensajes: ["El servidor se arrancó sin --panel: no hay agente al que mandar peticiones"] }`. El front no cambia.
- **Token único por proceso**: `cargarArranqueConfig` guarda su resultado y devuelve siempre el mismo, y desaparece el `process.env.HM_TOKEN = …` de `main.ts`.
- **Tests de procesos reales**: obtienen el token del `<meta name="hm-token">` de `GET /` con un helper, o lo fijan con `--token` a través de `start`. Los de supertest siguen construyendo `new ArranqueConfig(...)`.

## Documentación

Al aplicar cada fase (lo hace `/do-plan-aplicar`):

- `agents_wiki/human-markdown/back/cli.md` (l. ~66 «El token no se imprime», ~84-91 lanzamiento, espera y estado): fase 1: sin token, `GET /`, estado `{ pid, port, url }` y `--token`; fase 2: panel opcional, `--front`, el servidor recibe argumentos y comprueba el agente.
- `agents_wiki/human-markdown/back/arquitectura.md` (tabla de `HM_*`, ~l. 65-85; `estado.ts` ~277-281; tests ~353-374): fase 1: estado sin token; fase 2: la tabla de variables pasa a tabla de argumentos, la carga única de la configuración, `npm run start -- --spec …`, el helper de tests.
- `agents_wiki/human-markdown/back/glosario.md` (Fichero de estado, Token, Panel, Configuración de arranque).
- `agents_wiki/human-markdown/comun/arquitectura.md` (~l. 46-52, 141, 183).
- `agents_wiki/human-markdown/comun/api.md` (token por arranque, `HM_PANEL` ~l. 85, 126; 409 sin panel).
- `agents_wiki/human-markdown/front/arquitectura.md` (~l. 298, desarrollar con el back arrancado) y `front/ADR.md` (~l. 173, `HM_PANEL`).
- `skills/global/human-markdown/SKILL.md` (~l. 84 «PID, puerto, URL y token»; el panel ya es opcional) y los README que citen las variables.
- `agents_wiki/index.md`: revisar los resúmenes si cambian las `description` de las páginas anteriores.
- **ADR nuevos** en `agents_wiki/human-markdown/back/ADR.md`, con su texto en el formato de la sección «Decisiones» del skill `k-wiki`: (1) el token lo genera siempre el servidor y solo se fija con `--token` en tests; (2) la configuración de arranque va por argumentos, no por entorno, y el panel es opcional.

## Dudas pendientes

Nada.

## Descartado

- Pasar el token a `start` o al servidor por stdin o por un fichero temporal `0600`: más trabajo y solo gana frente a quien lea `/proc`, que ya tendría el usuario.
- Mantener las `HM_*` como respaldo de los argumentos: dos formas de hacer lo mismo.
- Comprobar el arranque con `GET /` para sacar el token del `<meta>` y luego `GET /api/spec/version`: dos peticiones y una expresión regular sobre el HTML, solo para saber que `spec.json` se lee.
- Que el front deshabilite el envío cuando no hay panel, o que `GET /api/Agente` dé 200 con panel nulo: el usuario prefiere el 409 en los dos y el front sin tocar.
- Que `main.ts` pase la configuración ya cargada al módulo (módulo dinámico): obliga a cambiar cómo importan `ArranqueConfigModule` todos los módulos.
- Aceptar un estado viejo con `token` ignorando el campo: descartado por el usuario.

## Fuera de alcance

- Quitar el token de la API: se mantiene como defensa frente a otros usuarios del mismo equipo, y `Host`/`Origin` frente a DNS rebinding.
- Que `herdr` (proceso hijo del servidor) no herede el entorno.
- Cualquier cambio en el front.
- Recompilar `app/` a mano: lo hace el hook `pre-commit` al commitear.
- Arreglar los dos errores previos de `tsc` en `stop.spec.ts`.
- El cambio ya hecho de aceptar cualquier agente en el panel (sin commitear): este plan lo da por hecho.
