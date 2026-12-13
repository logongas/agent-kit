import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { SpecJson } from '../../../../api/spec/spec.model';
import { PeticionService } from '../../../../core/peticion/peticion.service';
import { PendienteService } from '../../../../core/revision/pendiente.service';
import { RevisionService } from '../../../../core/revision/revision.service';
import { Especificacion } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
// `Ref` antes que `RefPopover`: los dos se importan entre sí y, si no, el orden de carga puede dar TDZ.
import { Ref } from '../ref/ref';
import { RefPopover } from './ref-popover';

const JSON_MINIMO: SpecJson = {
  formato: 'human-spec/spec@1',
  meta: { proyecto: 'Banco', modulo: 'Cuentas' },
  titulo: 'Cuentas',
  resumen: '',
  problema: '',
  actores: [{ nombre: 'Cliente', icono: 'persona' }],
  requisitos: [
    { id: 'R-01', texto: 'El cliente transfiere dinero respetando VAL-04.', prioridad: 'imprescindible' },
    { id: 'R-02', texto: 'El cliente ve su saldo.', prioridad: 'deseable' },
    { id: 'R-03', texto: 'Pagos con cripto.', prioridad: 'fuera de alcance' },
  ],
  datos: {
    entidades: [
      {
        nombre: 'Cuenta',
        campos: [{ nombre: 'saldo', tipo: 'decimal' }],
        restricciones: [
          { id: 'RES-01', texto: 'El saldo no baja de cero.', requisitos: ['R-02'] },
          { id: 'RES-02', texto: 'El saldo lleva dos decimales.', mensaje: 'Usa dos decimales', ejemplos: ['10,50 vale', '10,5 no vale'], campo: 'saldo' },
        ],
        calculados: [{ id: 'CC-01', texto: 'saldo', cuando: 'Cuando hay un movimiento', calculo: 'Suma de los movimientos' }],
        operaciones: [
          {
            nombre: 'Transferir',
            requisitos: ['R-01'],
            valida: [
              {
                id: 'VAL-04',
                texto: 'El importe es mayor que cero.',
                mensaje: 'El importe debe ser mayor que 0',
                ejemplos: ['5 vale', '0 no vale'],
                requisitos: ['R-01'],
              },
            ],
            hace: [{ id: 'RN-01', texto: 'Se descuenta del origen según RES-01.' }],
          },
        ],
      },
    ],
  },
  casosUso: [
    {
      id: 'CU-01',
      nombre: 'Transferir dinero',
      actor: 'Cliente',
      actores: ['Cliente'],
      requisitos: ['R-01'],
      pantallas: ['P-01'],
      pasos: [
        { n: '1', texto: 'El cliente abre P-01', pantalla: 'P-01' },
        { n: '2', texto: 'El cliente confirma' },
      ],
      escenarios: [
        {
          id: 'ESC-01',
          nombre: 'Importe cero',
          tipo: 'error',
          prueba: ['VAL-04'],
          partida: 'Una cuenta con saldo',
          pasos: [],
          espera: [{ texto: 'Se muestra el error de VAL-04' }, { texto: 'No cambia el saldo' }],
        },
      ],
    },
  ],
  pantallas: {
    lista: [
      {
        id: 'P-01',
        nombre: 'Transferencia',
        filas: [[[{ tipo: 'titulo', textos: ['Transferir'] }, { tipo: 'boton', textos: ['Enviar'] }]]],
        ui: [{ id: 'RUI-01', texto: 'El botón se activa con importe válido.' }],
      },
      { id: 'P-02', nombre: 'Sistema de colas', sistema: 'Cola' },
    ],
  },
  supuestos: [{ id: 'S-01', texto: 'Solo cuentas en euros.' }],
  preguntas: [{ id: 'Q-01', texto: '¿Hay límite diario?' }],
};

const revisionFalsa = {
  has: () => true,
  estado: () => 'no',
  que: (k: string) => k,
  fecha: () => '',
  progreso: () => ({ hechos: 0, total: 1 }),
  toggle: () => undefined,
};

const pendientesFalso = {
  enviado: () => false,
  decision: () => null,
  aviso: () => '',
  marcar: vi.fn(),
};

