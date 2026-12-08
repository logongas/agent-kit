import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { SpecJson } from '../../../../api/spec/spec.model';
import { RevisionService } from '../../../../core/revision/revision.service';
import { Especificacion, Operacion, Regla } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { Artefacto } from '../../../../shared/common/artefacto/artefacto';
import { OperacionFicha } from './operacion';

const jsonVacio: SpecJson = {
  formato: 'human-spec/spec@1',
  meta: { proyecto: 'Banco', modulo: 'Cuentas' },
  titulo: 'Banco',
  resumen: '',
  problema: '',
  actores: [],
  requisitos: [],
  datos: { entidades: [] },
  casosUso: [],
  pantallas: { lista: [] },
};

const revisionFalsa = {
  has: () => true,
  estado: () => 'no',
  que: (k: string) => `el artefacto ${k}`,
  fecha: () => '2026-12-01',
  progreso: () => ({ hechos: 0, total: 1 }),
  toggle: () => undefined,
};

/** Lo que usa la operación del modelo: sus actores. */
const specFalsa = {
  m: new Especificacion({
    ...jsonVacio,
    actores: [
      { nombre: 'Cliente', icono: 'persona' },
      { nombre: 'Gestor', icono: 'persona' },
    ],
  }),
};

const regla = (id: string, tipo: Regla['tipo']): Regla => ({ id, tipo, texto: `Texto ${id}`, ejemplos: [], requisitos: [], raw: { id, texto: '' } });

