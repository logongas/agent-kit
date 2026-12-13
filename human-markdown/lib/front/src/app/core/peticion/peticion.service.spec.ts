import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { mensajesError } from '../../api/api';
import { AgenteApi } from '../../api/agente/agente-api';
import { PeticionApi } from '../../api/peticion/peticion-api';
import { PeticionService } from './peticion.service';

describe('PeticionService', () => {
  const enviar = vi.fn();
  const leer = vi.fn();

  function servicio(): PeticionService {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: PeticionApi, useValue: { enviar } },
        { provide: AgenteApi, useValue: { leer } },
      ],
    });
    return TestBed.inject(PeticionService);
  }

  beforeEach(() => {
    enviar.mockReset();
    leer.mockReset();
    leer.mockResolvedValue({ panel: 'w11:p2' });
    enviar.mockResolvedValue({});
    document.title = 'Explorador';
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('panel y cargarAgente', () => {
    it('vacío mientras no se haya leído el agente, sin pedirlo al back', () => {
      expect(servicio().panel()).toBe('');
      expect(leer).not.toHaveBeenCalled();
    });

    it('cargarAgente lee el agente del back, lo devuelve y lo expone en panel', async () => {
      const s = servicio();
      expect(await s.cargarAgente()).toEqual({ panel: 'w11:p2' });
      expect(s.panel()).toBe('w11:p2');
      expect(leer).toHaveBeenCalledTimes(1);
    });

    it('una nueva lectura actualiza el panel', async () => {
      const s = servicio();
      await s.cargarAgente();
      leer.mockResolvedValue({ panel: 'w1:p3' });
      await s.cargarAgente();
      expect(s.panel()).toBe('w1:p3');
    });

    it('si falla propaga el error y no cambia el panel', async () => {
      const s = servicio();
      await s.cargarAgente();
      const error = new Error('sin back');
      leer.mockRejectedValue(error);
      await expect(s.cargarAgente()).rejects.toBe(error);
      expect(s.panel()).toBe('w11:p2');
    });
  });

  describe('mensaje', () => {
    it('lleva el título del documento, la url del router, el contexto y el texto', () => {
      const m = servicio().mensaje(['vista «Inicio»', 'regla VAL-01'], ' Cambia esto ');
      expect(m).toContain('«Explorador»');
      expect(m.split('\n')[0]).toContain('(/)');
      expect(m).toContain('Dónde: vista «Inicio» › regla VAL-01');
      expect(m.endsWith('Petición: Cambia esto')).toBe(true);
    });
  });

  describe('enviar', () => {
    it('manda solo el mensaje completo a PeticionApi y devuelve su respuesta', async () => {
      enviar.mockResolvedValue({ aviso: 'ok' });
      const s = servicio();
      await s.cargarAgente();
      const r = await s.enviar(['vista «Inicio»'], 'Hola');
      expect(r).toEqual({ aviso: 'ok' });
      expect(enviar).toHaveBeenCalledTimes(1);
      expect(enviar).toHaveBeenCalledWith({ mensaje: s.mensaje(['vista «Inicio»'], 'Hola') });
    });

    it('el cuerpo no lleva panel (lo fija el arranque del back), ni siquiera con el agente leído', async () => {
      const s = servicio();
      await s.cargarAgente();
      await s.enviar(['vista «Inicio»'], 'Hola');
      expect(Object.keys(enviar.mock.calls[0][0])).toEqual(['mensaje']);
    });

    it('si falla propaga el error y no cambia el panel', async () => {
      const error = new Error('herdr rechaza');
      enviar.mockRejectedValue(error);
      const s = servicio();
      await s.cargarAgente();
      await expect(s.enviar(['vista «Inicio»'], 'Hola')).rejects.toBe(error);
      expect(s.panel()).toBe('w11:p2');
    });

    it('un 409 o un 502 llegan tal cual para enseñar sus mensajes', async () => {
      const conflicto = new HttpErrorResponse({
        status: 409,
        error: { mensajes: ['El agente espera un permiso'] },
      });
      enviar.mockRejectedValueOnce(conflicto);
      const s = servicio();
      await expect(s.enviar(['v'], 't')).rejects.toBe(conflicto);
      expect(mensajesError(conflicto)).toEqual(['El agente espera un permiso']);
      const pasarela = new HttpErrorResponse({
        status: 502,
        error: { mensajes: ['herdr: fallo'] },
      });
      enviar.mockRejectedValueOnce(pasarela);
      await expect(s.enviar(['v'], 't')).rejects.toBe(pasarela);
      expect(mensajesError(pasarela)).toEqual(['herdr: fallo']);
    });

    it('enviar no lee el agente por sí solo', async () => {
      const s = servicio();
      await s.enviar(['v'], 't');
      expect(leer).not.toHaveBeenCalled();
      expect(s.panel()).toBe('');
    });
  });
});
