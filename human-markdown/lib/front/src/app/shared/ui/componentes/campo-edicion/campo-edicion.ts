import { booleanAttribute, Component, input, model, output } from '@angular/core';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';

/** Campo de texto o área con etiqueta; en el área, Ctrl+Enter (o Cmd+Enter) emite `enviar`. */
@Component({
  selector: 'mlt-campo-edicion',
  imports: [MatFormField, MatLabel, MatInput],
  templateUrl: './campo-edicion.html',
  styleUrl: './campo-edicion.scss',
})
export class CampoEdicion {
  readonly etiqueta = input.required<string>();
  readonly tipo = input<'texto' | 'area'>('texto');
  readonly filas = input(3);
  /** Texto de ayuda mientras está vacío (`placeholder`). */
  readonly marcador = input<string>();
  readonly deshabilitado = input(false, { transform: booleanAttribute });
  /** Se puede leer y seleccionar, pero no escribir (`readonly`). */
  readonly soloLectura = input(false, { transform: booleanAttribute });
  readonly ask = input<string>();
  readonly valor = model('');
  /** Se emite con Ctrl+Enter o Cmd+Enter (solo en el área). */
  readonly enviar = output<void>();

  protected alEscribir(evento: Event) {
    this.valor.set((evento.target as HTMLInputElement | HTMLTextAreaElement).value);
  }

  protected alPulsarTecla(evento: KeyboardEvent) {
    if (evento.key === 'Enter' && (evento.ctrlKey || evento.metaKey)) {
      evento.preventDefault();
      this.enviar.emit();
    }
  }
}
