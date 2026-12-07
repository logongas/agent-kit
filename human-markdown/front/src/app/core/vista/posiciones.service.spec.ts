import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';

import { SpecJson } from '../../api/spec/spec.model';
import { VistaApi } from '../../api/vista/vista-api';
import { Especificacion } from '../spec/modelo';
import { SpecService } from '../spec/spec.service';
import { PosicionesService } from './posiciones.service';

type Posiciones = NonNullable<NonNullable<SpecJson['vista']>['posiciones']>;

function jsonCon(posiciones?: Posiciones): SpecJson {
  return {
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
    vista: posiciones ? { posiciones } : undefined,
  };
}

describe('PosicionesService', () => {
  const modelo = signal<Especificacion | null>(null);
  const anotarVersion = vi.fn();
  const guardarApi = vi.fn();
  const abrirAviso = vi.fn();

  function servicio(posiciones?: Posiciones): PosicionesService {
    modelo.set(new Especificacion(jsonCon(posiciones)));
    return TestBed.inject(PosicionesService);
  }

  beforeEach(() => {
    modelo.set(null);
    anotarVersion.mockReset();
    guardarApi.mockReset().mockResolvedValue({ version: 'v2' });
    abrirAviso.mockReset();
    TestBed.configureTestingModule({
      providers: [
        { provide: SpecService, useValue: { modelo, anotarVersion } },
        { provide: VistaApi, useValue: { guardar: guardarApi } },
        { provide: MatSnackBar, useValue: { open: abrirAviso } },
      ],
    });
  });

  it('no usa el almacenamiento del navegador (Storage): ni lo lee ni lo escribe', async () => {
    const leer = vi.spyOn(Storage.prototype, 'getItem');
    const escribir = vi.spyOn(Storage.prototype, 'setItem');
    try {
      const s = servicio({ a: { N: { x: 1, y: 1 } } });
      await s.guardar('b', { N: { x: 2, y: 2 } });
      await s.automatica('a');
      expect(leer).not.toHaveBeenCalled();
      expect(escribir).not.toHaveBeenCalled();
    } finally {
      leer.mockRestore();
      escribir.mockRestore();
    }
  });

  describe('posiciones (estado inicial)', () => {
    it('sin nada en la spec es null (colocación automática)', () => {
      expect(servicio().posiciones('diagramas-entidades')).toBeNull();
    });

    it('sin modelo es null', () => {
      expect(TestBed.inject(PosicionesService).posiciones('x')).toBeNull();
    });

    it('sale de vista.posiciones de la spec', () => {
      const s = servicio({ 'diagramas-entidades': { Cuenta: { x: 1, y: 2 } } });
      expect(s.posiciones('diagramas-entidades')).toEqual({ Cuenta: { x: 1, y: 2 } });
      expect(s.posiciones('otro')).toBeNull();
    });

    it('la clave puede llevar «/» (vista/segmento)', () => {
      const s = servicio({ 'diagramas-entidades/Cuentas': { A: { x: 3, y: 4 } } });
      expect(s.posiciones('diagramas-entidades/Cuentas')).toEqual({ A: { x: 3, y: 4 } });
    });

    it('cuando se recarga la spec, las posiciones se toman de la vista nueva', () => {
      const s = servicio({ a: { N: { x: 1, y: 1 } } });
      modelo.set(new Especificacion(jsonCon({ b: { N: { x: 2, y: 2 } } })));
      expect(s.posiciones('a')).toBeNull();
      expect(s.posiciones('b')).toEqual({ N: { x: 2, y: 2 } });
    });
  });

  describe('guardar', () => {
    it('redondea x e y, las recuerda y las manda con un PATCH de vista.posiciones', async () => {
      const s = servicio();
      await s.guardar('diagramas-pantallas', {
        'P-01': { x: 10.4, y: 20.5 },
        'P-02': { x: -0.6, y: 99.49 },
      });
      const esperado = { 'P-01': { x: 10, y: 21 }, 'P-02': { x: -1, y: 99 } };
      expect(s.posiciones('diagramas-pantallas')).toEqual(esperado);
      expect(guardarApi).toHaveBeenCalledTimes(1);
      expect(guardarApi).toHaveBeenCalledWith({ posiciones: { 'diagramas-pantallas': esperado } });
    });

    it('se ven al momento, sin esperar al back', () => {
      const s = servicio();
      guardarApi.mockReturnValue(new Promise(() => undefined));
      void s.guardar('a', { N: { x: 1, y: 2 } });
      expect(s.posiciones('a')).toEqual({ N: { x: 1, y: 2 } });
    });

    it('anota la versión que devuelve el back, una sola vez', async () => {
      const s = servicio();
      guardarApi.mockResolvedValue({ version: 'v7' });
      await s.guardar('a', { N: { x: 1, y: 1 } });
      expect(anotarVersion.mock.calls).toEqual([['v7']]);
    });

    it('lo guardado pisa lo de la spec', async () => {
      const s = servicio({ d: { A: { x: 1, y: 1 } } });
      await s.guardar('d', { A: { x: 5, y: 5 } });
      expect(s.posiciones('d')).toEqual({ A: { x: 5, y: 5 } });
    });

    it('guardar un diagrama no toca los demás ni los manda', async () => {
      const s = servicio({ z: { N: { x: 9, y: 9 } } });
      await s.guardar('a', { N: { x: 1, y: 1 } });
      await s.guardar('b', { N: { x: 2, y: 2 } });
      expect(s.posiciones('a')).toEqual({ N: { x: 1, y: 1 } });
      expect(s.posiciones('b')).toEqual({ N: { x: 2, y: 2 } });
      expect(s.posiciones('z')).toEqual({ N: { x: 9, y: 9 } });
      expect(guardarApi.mock.calls.map((c) => Object.keys(c[0].posiciones))).toEqual([
        ['a'],
        ['b'],
      ]);
    });

    it('no muta la spec', async () => {
      const s = servicio({ a: { N: { x: 1, y: 1 } } });
      await s.guardar('a', { N: { x: 9, y: 9 } });
      expect(modelo()!.vista.posiciones).toEqual({ a: { N: { x: 1, y: 1 } } });
    });

    it('sin modelo no manda nada', async () => {
      const s = TestBed.inject(PosicionesService);
      await s.guardar('a', { N: { x: 1, y: 1 } });
      expect(guardarApi).not.toHaveBeenCalled();
    });

    it('dos gestos seguidos se mandan en orden, uno después de otro', async () => {
      const s = servicio();
      const orden: string[] = [];
      let liberar!: () => void;
      guardarApi.mockImplementation(
        async (c: { posiciones: Record<string, Posiciones[string]> }) => {
          orden.push(`inicio ${c.posiciones['a']!['N'].x}`);
          if (orden.length === 1) await new Promise<void>((r) => (liberar = r));
          orden.push(`fin ${c.posiciones['a']!['N'].x}`);
          return { version: 'v' };
        },
      );
      const p1 = s.guardar('a', { N: { x: 1, y: 0 } });
      const p2 = s.guardar('a', { N: { x: 2, y: 0 } });
      await Promise.resolve();
      await Promise.resolve();
      expect(orden).toEqual(['inicio 1']);
      liberar();
      await Promise.all([p1, p2]);
      expect(orden).toEqual(['inicio 1', 'fin 1', 'inicio 2', 'fin 2']);
    });

    describe('si el guardado falla', () => {
      const falla = () =>
        guardarApi.mockRejectedValue(
          new HttpErrorResponse({
            status: 500,
            statusText: 'Error',
            error: { mensajes: ['Disco lleno'] },
          }),
        );

      it('avisa con el mensaje del error, no anota versión y las posiciones locales se quedan', async () => {
        const s = servicio();
        falla();
        await s.guardar('a', { N: { x: 1, y: 2 } });
        expect(s.posiciones('a')).toEqual({ N: { x: 1, y: 2 } });
        expect(anotarVersion).not.toHaveBeenCalled();
        expect(abrirAviso).toHaveBeenCalledTimes(1);
        expect(abrirAviso.mock.calls[0][0]).toContain('Disco lleno');
      });

      it('un fallo no impide que se guarde el siguiente gesto', async () => {
        const s = servicio();
        falla();
        await s.guardar('a', { N: { x: 1, y: 1 } });
        guardarApi.mockResolvedValue({ version: 'v5' });
        await s.guardar('a', { N: { x: 2, y: 2 } });
        expect(guardarApi).toHaveBeenLastCalledWith({ posiciones: { a: { N: { x: 2, y: 2 } } } });
        expect(anotarVersion).toHaveBeenCalledWith('v5');
      });
    });
  });

  describe('automatica y personalizada', () => {
    it('automatica manda null para ese diagrama, una sola vez, y anota la versión', async () => {
      const s = servicio({ d: { A: { x: 1, y: 1 } } });
      expect(s.personalizada('d')).toBe(true);
      await s.automatica('d');
      expect(s.posiciones('d')).toBeNull();
      expect(s.personalizada('d')).toBe(false);
      expect(guardarApi).toHaveBeenCalledTimes(1);
      expect(guardarApi).toHaveBeenCalledWith({ posiciones: { d: null } });
      expect(anotarVersion).toHaveBeenCalledWith('v2');
    });

    it('automatica no toca los demás diagramas', async () => {
      const s = servicio({ a: { N: { x: 1, y: 1 } }, b: { N: { x: 2, y: 2 } } });
      await s.automatica('a');
      expect(s.posiciones('b')).toEqual({ N: { x: 2, y: 2 } });
    });

    it('si automatica falla, avisa y se queda en automática', async () => {
      const s = servicio({ d: { A: { x: 1, y: 1 } } });
      guardarApi.mockRejectedValue(new Error('red caída'));
      await s.automatica('d');
      expect(s.posiciones('d')).toBeNull();
      expect(abrirAviso.mock.calls[0][0]).toContain('red caída');
    });

    it('personalizada es false sin posiciones y true con alguna', async () => {
      const s = servicio();
      expect(s.personalizada('d')).toBe(false);
      await s.guardar('d', { A: { x: 1, y: 1 } });
      expect(s.personalizada('d')).toBe(true);
    });

    it('personalizada es false con un {} guardado', async () => {
      const s = servicio();
      await s.guardar('d', {});
      expect(s.personalizada('d')).toBe(false);
    });

    it('personalizada es true si solo hay lo de la spec', () => {
      expect(servicio({ d: { A: { x: 1, y: 1 } } }).personalizada('d')).toBe(true);
    });
  });
});
