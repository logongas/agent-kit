---
description: Contrato entre el front y el back - GET /api/spec.json, GET /api/spec/version (la versión que consulta el polling), PATCH /api/vista (guardar revisado, pendientes y posiciones), POST /api/Peticion (mandar una petición al agente, con sus 400, 409 y 502), GET /api/Agente (a qué panel van; 409 sin panel), el token X-HM-Token (401), la comprobación de Host y Origin (403), @Publico y las rutas del front fuera de /api, y el formato de errores {mensajes}
---

# API entre el front y el back

Todo cuelga del prefijo `/api` (lo pone `configureApp` en el back; el front lo tiene en
`API_BASE_URL`), salvo las páginas y ficheros del propio front, que sirve el back en el mismo
puerto (ver [Seguridad](#seguridad) y [Las rutas del front](#las-rutas-del-front)). Los endpoints están en `back/src/` (un controller por funcionalidad) y el front los
consume desde `front/src/app/api/`, una carpeta por controller. Esta página cuenta el contrato; la
lista completa de endpoints se mira en los controllers.

## Leer la especificación

| Endpoint | Respuesta |
|----------|-----------|
| `GET /api/spec.json` | El `spec.json` completo, tal cual está en disco (`vista` incluida). Es un objeto JSON |
| `GET /api/spec/version` | `{ "version": "<texto>" }`: la versión del `spec.json` que devolvería `GET /api/spec.json` en ese momento |

Las dos respuestas llevan `Cache-Control: no-store`, para que el navegador no sirva una versión
vieja.

La **versión** es un texto opaco que cambia cada vez que cambia el fichero: el cliente solo la
compara con la que ya tiene, sin interpretarla (ver [Versión](../back/glosario.md)). Está pensada
para el polling del front: consulta `GET /api/spec/version` cada 2 s y, si es distinta de la que
tiene, vuelve a pedir `GET /api/spec.json` entero (ADR-01 de [back/ADR.md](../back/ADR.md)). La
consulta es barata: el back no vuelve a leer el fichero mientras no cambie.

Si el fichero está a medio escribir, los dos endpoints responden con la última versión buena y su
versión, no con un error. Solo hay error si el back nunca ha podido leer un `spec.json` válido
(un objeto JSON): entonces responden 503 (ver [SpecFileService](../back/arquitectura.md)).

El front las usa desde `front/src/app/api/spec/spec-api.ts` (`getSpec()` y `version()`), y las
llama `SpecService` (ver [Arquitectura del front](../front/arquitectura.md)). Al cargar la
página lee `spec.json` y, con la primera versión que conoce, lo vuelve a leer una vez más, para
no perder un cambio hecho justo entre las dos lecturas (ADR-11 de [front/ADR.md](../front/ADR.md)).

## Guardar lo que hace la persona

| Endpoint | Respuesta |
|----------|-----------|
| `PATCH /api/vista` | 200 con `{ "version": "<texto>" }`: la versión del `spec.json` ya escrito |

El back es el único que escribe la `vista` de `spec.json` (ADR-02 de [back/ADR.md](../back/ADR.md)).
El cuerpo lleva uno o varios de estos tres mapas, cada uno de clave a valor; lo que no aparece no
se toca:

```json
{
  "revisado": { "R-01": { "huella": "a1b2c3d4" }, "entidad:Cuenta": null },
  "pendiente": { "S-01": { "huella": "a1b2c3d4", "decision": "confirmado" }, "Q-02": null },
  "posiciones": { "diagramas-entidades": { "Cuenta": { "x": 120, "y": 40 } }, "estados/Cuenta": null }
}
```

- `revisado[clave] = { huella }`: marca el artefacto como revisado. **La fecha de la marca la pone el
  back** (la del día en que la guarda, `AAAA-MM-DD`): el cuerpo no puede llevar `fecha`.
- `pendiente[S-nn | Q-nn] = { huella, decision, texto? }`: guarda la decisión sobre un supuesto o
  una pregunta; `decision` es `confirmado`, `corregido` o `respondido`.
- `posiciones[claveDiagrama] = { nodo: { x, y } }`: **reemplaza** todas las posiciones de ese
  diagrama; `x` e `y` son enteros.
- **Un valor `null` borra la entrada** (en `posiciones`, el diagrama vuelve a la colocación
  automática).
- La `huella` son 8 dígitos hexadecimales y las claves siguen los patrones de `vista` de
  `back/schema/spec.schema.json`. Un cuerpo sin ninguno de los tres mapas, con una clave de más o con
  un valor que no encaja es un 400 con un mensaje por campo.

La `version` de la respuesta es la misma que dará después `GET /api/spec/version`, así quien guarda
sabe que el cambio de versión es el suyo y no tiene que releer `spec.json` por su propia escritura.
El back relee el fichero dentro del lock antes de fusionar, así que un `build` a la vez no pierde
ninguna marca (ver [VistaService](../back/arquitectura.md)). El front lo llama desde
`front/src/app/api/vista/vista-api.ts` en cada cambio de revisado, pendientes y posiciones, y
anota esa versión para no recargar por su propio guardado (ADR-10 de [front/ADR.md](../front/ADR.md)).
La fecha de una marca nueva que enseña hasta la siguiente recarga es la de hoy en el navegador,
provisional hasta que llegue la del back.

## Hablar con el agente

| Endpoint | Respuesta |
|----------|-----------|
| `POST /api/Peticion` | 200 con `{ "aviso"?: "<texto>" }` |
| `GET /api/Agente` | 200 con `{ "panel": "<id>" }`; 409 si el servidor se arrancó sin panel |

`POST /api/Peticion` manda el mensaje al agente del panel de herdr con el que arrancó el back
(`--panel`, ver [Configuración de arranque](../back/arquitectura.md)). El cuerpo es
`{ "mensaje": "<texto>" }`: el texto que ha construido el front (ver
[Petición de cambio](../dominio/peticion-de-cambio.md)), que el back reenvía tal cual salvo los
espacios de los extremos.

- **El panel no se elige desde el cuerpo.** Si el cuerpo trae un `panel` se ignora: se usa siempre
  el del arranque. El front manda solo `mensaje` (`PeticionNueva` de
  `front/src/app/api/peticion/peticion.model.ts`).
- **`aviso`** es lo que herdr haya escrito por su salida estándar, sin espacios en los extremos. Si
  no escribe nada, la respuesta es `{}`.
- **No espera a que el agente termine**: responde en cuanto herdr acepta el mensaje.
- Errores, todos con `{ "mensajes": [...] }`:

  | Status | Cuándo |
  |--------|--------|
  | 400 | `mensaje` falta, no es texto, o está vacío o solo tiene espacios |
  | 409 | El agente está esperando un permiso (herdr responde `agent_blocked`): «El agente está esperando un permiso; respóndele en herdr y vuelve a enviar.» No se ha enviado nada. También si el servidor se arrancó sin `--panel`: «El servidor se arrancó sin --panel: no hay agente al que mandar peticiones», sin llamar a herdr |
  | 502 | Cualquier otro fallo de herdr (panel inexistente, `herdr` no instalado…). El mensaje es lo que herdr escribió por su salida de error, o el texto del error si no escribió nada |

`GET /api/Agente` dice, en solo lectura, a qué panel van las peticiones, para que el front lo enseñe
en el diálogo en vez de pedirlo. Es el panel del arranque: no llama a herdr, así que no dice si el
panel existe ni si tiene agente (eso lo comprueba el servidor al arrancar con `--panel`). Si el
servidor se arrancó sin `--panel`, responde 409 con `{ "mensajes": ["El servidor se arrancó sin
--panel: no hay agente al que mandar peticiones"] }`.

El front lo lee (`front/src/app/api/agente/agente-api.ts`) cada vez que abre el diálogo de
petición y lo enseña como «Agente» (ADR-12 de [front/ADR.md](../front/ADR.md)); un 409 o un 502 al
enviar se enseñan en el diálogo con el mensaje del back.

Cómo lo hace el back (`HerdrService`, `PeticionController` y `AgenteController`), en
[Arquitectura del back](../back/arquitectura.md).

## Seguridad

El back ejecuta `herdr` y escribe ficheros, y cualquier web abierta en el navegador podría llamarlo
en `127.0.0.1`. Por eso **toda petición** pasa por dos comprobaciones, por este orden (la primera
falla antes que la segunda):

| Comprobación | Qué exige | Si falla |
|--------------|-----------|----------|
| `Host` y `Origin` | `Host` es `127.0.0.1:<puerto>` o `localhost:<puerto>`, con el puerto del back. `Origin`, si viene, es exactamente `http://127.0.0.1:<puerto>` o `http://localhost:<puerto>`; sin `Origin` pasa | 403 |
| Token | La cabecera `X-HM-Token` es igual al token de este arranque | 401 con `{ "mensajes": ["Falta el token o no es válido"] }` |

- **El token** es un valor aleatorio que genera el propio servidor en cada arranque (solo en los
  tests se fija con `--token`; ADR-07 de [back/ADR.md](../back/ADR.md)), que solo conoce la página que sirve el
  propio back: lo lleva en el `<meta name="hm-token" content="…">` de su `index.html`. El front lo
  lee de ahí y lo manda en `X-HM-Token` en cada llamada a `/api`. Una web ajena no puede leerlo
  (no puede cargar ese `index.html`) ni mandar un `Origin` o `Host` válidos. El front lo lee con
  `TokenService` y lo manda `tokenInterceptor` (`front/src/app/core/token/`), solo en las URL de
  `/api`.
- **`Host` y `Origin`** frenan el DNS rebinding: un dominio ajeno que resuelva a `127.0.0.1` envía
  su propio nombre en `Host`, y se rechaza. Se aplican a **todas** las rutas, también a las del
  front.
- **El token está cerrado por defecto**: lo exige todo lo que no esté marcado con `@Publico()`, no
  solo lo que cuelgue de `/api`. Hoy solo es público lo que sirve el front, que es lo que reparte el
  token. `@Publico()` solo quita la exigencia del token, no la de `Host` y `Origin`.
- Un `Host` o `Origin` ajeno es un 403 aunque falte el token, y un cuerpo inválido sin token es un
  401, no un 400 (el token se comprueba antes de validar nada).

Cómo lo hacen los guards, en [`seguridad/`](../back/arquitectura.md).

## Las rutas del front

El back también sirve el front compilado en el mismo puerto, sin CORS. Esas rutas **no cuelgan de
`/api`** y no exigen token (son `@Publico()`), pero sí `Host` y `Origin`:

- Un fichero del front que existe (`/main.js`, hojas de estilo, iconos…) se sirve tal cual.
- `/` y cualquier otra ruta que no sea un fichero (`/datos/entidades`: las del router de Angular)
  devuelven el `index.html` con el meta del token y `Cache-Control: no-store`. El `index.html` nunca
  sale sin token.
- `/api` y todo lo que cuelgue de `/api` sin endpoint es un 404 con `{ mensajes }`, no el
  `index.html`.
- Si el front no está compilado, 503 con una página que dice cómo compilarlo
  (`cd lib/front && pnpm exec ng build`).

Cómo se sirve, en [`front/`](../back/arquitectura.md).

## Errores

Todo error del back, sea cual sea el endpoint, responde con este cuerpo y el status HTTP que
corresponda:

```json
{ "mensajes": ["No se puede leer /ruta/spec.json y no hay una versión buena anterior: ..."] }
```

- `mensajes` es siempre una lista de textos para enseñar a la persona. Es lo que lee
  `mensajesError()` del front (`front/src/app/api/api.ts`); el formato por defecto de Nest
  (`{ statusCode, message, error }`) no lo entiende.
- Un error con status propio (404, 400, 401, 403, 503…) lo conserva. Una validación de cuerpo que falla es un
  400 con un mensaje por campo.
- Cualquier fallo inesperado es un 500 con `Error interno del servidor`: el detalle va al log del
  back, nunca al cliente.

El filtro que lo garantiza es `ErroresFilter` (ver [Errores y validación](../back/arquitectura.md)).
