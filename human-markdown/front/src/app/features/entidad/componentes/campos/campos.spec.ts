import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { SpecJson } from '../../../../api/spec/spec.model';
import { Especificacion } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { Artefactos } from '../../../../shared/common/artefacto/artefactos';
import { Campos } from './campos';

const json: SpecJson = {
  formato: 'human-spec/spec@1',
  meta: { proyecto: 'Banco', modulo: 'Cuentas' },
  titulo: 'Banco',
  resumen: '',
  problema: '',
  actores: [],
  requisitos: [],
  datos: {
    entidades: [
      {
        nombre: 'Cuenta',
        campos: [
          { nombre: 'iban', tipo: 'texto', tamano: 24, condiciones: ['requerido'], nota: 'Ver RN-01' },
          { nombre: 'estado', tipo: 'enum', valores: ['ABIERTA', 'CERRADA'] },
          { nombre: 'codigo', tipo: 'texto', calculado: true, condiciones: ['requerido'] },
          { nombre: 'alias', tipo: 'texto' },
        ],
        relaciones: [{ verbo: 'tiene', cardinalidad: '0..N', destino: 'Movimiento' }],
        restricciones: [{ id: 'RES-01', texto: 'IBAN de 24 caracteres', campo: 'iban' }],
        operaciones: [{ nombre: 'Crear', valida: [{ id: 'VAL-01', texto: 'IBAN válido', campo: 'iban' }] }],
      },
      { nombre: 'Movimiento', campos: [], relaciones: [{ verbo: 'sale de', cardinalidad: '1', destino: 'Cuenta' }] },
      { nombre: 'Vacia', campos: [] },
    ],
  },
  estados: [{ entidad: 'Cuenta', transiciones: [{ desde: 'ABIERTA', hasta: 'CERRADA' }] }],
  casosUso: [],
  pantallas: { lista: [] },
};

