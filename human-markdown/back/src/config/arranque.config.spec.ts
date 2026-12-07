import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import {
  ArranqueConfigError,
  FRONT_POR_DEFECTO,
  cargarArranqueConfig,
} from './arranque.config.js';

describe('cargarArranqueConfig', () => {
  let carpeta: string;
  let spec: string;

  beforeAll(() => {
    carpeta = mkdtempSync(join(tmpdir(), 'hm-config-'));
    spec = join(carpeta, 'spec.json');
    writeFileSync(spec, '{}');
  });

  afterAll(() => {
    rmSync(carpeta, { recursive: true, force: true });
  });

  function mensajesDeError(env: Record<string, string | undefined>): string[] {
    try {
      cargarArranqueConfig(env);
    } catch (error) {
      expect(error).toBeInstanceOf(ArranqueConfigError);
      return (error as ArranqueConfigError).mensajes;
    }
    throw new Error('Se esperaba un ArranqueConfigError');
  }

  it('una configuración válida con todos los valores', () => {
    const config = cargarArranqueConfig({
      HM_SPEC: spec,
      HM_PANEL: 'w1:p1',
      HM_PORT: '4567',
      HM_TOKEN: 'mi-token',
      HM_FRONT: carpeta,
    });

    expect(config).toMatchObject({
      spec,
      panel: 'w1:p1',
      port: 4567,
      token: 'mi-token',
      front: carpeta,
    });
  });

  it('aplica los valores por defecto: puerto 3000, token aleatorio y front en back/public/browser', () => {
    const config = cargarArranqueConfig({ HM_SPEC: spec, HM_PANEL: 'w1:p1' });

    expect(config.port).toBe(3000);
    expect(config.front).toBe(FRONT_POR_DEFECTO);
    expect(config.front).toBe(
      resolve(import.meta.dirname, '..', '..', 'public', 'browser'),
    );
    expect(isAbsolute(config.front)).toBe(true);
    expect(config.token).toMatch(/^[0-9a-f]{64}$/);
  });

  it('genera un token distinto en cada carga si falta HM_TOKEN', () => {
    const env = { HM_SPEC: spec, HM_PANEL: 'w1:p1' };

    expect(cargarArranqueConfig(env).token).not.toBe(
      cargarArranqueConfig(env).token,
    );
  });

  it('las variables opcionales vacías cuentan como no puestas', () => {
    const config = cargarArranqueConfig({
      HM_SPEC: spec,
      HM_PANEL: 'w1:p1',
      HM_PORT: '',
      HM_TOKEN: '',
      HM_FRONT: '',
    });

    expect(config.port).toBe(3000);
    expect(config.token).toHaveLength(64);
    expect(config.front).toBe(FRONT_POR_DEFECTO);
  });

  it('resuelve HM_SPEC relativa a una ruta absoluta', () => {
    const relativa = join(
      carpeta,
      '..',
      carpeta.split('/').pop()!,
      'spec.json',
    );

    const config = cargarArranqueConfig({
      HM_SPEC: relativa,
      HM_PANEL: 'w1:p1',
    });

    expect(config.spec).toBe(spec);
  });

  it('falta HM_SPEC: error que la nombra', () => {
    const mensajes = mensajesDeError({ HM_PANEL: 'w1:p1' });

    expect(mensajes).toHaveLength(1);
    expect(mensajes[0]).toMatch(/^HM_SPEC: obligatoria/);
  });

  it('HM_SPEC vacía: error que la nombra', () => {
    const mensajes = mensajesDeError({ HM_SPEC: '', HM_PANEL: 'w1:p1' });

    expect(mensajes).toHaveLength(1);
    expect(mensajes[0]).toMatch(/^HM_SPEC: obligatoria/);
  });

  it('spec inexistente: error con la ruta', () => {
    const inexistente = join(carpeta, 'no-existe.json');

    const mensajes = mensajesDeError({
      HM_SPEC: inexistente,
      HM_PANEL: 'w1:p1',
    });

    expect(mensajes).toEqual([`HM_SPEC: no existe el fichero ${inexistente}`]);
  });

  it('HM_SPEC que es una carpeta: error', () => {
    const mensajes = mensajesDeError({ HM_SPEC: carpeta, HM_PANEL: 'w1:p1' });

    expect(mensajes[0]).toMatch(/^HM_SPEC: no existe el fichero/);
  });

  it('falta HM_PANEL o está en blanco: error que la nombra', () => {
    for (const panel of [undefined, '', '   ']) {
      const mensajes = mensajesDeError({ HM_SPEC: spec, HM_PANEL: panel });

      expect(mensajes).toHaveLength(1);
      expect(mensajes[0]).toMatch(/^HM_PANEL: obligatoria/);
    }
  });

  it.each(['0', '65536', '-1', '3000.5', 'abc', '30 00'])(
    'puerto inválido %j: error que nombra HM_PORT',
    (puerto) => {
      const mensajes = mensajesDeError({
        HM_SPEC: spec,
        HM_PANEL: 'w1:p1',
        HM_PORT: puerto,
      });

      expect(mensajes).toHaveLength(1);
      expect(mensajes[0]).toMatch(/^HM_PORT: /);
    },
  );

  it.each([
    ['1', 1],
    ['65535', 65535],
  ])('puerto límite %s es válido', (texto, esperado) => {
    const config = cargarArranqueConfig({
      HM_SPEC: spec,
      HM_PANEL: 'w1:p1',
      HM_PORT: texto,
    });

    expect(config.port).toBe(esperado);
  });

  it('con varios errores da un mensaje por variable', () => {
    const mensajes = mensajesDeError({ HM_PORT: '0' });

    expect(mensajes.map((m) => m.split(':')[0]).sort()).toEqual([
      'HM_PANEL',
      'HM_PORT',
      'HM_SPEC',
    ]);
  });
});