describe('RefPopover', () => {
  const m = new Especificacion(JSON_MINIMO);
  let navigateByUrl: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RefPopover, Ref],
      providers: [
        provideRouter([]),
        { provide: SpecService, useValue: { m, modelo: () => m } },
        { provide: RevisionService, useValue: revisionFalsa },
        { provide: PendienteService, useValue: pendientesFalso },
        { provide: PeticionService, useValue: { enviar: vi.fn() } },
      ],
    }).compileComponents();
    navigateByUrl = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  });

  async function crear(id: string) {
    const fixture = TestBed.createComponent(RefPopover);
    fixture.componentRef.setInput('id', id);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;
  const texto = (el: Element | null) => el!.textContent!.replace(/\s+/g, ' ').trim();
  const etiquetas = (el: HTMLElement) => Array.from(el.querySelectorAll('mlt-etiqueta-seccion')).map((e) => texto(e));
  /** Ids de las `mlt-ref` que cuelgan directamente de un bloque con la etiqueta dada. */
  const refsTras = (el: HTMLElement, etiqueta: string) => {
    const e = Array.from(el.querySelectorAll('mlt-etiqueta-seccion')).find((x) => texto(x) === etiqueta)!;
    return Array.from(e.parentElement!.querySelectorAll(':scope > mlt-ref [data-ref]')).map((r) => r.getAttribute('data-ref'));
  };
  const irA = (el: HTMLElement) => el.querySelector('.c-ref-popover__ir a.c-chip') as HTMLAnchorElement | null;

  it('se crea', async () => {
    const fixture = await crear('R-01');
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('la cabecera lleva la referencia como mlt-ref', async () => {
    const el = raiz(await crear('R-01'));
    expect(el.querySelector('.c-ref-popover__cabecera mlt-ref [data-ref="R-01"]')).not.toBeNull();
  });

  describe('requisito (R)', () => {
    it('enseña el requisito completo: check, texto con sus referencias y prioridad', async () => {
      const el = raiz(await crear('R-01'));
      expect(texto(el.querySelector('.c-ref-popover__tipo'))).toBe('Requisito');
      const requisito = el.querySelector('mlt-requisito')!;
      expect(requisito.querySelector('mlt-revision-check')).not.toBeNull();
      expect(texto(requisito.querySelector('.c-requisito__texto'))).toContain('El cliente transfiere dinero respetando');
      expect(requisito.querySelector('mlt-texto-enlazado mlt-ref [data-ref="VAL-04"]')).not.toBeNull();
      expect(texto(requisito.querySelector('.c-requisito__prioridad'))).toBe('imprescindible');
    });

    it('enseña lo que lo cubre: casos de uso, operaciones y reglas', async () => {
      const el = raiz(await crear('R-01'));
      const cobertura = el.querySelector('mlt-requisito mlt-requisito-cobertura')!;
      expect(Array.from(cobertura.querySelectorAll(':scope > mlt-ref [data-ref]')).map((r) => r.getAttribute('data-ref'))).toEqual(['CU-01', 'VAL-04']);
      expect(texto(cobertura.querySelector('mlt-operacion .c-chip-resumido__texto'))).toBe('Cuenta › Transferir');
    });

    it('uno fuera de alcance sin cobertura pone «—»', async () => {
      const el = raiz(await crear('R-03'));
      expect(texto(el.querySelector('mlt-requisito-cobertura'))).toBe('—');
    });

    it('el requisito no lleva id (la ficha puede estar abierta encima de su fila) pero sí su data-ask', async () => {
      const el = raiz(await crear('R-01'));
      expect(el.querySelector('[id="R-01"]')).toBeNull();
      expect(el.querySelector('.c-requisito')!.getAttribute('data-ask')).toBe('requisito R-01');
    });

    it('«Ir a» apunta a /requisitos/R-01', async () => {
      const a = irA(raiz(await crear('R-01')))!;
      expect(a.getAttribute('href')).toBe('/requisitos/R-01');
      expect(texto(a)).toContain('Ir a R-01');
    });
  });

  describe('reglas', () => {
    it('VAL: propietario en la cabecera, la validación completa (check, texto, mensaje y ejemplos) y escenarios', async () => {
      const el = raiz(await crear('VAL-04'));
      expect(texto(el.querySelector('.c-ref-popover__tipo'))).toBe('Validación · Cuenta › Transferir');
      const regla = el.querySelector('mlt-validacion')!;
      expect(regla.querySelector('.c-validacion--resumido')).toBeNull();
      expect(regla.querySelector('mlt-revision-check')).not.toBeNull();
      expect(texto(regla.querySelector('.c-validacion__texto'))).toBe('El importe es mayor que cero.');
      expect(texto(regla)).toContain('El importe debe ser mayor que 0');
      expect(texto(regla)).toContain('5 vale');
      expect(texto(regla)).toContain('0 no vale');
      expect(regla.querySelector('mlt-regla-donde')).toBeNull();
      expect(refsTras(el, 'Escenarios:')).toEqual(['ESC-01']);
      expect(irA(el)!.getAttribute('href')).toBe('/reglas/VAL-04');
    });

    it('RN: la regla de negocio completa, con las referencias de su texto, y sin escenarios', async () => {
      const el = raiz(await crear('RN-01'));
      expect(texto(el.querySelector('.c-ref-popover__tipo'))).toBe('Regla de negocio · Cuenta › Transferir');
      expect(el.querySelector('mlt-regla-negocio mlt-revision-check')).not.toBeNull();
      expect(etiquetas(el)).not.toContain('Escenarios:');
      expect(el.querySelector('mlt-regla-negocio mlt-ref [data-ref="RES-01"]')).not.toBeNull();
    });

    it('RES: propietario es la entidad y pinta la restricción completa', async () => {
      const el = raiz(await crear('RES-01'));
      expect(texto(el.querySelector('.c-ref-popover__tipo'))).toBe('Restricción · Cuenta');
      expect(texto(el.querySelector('mlt-restriccion'))).toContain('El saldo no baja de cero.');
      expect(el.querySelector('mlt-restriccion mlt-revision-check')).not.toBeNull();
    });

    it('«Ir a» de una RES de campo lleva a su entidad con el campo destacado; el de una RES de entidad, a /reglas', async () => {
      expect(irA(raiz(await crear('RES-02')))!.getAttribute('href')).toBe('/entidades/Cuenta?campo=saldo');
      expect(irA(raiz(await crear('RES-01')))!.getAttribute('href')).toBe('/reglas/RES-01');
    });

    it('RES de campo: pinta mensaje y ejemplos y no la casilla de revisado', async () => {
      const el = raiz(await crear('RES-02'));
      const regla = el.querySelector('mlt-restriccion')!;
      expect(texto(regla)).toContain('El saldo lleva dos decimales.');
      expect(texto(regla)).toContain('Usa dos decimales');
      expect(texto(regla)).toContain('10,50 vale');
      expect(texto(regla)).toContain('10,5 no vale');
      expect(regla.querySelector('mlt-revision-check')).toBeNull();
    });

    it('RUI: propietario es la pantalla y pinta la regla de pantalla completa', async () => {
      const el = raiz(await crear('RUI-01'));
      expect(texto(el.querySelector('.c-ref-popover__tipo'))).toBe('Regla de pantalla · P-01');
      expect(texto(el.querySelector('mlt-regla-pantalla'))).toContain('El botón se activa con importe válido.');
      expect(el.querySelector('mlt-regla-pantalla mlt-revision-check')).not.toBeNull();
      expect(irA(el)!.getAttribute('href')).toBe('/reglas/RUI-01');
    });

    it('CC: pinta el campo calculado completo, con el campo, el cuándo y el cálculo', async () => {
      const el = raiz(await crear('CC-01'));
      const regla = el.querySelector('mlt-campo-calculado')!;
      expect(regla.querySelector('mlt-revision-check')).not.toBeNull();
      expect(texto(regla.querySelector('.c-campo-calculado__campo'))).toBe('saldo');
      expect(etiquetas(el)).not.toContain('Escenarios:');
      expect(texto(regla)).toContain('Cuando hay un movimiento');
      expect(texto(regla)).toContain('Suma de los movimientos');
      expect(irA(el)!.getAttribute('href')).toBe('/reglas/CC-01');
    });

    it('pinta solo el componente del tipo de la regla', async () => {
      const el = raiz(await crear('VAL-04'));
      const reglas = 'mlt-validacion, mlt-regla-negocio, mlt-restriccion, mlt-campo-calculado, mlt-regla-pantalla';
      expect(Array.from(el.querySelectorAll(reglas)).map((r) => r.tagName.toLowerCase())).toEqual(['mlt-validacion']);
    });

    it('la regla no lleva id (la ficha puede estar abierta encima de la tabla que tiene su fila) pero sí su data-ask', async () => {
      const el = raiz(await crear('VAL-04'));
      expect(el.querySelector('[id="VAL-04"]')).toBeNull();
      expect(el.querySelector('.c-validacion')!.getAttribute('data-ask')).toBe('validación VAL-04 «El importe es mayor que cero.»');
    });

    it('un requisito no pinta ninguna regla', async () => {
      const el = raiz(await crear('R-01'));
      expect(el.querySelector('mlt-validacion, mlt-regla-negocio, mlt-restriccion, mlt-campo-calculado, mlt-regla-pantalla')).toBeNull();
    });
  });

  describe('caso de uso (CU)', () => {
    it('enseña el nombre, sus pasos numerados y sus escenarios', async () => {
      const el = raiz(await crear('CU-01'));
      expect(texto(el.querySelector('.c-ref-popover__cabecera p.c-texto--destacado'))).toBe('Transferir dinero');
      expect(texto(el.querySelector('.c-ref-popover__tipo'))).toBe('Caso de uso');
      const pasos = Array.from(el.querySelectorAll('ol.c-ref-popover__pasos li'));
      expect(pasos.length).toBe(2);
      expect(texto(pasos[1])).toBe('El cliente confirma');
      expect(pasos[0].querySelector('mlt-ref [data-ref="P-01"]')).not.toBeNull();
      expect(refsTras(el, 'Escenarios:')).toEqual(['ESC-01']);
      expect(irA(el)!.getAttribute('href')).toBe('/casos/CU-01');
    });
  });

  describe('escenario (ESC)', () => {
    it('enseña el escenario completo, con el check, el nombre, el tipo, la partida, lo que se espera y la prueba', async () => {
      const el = raiz(await crear('ESC-01'));
      expect(texto(el.querySelector('.c-ref-popover__tipo'))).toBe('Escenario');
      const escenario = el.querySelector('mlt-escenario')!;
      expect(escenario.querySelector('mlt-revision-check')).not.toBeNull();
      expect(texto(escenario.querySelector('.c-escenario__nombre'))).toBe('Importe cero');
      expect(texto(escenario.querySelector('.c-escenario__cabecera > mlt-chip'))).toBe('Error');
      expect(etiquetas(el)).toEqual(['Prueba', 'Partida', 'Pasos', 'Se espera']);
      expect(texto(escenario)).toContain('Una cuenta con saldo');
      expect(Array.from(el.querySelectorAll('.c-escenario__espera li')).map((l) => texto(l))).toEqual([
        'Se muestra el error de VAL-04',
        'No cambia el saldo',
      ]);
      expect(refsTras(el, 'Prueba')).toEqual(['VAL-04']);
      expect(irA(el)!.getAttribute('href')).toBe('/casos/ESC-01');
    });

    it('la cabecera lleva la referencia de su caso y no repite el nombre', async () => {
      const el = raiz(await crear('ESC-01'));
      expect(el.querySelector('.c-ref-popover__cabecera mlt-ref [data-ref="CU-01"]')).not.toBeNull();
      expect(el.querySelector('.c-ref-popover__titulo')).toBeNull();
    });

    it('el escenario no lleva id (la ficha puede estar abierta encima de su tarjeta) pero sí su data-ask', async () => {
      const el = raiz(await crear('ESC-01'));
      expect(el.querySelector('[id="ESC-01"]')).toBeNull();
      expect(el.querySelector('.c-escenario')!.getAttribute('data-ask')).toBe('escenario ESC-01 · Importe cero');
    });
  });

  describe('pantalla (P)', () => {
    it('con boceto enseña el nombre y un wireframe mini', async () => {
      const el = raiz(await crear('P-01'));
      expect(texto(el.querySelector('.c-ref-popover__cabecera p.c-texto--destacado'))).toBe('Transferencia');
      expect(texto(el.querySelector('.c-ref-popover__tipo'))).toBe('Pantalla');
      const wf = el.querySelector('mlt-wireframe')!;
      expect(wf).not.toBeNull();
      expect(wf.querySelector('.c-wireframe--mini')).not.toBeNull();
      expect(wf.querySelector('[data-wf="0.0.1"]')).not.toBeNull();
      expect(irA(el)!.getAttribute('href')).toBe('/pantallas/P-01');
    });

    it('sin filas no enseña wireframe', async () => {
      const el = raiz(await crear('P-02'));
      expect(el.querySelector('mlt-wireframe')).toBeNull();
      expect(irA(el)).not.toBeNull();
    });
  });

  describe('supuesto y pregunta (S, Q)', () => {
    it.each([
      ['S-01', 'Supuesto', 'Solo cuentas en euros.'],
      ['Q-01', 'Pregunta abierta', '¿Hay límite diario?'],
    ])('%s enseña su texto y va a /pendiente', async (id, tipo, contenido) => {
      const el = raiz(await crear(id));
      expect(texto(el.querySelector('.c-ref-popover__tipo'))).toBe(tipo);
      expect(texto(el)).toContain(contenido);
      expect(irA(el)!.getAttribute('href')).toBe(`/pendiente/${id}`);
    });

    it.each([
      ['S-01', 'supuesto S-01', ['Confirmar', 'Corregir']],
      ['Q-01', 'pregunta abierta Q-01', ['Enviar respuesta']],
    ])('%s sale completo, con el check automático y se puede contestar, sin id', async (id, ask, botones) => {
      const el = raiz(await crear(id));
      const pendiente = el.querySelector('mlt-pendiente')!;
      expect(pendiente.querySelector('mlt-check button')).not.toBeNull();
      expect(Array.from(pendiente.querySelectorAll('mlt-pendiente-respuesta button')).map((b) => texto(b))).toEqual(botones);
      expect(pendiente.querySelector('.c-pendiente')!.getAttribute('data-ask')).toBe(ask);
      expect(el.querySelector(`[id="${id}"]`)).toBeNull();
    });
  });

  describe('id inexistente', () => {
    it('avisa de que no existe y no enseña «Ir a»', async () => {
      const el = raiz(await crear('R-99'));
      expect(texto(el.querySelector('mlt-aviso'))).toContain('No existe en la spec');
      expect(el.querySelector('.c-ref-popover__tipo')).toBeNull();
      expect(irA(el)).toBeNull();
      expect(el.querySelector('mlt-chip a')).toBeNull();
      expect(etiquetas(el)).toEqual([]);
    });

    it('un tipo desconocido también avisa y no lleva «Ir a»', async () => {
      const el = raiz(await crear('X-01'));
      expect(el.querySelector('mlt-aviso')).not.toBeNull();
      expect(el.querySelector('mlt-chip a')).toBeNull();
    });

    it('un id que existe no enseña el aviso', async () => {
      expect(raiz(await crear('R-01')).querySelector('mlt-aviso')).toBeNull();
    });
  });

  describe('ir', () => {
    it('se emite al pulsar el chip «Ir a»', async () => {
      const fixture = await crear('VAL-04');
      const emitidas: void[] = [];
      fixture.componentInstance.ir.subscribe(() => emitidas.push(undefined));
      irA(raiz(fixture))!.click();
      expect(emitidas.length).toBe(1);
      expect(navigateByUrl).toHaveBeenCalledTimes(1);
    });

    it('no se emite sin pulsar', async () => {
      const fixture = await crear('VAL-04');
      const emitidas: void[] = [];
      fixture.componentInstance.ir.subscribe(() => emitidas.push(undefined));
      await fixture.whenStable();
      expect(emitidas.length).toBe(0);
    });
  });

  it('se actualiza al cambiar el id', async () => {
    const fixture = await crear('R-01');
    fixture.componentRef.setInput('id', 'CU-01');
    await fixture.whenStable();
    expect(texto(raiz(fixture).querySelector('.c-ref-popover__tipo'))).toBe('Caso de uso');
  });
});
