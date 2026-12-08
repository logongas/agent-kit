import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { RevisionService } from '../../../../core/revision/revision.service';
import { Operacion } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { Artefactos } from '../../../../shared/common/artefacto/artefactos';
import { Operaciones } from './operaciones';

const revisionFalsa = {
  has: () => true,
  estado: () => 'no',
  que: (k: string) => `el artefacto ${k}`,
  fecha: () => '2026-12-01',
  progreso: () => ({ hechos: 0, total: 1 }),
  toggle: () => undefined,
};

/** Lo que usa cada operación del modelo: buscar sus actores. */
const specFalsa = { m: { actoresDe: () => [] } };

function operacion(nombre: string, parcial: Partial<Operacion> = {}): Operacion {
  return {
    key: `Cuenta.${nombre}`,
    entidad: 'Cuenta',
    nombre,
    actor: '',
    actores: [],
    requisitos: [],
    enviaCampos: [],
    enviaNota: '',
    tieneEnvia: false,
    alcance: '',
    implicita: false,
    valida: [],
    hace: [],
    raw: null,
    ...parcial,
  };
}

/** Anfitrión con una plantilla por elemento y con `sinId` y `conDonde` como atributos sin valor. */
@Component({
  imports: [Operaciones],
  template: `
    <mlt-operaciones [artefactos]="operaciones" [askElemento]="ask" sinId conDonde>
      <ng-template let-operacion><span class="cuando">al pulsar {{ operacion.nombre }}</span></ng-template>
    </mlt-operaciones>
  `,
})
class Anfitrion {
  readonly operaciones: readonly Operacion[] = [operacion('Crear'), operacion('Cerrar')];
  readonly ask = (o: Operacion) => `acción ${o.entidad}.${o.nombre} de P-01`;
}

