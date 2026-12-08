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
    alcance: '',
    implicita: false,
    valida: [],
    hace: [],
    raw: null,
    ...parcial,
  };
}

describe('Operaciones', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Operaciones],
      providers: [provideRouter([]), { provide: RevisionService, useValue: revisionFalsa }, { provide: SpecService, useValue: specFalsa }],
    }).compileComponents();
  });

  async function crear(operaciones: readonly Operacion[]) {
    const fixture = TestBed.createComponent(Operaciones);
    fixture.componentRef.setInput('artefactos', operaciones);
    await fixture.whenStable();
    return fixture;
  }

  type Raiz = { nativeElement: unknown };
  const raiz = (f: Raiz) => f.nativeElement as HTMLElement;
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

  it('cada operación pone su id y su título no lleva la entidad', async () => {
    const fixture = await crear([operacion('Crear'), operacion('Cerrar')]);
    expect(tarjetas(fixture).map((t) => t.getAttribute('id'))).toEqual(['Cuenta.Crear', 'Cuenta.Cerrar']);
    expect(titulos(fixture)).toEqual(['Crear', 'Cerrar']);
  });

  it('al cambiar las operaciones cambia la lista', async () => {
    const fixture = await crear([operacion('Crear')]);
    fixture.componentRef.setInput('artefactos', [operacion('Ver'), operacion('Cerrar')]);
    await fixture.whenStable();
    expect(titulos(fixture)).toEqual(['Ver', 'Cerrar']);
  });
});
