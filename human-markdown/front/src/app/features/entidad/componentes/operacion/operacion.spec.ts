import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { RevisionService } from '../../../../core/revision/revision.service';
import { Operacion, Regla } from '../../../../core/spec/modelo';
import { Artefacto } from '../../../../shared/common/artefacto/artefacto';
import { OperacionFicha } from './operacion';

const revisionFalsa = {
  has: () => true,
  estado: () => 'no',
  que: (k: string) => `la pieza ${k}`,
  fecha: () => '2026-12-01',
  progreso: () => ({ hechos: 0, total: 1 }),
  toggle: () => undefined,
};

const regla = (id: string, tipo: Regla['tipo']): Regla => ({ id, tipo, texto: `Texto ${id}`, ejemplos: [], requisitos: [], raw: { id, texto: '' } });

function operacion(parcial: Partial<Operacion> = {}): Operacion {
  return {
    key: 'Cuenta.Crear',
    entidad: 'Cuenta',
    nombre: 'Crear',
    actor: '',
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

describe('OperacionFicha', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [OperacionFicha],
      providers: [provideRouter([]), { provide: RevisionService, useValue: revisionFalsa }],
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
        providers: [provideRouter([]), { provide: RevisionService, useValue: revisionFalsa }],
      }).compileComponents();
      expect(titulo(await crear(operacion(), { conEntidad: true }))).toBe('Cuenta › Crear');
    });

    it('pinta el check de revisión', async () => {
      const fixture = await crear(operacion());
      expect(raiz(fixture).querySelector('mlt-revision-check')).not.toBeNull();
    });

    it('sin actor no pinta el actor', async () => {
      expect(raiz(await crear(operacion())).querySelector('.c-operacion__actor')).toBeNull();
    });

    it('con actor lo pinta', async () => {
      const actor = raiz(await crear(operacion({ actor: 'Cliente' }))).querySelector('.c-operacion__actor')!;
      expect(actor.textContent).toContain('👤');
      expect(actor.textContent).toContain('Cliente');
    });

    it('pinta una referencia por requisito', async () => {
      const fixture = await crear(operacion({ requisitos: ['R-01', 'R-03'] }));
      const refs = raiz(fixture).querySelectorAll('.l-extremo__area-derecha mlt-ref');
      expect(Array.from(refs).map((r) => r.textContent!.trim())).toEqual(['R-01', 'R-03']);
    });

    it('con alcance pinta «Ve: …»', async () => {
      const fixture = await crear(operacion({ alcance: 'sus cuentas' }));
      const nota = raiz(fixture).querySelector('mlt-nota')!;
      expect(nota.textContent).toContain('Ve:');
      expect(nota.textContent).toContain('sus cuentas');
    });

    it('sin tieneEnvia no pinta «Puede enviar»', async () => {
      const fixture = await crear(operacion({ alcance: 'x' }));
      expect(raiz(fixture).textContent).not.toContain('Puede enviar');
    });

    it('con envía pinta un chip mono por campo', async () => {
      const fixture = await crear(operacion({ tieneEnvia: true, enviaCampos: ['titular', 'saldo'] }));
      const nota = raiz(fixture).querySelector('mlt-nota')!;
      expect(nota.textContent).toContain('Puede enviar:');
      expect(Array.from(nota.querySelectorAll('mlt-chip')).map((c) => c.textContent!.trim())).toEqual(['titular', 'saldo']);
      expect(nota.querySelectorAll('.c-chip--mono').length).toBe(2);
      expect(nota.textContent).not.toContain('nada');
    });

    it('con envía y nota pinta la nota', async () => {
      const fixture = await crear(operacion({ tieneEnvia: true, enviaCampos: ['titular'], enviaNota: 'solo si es nuevo' }));
      expect(raiz(fixture).querySelector('mlt-nota')!.textContent).toContain('solo si es nuevo');
    });

    it('con envía sin campos ni nota pinta «nada»', async () => {
      const fixture = await crear(operacion({ tieneEnvia: true }));
      const nota = raiz(fixture).querySelector('mlt-nota')!;
      expect(nota.textContent).toContain('nada');
      expect(nota.querySelectorAll('mlt-chip').length).toBe(0);
    });

    it('con envía sin campos y con nota pinta «nada — nota»', async () => {
      const fixture = await crear(operacion({ tieneEnvia: true, enviaNota: 'todos los datos los pone el banco' }));
      const nota = raiz(fixture).querySelector('mlt-nota')!;
      expect(nota.textContent!.replace(/\s+/g, ' ').trim()).toBe('Puede enviar: nada — todos los datos los pone el banco');
      expect(nota.querySelectorAll('mlt-chip').length).toBe(0);
    });

    it('pinta las validaciones y las reglas que hace en sus tablas, cada una con su título encima', async () => {
      const fixture = await crear(operacion({ valida: [regla('VAL-01', 'VAL')], hace: [regla('RN-01', 'RN'), regla('RN-02', 'RN')] }));
      const validaciones = raiz(fixture).querySelector('mlt-validaciones')!;
      const reglas = raiz(fixture).querySelector('mlt-reglas-negocio')!;
      expect(Array.from(validaciones.querySelectorAll('tr.c-tabla__fila')).map((f) => f.getAttribute('id'))).toEqual(['VAL-01']);
      expect(Array.from(reglas.querySelectorAll('tr.c-tabla__fila')).map((f) => f.getAttribute('id'))).toEqual(['RN-01', 'RN-02']);
      expect(validaciones.previousElementSibling!.tagName.toLowerCase()).toBe('mlt-etiqueta-seccion');
      expect(validaciones.previousElementSibling!.textContent).toContain('Antes comprueba');
      expect(reglas.previousElementSibling!.tagName.toLowerCase()).toBe('mlt-etiqueta-seccion');
      expect(reglas.previousElementSibling!.textContent).toContain('Después hace');
    });

    it.each([
      ['valida', 'VAL', '✋ Antes comprueba', 'si algo falla, no cambia nada y se ve el mensaje', 'peligro'],
      ['hace', 'RN', '⚙ Después hace', 'automáticamente, una vez aceptada', 'acento'],
    ] as const)('el título de «%s» es un h4 con su texto, su nota y su tono', async (campo, tipo, texto, nota, tono) => {
      const fixture = await crear(operacion({ [campo]: [regla('X-01', tipo)] }));
      const cabeceras = raiz(fixture).querySelectorAll('h4.c-etiqueta-seccion');
      expect(cabeceras.length).toBe(1);
      expect(cabeceras[0].textContent).toContain(texto);
      expect(cabeceras[0].querySelector('.c-etiqueta-seccion__nota')!.textContent).toBe(nota);
      expect(cabeceras[0].classList.contains(`c-etiqueta-seccion--${tono}`)).toBe(true);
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
      expect(raiz(fixture).querySelector('mlt-etiqueta-seccion')).toBeNull();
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
      expect(raiz(fixture).textContent).toContain('🚫 no se permite');
      expect(raiz(fixture).textContent).toContain('las cuentas no se borran');
    });

    it('una operación implícita no pone motivo', async () => {
      const fixture = await crear(operacion({ implicita: true }));
      expect(tarjeta(fixture).classList.contains('c-operacion--no')).toBe(true);
      expect(raiz(fixture).textContent).toContain('🚫 no se permite');
      expect(raiz(fixture).textContent).not.toContain('—');
    });

    it('lleva el check y el título, con la entidad si conEntidad', async () => {
      const fixture = await crear(operacion({ implicita: true }), { conEntidad: true });
      expect(raiz(fixture).querySelector('mlt-revision-check')).not.toBeNull();
      expect(titulo(fixture)).toBe('Cuenta › Crear');
    });

    it('no pinta actor, requisitos, reglas ni la nota de sin reglas', async () => {
      const fixture = await crear(operacion({ no: 'x', actor: 'Cliente', requisitos: ['R-01'], valida: [regla('VAL-01', 'VAL')] }));
      expect(raiz(fixture).querySelector('.c-operacion__actor')).toBeNull();
      expect(raiz(fixture).querySelector('mlt-ref')).toBeNull();
      expect(raiz(fixture).querySelector('mlt-validaciones')).toBeNull();
      expect(raiz(fixture).querySelector('mlt-etiqueta-seccion')).toBeNull();
      expect(raiz(fixture).textContent).not.toContain('Sin validaciones ni reglas.');
    });
  });

  describe('estilo resumido', () => {
    const enlace = (f: { nativeElement: unknown }) => raiz(f).querySelector('a')!;
    const resumida = (o: Operacion, entradas: Record<string, unknown> = {}) => crear(o, { estilo: 'resumido', ...entradas });

    it('pinta solo el chip «Entidad › Operación», sin tarjeta, check ni reglas', async () => {
      const fixture = await resumida(operacion({ actor: 'Cliente', requisitos: ['R-01'], valida: [regla('VAL-01', 'VAL')] }));
      expect(raiz(fixture).querySelectorAll('mlt-chip').length).toBe(1);
      expect(enlace(fixture).textContent!.trim()).toBe('Cuenta › Crear');
      expect(raiz(fixture).textContent!.trim()).toBe('Cuenta › Crear');
      expect(raiz(fixture).querySelector('mlt-tarjeta')).toBeNull();
      expect(raiz(fixture).querySelector('mlt-revision-check')).toBeNull();
      expect(raiz(fixture).querySelector('mlt-validaciones')).toBeNull();
    });

    it('enlaza a la ficha de la entidad', async () => {
      expect(enlace(await resumida(operacion())).getAttribute('href')).toBe('/entidades/Cuenta');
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
      expect(enlace(await resumida(operacion(), { conEntidad: false })).textContent!.trim()).toBe('Cuenta › Crear');
    });

    it('una operación que no se permite también es el chip', async () => {
      const fixture = await resumida(operacion({ no: 'las cuentas no se borran' }));
      expect(enlace(fixture).textContent!.trim()).toBe('Cuenta › Crear');
      expect(raiz(fixture).textContent).not.toContain('no se permite');
    });

    it('se actualiza al cambiar la operación', async () => {
      const fixture = await resumida(operacion());
      fixture.componentRef.setInput('artefacto', operacion({ key: 'Movimiento.Ver', entidad: 'Movimiento', nombre: 'Ver' }));
      await fixture.whenStable();
      expect(enlace(fixture).textContent!.trim()).toBe('Movimiento › Ver');
      expect(enlace(fixture).getAttribute('href')).toBe('/entidades/Movimiento');
    });
  });
});
