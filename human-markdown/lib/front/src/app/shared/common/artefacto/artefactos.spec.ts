import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Artefactos } from './artefactos';

interface DatosPrueba {
  id: string;
}

/** Subclase mínima: una lista con los ids y, con `conDonde`, una marca por elemento. */
@Component({
  selector: 'mlt-artefactos-prueba',
  template: `
    @for (artefacto of artefactos(); track artefacto.id) {
      <span class="artefacto">{{ artefacto.id }}</span>
      @if (conDonde()) {
        <span class="donde"></span>
      }
    }
  `,
})
class ArtefactosPrueba extends Artefactos<DatosPrueba> {}

/** Anfitrión que pone `conDonde` como atributo sin valor. */
@Component({
  imports: [ArtefactosPrueba],
  template: `<mlt-artefactos-prueba [artefactos]="datos" conDonde />`,
})
class Anfitrion {
  readonly datos: readonly DatosPrueba[] = [{ id: 'P-01' }];
}

describe('Artefactos', () => {
  const datos: readonly DatosPrueba[] = [{ id: 'P-01' }, { id: 'P-02' }];

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [ArtefactosPrueba, Anfitrion] }).compileComponents();
  });

  async function crear(entradas: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(ArtefactosPrueba);
    fixture.componentRef.setInput('artefactos', datos);
    for (const [clave, valor] of Object.entries(entradas)) {
      fixture.componentRef.setInput(clave, valor);
    }
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;
  const textos = (f: { nativeElement: unknown }) =>
    Array.from(raiz(f).querySelectorAll('.artefacto')).map((el) => el.textContent);

  it('la subclase se crea y recibe los artefactos', async () => {
    const fixture = await crear();
    expect(fixture.componentInstance).toBeInstanceOf(Artefactos);
    expect(fixture.componentInstance.artefactos()).toBe(datos);
    expect(textos(fixture)).toEqual(['P-01', 'P-02']);
  });

  it('conDonde es false por defecto', async () => {
    const fixture = await crear();
    expect(fixture.componentInstance.conDonde()).toBe(false);
    expect(raiz(fixture).querySelector('.donde')).toBeNull();
  });

  it('con conDonde la subclase enseña dónde vive cada artefacto', async () => {
    const fixture = await crear({ conDonde: true });
    expect(raiz(fixture).querySelectorAll('.donde').length).toBe(2);
  });

  it('conDonde vale como atributo sin valor', async () => {
    const fixture = TestBed.createComponent(Anfitrion);
    await fixture.whenStable();
    expect(raiz(fixture).querySelectorAll('.donde').length).toBe(1);
  });

  it('al cambiar los artefactos cambia lo que se enseña', async () => {
    const fixture = await crear();
    fixture.componentRef.setInput('artefactos', [{ id: 'P-03' }]);
    await fixture.whenStable();
    expect(textos(fixture)).toEqual(['P-03']);
  });
});
