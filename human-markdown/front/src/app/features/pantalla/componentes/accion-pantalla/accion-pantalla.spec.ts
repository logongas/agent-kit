import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { SpecJson } from '../../../../api/spec/spec.model';
import { RevisionService } from '../../../../core/revision/revision.service';
import { Especificacion } from '../../../../core/spec/modelo';
import { AccionEnPantalla, AccionPantalla } from './accion-pantalla';

const json: SpecJson = {
  formato: 'human-spec/spec@1',
  meta: { proyecto: 'Banco', modulo: 'Cuentas' },
  titulo: 'Cuentas',
  resumen: '',
  problema: '',
  actores: [],
  requisitos: [],
  datos: {
    entidades: [
      {
        nombre: 'Cuenta',
        campos: [{ nombre: 'id', tipo: 'entero' }],
        operaciones: [
          {
            nombre: 'Cerrar',
            actor: 'Cliente',
            valida: [{ id: 'VAL-01', texto: 'El saldo es cero', mensaje: 'Salda la cuenta antes' }],
            hace: [{ id: 'RN-01', texto: 'La cuenta pasa a CERRADA' }],
          },
        ],
      },
    ],
  },
  casosUso: [
    {
      id: 'CU-05',
      nombre: 'Cerrar cuenta',
      actor: 'Cliente',
      pantallas: ['P-01', 'P-02'],
      pasos: [
        { n: '1', texto: 'El cliente entra en Cuentas', pantalla: 'P-01' },
        {
          n: '2',
          texto: 'Pulsa Cerrar cuenta -> P-02',
          pantalla: 'P-02',
          operacion: { entidad: 'Cuenta', operacion: 'Cerrar' },
          reglas: ['VAL-01'],
        },
        { n: '3', texto: 'Ve la cuenta cerrada' },
      ],
      alternativas: [
        { n: '2', texto: 'El saldo no es cero -> P-02 avisa: "Salda la cuenta antes"', reglas: ['RN-01'] },
        { n: '2b', texto: 'Cancela -> P-01' },
      ],
    },
  ],
  pantallas: {
    lista: [
      { id: 'P-01', nombre: 'Mis cuentas' },
      { id: 'P-02', nombre: 'Detalle' },
    ],
  },
};

describe('AccionPantalla', () => {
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
      imports: [AccionPantalla],
      providers: [provideRouter([]), { provide: RevisionService, useValue: revisionFalsa }],
    }).compileComponents();
  });

  async function crear(accion: AccionEnPantalla, pantalla = 'P-01') {
    const fixture = TestBed.createComponent(AccionPantalla);
    fixture.componentRef.setInput('accion', accion);
    fixture.componentRef.setInput('pantalla', pantalla);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;
  // El paso 2 ocurre en P-01 (lo pulsa ahí); el 1 y el 3 no tienen operación ni alternativas.
  const conOperacion = m.accionesEnPantalla('P-01').find((a) => a.paso.n === '2a')!;
  const sinOperacion = m.accionesEnPantalla('P-01').find((a) => a.paso.n === '1')!;

  it('el modelo de prueba tiene un paso con operación, reglas y dos alternativas', () => {
    expect(conOperacion.accion?.key).toBe('Cuenta.Cerrar');
    expect(conOperacion.alts.map((a) => a.n)).toEqual(['2', '2b']);
    expect(conOperacion.reglas.map((r) => r.id)).toEqual(['VAL-01', 'RN-01']);
    expect(sinOperacion.accion).toBeNull();
  });

  it('se crea', async () => {
    const fixture = await crear(conOperacion);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('pone data-ask con el paso, su texto sin el destino y el caso de uso', async () => {
    const fixture = await crear(conOperacion);
    expect(raiz(fixture).querySelector('.c-accion-pantalla')!.getAttribute('data-ask')).toBe(
      'acción «Pulsa Cerrar cuenta» (paso 2a de CU-05)',
    );
  });

  it('el texto del paso no lleva el -> P-nn y la cabecera enseña el caso de uso', async () => {
    const fixture = await crear(conOperacion);
    const cabecera = raiz(fixture).querySelector('.c-accion-pantalla__cabecera')!;
    expect(cabecera.textContent).toContain('Pulsa Cerrar cuenta');
    expect(cabecera.textContent).not.toContain('->');
    expect(cabecera.textContent).not.toContain('P-02');
    expect(cabecera.querySelector('mlt-ref [data-ref]')!.getAttribute('data-ref')).toBe('CU-05');
  });

  it('con operación la enseña con la entidad delante y sin id', async () => {
    const fixture = await crear(conOperacion);
    const operacion = raiz(fixture).querySelector('mlt-operacion')!;
    expect(operacion.textContent).toContain('Cuenta › Cerrar');
    expect(operacion.querySelector('.c-operacion')!.hasAttribute('id')).toBe(false);
  });

  it('sin operación no pinta mlt-operacion', async () => {
    const fixture = await crear(sinOperacion);
    expect(raiz(fixture).querySelector('mlt-operacion')).toBeNull();
  });

  it('pinta una fila por regla del paso y de sus alternativas', async () => {
    const fixture = await crear(conOperacion);
    const reglas = [...raiz(fixture).querySelectorAll('.c-accion-pantalla__reglas mlt-regla-fila')];
    expect(reglas.map((r) => r.querySelector('.c-regla-fila')!.getAttribute('id'))).toEqual(['VAL-01', 'RN-01']);
  });

  it('sin reglas no pinta el bloque de reglas', async () => {
    const fixture = await crear(sinOperacion);
    expect(raiz(fixture).querySelector('.c-accion-pantalla__reglas')).toBeNull();
  });

  it('pinta una alternativa por cada una del paso, con su pantalla y su caso', async () => {
    const fixture = await crear(conOperacion, 'P-01');
    const alternativas = [...raiz(fixture).querySelectorAll('mlt-alternativa')];
    expect(alternativas.map((a) => a.querySelector('.c-alternativa')!.getAttribute('data-ask'))).toEqual([
      'alternativa 2 de CU-05',
      'alternativa 2b de CU-05',
    ]);
    // La pantalla que se pasa es la desde la que se ve: «-> P-01» desde P-01 no enseña destino.
    expect(alternativas[0].querySelector('mlt-ref')!.textContent!.trim()).toBe('P-02');
    expect(alternativas[1].querySelector('mlt-ref')).toBeNull();
  });

  it('sin alternativas no pinta ninguna', async () => {
    const fixture = await crear(sinOperacion);
    expect(raiz(fixture).querySelector('mlt-alternativa')).toBeNull();
  });
});
