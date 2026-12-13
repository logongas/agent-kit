import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { SpecJson } from '../../../../api/spec/spec.model';
import { RevisionService } from '../../../../core/revision/revision.service';
import { Escenario, Especificacion } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { Artefactos } from '../../../../shared/common/artefacto/artefactos';
import { Escenarios } from './escenarios';

const json: SpecJson = {
  formato: 'human-spec/spec@1',
  meta: { proyecto: 'Banco', modulo: 'Cuentas' },
  titulo: 'Cuentas',
  resumen: '',
  problema: '',
  actores: [],
  requisitos: [],
  datos: { entidades: [] },
  casosUso: [
    {
      id: 'CU-01',
      nombre: 'Consultar mis cuentas',
      actor: 'Cliente',
      actores: ['Cliente'],
      pantallas: [],
      pasos: [],
      escenarios: [
        { id: 'ESC-01', nombre: 'Ve sus cuentas', tipo: 'feliz', pasos: [], espera: [{ texto: 'Ve dos cuentas' }] },
        { id: 'ESC-02', nombre: 'No tiene cuentas', tipo: 'pantalla', pasos: [], espera: [{ texto: 'Ve un aviso' }] },
      ],
    },
  ],
  pantallas: { lista: [] },
};

describe('Escenarios', () => {
  const m = new Especificacion(json);
  const revisionFalsa = {
    has: () => true,
    estado: () => 'no',
    que: (k: string) => k,
    fecha: () => '',
    progreso: () => ({ hechos: 0, total: 1 }),
    toggle: () => undefined,
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Escenarios],
      providers: [provideRouter([]), { provide: SpecService, useValue: { m } }, { provide: RevisionService, useValue: revisionFalsa }],
    }).compileComponents();
  });

  async function crear(escenarios: readonly Escenario[]) {
    const fixture = TestBed.createComponent(Escenarios);
    fixture.componentRef.setInput('artefactos', escenarios);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;

  it('es el plural de los escenarios', async () => {
    const fixture = await crear(m.escenariosDe('CU-01'));
    expect(fixture.componentInstance).toBeInstanceOf(Artefactos);
  });

  it('pinta la tarjeta completa de cada uno, en orden, con su id y su check', async () => {
    const fixture = await crear(m.escenariosDe('CU-01'));
    const tarjetas = [...raiz(fixture).querySelectorAll('mlt-escenario .c-escenario')];
    expect(tarjetas.map((t) => t.getAttribute('id'))).toEqual(['ESC-01', 'ESC-02']);
    expect(tarjetas.every((t) => t.querySelector('mlt-revision-check'))).toBe(true);
  });

  it('con la lista vacía no pinta nada', async () => {
    const fixture = await crear([]);
    expect(raiz(fixture).children.length).toBe(0);
  });
});
