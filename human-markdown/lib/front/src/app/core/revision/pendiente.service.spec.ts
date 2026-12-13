import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';

import { SpecJson } from '../../api/spec/spec.model';
import { VistaApi } from '../../api/vista/vista-api';
import { Especificacion } from '../spec/modelo';
import { huella } from '../spec/referencias';
import { SpecService } from '../spec/spec.service';
import { PendienteService } from './pendiente.service';

const TEXTO_S1 = 'El saldo nunca es negativo';
const TEXTO_S2 = 'Las cuentas son en euros';
const TEXTO_Q1 = '¿Hay límite diario?';

function jsonMinimo(pendiente?: NonNullable<SpecJson['vista']>['pendiente']): SpecJson {
  return {
    formato: 'human-spec/spec@1',
    meta: { proyecto: 'Banco', modulo: 'Cuentas' },
    titulo: 'Banco',
    resumen: 'Resumen',
    problema: '',
    actores: [{ nombre: 'Cliente', icono: 'persona' }],
    requisitos: [{ id: 'R-01', texto: 'Uno', prioridad: 'imprescindible' }],
    datos: { entidades: [] },
    casosUso: [],
    pantallas: { lista: [] },
    supuestos: [
      { id: 'S-01', texto: TEXTO_S1 },
      { id: 'S-02', texto: TEXTO_S2 },
    ],
    preguntas: [{ id: 'Q-01', texto: TEXTO_Q1 }],
    vista: pendiente ? { pendiente } : undefined,
  };
}

