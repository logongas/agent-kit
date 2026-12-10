import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { HttpErrorResponse } from '@angular/common/http';
import { MatSnackBar } from '@angular/material/snack-bar';

import { SpecJson, SpecMarca } from '../../api/spec/spec.model';
import { VistaApi } from '../../api/vista/vista-api';
import { Especificacion } from '../spec/modelo';
import { SpecService } from '../spec/spec.service';
import { RevisionService } from './revision.service';

function jsonMinimo(revisado?: Record<string, SpecMarca>): SpecJson {
  return {
    formato: 'human-spec/spec@1',
    meta: { proyecto: 'Banco', modulo: 'Cuentas' },
    titulo: 'Banco',
    resumen: 'Resumen',
    problema: '',
    actores: [{ nombre: 'Cliente', icono: 'persona' }],
    requisitos: [
      { id: 'R-01', texto: 'Uno', prioridad: 'imprescindible' },
      { id: 'R-02', texto: 'Dos', prioridad: 'deseable' },
      { id: 'R-03', texto: 'Tres', prioridad: 'deseable' },
    ],
    datos: {
      entidades: [
        {
          nombre: 'Cuenta',
          campos: [{ nombre: 'saldo', tipo: 'decimal' }],
          restricciones: [{ id: 'RES-01', texto: 'Saldo >= 0' }],
        },
      ],
    },
    casosUso: [],
    pantallas: { lista: [] },
    vista: revisado ? { revisado } : undefined,
  };
}

const huellaDe = (clave: string) => new Especificacion(jsonMinimo()).revisables.get(clave)!.huella;