describe('Campos', () => {
  const m = new Especificacion(json);

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Campos],
      providers: [provideRouter([]), { provide: SpecService, useValue: { m } }],
    }).compileComponents();
  });

  async function crear(nombre = 'Cuenta', entradas: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(Campos);
    fixture.componentRef.setInput('artefactos', m.entidad(nombre)!.campos);
    fixture.componentRef.setInput('entidad', m.entidad(nombre));
    for (const [clave, valor] of Object.entries(entradas)) fixture.componentRef.setInput(clave, valor);
    await fixture.whenStable();
    return fixture;
  }

  type Raiz = { nativeElement: unknown };
  const raiz = (f: Raiz) => f.nativeElement as HTMLElement;
  const filas = (f: Raiz) => Array.from(raiz(f).querySelectorAll<HTMLElement>('tr.c-tabla__fila'));
  const tipo = (f: Raiz, fila: number) => filas(f)[fila].querySelectorAll('td')[1];

  it('se crea y es un plural de artefactos', async () => {
    expect((await crear()).componentInstance).toBeInstanceOf(Artefactos);
  });

  const cabeceras = (f: Raiz) => Array.from(raiz(f).querySelectorAll('th')).map((th) => th.textContent!.trim());
  const asks = (f: Raiz) => filas(f).map((fila) => fila.getAttribute('data-ask'));
  const relaciones = (nombre = 'Cuenta', entradas: Record<string, unknown> = {}) => crear(nombre, { relaciones: true, ...entradas });

  it('es una tabla sin tarjeta, título ni check, con sus columnas', async () => {
    const fixture = await crear();
    expect(raiz(fixture).querySelector('mat-card, mlt-etiqueta-seccion, mlt-revision-check')).toBeNull();
    expect(cabeceras(fixture)).toEqual(['Campo', 'Tipo', 'Restricciones', 'Notas']);
  });

  it('cada fila, de campo o de relación, lleva el id con el que se destaca', async () => {
    expect(filas(await crear()).map((f) => f.getAttribute('id'))).toEqual(['campo:Cuenta.iban', 'campo:Cuenta.estado', 'campo:Cuenta.codigo', 'campo:Cuenta.alias']);
    expect(filas(await relaciones()).map((f) => f.getAttribute('id'))).toEqual(['campo:Cuenta.movimientos']);
  });

  it('pinta solo los campos, con su data-ask y sin la clase de relación', async () => {
    const fixture = await crear();
    expect(asks(fixture)).toEqual(['campo iban', 'campo estado', 'campo codigo', 'campo alias']);
    expect(filas(fixture).some((f) => f.classList.contains('c-ficha-entidad__fila--relacion'))).toBe(false);
  });

  it('con `relaciones` pinta solo las relaciones, con sus columnas y la clase de relación', async () => {
    const fixture = await relaciones();
    expect(cabeceras(fixture)).toEqual(['Relación', 'Con', 'Cuántos']);
    expect(asks(fixture)).toEqual(['campo movimientos']);
    expect(filas(fixture)[0].classList.contains('c-ficha-entidad__fila--relacion')).toBe(true);
  });

  it('solo pinta los campos que recibe', async () => {
    const fixture = await crear('Cuenta', { artefactos: [m.campoMencionado('Cuenta', 'estado')] });
    expect(asks(fixture)).toEqual(['campo estado']);
  });

  it('el tipo de una relación es el chip de su entidad, con el texto de la relación, y cuántos en su columna', async () => {
    const fixture = await relaciones();
    const enlace = tipo(fixture, 0).querySelector('mlt-entidad a')!;
    expect(enlace.querySelector('.c-chip-resumido__texto')!.textContent).toBe('Lista de Movimientos');
    expect(enlace.getAttribute('href')).toBe('/entidades/Movimiento');
    expect(enlace.getAttribute('title')).toBe('Ver la entidad Movimiento');
    expect(enlace.getAttribute('data-ask')).toBeNull();
    expect(tipo(fixture, 0).querySelector('mlt-nota')).toBeNull();
    expect(filas(fixture)[0].querySelectorAll('td')[2].querySelector('mlt-nota')!.textContent!.trim()).toBe('0 o más');
  });

  it('con diagrama la relación lleva al detalle dentro de él y el campo de estado no cambia', async () => {
    const conRelaciones = await relaciones('Cuenta', { diagrama: 'Cuentas' });
    expect(tipo(conRelaciones, 0).querySelector('a')!.getAttribute('href')).toBe('/diagramas-entidades/Cuentas?entidad=Movimiento');
    const conCampos = await crear('Cuenta', { diagrama: 'Cuentas' });
    expect(tipo(conCampos, 1).querySelector('a')!.getAttribute('href')).toBe('/estados/Cuenta');
  });

  it('el campo de estado y los demás tipos son chips mono', async () => {
    const fixture = await crear();
    expect(tipo(fixture, 0).querySelector('.c-chip--mono')!.textContent!.trim()).toBe('texto(24)');
    expect(tipo(fixture, 0).querySelector('a')).toBeNull();
    expect(tipo(fixture, 1).querySelector('a.c-chip--mono')!.textContent!.trim()).toBe('Enumerado EstadoCuenta');
    expect(tipo(fixture, 1).querySelector('mlt-entidad')).toBeNull();
  });

  const celda = (f: Raiz, fila: number, columna: number) => filas(f)[fila].querySelectorAll('td')[columna];

  it('el tipo solo lleva el chip, sin las restricciones', async () => {
    const fixture = await crear();
    expect(tipo(fixture, 0).textContent!.trim()).toBe('texto(24)');
    expect(tipo(fixture, 0).querySelector('mlt-nota')).toBeNull();
  });

  it('las restricciones llevan las condiciones de la línea y después cada RES de campo como frase', async () => {
    const restricciones = celda(await crear(), 0, 2);
    expect(Array.from(restricciones.querySelectorAll('span')).map((x) => x.textContent!.trim())).toEqual(['requerido']);
    const refs = Array.from(restricciones.querySelectorAll('mlt-ref'));
    expect(refs.map((x) => x.textContent!.trim())).toEqual(['IBAN de 24 caracteres']);
    expect(refs[0].querySelector('button')!.textContent).not.toContain('RES-01');
    expect(refs[0].querySelector('[data-ref]')!.getAttribute('data-ref')).toBe('RES-01');
    expect(restricciones.querySelector('mlt-nota')).toBeNull();
  });

  it('un enum enseña sus valores en las restricciones', async () => {
    expect(celda(await crear(), 1, 2).textContent!.trim()).toBe('Valores: ABIERTA · CERRADA');
  });

  it('un campo calculado dice «Calculado», en una nota gris, y sigue con sus condiciones', async () => {
    const restricciones = celda(await crear(), 2, 2);
    expect(restricciones.textContent!.trim()).toBe('Calculadorequerido');
    expect(restricciones.querySelector('mlt-nota')!.textContent!.trim()).toBe('Calculado');
  });

  it('un campo sin restricciones deja la celda vacía', async () => {
    expect(celda(await crear(), 3, 2).textContent!.trim()).toBe('');
  });

  it('las notas llevan solo la nota libre, sin las RES de campo', async () => {
    const fixture = await crear();
    const notas = celda(fixture, 0, 3);
    expect(notas.textContent!.trim()).toBe('Ver RN-01');
    expect(Array.from(notas.querySelectorAll('mlt-ref')).map((r) => r.textContent!.trim())).toEqual(['RN-01']);
    expect(celda(fixture, 1, 3).textContent!.trim()).toBe('');
  });

  it('una entidad sin campos no pinta la tabla de campos, pero sí la de sus relaciones', async () => {
    expect(raiz(await crear('Movimiento')).querySelector('mlt-tabla')).toBeNull();
    expect(asks(await relaciones('Movimiento'))).toEqual(['campo cuenta']);
  });

  it('sin campos ni relaciones no pinta nada', async () => {
    const fixture = await crear('Vacia');
    expect(raiz(fixture).querySelector('mlt-tabla')).toBeNull();
    expect(raiz(fixture).textContent!.trim()).toBe('');
  });
});