describe('PendienteService', () => {
  const modelo = signal<Especificacion | null>(null);
  const anotarVersion = vi.fn();
  const guardar = vi.fn();
  const abrirAviso = vi.fn();

  function servicio(pendiente?: NonNullable<SpecJson['vista']>['pendiente']): PendienteService {
    modelo.set(new Especificacion(jsonMinimo(pendiente)));
    return TestBed.inject(PendienteService);
  }
  const item = (s: PendienteService, id: string) => s.items().find((x) => x.id === id)!;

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
      const s = servicio({ 'S-02': { huella: huella(TEXTO_S2), decision: 'confirmado' } });
      await s.marcar(item(s, 'S-01'), 'confirmado');
      expect(s.enviado(item(s, 'S-02'))).toBe(true);
      expect(leer).not.toHaveBeenCalled();
      expect(escribir).not.toHaveBeenCalled();
    } finally {
      leer.mockRestore();
      escribir.mockRestore();
    }
  });

  describe('estado inicial', () => {
    it('sin vista.pendiente no hay nada decidido', () => {
      const s = servicio();
      expect(s.total()).toBe(3);
      expect(s.hechos()).toBe(0);
      expect(s.texto()).toBe('0/3');
      expect(s.falta()).toBe(true);
      expect(s.decision(item(s, 'S-01'))).toBeNull();
    });

    it('sale de vista.pendiente', () => {
      const s = servicio({
        'S-01': { huella: huella(TEXTO_S1), decision: 'confirmado' },
        'Q-01': { huella: huella(TEXTO_Q1), decision: 'respondido', texto: 'Sí, 1000' },
      });
      expect(s.enviado(item(s, 'S-01'))).toBe(true);
      expect(s.decision(item(s, 'Q-01'))).toEqual({
        huella: huella(TEXTO_Q1),
        decision: 'respondido',
        texto: 'Sí, 1000',
      });
      expect(s.enviado(item(s, 'S-02'))).toBe(false);
      expect(s.texto()).toBe('2/3');
    });

    it('una decisión con la huella vieja cuenta como sin hacer', () => {
      const s = servicio({ 'S-01': { huella: 'vieja', decision: 'confirmado' } });
      expect(s.enviado(item(s, 'S-01'))).toBe(false);
      expect(s.decision(item(s, 'S-01'))).toBeNull();
    });

    it('sin modelo no hay nada', () => {
      const s = TestBed.inject(PendienteService);
      expect(s.total()).toBe(0);
      expect(s.falta()).toBe(false);
    });

    it('cuando se recarga la spec, las decisiones se toman de la vista nueva', () => {
      const s = servicio({ 'S-01': { huella: huella(TEXTO_S1), decision: 'confirmado' } });
      expect(s.enviado(item(s, 'S-01'))).toBe(true);
      modelo.set(
        new Especificacion(
          jsonMinimo({ 'S-02': { huella: huella(TEXTO_S2), decision: 'confirmado' } }),
        ),
      );
      expect(s.enviado(item(s, 'S-01'))).toBe(false);
      expect(s.enviado(item(s, 'S-02'))).toBe(true);
    });
  });

  describe('marcar', () => {
    it('confirmar se ve al momento y manda la huella y la decisión al back', async () => {
      const s = servicio();
      const promesa = s.marcar(item(s, 'S-01'), 'confirmado');
      expect(s.enviado(item(s, 'S-01'))).toBe(true);
      await promesa;
      expect(guardar).toHaveBeenCalledTimes(1);
      expect(guardar).toHaveBeenCalledWith({
        pendiente: { 'S-01': { huella: huella(TEXTO_S1), decision: 'confirmado' } },
      });
      expect(s.enviado(item(s, 'S-01'))).toBe(true);
      expect(abrirAviso).not.toHaveBeenCalled();
    });

    it('corregir y responder mandan también el texto', async () => {
      const s = servicio();
      await s.marcar(item(s, 'S-02'), 'corregido', 'Son en dólares');
      await s.marcar(item(s, 'Q-01'), 'respondido', 'Sí, 1000');
      expect(guardar.mock.calls).toEqual([
        [
          {
            pendiente: {
              'S-02': { huella: huella(TEXTO_S2), decision: 'corregido', texto: 'Son en dólares' },
            },
          },
        ],
        [
          {
            pendiente: {
              'Q-01': { huella: huella(TEXTO_Q1), decision: 'respondido', texto: 'Sí, 1000' },
            },
          },
        ],
      ]);
      expect(s.decision(item(s, 'S-02'))?.texto).toBe('Son en dólares');
      expect(s.decision(item(s, 'Q-01'))?.decision).toBe('respondido');
    });

    it('sin texto no manda la clave texto', async () => {
      const s = servicio();
      await s.marcar(item(s, 'S-01'), 'confirmado');
      expect(guardar.mock.calls[0][0].pendiente['S-01']).not.toHaveProperty('texto');
    });

    it('anota la versión que devuelve el back', async () => {
      const s = servicio();
      guardar.mockResolvedValue({ version: 'v7' });
      await s.marcar(item(s, 'S-01'), 'confirmado');
      expect(anotarVersion).toHaveBeenCalledTimes(1);
      expect(anotarVersion).toHaveBeenCalledWith('v7');
    });

    it('con null se deshace: manda null para ese id y lo quita del estado', async () => {
      const s = servicio({ 'S-01': { huella: huella(TEXTO_S1), decision: 'confirmado' } });
      guardar.mockResolvedValue({ version: 'v3' });
      const promesa = s.marcar(item(s, 'S-01'), null);
      expect(s.enviado(item(s, 'S-01'))).toBe(false);
      await promesa;
      expect(guardar).toHaveBeenCalledWith({ pendiente: { 'S-01': null } });
      expect(anotarVersion).toHaveBeenCalledWith('v3');
      expect(s.enviado(item(s, 'S-01'))).toBe(false);
    });

    it('no toca las otras decisiones', async () => {
      const s = servicio({ 'S-02': { huella: huella(TEXTO_S2), decision: 'confirmado' } });
      await s.marcar(item(s, 'S-01'), 'confirmado');
      expect(guardar.mock.calls[0][0]).toEqual({
        pendiente: { 'S-01': { huella: huella(TEXTO_S1), decision: 'confirmado' } },
      });
      expect(s.hechos()).toBe(2);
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

      it('deshace la decisión, no anota versión y avisa con el mensaje del error', async () => {
        const s = servicio();
        falla();
        const promesa = s.marcar(item(s, 'S-01'), 'confirmado');
        expect(s.enviado(item(s, 'S-01'))).toBe(true);
        await promesa;
        expect(s.enviado(item(s, 'S-01'))).toBe(false);
        expect(anotarVersion).not.toHaveBeenCalled();
        expect(abrirAviso).toHaveBeenCalledTimes(1);
        expect(abrirAviso.mock.calls[0][0]).toContain('Disco lleno');
      });

      it('deshace una corrección recuperando la decisión anterior', async () => {
        const anterior = { huella: huella(TEXTO_S1), decision: 'confirmado' };
        const s = servicio({ 'S-01': anterior });
        falla();
        await s.marcar(item(s, 'S-01'), 'corregido', 'Otro');
        expect(s.decision(item(s, 'S-01'))).toEqual(anterior);
        expect(abrirAviso).toHaveBeenCalledTimes(1);
      });

      it('deshace un deshacer: la decisión vuelve a estar', async () => {
        const s = servicio({ 'S-01': { huella: huella(TEXTO_S1), decision: 'confirmado' } });
        falla();
        await s.marcar(item(s, 'S-01'), null);
        expect(s.enviado(item(s, 'S-01'))).toBe(true);
      });

      it('avisa con todos los mensajes del back cuando vienen en {mensajes}', async () => {
        const s = servicio();
        guardar.mockRejectedValue(
          new HttpErrorResponse({
            status: 400,
            statusText: 'Bad Request',
            error: { mensajes: ['pendiente.S-01.huella: mal', 'Otro'] },
          }),
        );
        await s.marcar(item(s, 'S-01'), 'confirmado');
        const texto = abrirAviso.mock.calls[0][0] as string;
        expect(texto).toContain('pendiente.S-01.huella: mal');
        expect(texto).toContain('Otro');
      });

      it('solo deshace su id: no pisa las otras decisiones', async () => {
        const s = servicio();
        await s.marcar(item(s, 'S-02'), 'confirmado');
        falla();
        await s.marcar(item(s, 'S-01'), 'confirmado');
        expect(s.enviado(item(s, 'S-01'))).toBe(false);
        expect(s.enviado(item(s, 'S-02'))).toBe(true);
      });

      it('tras un fallo se puede volver a intentar y esta vez se guarda', async () => {
        const s = servicio();
        falla();
        await s.marcar(item(s, 'S-01'), 'confirmado');
        guardar.mockResolvedValue({ version: 'v5' });
        await s.marcar(item(s, 'S-01'), 'confirmado');
        expect(s.enviado(item(s, 'S-01'))).toBe(true);
        expect(anotarVersion).toHaveBeenCalledWith('v5');
      });

      it('si la spec se recargó mientras tanto, no pisa el estado nuevo', async () => {
        const s = servicio();
        let rechazar!: (e: unknown) => void;
        guardar.mockReturnValue(new Promise((_, reject) => (rechazar = reject)));
        const promesa = s.marcar(item(s, 'S-01'), 'confirmado');
        modelo.set(
          new Especificacion(
            jsonMinimo({
              'S-01': { huella: huella(TEXTO_S1), decision: 'corregido', texto: 'Del back' },
            }),
          ),
        );
        rechazar(new Error('red caída'));
        await promesa;
        expect(s.decision(item(s, 'S-01'))?.texto).toBe('Del back');
        expect(abrirAviso).toHaveBeenCalledTimes(1);
        expect(abrirAviso.mock.calls[0][0]).toContain('red caída');
      });
    });
  });

  it('aviso compone el texto según la decisión', () => {
    const s = servicio();
    expect(s.aviso({ decision: 'confirmado' })).toContain('Confirmado');
    expect(s.aviso({ decision: 'corregido', texto: 'X' })).toContain('«X»');
    expect(s.aviso({ decision: 'respondido', texto: 'Y' })).toContain('Respuesta enviada: «Y»');
  });
});
