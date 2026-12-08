import { Component, computed } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Artefacto } from './artefacto';

interface Pieza {
  id: string;
  texto: string;
}

/** Subclase mínima: pinta en el host lo que define cada tipo. */
@Component({
  selector: 'mlt-pieza-prueba',
  template: `{{ estilo() }}|{{ claveRevision() }}|{{ artefacto().texto }}`,
  host: { '[attr.id]': 'idDom()', '[attr.data-ask]': 'ask()' },
})
class PiezaPrueba extends Artefacto<Pieza> {
  readonly claveRevision = computed(() => `pieza:${this.artefacto().id}`);
  readonly idDom = computed(() => (this.estilo() === 'completo' ? this.artefacto().id : null));
  readonly ask = computed(() => `pieza ${this.artefacto().id} «${this.artefacto().texto}»`);
}

describe('Artefacto', () => {
  const pieza: Pieza = { id: 'P-01', texto: 'Hay saldo' };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [PiezaPrueba] }).compileComponents();
  });

  async function crear(entradas: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(PiezaPrueba);
    fixture.componentRef.setInput('artefacto', pieza);
    for (const [clave, valor] of Object.entries(entradas)) {
      fixture.componentRef.setInput(clave, valor);
    }
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;

  it('la subclase se crea y recibe el artefacto', async () => {
    const fixture = await crear();
    expect(fixture.componentInstance).toBeInstanceOf(Artefacto);
    expect(fixture.componentInstance.artefacto()).toBe(pieza);
  });

  it('el estilo por defecto es completo', async () => {
    const fixture = await crear();
    expect(fixture.componentInstance.estilo()).toBe('completo');
  });

  it('el estilo se puede cambiar a resumido', async () => {
    const fixture = await crear({ estilo: 'resumido' });
    expect(fixture.componentInstance.estilo()).toBe('resumido');
    expect(raiz(fixture).textContent).toBe('resumido|pieza:P-01|Hay saldo');
  });

  it('la subclase define la clave del check, el id del DOM y el ask a partir del artefacto', async () => {
    const fixture = await crear();
    expect(fixture.componentInstance.claveRevision()).toBe('pieza:P-01');
    expect(raiz(fixture).id).toBe('P-01');
    expect(raiz(fixture).getAttribute('data-ask')).toBe('pieza P-01 «Hay saldo»');
  });

  it('un idDom null no pone id', async () => {
    const fixture = await crear({ estilo: 'resumido' });
    expect(fixture.componentInstance.idDom()).toBeNull();
    expect(raiz(fixture).hasAttribute('id')).toBe(false);
  });

  it('al cambiar el artefacto cambia lo que define la subclase', async () => {
    const fixture = await crear();
    fixture.componentRef.setInput('artefacto', { id: 'P-02', texto: 'Otra' });
    await fixture.whenStable();
    expect(fixture.componentInstance.claveRevision()).toBe('pieza:P-02');
    expect(raiz(fixture).id).toBe('P-02');
    expect(raiz(fixture).getAttribute('data-ask')).toBe('pieza P-02 «Otra»');
  });
});
