---
description: Fase 8 - adaptar el front Angular al back - token, APIs nuevas, polling de versión sin tapar la pantalla, revisado/pendientes/posiciones por PATCH /api/vista, diálogo sin panel, sin mock y prueba en el navegador.
sources:
  - resource: fases.md
---

# Fase 8 · Adaptar el front

Que el front use el back: se entere solo de los cambios de Claude, guarde lo que hace la persona en `spec.json` y
mande las peticiones al agente fijado al arrancar.

Fase de [fases.md](fases.md) (sus reglas mandan). Se aplica con `/do-plan-aplicar` sobre este fichero; cada tarea se
programa con `/do-programar` sobre su fichero (salvo la 8.9, que no es de programar) y su check lo marca quien la lanza.
**Preguntas**: no se le pregunta al usuario; se toma la respuesta recomendada y se apunta en el resumen.

## Intención

El front (fases 0-5 del plan del front) carga el JSON una sola vez, guarda en `localStorage` y pide el panel a la
persona. Con el back hecho (fases 1-7), se adapta para cerrar el ciclo: Claude cambia la especificación y la persona lo
ve en ≤ 2 s sin perder dónde estaba.

## Contexto

Rutas relativas a `front/src/app/`:

- **API**: `api/api.ts` (`API_BASE_URL='/api'`, `apiUrl`, `mensajesError`); `api/spec/spec-api.ts`
  (`httpResource<SpecJson | null>(() => apiUrl('spec.json'))`); `api/peticion/peticion-api.ts` y `peticion.model.ts`
  (`PeticionNueva {panel?, mensaje}`, `PeticionEnviada {aviso?}`). `app.config.ts` tiene `provideHttpClient()` sin
  interceptores. Sin environments ni proxy.
- **Modelo**: `core/spec/spec.service.ts` (`recurso = inject(SpecApi).getSpec()`, `modelo` `computed` con
  `hasValue()`); `core/spec/modelo.ts:247` `vista = json.vista ?? {}`; tipos `SpecMarca {huella; fecha?}`,
  `SpecVista` en `api/spec/spec.model.ts:228-259`.
- **localStorage** (todos los servicios `providedIn: 'root'` con `linkedSignal` sobre `SpecService.modelo`, así que se
  recalculan al recargar):
  - `core/revision/revision.service.ts`: `hs-revisado:<proyecto>/<modulo>` (clave L39, lee L31, escribe L111 en
    `guardar()` desde `toggle()` L88-96; `marcasVigentes` L99);
  - `core/revision/pendiente.service.ts`: `hs-pendiente:…` (L163, lee L146, escribe L184 en `marcar()`);
  - `core/vista/posiciones.service.ts`: `hs-layout:…/<claveDiagrama>` (prefijo L127, escribe L98, `leerNavegador`
    L130-148; `{}` = automática; `vigentes` L115); claves en `core/vista/claves-posiciones.ts`;
  - `core/peticion/peticion.service.ts`: `hs-ask-pane` (L227, `recordarPanel` L244, `leerPanel` L263, `enviar` L256).
  - Specs que lo tocan: `revision.service.spec.ts`, `posiciones.service.spec.ts`, `peticion.service.spec.ts`.
- **Exportar**: `core/vista/exportar.service.ts`, `core/vista/exportar.ts` y el botón «Exportar spec.json» de
  `features/progreso/componentes/progreso-total`.
- **Diálogo**: `shared/common/dialogo-peticion/dialogo-peticion.html:3-9` (campo «Agente (panel de herdr)»),
  `dialogo-peticion.ts:75`, estilos `.c-dialogo-peticion__panel`; `shared/common/robot/robot.ts:71-72` (snackbar
  «Enviado a …»).
- **Carga**: `shared/ui/componentes/recurso/` (`mlt-recurso`) muestra `mlt-cargando` mientras `isLoading()`, que es
  `true` también al recargar: **hoy un reload destruye el menú y el `router-outlet`** (se usa dos veces en
  `shared/common/main-layout/main-layout.html:4` y `:12`).
- **Mock**: `front/public/api/spec.json` (72 KB), no lo usa ningún test; solo lo cita el comentario de `api/api.ts:3`.
- Tests del front: Vitest con `@angular/build:unit-test` y jsdom. No hay e2e.
- Wiki del front: `agents_wiki/front/arquitectura.md`, `front/ADR.md`, temas `dialogo/` y `sistema-diseno/`.

## Tareas

- [✅] [8.1 · Token e interceptor](fases-008-001.md)
- [✅] [8.2 · APIs de versión, vista y agente](fases-008-002.md)
- [✅] [8.3 · Polling de versión y recarga sin tapar la pantalla](fases-008-003.md)
- [✅] [8.4 · Revisado guardado por el back](fases-008-004.md)
- [✅] [8.5 · Pendientes guardados por el back](fases-008-005.md)
- [✅] [8.6 · Posiciones guardadas por el back y sin Exportar](fases-008-006.md)
- [✅] [8.7 · Diálogo de petición con el agente del back](fases-008-007.md)
- [✅] [8.8 · Quitar el mock](fases-008-008.md)
- [✅] [8.9 · Prueba en el navegador](fases-008-009.md) (no es de programar)

## Comprobación de la fase

`cd front && npx ng build --configuration development && npx ng test --watch=false` en verde, tests del back en verde,
`grep -r localStorage front/src` sin resultados, y la prueba 8.9 bien.

## Decisiones

Las de [fases.md](fases.md) (11, 15, 17, 18) y [back.md](back.md) (3, 5, 9).

## Documentación

- `front/arquitectura.md`: interceptor del token, APIs nuevas, polling en `SpecService`, sin `localStorage`, sin
  Exportar, build en `back/public` y desarrollo con `ng build --watch` + el back.
- `front/ADR.md`: lo que guarda la persona va a `spec.json` por el back (no `localStorage`); polling de versión.
- `front/glosario.md`: versión, token, si se usan.
- `dominio/peticion-de-cambio.md`: el agente destino lo fija el arranque; la persona lo ve, no lo escribe ni se
  recuerda.
- `dominio/revisado.md`: si cuenta algo de dónde se guarda o de la fecha, que coincida.
- `comun/api.md`: comprobar que el contrato coincide con lo que usa el front.

## Dudas pendientes

Ninguna.

## Descartado

`ng serve` con proxy; mantener el mock; migrar `localStorage` (decisiones 15 y 18 de [fases.md](fases.md)).

## Fuera de alcance

Cambios visuales del front que no pida la adaptación; la fase 6 del plan del front (cierre).
