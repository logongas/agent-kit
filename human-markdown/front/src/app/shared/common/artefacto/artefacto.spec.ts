import { Component, computed } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Artefacto, EstiloArtefacto } from './artefacto';

interface DatosPrueba {
  id: string;
  texto: string;
}

/** Subclase mínima: pinta en el host lo que define cada tipo. */
@Component({
  selector: 'mlt-artefacto-prueba',
  template: `{{ estilo() }}|{{ claveRevision() }}|{{ artefacto().texto }}`,
  host: { '[attr.id]': 'idDom()', '[attr.data-ask]': 'ask()' },
})
class ArtefactoPrueba extends Artefacto<DatosPrueba> {
  readonly claveRevision = computed(() => `artefacto:${this.artefacto().id}`);
  readonly idDom = computed(() => (this.estilo() === 'completo' && !this.sinId() ? this.artefacto().id : null));
  readonly ask = computed(() => `artefacto ${this.artefacto().id} «${this.artefacto().texto}»`);
}

/** Subclase de un tipo con código: además admite `solo-codigo`. */
@Component({
  selector: 'mlt-artefacto-con-codigo-prueba',
  template: `{{ estilo() }}`,
})
class ArtefactoConCodigoPrueba extends Artefacto<DatosPrueba, EstiloArtefacto> {
  readonly claveRevision = computed(() => this.artefacto().id);
  readonly idDom = computed(() => (this.estilo() === 'completo' && !this.sinId() ? this.artefacto().id : null));
  readonly ask = computed(() => `artefacto ${this.artefacto().id}`);
}

/** Anfitrión que pone `sinId` como atributo sin valor y `solo-codigo` en la plantilla. */
@Component({
  imports: [ArtefactoPrueba, ArtefactoConCodigoPrueba],
  template: `
    <mlt-artefacto-prueba [artefacto]="datos" sinId />
    <mlt-artefacto-con-codigo-prueba [artefacto]="datos" estilo="solo-codigo" />
  `,
})
class Anfitrion {
  readonly datos: DatosPrueba = { id: 'P-01', texto: 'Hay saldo' };
}

describe('Artefacto', () => {
  const datos: DatosPrueba = { id: 'P-01', texto: 'Hay saldo' };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [ArtefactoPrueba, Anfitrion] }).compileComponents();
  });

  async function crear(entradas: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(ArtefactoPrueba);
    fixture.componentRef.setInput('artefacto', datos);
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
    expect(fixture.componentInstance.artefacto()).toBe(datos);
  });

  it('el estilo por defecto es completo', async () => {
    const fixture = await crear();
    expect(fixture.componentInstance.estilo()).toBe('completo');
  });

  it('el estilo se puede cambiar a resumido', async () => {
    const fixture = await crear({ estilo: 'resumido' });
    expect(fixture.componentInstance.estilo()).toBe('resumido');
    expect(raiz(fixture).textContent).toBe('resumido|artefacto:P-01|Hay saldo');
  });

  it('la subclase define la clave del check, el id del DOM y el ask a partir del artefacto', async () => {
    const fixture = await crear();
    expect(fixture.componentInstance.claveRevision()).toBe('artefacto:P-01');
    expect(raiz(fixture).id).toBe('P-01');
    expect(raiz(fixture).getAttribute('data-ask')).toBe('artefacto P-01 «Hay saldo»');
  });

  it('un idDom null no pone id', async () => {
    const fixture = await crear({ estilo: 'resumido' });
    expect(fixture.componentInstance.idDom()).toBeNull();
    expect(raiz(fixture).hasAttribute('id')).toBe(false);
  });

  it('sinId es false por defecto', async () => {
    const fixture = await crear();
    expect(fixture.componentInstance.sinId()).toBe(false);
  });

  it('con sinId la subclase no pone el id', async () => {
    const fixture = await crear({ sinId: true });
    expect(raiz(fixture).hasAttribute('id')).toBe(false);
    expect(raiz(fixture).getAttribute('data-ask')).toBe('artefacto P-01 «Hay saldo»');
  });

  it('sinId vale como atributo sin valor', async () => {
    const fixture = TestBed.createComponent(Anfitrion);
    await fixture.whenStable();
    const elemento = raiz(fixture).querySelector('mlt-artefacto-prueba')!;
    expect(elemento.hasAttribute('id')).toBe(false);
  });

  it('una subclase con EstiloArtefacto acepta solo-codigo', async () => {
    const fixture = TestBed.createComponent(Anfitrion);
    await fixture.whenStable();
    const elemento = raiz(fixture).querySelector('mlt-artefacto-con-codigo-prueba')!;
    expect(elemento.textContent).toBe('solo-codigo');
  });

  it('al cambiar el artefacto cambia lo que define la subclase', async () => {
    const fixture = await crear();
    fixture.componentRef.setInput('artefacto', { id: 'P-02', texto: 'Otra' });
    await fixture.whenStable();
    expect(fixture.componentInstance.claveRevision()).toBe('artefacto:P-02');
    expect(raiz(fixture).id).toBe('P-02');
    expect(raiz(fixture).getAttribute('data-ask')).toBe('artefacto P-02 «Otra»');
  });
});