describe('Operaciones', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Operaciones, Anfitrion],
      providers: [provideRouter([]), { provide: RevisionService, useValue: revisionFalsa }, { provide: SpecService, useValue: specFalsa }],
    }).compileComponents();
  });

  async function crear(operaciones: readonly Operacion[], entradas: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(Operaciones);
    fixture.componentRef.setInput('artefactos', operaciones);
    for (const [clave, valor] of Object.entries(entradas)) fixture.componentRef.setInput(clave, valor);
    await fixture.whenStable();
    return fixture;
  }

  async function crearAnfitrion() {
    const fixture = TestBed.createComponent(Anfitrion);
    await fixture.whenStable();
    return fixture;
  }

  type Raiz = { nativeElement: unknown };
  const raiz = (f: Raiz) => f.nativeElement as HTMLElement;
  const elementos = (f: Raiz) => Array.from(raiz(f).querySelectorAll<HTMLElement>('.c-operaciones__elemento'));
  const titulos = (f: Raiz) => Array.from(raiz(f).querySelectorAll('.c-operacion__titulo')).map((t) => t.textContent!.trim());
  const tarjetas = (f: Raiz) => Array.from(raiz(f).querySelectorAll('mlt-operacion mlt-tarjeta.c-operacion'));

  it('se crea y es un plural de artefactos', async () => {
    const fixture = await crear([operacion('Crear')]);
    expect(fixture.componentInstance).toBeInstanceOf(Artefactos);
  });

  it('pinta una mlt-operacion completa por operación, en orden y sin título', async () => {
    const fixture = await crear([operacion('Crear'), operacion('Cerrar'), operacion('Borrar', { implicita: true })]);
    expect(raiz(fixture).querySelectorAll('mlt-operacion').length).toBe(3);
    expect(tarjetas(fixture).length).toBe(3);
    expect(titulos(fixture)).toEqual(['Crear', 'Cerrar', 'Borrar']);
    expect(raiz(fixture).querySelector('mlt-etiqueta-seccion')).toBeNull();
  });

  it('con la lista vacía no pinta nada', async () => {
    const fixture = await crear([]);
    expect(raiz(fixture).querySelector('.c-operaciones')).toBeNull();
    expect(raiz(fixture).textContent!.trim()).toBe('');
  });

  it('por defecto cada operación pone su id y el elemento no lleva data-ask', async () => {
    const fixture = await crear([operacion('Crear'), operacion('Cerrar')]);
    expect(tarjetas(fixture).map((t) => t.getAttribute('id'))).toEqual(['Cuenta.Crear', 'Cuenta.Cerrar']);
    expect(elementos(fixture).map((e) => e.hasAttribute('data-ask'))).toEqual([false, false]);
  });

  it('con sinId ninguna operación pone su id', async () => {
    const fixture = await crear([operacion('Crear'), operacion('Cerrar')], { sinId: true });
    expect(tarjetas(fixture).map((t) => t.hasAttribute('id'))).toEqual([false, false]);
  });

  it('con askElemento cada elemento lleva su data-ask, y dentro va el de la operación', async () => {
    const fixture = await crear([operacion('Crear'), operacion('Cerrar')], { askElemento: (o: Operacion) => `acción ${o.key} de P-01` });
    expect(elementos(fixture).map((e) => e.getAttribute('data-ask'))).toEqual(['acción Cuenta.Crear de P-01', 'acción Cuenta.Cerrar de P-01']);
    expect(elementos(fixture)[0].querySelector('mlt-tarjeta')!.getAttribute('data-ask')).toBe('acción Crear de Cuenta');
  });

  it('un askElemento que no devuelve nada no pone data-ask', async () => {
    const fixture = await crear([operacion('Crear')], { askElemento: () => null });
    expect(elementos(fixture)[0].hasAttribute('data-ask')).toBe(false);
  });

  it('por defecto el título de cada operación no lleva la entidad, y con conDonde sí', async () => {
    expect(titulos(await crear([operacion('Crear')]))).toEqual(['Crear']);
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [Operaciones],
      providers: [provideRouter([]), { provide: RevisionService, useValue: revisionFalsa }, { provide: SpecService, useValue: specFalsa }],
    }).compileComponents();
    expect(titulos(await crear([operacion('Crear')], { conDonde: true }))).toEqual(['Cuenta › Crear']);
  });

  it('sin plantilla cada elemento solo tiene la operación', async () => {
    const fixture = await crear([operacion('Crear')]);
    expect(Array.from(elementos(fixture)[0].children).map((h) => h.tagName.toLowerCase())).toEqual(['mlt-operacion']);
  });

  it('con plantilla la pinta encima de cada operación, con la operación como $implicit', async () => {
    const fixture = await crearAnfitrion();
    expect(elementos(fixture).length).toBe(2);
    for (const elemento of elementos(fixture)) {
      expect(Array.from(elemento.children).map((h) => h.tagName.toLowerCase())).toEqual(['span', 'mlt-operacion']);
    }
    expect(Array.from(raiz(fixture).querySelectorAll('.cuando')).map((c) => c.textContent)).toEqual(['al pulsar Crear', 'al pulsar Cerrar']);
  });

  it('sinId y conDonde valen como atributos sin valor, junto con askElemento', async () => {
    const fixture = await crearAnfitrion();
    expect(tarjetas(fixture).map((t) => t.hasAttribute('id'))).toEqual([false, false]);
    expect(titulos(fixture)).toEqual(['Cuenta › Crear', 'Cuenta › Cerrar']);
    expect(elementos(fixture).map((e) => e.getAttribute('data-ask'))).toEqual(['acción Cuenta.Crear de P-01', 'acción Cuenta.Cerrar de P-01']);
  });

  it('al cambiar las operaciones cambia la lista', async () => {
    const fixture = await crear([operacion('Crear')]);
    fixture.componentRef.setInput('artefactos', [operacion('Ver'), operacion('Cerrar')]);
    await fixture.whenStable();
    expect(titulos(fixture)).toEqual(['Ver', 'Cerrar']);
  });
});
