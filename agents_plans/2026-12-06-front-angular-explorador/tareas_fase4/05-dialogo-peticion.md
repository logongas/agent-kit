---
description: Tarea 05 de la Fase 4 - shared/common/dialogo-peticion con DialogoPeticion (agente, sobre qué, texto, vista previa, error y botones) y DialogoPeticionService.open(configuracion, contexto) que devuelve la respuesta del envío o undefined si se cancela.
---

# 05 · `dialogo-peticion` y su servicio

## Objetivo

Port del diálogo `.hs-ask-dlg` del prototipo (`hs-core.js` 1068-1106). La persona ve **sobre qué** va a pedir el cambio, elige el panel del agente, escribe y envía. **El diálogo envía él mismo**
(`PeticionService.enviar`, `POST /api/Peticion`) para poder enseñar el error y seguir abierto si falla.

## Ficheros a crear

- `front/src/app/shared/common/dialogo-peticion/dialogo-peticion.ts`, `dialogo-peticion.html`, `dialogo-peticion-service.ts` y los `.spec.ts` de los dos.

(Es `shared/common` y no `shared/ui/dialogos` porque usa `core/peticion`; la carpeta es `dialogo-peticion/` directamente bajo `shared/common/`, como `cabecera-panel`.)

## Contrato

```ts
// dialogo-peticion-service.ts
@Injectable({ providedIn: 'root' })
export class DialogoPeticionService {
  /** Abre el diálogo. Devuelve la respuesta del back si se envió y `undefined` si se canceló o cerró. */
  open(configuracion: ConfiguracionDialogo, contexto: string[]): Promise<PeticionEnviada | undefined>;
  // MatDialog.open(DialogoPeticion, { data: { contexto } satisfies DatosDialogoPeticion, width: configuracion.width ?? '560px', maxWidth: configuracion.maxWidth ?? '94vw',
  //   ariaLabel: configuracion.titulo, autoFocus: 'dialog' }) → firstValueFrom(ref.afterClosed()).
}

// dialogo-peticion.ts (sin selector; clase DialogoPeticion)
export interface DatosDialogoPeticion { contexto: string[]; }
//  inject(MAT_DIALOG_DATA), inject(MatDialogRef<DialogoPeticion, PeticionEnviada>), inject(PeticionService)
protected readonly panel = this.peticion.panel;                // el valor del campo «Agente»
protected readonly texto = signal('');
protected readonly enviando = signal(false);
protected readonly errores = signal<string[]>([]);
protected readonly mensaje = computed(() => this.peticion.mensaje(this.datos.contexto, this.texto() || '…'));   // vista previa
protected readonly puedeEnviar = computed(() => !!this.texto().trim() && !this.enviando());
protected enviar(): Promise<void>;
//  si !puedeEnviar() no hace nada. enviando=true, errores=[]; try { const r = await peticion.enviar(contexto, texto()); ref.close(r); }
//  catch (e) { errores.set(mensajesError(e)); } finally { enviando=false }.   (mensajesError es de api/api.ts)
```

Plantilla (esquema, el contrato es lo que vale), dentro de `<mlt-dialogo [titulo]="'Pedir un cambio a Claude'" data-sin-robot>`:

- `<mlt-campo-edicion etiqueta="Agente (panel de herdr)" marcador="w11:p2" [valor]="panel()" (valorChange)="peticion.recordarPanel($event)" />` (se recuerda al escribir, como el prototipo).
- `<mlt-etiqueta-seccion>Sobre qué</mlt-etiqueta-seccion>` y el contexto: un `mlt-chip` por elemento de `datos.contexto`, con un `›` entre ellos (`l-flex l-flex--wrap l-flex--gap-1`), cada uno con `ask` ausente.
- `<mlt-campo-edicion tipo="area" [filas]="4" etiqueta="¿Qué quieres cambiar?" marcador="Ej.: que el campo id se llame identificador" [(valor)]="texto" (enviar)="enviar()" />` (Ctrl+Enter envía).
- `<mlt-tarjeta [plegable]="true" [plegada]="true" titulo="Ver el texto que se enviará">` con `<pre class="c-dialogo-peticion__vista-previa">{{ mensaje() }}</pre>`.
- `<mlt-mensajes [mensajes]="errores()" />`.
- Pie con `l-extremo` o `l-flex`: `<button matButton type="button" mat-dialog-close>Cancelar</button>` y `<button matButton="filled" type="button" [disabled]="!puedeEnviar()" (click)="enviar()">Enviar</button>` (como `pendiente-item.html`; el botón propio es de la Fase 5).
- `data-sin-robot` en el elemento raíz del contenido para que el robot no salga sobre su propio diálogo (lo pone el `<mlt-dialogo>` host o un `div` envolvente; `data-sin-robot` en `mlt-dialogo` no vale si el overlay lo clona: ponerlo en un `div` dentro).
- `mat-dialog-close` solo en Cancelar; la × del marco ya cierra sin valor.

Cuidado: **un fallo no cierra el diálogo ni recuerda nada** (lo hace `PeticionService.enviar`, que no guarda si falla); `puedeEnviar` evita el doble envío.

## Referencia del prototipo

`hs-core.js` 1060-1106 (`installAsk`: el diálogo, `refresh`, `Ctrl+Enter`, `where` con los trozos del contexto) y `hs-core.css`/`A-explorador.html` 150-170 (`.hs-ask-*`, no se copian los estilos). Textos: «Pedir un cambio a Claude», «Agente (panel de herdr)», «Sobre qué», «¿Qué quieres cambiar?», «Ver el texto que se enviará», «Cancelar», «Enviar». Wiki: `agents_wiki/dominio/peticion-de-cambio.md`.

## Criterios de aceptación

- «Enviar» está desactivado con el texto vacío o espacios, y mientras envía.
- Con éxito cierra el diálogo con la `PeticionEnviada` de la respuesta; el servicio la devuelve. Al cancelar o cerrar con la ×, el servicio devuelve `undefined`.
- Con fallo (`HttpErrorResponse` 409 con `mensajes[]`) se enseñan los mensajes con `mlt-mensajes`, el diálogo sigue abierto y se puede volver a enviar.
- La vista previa cambia al escribir y muestra las cuatro líneas de `construirMensaje`; el campo «Agente» recuerda el panel.
- Ctrl+Enter en el área envía.

## Tests esperados

(Los escribe el paso de tests.) `dialogo-peticion.spec.ts`: dentro de un `MatDialog` real o con `MAT_DIALOG_DATA`/`MatDialogRef` falsos y un falso de `PeticionService`: se crea; `enviar` con éxito llama a `peticion.enviar(contexto, texto)` y cierra con la respuesta; con error muestra los
mensajes y no cierra; no envía con el texto vacío; escribir en «Agente» llama a `recordarPanel`. `dialogo-peticion-service.spec.ts`: `open` abre con los datos y el `ariaLabel`; la promesa se resuelve con la respuesta o `undefined`.

## Fuera de alcance de la tarea

El robot y el aviso del snackbar (tarea 10); el back; los estilos (Fase 5).