describe('RevisionService', () => {
  const modelo = signal<Especificacion | null>(null);

  function servicio(revisado?: Record<string, SpecMarca>): RevisionService {
    modelo.set(new Especificacion(jsonMinimo(revisado)));
    return TestBed.inject(RevisionService);
  }

  const anotarVersion = vi.fn();
  const guardar = vi.fn();
  const abrirAviso = vi.fn();

  beforeEach(() => {
    modelo.set(null);
    anotarVersion.mockReset();
    guardar.mockReset().mockResolvedValue({ version: 'v2' });
    abrirAviso.mockReset();
    TestBed.configureTestingModule({
      providers: [
        { provide: SpecService, useValue: { modelo, anotarVersion } },
        { provide: VistaApi, useValue: { guardar } },
        { provide: MatSnackBar, useValue: { open: abrirAviso } },
      ],
    });
  });

  it('no usa el almacenamiento del navegador (Storage): ni lo lee ni lo escribe', async () => {
    const leer = vi.spyOn(Storage.prototype, 'getItem');
    const escribir = vi.spyOn(Storage.prototype, 'setItem');
    try {
      const s = servicio({ 'R-02': { huella: huellaDe('R-02') } });
      await s.toggle('R-01');
      expect(leer).not.toHaveBeenCalled();
      expect(escribir).not.toHaveBeenCalled();
    } finally {
      leer.mockRestore();
      escribir.mockRestore();
    }
  });

  describe('estado', () => {
    it('sin marcas todo está «no»', () => {
      const s = servicio();
      expect(s.estado('R-01')).toBe('no');
      expect(s.has('R-01')).toBe(true);
    });

    it('una clave que no existe es null y has() es false', () => {
      const s = servicio();
      expect(s.estado('R-99')).toBeNull();
      expect(s.has('R-99')).toBe(false);
    });

    it('con la huella al día es «ok» y con otra huella es «cambio»', () => {
      const s = servicio({
        'R-01': { huella: huellaDe('R-01'), fecha: '2026-12-01' },
        'R-02': { huella: 'vieja' },
      });
      expect(s.estado('R-01')).toBe('ok');
      expect(s.estado('R-02')).toBe('cambio');
      expect(s.estado('R-03')).toBe('no');
    });

    it('sin modelo no hay estado', () => {
      TestBed.inject(RevisionService);
      expect(TestBed.inject(RevisionService).estado('R-01')).toBeNull();
    });

    it('fecha y que', () => {
      const s = servicio({ 'R-01': { huella: huellaDe('R-01'), fecha: '2026-12-01' } });
      expect(s.fecha('R-01')).toBe('2026-12-01');
      expect(s.fecha('R-02')).toBe('');
      expect(s.que('R-01')).toContain('R-01');
      expect(s.que('desconocida')).toBe('desconocida');
    });

    it('las marcas iniciales salen de vista.revisado', () => {
      const s = servicio({ 'R-03': { huella: huellaDe('R-03') } });
      expect(s.estado('R-03')).toBe('ok');
      expect(s.estado('R-01')).toBe('no');
    });

    it('cuando se recarga la spec, las marcas se toman de la vista nueva', () => {
      const s = servicio({ 'R-01': { huella: huellaDe('R-01') } });
      expect(s.estado('R-01')).toBe('ok');
      modelo.set(new Especificacion(jsonMinimo({ 'R-02': { huella: huellaDe('R-02') } })));
      expect(s.estado('R-01')).toBe('no');
      expect(s.estado('R-02')).toBe('ok');
    });
  });

  describe('cuenta', () => {
    it('cuenta ok, cambio y no, y falta = cambio + no', () => {
      const s = servicio({ 'R-01': { huella: huellaDe('R-01') }, 'R-02': { huella: 'vieja' } });
      expect(s.cuenta(['R-01', 'R-02', 'R-03'])).toEqual({
        ok: 1,
        cambio: 1,
        no: 1,
        total: 3,
        falta: 2,
      });
    });

    it('una clave desconocida cuenta como «no»', () => {
      const s = servicio({ 'R-01': { huella: huellaDe('R-01') } });
      expect(s.cuenta(['R-01', 'nada'])).toEqual({ ok: 1, cambio: 0, no: 1, total: 2, falta: 1 });
    });

    it('sin claves todo es cero', () => {
      expect(servicio().cuenta([])).toEqual({ ok: 0, cambio: 0, no: 0, total: 0, falta: 0 });
    });

    it('todo revisado: falta es 0', () => {
      const s = servicio({
        'R-01': { huella: huellaDe('R-01') },
        'R-02': { huella: huellaDe('R-02') },
      });
      expect(s.cuenta(['R-01', 'R-02'])).toEqual({ ok: 2, cambio: 0, no: 0, total: 2, falta: 0 });
    });

    it('no suma lo que tiene dentro: solo el check propio de cada clave', () => {
      // entidad:Cuenta tiene hijos (RES-01, operaciones), pero cuenta como un solo artefacto
      const s = servicio();
      expect(s.cuenta(['entidad:Cuenta']).total).toBe(1);
      expect(s.progreso('entidad:Cuenta').total).toBeGreaterThan(1);
    });

    it('cuenta la misma clave repetida tantas veces como aparece', () => {
      expect(servicio().cuenta(['R-01', 'R-01'])).toMatchObject({ no: 2, total: 2 });
    });
  });

  describe('progreso', () => {
    it('cuenta el artefacto y todo lo que tiene dentro', () => {
      const s = servicio();
      const p = s.progreso('entidad:Cuenta');
      // entidad + RES-01 + 4 operaciones básicas implícitas
      expect(p).toEqual({ hechos: 0, total: 6 });
    });

    it('las RES de campo no suman: se revisan con la entidad', async () => {
      modelo.set(
        new Especificacion({
          ...jsonMinimo(),
          datos: {
            entidades: [
              {
                nombre: 'Cuenta',
                campos: [{ nombre: 'saldo', tipo: 'decimal' }],
                restricciones: [
                  { id: 'RES-01', texto: 'Saldo >= 0' },
                  { id: 'RES-02', texto: 'El saldo no es negativo', campo: 'saldo' },
                ],
              },
            ],
          },
        }),
      );
      const s = TestBed.inject(RevisionService);
      expect(s.progreso('entidad:Cuenta')).toEqual({ hechos: 0, total: 6 });
      await s.toggle('RES-02');
      expect(guardar).not.toHaveBeenCalled();
    });

    it('una lista de claves suma sin repetir', () => {
      const s = servicio({ 'R-01': { huella: huellaDe('R-01') } });
      expect(s.progreso(['R-01', 'R-02', 'R-01'])).toEqual({ hechos: 1, total: 2 });
    });

    it('las claves desconocidas no cuentan', () => {
      expect(servicio().progreso('R-99')).toEqual({ hechos: 0, total: 0 });
    });
  });

  describe('toggle', () => {
    const hoy = () => new Date().toISOString().slice(0, 10);

    it('marca como revisado al momento y manda solo la huella al back', async () => {
      const s = servicio();
      const pendiente = s.toggle('R-01');
      expect(s.estado('R-01')).toBe('ok');
      expect(s.fecha('R-01')).toBe(hoy());
      await pendiente;
      expect(guardar).toHaveBeenCalledTimes(1);
      expect(guardar).toHaveBeenCalledWith({ revisado: { 'R-01': { huella: huellaDe('R-01') } } });
      expect(s.estado('R-01')).toBe('ok');
      expect(abrirAviso).not.toHaveBeenCalled();
    });

    it('anota la versión que devuelve el back', async () => {
      const s = servicio();
      guardar.mockResolvedValue({ version: 'v7' });
      await s.toggle('R-01');
      expect(anotarVersion).toHaveBeenCalledTimes(1);
      expect(anotarVersion).toHaveBeenCalledWith('v7');
    });

    it('al pulsar de nuevo se desmarca y manda null para esa clave', async () => {
      const s = servicio();
      await s.toggle('R-01');
      guardar.mockClear();
      anotarVersion.mockClear();
      guardar.mockResolvedValue({ version: 'v3' });
      const pendiente = s.toggle('R-01');
      expect(s.estado('R-01')).toBe('no');
      await pendiente;
      expect(guardar).toHaveBeenCalledWith({ revisado: { 'R-01': null } });
      expect(anotarVersion).toHaveBeenCalledWith('v3');
      expect(s.estado('R-01')).toBe('no');
    });

    it('desmarca una marca que viene de vista.revisado', async () => {
      const s = servicio({ 'R-01': { huella: huellaDe('R-01'), fecha: '2026-12-01' } });
      await s.toggle('R-01');
      expect(guardar).toHaveBeenCalledWith({ revisado: { 'R-01': null } });
      expect(s.estado('R-01')).toBe('no');
    });

    it('un artefacto «cambio» se vuelve a marcar como «ok» mandando la huella actual', async () => {
      const s = servicio({ 'R-01': { huella: 'vieja' } });
      await s.toggle('R-01');
      expect(s.estado('R-01')).toBe('ok');
      expect(guardar).toHaveBeenCalledWith({ revisado: { 'R-01': { huella: huellaDe('R-01') } } });
    });

    it('una clave desconocida no hace nada ni llama al back', async () => {
      const s = servicio();
      await s.toggle('R-99');
      expect(guardar).not.toHaveBeenCalled();
      expect(anotarVersion).not.toHaveBeenCalled();
      expect(s.estado('R-99')).toBeNull();
    });

    it('sin modelo no hace nada ni llama al back', async () => {
      const s = TestBed.inject(RevisionService);
      await s.toggle('R-01');
      expect(guardar).not.toHaveBeenCalled();
    });

    it('marcar, desmarcar y volver a marcar manda cada vez el cuerpo correcto y anota cada versión', async () => {
      const s = servicio();
      guardar
        .mockResolvedValueOnce({ version: 'v1' })
        .mockResolvedValueOnce({ version: 'v2' })
        .mockResolvedValueOnce({ version: 'v3' });
      await s.toggle('R-01');
      await s.toggle('R-01');
      await s.toggle('R-01');
      expect(guardar.mock.calls).toEqual([
        [{ revisado: { 'R-01': { huella: huellaDe('R-01') } } }],
        [{ revisado: { 'R-01': null } }],
        [{ revisado: { 'R-01': { huella: huellaDe('R-01') } } }],
      ]);
      expect(anotarVersion.mock.calls).toEqual([['v1'], ['v2'], ['v3']]);
      expect(s.estado('R-01')).toBe('ok');
    });

    it('la fecha provisional no se manda al back', async () => {
      const s = servicio();
      await s.toggle('R-01');
      expect(guardar.mock.calls[0][0].revisado['R-01']).toEqual({ huella: huellaDe('R-01') });
      expect(guardar.mock.calls[0][0].revisado['R-01']).not.toHaveProperty('fecha');
    });

    it('dos claves distintas en vuelo se ven al momento y cada una manda su cuerpo', async () => {
      const s = servicio();
      let resolver1!: (v: { version: string }) => void;
      let resolver2!: (v: { version: string }) => void;
      guardar
        .mockReturnValueOnce(new Promise((r) => (resolver1 = r)))
        .mockReturnValueOnce(new Promise((r) => (resolver2 = r)));
      const p1 = s.toggle('R-01');
      const p2 = s.toggle('R-02');
      expect(s.estado('R-01')).toBe('ok');
      expect(s.estado('R-02')).toBe('ok');
      expect(guardar.mock.calls).toEqual([
        [{ revisado: { 'R-01': { huella: huellaDe('R-01') } } }],
        [{ revisado: { 'R-02': { huella: huellaDe('R-02') } } }],
      ]);
      resolver2({ version: 'v2' });
      resolver1({ version: 'v1' });
      await Promise.all([p1, p2]);
      expect(anotarVersion).toHaveBeenCalledTimes(2);
      expect(s.estado('R-01')).toBe('ok');
      expect(s.estado('R-02')).toBe('ok');
    });

    describe('si el guardado falla', () => {
      const falla = () =>
        guardar.mockRejectedValue(
          new HttpErrorResponse({
            status: 500,
            statusText: 'Error',
            error: { mensaje: 'Disco lleno' },
          }),
        );

      it('deshace el marcado, no anota versión y avisa con el mensaje del error', async () => {
        const s = servicio();
        falla();
        const pendiente = s.toggle('R-01');
        expect(s.estado('R-01')).toBe('ok');
        await pendiente;
        expect(s.estado('R-01')).toBe('no');
        expect(s.fecha('R-01')).toBe('');
        expect(anotarVersion).not.toHaveBeenCalled();
        expect(abrirAviso).toHaveBeenCalledTimes(1);
        expect(abrirAviso.mock.calls[0][0]).toContain('Disco lleno');
      });

      it('deshace el desmarcado y recupera la marca anterior con su fecha', async () => {
        const s = servicio({ 'R-01': { huella: huellaDe('R-01'), fecha: '2026-12-01' } });
        falla();
        await s.toggle('R-01');
        expect(s.estado('R-01')).toBe('ok');
        expect(s.fecha('R-01')).toBe('2026-12-01');
        expect(abrirAviso).toHaveBeenCalledTimes(1);
      });

      it('deshace una marca «cambio» dejándola como estaba', async () => {
        const s = servicio({ 'R-01': { huella: 'vieja' } });
        falla();
        await s.toggle('R-01');
        expect(s.estado('R-01')).toBe('cambio');
      });

      it('solo deshace su clave: no pisa las otras marcas', async () => {
        const s = servicio();
        await s.toggle('R-02');
        falla();
        await s.toggle('R-01');
        expect(s.estado('R-01')).toBe('no');
        expect(s.estado('R-02')).toBe('ok');
      });

      it('avisa con todos los mensajes del back cuando vienen en {mensajes}', async () => {
        const s = servicio();
        guardar.mockRejectedValue(
          new HttpErrorResponse({
            status: 409,
            statusText: 'Conflict',
            error: { mensajes: ['Versión vieja', 'Recarga la spec'] },
          }),
        );
        await s.toggle('R-01');
        expect(s.estado('R-01')).toBe('no');
        expect(anotarVersion).not.toHaveBeenCalled();
        expect(abrirAviso).toHaveBeenCalledTimes(1);
        const texto = abrirAviso.mock.calls[0][0] as string;
        expect(texto).toContain('Versión vieja');
        expect(texto).toContain('Recarga la spec');
      });

      it('si falla una clave y otra en vuelo se guarda, solo se deshace la que falló', async () => {
        const s = servicio();
        let rechazar!: (e: unknown) => void;
        let resolver!: (v: { version: string }) => void;
        guardar
          .mockReturnValueOnce(new Promise((_, reject) => (rechazar = reject)))
          .mockReturnValueOnce(new Promise((r) => (resolver = r)));
        const p1 = s.toggle('R-01');
        const p2 = s.toggle('R-02');
        rechazar(new Error('red caída'));
        await p1;
        expect(s.estado('R-01')).toBe('no');
        expect(s.estado('R-02')).toBe('ok');
        resolver({ version: 'v9' });
        await p2;
        expect(s.estado('R-01')).toBe('no');
        expect(s.estado('R-02')).toBe('ok');
        expect(anotarVersion.mock.calls).toEqual([['v9']]);
        expect(abrirAviso).toHaveBeenCalledTimes(1);
      });

      it('tras un fallo se puede volver a intentar y esta vez se guarda', async () => {
        const s = servicio();
        falla();
        await s.toggle('R-01');
        expect(s.estado('R-01')).toBe('no');
        guardar.mockResolvedValue({ version: 'v5' });
        await s.toggle('R-01');
        expect(s.estado('R-01')).toBe('ok');
        expect(guardar).toHaveBeenLastCalledWith({
          revisado: { 'R-01': { huella: huellaDe('R-01') } },
        });
        expect(anotarVersion).toHaveBeenCalledWith('v5');
      });

      it('si la spec se recargó mientras tanto, no pisa el estado nuevo', async () => {
        const s = servicio();
        let rechazar!: (e: unknown) => void;
        guardar.mockReturnValue(new Promise((_, reject) => (rechazar = reject)));
        const pendiente = s.toggle('R-01');
        modelo.set(
          new Especificacion(
            jsonMinimo({ 'R-01': { huella: huellaDe('R-01'), fecha: '2026-12-09' } }),
          ),
        );
        rechazar(new Error('red caída'));
        await pendiente;
        expect(s.estado('R-01')).toBe('ok');
        expect(s.fecha('R-01')).toBe('2026-12-09');
        expect(abrirAviso).toHaveBeenCalledTimes(1);
        expect(abrirAviso.mock.calls[0][0]).toContain('red caída');
      });
    });
  });
});
