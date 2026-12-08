import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { SpecJson } from '../../../../api/spec/spec.model';
import { PeticionService } from '../../../../core/peticion/peticion.service';
import { PendienteService } from '../../../../core/revision/pendiente.service';
import { RevisionService } from '../../../../core/revision/revision.service';
import { Especificacion } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { Artefacto } from '../../../../shared/common/artefacto/artefacto';
import { PantallaArtefacto } from './pantalla';

const json: SpecJson = {
  formato: 'human-spec/spec@1',
  meta: { proyecto: 'Banco', modulo: 'Cuentas' },
  titulo: 'Cuentas',
  resumen: '',
  problema: '',
  actores: [{ nombre: 'Cliente', icono: 'persona' }],
  requisitos: [],
  datos: {
    entidades: [
      {
        nombre: 'Cuenta',
        campos: [{ nombre: 'id', tipo: 'entero' }],
        operaciones: [{ nombre: 'Cerrar', actor: 'Cliente', actores: ['Cliente'], valida: [{ id: 'VAL-01', texto: 'El saldo es cero' }] }],
      },
      { nombre: 'Movimiento', campos: [{ nombre: 'id', tipo: 'entero' }] },
    ],
  },
  casosUso: [
    {
      id: 'CU-05',
      nombre: 'Cerrar cuenta',
      actor: 'Cliente',
      actores: ['Cliente'],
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
        { n: '3', texto: 'Ve la cuenta cerrada', reglas: ['VAL-01'] },
      ],
    },
  ],
  pantallas: {
    lista: [
      {
        id: 'P-01',
        nombre: 'Mis cuentas',
        datos: ['Cuenta', 'Movimiento'],
        filas: [[[{ tipo: 'titulo', textos: ['Mis cuentas'] }]]],
      },
      {
        id: 'P-02',
        nombre: 'Detalle',
        filas: [[[{ tipo: 'pestanas', textos: ['Movimientos', 'Retenciones'] }]]],
        pestanas: [
          { nombre: 'Movimientos', filas: [[[{ tipo: 'tabla', textos: ['Fecha'], alto: 3 }]]] },
          { nombre: 'Retenciones', filas: [[[{ tipo: 'tabla', textos: ['Importe'], alto: 3 }]]] },
        ],
        ui: [{ id: 'RUI-01', texto: 'Si no hay movimientos se avisa' }],
        acciones: [
          { entidad: 'Cuenta', nombre: 'Cerrar', cuando: 'al cargar' },
          { entidad: 'Cuenta', nombre: 'Cerrar', cuando: 'al pulsar un elemento' },
        ],
      },
      { id: 'P-03', nombre: 'Sin dibujar' },
    ],
  },
  supuestos: [{ id: 'S-01', texto: 'P-01 solo enseña las cuentas abiertas' }],
};

const pendientesFalso = {
  enviado: () => false,
  decision: () => null,
  aviso: () => '',
  marcar: vi.fn(),
};