function operacion(parcial: Partial<Operacion> = {}): Operacion {
  return {
    key: 'Cuenta.Crear',
    entidad: 'Cuenta',
    nombre: 'Crear',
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

describe('OperacionFicha', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [OperacionFicha],
      providers: [provideRouter([]), { provide: RevisionService, useValue: revisionFalsa }, { provide: SpecService, useValue: specFalsa }],
    }).compileComponents();
  });

  async function crear(o: Operacion, entradas: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(OperacionFicha);
    fixture.componentRef.setInput('artefacto', o);
    for (const [clave, valor] of Object.entries(entradas)) fixture.componentRef.setInput(clave, valor);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;
  const tarjeta = (f: { nativeElement: unknown }) => raiz(f).querySelector('mlt-tarjeta')!;
  /** La fila de la ficha que lleva esa etiqueta («Ve», «Antes comprueba»…). */
  const fila = (f: { nativeElement: unknown }, etiqueta: string) =>
    Array.from(raiz(f).querySelectorAll('.c-operacion__fila')).find((e) => e.querySelector('.c-operacion__rotulo')?.textContent === etiqueta)!;
  const contenido = (f: { nativeElement: unknown }, etiqueta: string) => fila(f, etiqueta).querySelector('.c-operacion__contenido')!;
  const titulo = (f: { nativeElement: unknown }) => raiz(f).querySelector('.c-operacion__titulo')!.textContent!.trim();

  it('se crea', async () => {
    const fixture = await crear(operacion());
    expect(fixture.componentInstance).toBeInstanceOf(Artefacto);
  });

  it('el estilo por defecto es completo: una tarjeta, no el chip suelto', async () => {
    const fixture = await crear(operacion());
    expect(fixture.componentInstance.estilo()).toBe('completo');
    expect(tarjeta(fixture)).not.toBeNull();
  });

  it('la clave del check es accion:<key>', async () => {
    const fixture = await crear(operacion());
    expect(fixture.componentInstance.claveRevision()).toBe('accion:Cuenta.Crear');
  });

  describe('operación permitida', () => {
    it('pinta la tarjeta con id, data-ask y sin la variante «no»', async () => {
      const t = tarjeta(await crear(operacion()));
      expect(t.classList.contains('c-operacion')).toBe(true);
      expect(t.classList.contains('c-operacion--no')).toBe(false);
      expect(t.getAttribute('id')).toBe('Cuenta.Crear');
      expect(t.getAttribute('data-ask')).toBe('acción Crear de Cuenta');
    });

    it('con sinId no pone el id', async () => {
      const t = tarjeta(await crear(operacion(), { sinId: true }));
      expect(t.hasAttribute('id')).toBe(false);
    });

    it('el título es el nombre y con conEntidad lleva delante la entidad', async () => {
      expect(titulo(await crear(operacion()))).toBe('Crear');
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [OperacionFicha],
        providers: [provideRouter([]), { provide: RevisionService, useValue: revisionFalsa }, { provide: SpecService, useValue: specFalsa }],
      }).compileComponents();
      expect(titulo(await crear(operacion(), { conEntidad: true }))).toBe('Cuenta › Crear');
    });

    it('pinta el check de revisión', async () => {
      const fixture = await crear(operacion());
      expect(raiz(fixture).querySelector('mlt-revision-check')).not.toBeNull();
    });

    it('pone el progreso detrás del nombre solo si tiene reglas que revisar dentro', async () => {
      expect(raiz(await crear(operacion())).querySelector('mlt-revision-progreso')).toBeNull();
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [OperacionFicha],
        providers: [
          provideRouter([]),
          { provide: RevisionService, useValue: { ...revisionFalsa, progreso: () => ({ hechos: 0, total: 5 }) } },
          { provide: SpecService, useValue: specFalsa },
        ],
      }).compileComponents();
      const fixture = await crear(operacion());
      expect(raiz(fixture).querySelector('.c-operacion__titulo + mlt-revision-progreso')!.textContent!.trim()).toBe('0/5');
    });

    it('sin actor no pinta el actor', async () => {
      expect(raiz(await crear(operacion())).querySelector('.c-operacion__actor')).toBeNull();
    });

    it('pinta un enlace por actor que lleva a él, sin iconos delante', async () => {
      const fixture = await crear(operacion({ actor: 'Cliente, Gestor', actores: ['Cliente', 'Gestor'] }));
      const actor = raiz(fixture).querySelector('.c-operacion__actor')!;
      expect(actor.textContent).not.toContain('👤');
      const chips = Array.from(actor.querySelectorAll('mlt-actor a'));
      expect(chips.map((c) => c.querySelector('.c-chip-resumido__texto')!.textContent)).toEqual(['Cliente', 'Gestor']);
      expect(chips.map((c) => c.getAttribute('href'))).toEqual(['/actores/Cliente', '/actores/Gestor']);
    });

    it('un nombre que no es ningún actor se salta', async () => {
      const fixture = await crear(operacion({ actor: 'Nadie, Gestor', actores: ['Nadie', 'Gestor'] }));
      const chips = Array.from(raiz(fixture).querySelectorAll('mlt-actor a'));
      expect(chips.map((c) => c.getAttribute('href'))).toEqual(['/actores/Gestor']);
    });

    it('pinta una referencia por requisito', async () => {
      const fixture = await crear(operacion({ requisitos: ['R-01', 'R-03'] }));
      const refs = raiz(fixture).querySelectorAll('.l-extremo__area-derecha mlt-ref');
      expect(Array.from(refs).map((r) => r.textContent!.trim())).toEqual(['R-01', 'R-03']);
    });

    it('con alcance pinta la fila «Ve»', async () => {
      const fixture = await crear(operacion({ alcance: 'sus cuentas' }));
      expect(contenido(fixture, 'Ve').textContent).toContain('sus cuentas');
    });

    it('pinta las validaciones y las reglas que hace en sus tablas, cada una en la fila de su título', async () => {
      const fixture = await crear(operacion({ valida: [regla('VAL-01', 'VAL')], hace: [regla('RN-01', 'RN'), regla('RN-02', 'RN')] }));
      const validaciones = raiz(fixture).querySelector('mlt-validaciones')!;
      const reglas = raiz(fixture).querySelector('mlt-reglas-negocio')!;
      expect(Array.from(validaciones.querySelectorAll('tr.c-tabla__fila')).map((f) => f.getAttribute('id'))).toEqual(['VAL-01']);
      expect(Array.from(reglas.querySelectorAll('tr.c-tabla__fila')).map((f) => f.getAttribute('id'))).toEqual(['RN-01', 'RN-02']);
      expect(fila(fixture, 'Antes comprueba').contains(validaciones)).toBe(true);
      expect(fila(fixture, 'Después hace').contains(reglas)).toBe(true);
    });

    it.each([
      ['valida', 'VAL', 'Antes comprueba', 'si algo falla, no cambia nada y se ve el mensaje', 'peligro'],
      ['hace', 'RN', 'Después hace', 'automáticamente, una vez aceptada', 'acento'],
    ] as const)('el título de «%s» es un h4 con su texto, su nota y su tono', async (campo, tipo, texto, nota, tono) => {
      const fixture = await crear(operacion({ [campo]: [regla('X-01', tipo)] }));
      const cabeceras = raiz(fixture).querySelectorAll('h4.c-operacion__rotulo');
      expect(cabeceras.length).toBe(1);
      expect(cabeceras[0].textContent).toBe(texto);
      expect(raiz(fixture).querySelector('.c-operacion__aclaracion')!.textContent).toBe(nota);
      expect(cabeceras[0].classList.contains(`c-operacion__rotulo--${tono}`)).toBe(true);
    });

    it('las tablas de reglas no llevan la columna «Dónde»', async () => {
      const fixture = await crear(operacion({ valida: [regla('VAL-01', 'VAL')], hace: [regla('RN-01', 'RN')] }));
      expect(raiz(fixture).querySelector('mlt-regla-donde')).toBeNull();
    });

    it('sin validaciones no pinta ni su título ni su tabla, y lo mismo sin reglas', async () => {
      const soloReglas = await crear(operacion({ hace: [regla('RN-01', 'RN')] }));
      expect(raiz(soloReglas).querySelector('mlt-validaciones')).toBeNull();
      expect(raiz(soloReglas).textContent).not.toContain('Antes comprueba');
      expect(raiz(soloReglas).textContent).toContain('Después hace');
    });

    it('sin reglas ni alcance pinta «Sin validaciones ni reglas.»', async () => {
      const fixture = await crear(operacion());
      expect(raiz(fixture).textContent).toContain('Sin validaciones ni reglas.');
      expect(raiz(fixture).querySelector('mlt-validaciones')).toBeNull();
      expect(raiz(fixture).querySelector('mlt-reglas-negocio')).toBeNull();
      expect(raiz(fixture).querySelector('.c-operacion__rotulo')).toBeNull();
    });

    it('con alcance no pinta «Sin validaciones ni reglas.»', async () => {
      const fixture = await crear(operacion({ alcance: 'sus cuentas' }));
      expect(raiz(fixture).textContent).not.toContain('Sin validaciones ni reglas.');
    });

    it('con alguna validación no pinta «Sin validaciones ni reglas.»', async () => {
      const fixture = await crear(operacion({ valida: [regla('VAL-01', 'VAL')] }));
      expect(raiz(fixture).textContent).not.toContain('Sin validaciones ni reglas.');
    });

    it('con alguna regla que hace no pinta «Sin validaciones ni reglas.»', async () => {
      const fixture = await crear(operacion({ hace: [regla('RN-01', 'RN')] }));
      expect(raiz(fixture).textContent).not.toContain('Sin validaciones ni reglas.');
    });
  });

  describe('operación no permitida', () => {
    it('con «no» pinta la tarjeta discontinua sin id y con su data-ask', async () => {
      const fixture = await crear(operacion({ no: 'las cuentas no se borran' }));
      const t = tarjeta(fixture);
      expect(t.classList.contains('c-operacion--no')).toBe(true);
      expect(t.hasAttribute('id')).toBe(false);
      expect(t.getAttribute('data-ask')).toBe('operación Crear de Cuenta');
      expect(raiz(fixture).querySelector('.c-tarjeta--discontinua')).not.toBeNull();
    });

    it('dice que no se permite y el motivo', async () => {
      const fixture = await crear(operacion({ no: 'las cuentas no se borran' }));
      expect(raiz(fixture).textContent).toContain('no se permite');
      expect(raiz(fixture).textContent).toContain('las cuentas no se borran');
    });

    it('una operación implícita no pone motivo', async () => {
      const fixture = await crear(operacion({ implicita: true }));
      expect(tarjeta(fixture).classList.contains('c-operacion--no')).toBe(true);
      expect(raiz(fixture).textContent).toContain('no se permite');
      expect(raiz(fixture).textContent).not.toContain('—');
    });

    it('lleva el check y el título, con la entidad si conEntidad', async () => {
      const fixture = await crear(operacion({ implicita: true }), { conEntidad: true });
      expect(raiz(fixture).querySelector('mlt-revision-check')).not.toBeNull();
      expect(titulo(fixture)).toBe('Cuenta › Crear');
    });

    it('no pinta actor, requisitos, reglas ni la nota de sin reglas', async () => {
      const fixture = await crear(operacion({ no: 'x', actor: 'Cliente', actores: ['Cliente'], requisitos: ['R-01'], valida: [regla('VAL-01', 'VAL')] }));
      expect(raiz(fixture).querySelector('.c-operacion__actor')).toBeNull();
      expect(raiz(fixture).querySelector('mlt-ref')).toBeNull();
      expect(raiz(fixture).querySelector('mlt-validaciones')).toBeNull();
      expect(raiz(fixture).querySelector('.c-operacion__rotulo')).toBeNull();
      expect(raiz(fixture).textContent).not.toContain('Sin validaciones ni reglas.');
    });
  });

  describe('estilo resumido', () => {
    const enlace = (f: { nativeElement: unknown }) => raiz(f).querySelector('a')!;
    const resumida = (o: Operacion, entradas: Record<string, unknown> = {}) => crear(o, { estilo: 'resumido', ...entradas });
    /** El texto del chip, sin el nombre del icono de la flecha, que `mat-icon` pone como texto. */
    const texto = (f: { nativeElement: unknown }) => enlace(f).querySelector('.c-chip-resumido__texto')!.textContent!.trim();

    it('pinta solo el chip «Entidad › Operación», sin tarjeta, check ni reglas', async () => {
      const fixture = await resumida(operacion({ actor: 'Cliente', actores: ['Cliente'], requisitos: ['R-01'], valida: [regla('VAL-01', 'VAL')] }));
      expect(raiz(fixture).querySelectorAll('mlt-chip-resumido').length).toBe(1);
      expect(texto(fixture)).toBe('Cuenta › Crear');
      expect(raiz(fixture).textContent!.replace('arrow_forward', '').trim()).toBe('Cuenta › Crear');
      expect(raiz(fixture).querySelector('mlt-tarjeta')).toBeNull();
      expect(raiz(fixture).querySelector('mlt-revision-check')).toBeNull();
      expect(raiz(fixture).querySelector('mlt-validaciones')).toBeNull();
    });

    it('lleva la flecha, el tono neutro y no recorta el texto', async () => {
      const fixture = await resumida(operacion());
      expect(enlace(fixture).querySelector('mat-icon')!.textContent).toContain('arrow_forward');
      expect(enlace(fixture).classList.contains('c-chip--neutro')).toBe(true);
      expect(raiz(fixture).querySelector('mlt-chip-resumido')!.classList.contains('c-chip-resumido--recortado')).toBe(false);
    });

    it('enlaza a la ficha de la entidad, con la operación en la consulta', async () => {
      expect(enlace(await resumida(operacion())).getAttribute('href')).toBe('/entidades/Cuenta?operacion=Crear');
    });

    it('el título dice la acción y la entidad', async () => {
      const fixture = await resumida(operacion({ key: 'Transferencia.Enviar', entidad: 'Transferencia', nombre: 'Enviar' }));
      expect(enlace(fixture).getAttribute('title')).toBe('Acción Enviar de Transferencia');
    });

    it('no pone id ni data-ask: es un enlace a la operación, no la operación', async () => {
      const fixture = await resumida(operacion());
      expect(fixture.componentInstance.idDom()).toBeNull();
      expect(raiz(fixture).querySelector('[id]')).toBeNull();
      expect(raiz(fixture).querySelector('[data-ask]')).toBeNull();
    });

    it('lleva siempre la entidad, sin conEntidad', async () => {
      expect(texto(await resumida(operacion(), { conEntidad: false }))).toBe('Cuenta › Crear');
    });

    it('una operación que no se permite también es el chip', async () => {
      const fixture = await resumida(operacion({ no: 'las cuentas no se borran' }));
      expect(texto(fixture)).toBe('Cuenta › Crear');
      expect(enlace(fixture).getAttribute('href')).toBe('/entidades/Cuenta?operacion=Crear');
      expect(enlace(fixture).querySelector('mat-icon')!.textContent).toContain('arrow_forward');
      expect(raiz(fixture).querySelector('[id]')).toBeNull();
      expect(raiz(fixture).querySelector('[data-ask]')).toBeNull();
      expect(raiz(fixture).textContent).not.toContain('no se permite');
    });

    it('se actualiza al cambiar la operación', async () => {
      const fixture = await resumida(operacion());
      fixture.componentRef.setInput('artefacto', operacion({ key: 'Movimiento.Ver', entidad: 'Movimiento', nombre: 'Ver' }));
      await fixture.whenStable();
      expect(texto(fixture)).toBe('Movimiento › Ver');
      expect(enlace(fixture).getAttribute('href')).toBe('/entidades/Movimiento?operacion=Ver');
    });
  });
});