describe('PantallaArtefacto', () => {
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
      imports: [PantallaArtefacto],
      providers: [
        provideRouter([]),
        { provide: SpecService, useValue: { m, modelo: signal(m) } },
        { provide: RevisionService, useValue: revisionFalsa },
        { provide: PendienteService, useValue: pendientesFalso },
        { provide: PeticionService, useValue: { enviar: vi.fn() } },
      ],
    }).compileComponents();
  });

  async function crear(id: string, inputs: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(PantallaArtefacto);
    fixture.componentRef.setInput('artefacto', m.pantalla(id));
    for (const [nombre, valor] of Object.entries(inputs)) fixture.componentRef.setInput(nombre, valor);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;
  const askDe = (f: { nativeElement: unknown }, selector: string) => [...raiz(f).querySelectorAll(selector)].map((e) => e.getAttribute('data-ask'));

  it('se crea y es un artefacto', async () => {
    const fixture = await crear('P-01');
    expect(fixture.componentInstance).toBeInstanceOf(Artefacto);
  });

  it('el completo no pone id', async () => {
    const fixture = await crear('P-01');
    expect(raiz(fixture).querySelector('[id="P-01"]')).toBeNull();
  });

  it('el host lleva data-ask con el id y el nombre de la pantalla', async () => {
    const fixture = await crear('P-01');
    expect(raiz(fixture).getAttribute('data-ask')).toBe('pantalla P-01 · Mis cuentas');
  });

  it('la cabecera tiene el check de revisado, la referencia y el nombre como título', async () => {
    const fixture = await crear('P-01');
    const cabecera = raiz(fixture).querySelector('.c-ficha-pantalla__cabecera')!;
    expect(cabecera.querySelector('mlt-revision-check')).not.toBeNull();
    expect(cabecera.querySelector('mlt-ref [data-ref]')!.getAttribute('data-ref')).toBe('P-01');
    expect(cabecera.querySelector('h2')!.textContent!.trim()).toBe('Mis cuentas');
  });

  describe('datos', () => {
    it('enseña el chip resumido de cada entidad, en neutro y con flecha', async () => {
      const fixture = await crear('P-01');
      const bloque = raiz(fixture).querySelector('.c-ficha-pantalla__entidades')!;
      const enlaces = [...bloque.querySelectorAll('mlt-entidad a')];
      expect(bloque.querySelectorAll('mlt-entidad mlt-chip-resumido')).toHaveLength(2);
      expect(enlaces.every((a) => a.classList.contains('c-chip--neutro'))).toBe(true);
      expect(enlaces.map((a) => a.textContent!.replace('arrow_forward', '').trim())).toEqual(['Cuenta', 'Movimiento']);
      expect(enlaces[0].querySelector('mat-icon')!.textContent).toBe('arrow_forward');
      expect(enlaces[0].getAttribute('href')).toBe('/entidades/Cuenta');
      expect(enlaces[0].getAttribute('title')).toBe('Ver la entidad Cuenta');
      // Aquí solo son enlaces: sin robot
      expect(bloque.querySelector('[data-ask]')).toBeNull();
    });

    it('sin datos no pinta el bloque', async () => {
      const fixture = await crear('P-03');
      expect(raiz(fixture).querySelector('.c-ficha-pantalla__entidades')).toBeNull();
    });

    it('sin la línea de datos usa las entidades de las operaciones que declara la pantalla', async () => {
      const fixture = await crear('P-02');
      const enlaces = [...raiz(fixture).querySelectorAll('.c-ficha-pantalla__entidades a')];
      expect(enlaces.map((a) => a.textContent!.replace('arrow_forward', '').trim())).toEqual(['Cuenta']);
    });
  });

  describe('boceto', () => {
    it('una pantalla sin pestañas tiene un solo boceto, sin data-ask', async () => {
      const fixture = await crear('P-01');
      const bocetos = [...raiz(fixture).querySelectorAll('.c-ficha-pantalla__boceto')];
      expect(bocetos.length).toBe(1);
      expect(bocetos[0].hasAttribute('data-ask')).toBe(false);
      expect(bocetos[0].querySelector('mlt-wireframe')).not.toBeNull();
    });

    it('una pantalla con pestañas tiene un boceto por pestaña, con su data-ask', async () => {
      const fixture = await crear('P-02');
      const bocetos = [...raiz(fixture).querySelectorAll('.c-ficha-pantalla__boceto')];
      expect(bocetos.length).toBe(2);
      expect(bocetos.map((b) => b.getAttribute('data-ask'))).toEqual(['pestaña Movimientos', 'pestaña Retenciones']);
      expect(bocetos.every((b) => b.querySelector('mlt-wireframe') !== null)).toBe(true);
      expect(bocetos[1].textContent).toContain('Retenciones');
    });

    it('una pantalla sin filas enseña «Sin boceto» y no el boceto', async () => {
      const fixture = await crear('P-03');
      const boceto = raiz(fixture).querySelector('.c-ficha-pantalla__boceto')!;
      expect(boceto.querySelector('mlt-nota')!.textContent!.trim()).toBe('Sin boceto');
      expect(boceto.querySelector('mlt-wireframe')).toBeNull();
    });
  });

  describe('pendiente', () => {
    it('enseña lo pendiente que nombra la pantalla en una tabla sin tarjeta, con su data-ask', async () => {
      const fixture = await crear('P-01');
      const bloque = raiz(fixture).querySelector('[data-ask="pendiente de P-01"]')!;
      expect(bloque.querySelector('mlt-etiqueta-seccion + mlt-pendientes')).not.toBeNull();
      expect(bloque.querySelector('mat-card')).toBeNull();
      const filas = bloque.querySelectorAll('mlt-pendientes tr.c-tabla__fila');
      expect(filas).toHaveLength(1);
      expect(filas[0].getAttribute('data-ask')).toBe('supuesto S-01');
      expect(filas[0].textContent).toContain('solo enseña las cuentas abiertas');
    });

    it('las filas no ponen id y se puede contestar ahí', async () => {
      const fixture = await crear('P-01');
      const fila = raiz(fixture).querySelector('mlt-pendientes tr.c-tabla__fila')!;
      expect(fila.hasAttribute('id')).toBe(false);
      const botones = [...fila.querySelectorAll('mlt-pendiente-respuesta button')].map((b) => b.textContent!.trim());
      expect(botones).toEqual(['Confirmar', 'Corregir']);
    });

    it('sin pendientes no pinta el bloque', async () => {
      const fixture = await crear('P-02');
      expect(raiz(fixture).querySelector('[data-ask="pendiente de P-02"]')).toBeNull();
      expect(raiz(fixture).querySelector('mlt-pendientes')).toBeNull();
    });
  });

  describe('resumido', () => {
    it('es el chip «P-nn · nombre», sin recortar, que lleva a la pantalla', async () => {
      const fixture = await crear('P-01', { estilo: 'resumido' });
      const enlace = raiz(fixture).querySelector('mlt-chip-resumido a')!;
      expect(enlace.getAttribute('href')).toBe('/pantallas/P-01');
      expect(enlace.getAttribute('data-ask')).toBeNull();
      expect(enlace.querySelector('.c-chip-resumido__codigo')!.textContent).toBe('P-01');
      expect(enlace.querySelector('.c-chip-resumido__texto')!.textContent).toBe('Mis cuentas');
      expect(raiz(fixture).querySelector('.c-chip-resumido--recortado')).toBeNull();
    });

    it('no pinta la ficha ni el check, y el host no lleva data-ask', async () => {
      const fixture = await crear('P-01', { estilo: 'resumido' });
      expect(raiz(fixture).querySelector('.c-ficha-pantalla__cabecera')).toBeNull();
      expect(raiz(fixture).querySelector('mlt-revision-check')).toBeNull();
      expect(raiz(fixture).hasAttribute('data-ask')).toBe(false);
      expect(raiz(fixture).classList).toContain('c-ficha-pantalla--resumido');
    });
  });

  describe('solo-codigo', () => {
    it('es solo la referencia', async () => {
      const fixture = await crear('P-01', { estilo: 'solo-codigo' });
      expect(raiz(fixture).querySelector('mlt-ref [data-ref]')!.getAttribute('data-ref')).toBe('P-01');
      expect(raiz(fixture).querySelector('.c-ficha-pantalla__cabecera')).toBeNull();
      expect(raiz(fixture).querySelector('mlt-chip-resumido')).toBeNull();
      expect(raiz(fixture).hasAttribute('data-ask')).toBe(false);
      expect(raiz(fixture).classList).toContain('c-ficha-pantalla--solo-codigo');
    });
  });

  describe('qué puedes hacer aquí', () => {
    it('el bloque de acciones lleva su data-ask', async () => {
      const fixture = await crear('P-01');
      expect(raiz(fixture).querySelector('.c-ficha-pantalla__acciones')!.getAttribute('data-ask')).toBe('acciones en P-01');
    });

    it('cada acción lleva su data-ask con la operación, la pantalla y cuándo', async () => {
      const fixture = await crear('P-02');
      expect(raiz(fixture).querySelector('mlt-operaciones .c-operaciones__elemento')!.getAttribute('data-ask')).toBe(
        'acción Cuenta.Cerrar de P-02 (al cargar · al pulsar un elemento)',
      );
    });

    it('pinta una caja por operación declarada, con sus «cuándo» encima', async () => {
      const fixture = await crear('P-02');
      const acciones = [...raiz(fixture).querySelectorAll('.c-ficha-pantalla__acciones mlt-operaciones .c-operaciones__elemento')];
      expect(acciones).toHaveLength(1);
      expect(acciones[0].querySelector('.c-ficha-pantalla__cuando')!.textContent!.trim()).toBe('al cargar · al pulsar un elemento');
      expect(acciones[0].querySelectorAll('mlt-operacion')).toHaveLength(1);
      expect(acciones[0].querySelector('mlt-operacion .c-operacion__titulo')!.textContent!.trim()).toBe('Cuenta › Cerrar');
      expect(raiz(fixture).querySelector('.c-ficha-pantalla__acciones mlt-tarjeta[id]')).toBeNull();
      expect(raiz(fixture).querySelector('.c-ficha-pantalla__acciones mlt-nota')).toBeNull();
    });

    it('sin acciones declaradas enseña la nota', async () => {
      const fixture = await crear('P-01');
      expect(raiz(fixture).querySelector('mlt-operacion')).toBeNull();
      expect(raiz(fixture).querySelector('.c-ficha-pantalla__acciones mlt-nota')!.textContent!.trim()).toBe(
        'Esta pantalla no declara ninguna acción.',
      );
    });
  });

  describe('cómo se comporta (reglas RUI)', () => {
    it('con reglas de pantalla pinta el bloque con una fila por regla', async () => {
      const fixture = await crear('P-02');
      const bloque = raiz(fixture).querySelector('[data-ask="reglas de la pantalla P-02"]')!;
      expect(bloque.textContent).toContain('Cómo se comporta esta pantalla');
      expect(bloque.querySelector('mlt-etiqueta-seccion + mlt-reglas-pantalla')).not.toBeNull();
      expect([...bloque.querySelectorAll('mlt-reglas-pantalla tr[id]')].map((f) => f.getAttribute('id'))).toEqual(['RUI-01']);
      expect(bloque.querySelector('mlt-reglas-pantalla mlt-revision-check')).not.toBeNull();
      expect(bloque.querySelector('mlt-regla-donde')).toBeNull();
    });

    it('sin reglas de pantalla no pinta el bloque', async () => {
      const fixture = await crear('P-01');
      expect(raiz(fixture).textContent).not.toContain('Cómo se comporta esta pantalla');
      expect(askDe(fixture, '[data-ask^="reglas de la pantalla"]')).toEqual([]);
      expect(raiz(fixture).querySelector('mlt-reglas-pantalla')).toBeNull();
    });
  });
});
