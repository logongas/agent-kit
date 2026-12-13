import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sinLineas } from '../../../../test/helpers/sin-lineas.js';
import { parseSpec } from '../parse-spec.js';

const FIXTURES = join(
  import.meta.dirname,
  '../../../../test/fixtures/banco-cuentas',
);
const MD = readFileSync(join(FIXTURES, 'spec.md'), 'utf8');

/**
 * Modelo de actores, entidades, acciones, casos de uso, escenarios, estados,
 * diagramas, breadboard y pantallas del fixture tal como lo da `parseSpec` de
 * `hs-core.js` del prototipo (sin `_txt` ni `_bbTxt`, y sin el `affs` que
 * `indexModel` añade a cada pantalla al fusionarla con el breadboard); se
 * calculó una vez con el prototipo y se guardó en `prototipo-bloques.json`.
 */
const PROTOTIPO = JSON.parse(
  readFileSync(join(FIXTURES, 'prototipo-bloques.json'), 'utf8'),
) as {
  actores: unknown[];
  entidades: unknown[];
  acciones: unknown[];
  casos: unknown[];
  escenarios: unknown[];
  estados: unknown[];
  diagramas: { entidades: unknown[]; pantallas: unknown[] };
  breadboard: unknown[];
  pantallas: unknown[];
};

describe('banco-cuentas completo con el registro por defecto de parseSpec', () => {
  const { modelo, errores } = parseSpec(MD);

  it('se convierte entero sin errores', () => {
    expect(errores).toEqual([]);
  });

  it('lee 4 actores, 6 entidades y 14 acciones', () => {
    expect(modelo.actores).toHaveLength(4);
    expect(modelo.entidades).toHaveLength(6);
    expect(modelo.acciones).toHaveLength(14);
  });

  it('lee 8 casos de uso, 24 escenarios y 2 diagramas de estados', () => {
    expect(modelo.casos).toHaveLength(8);
    expect(modelo.escenarios).toHaveLength(24);
    expect(modelo.estados).toHaveLength(2);
  });

  it('los actores coinciden con los del prototipo', () => {
    expect(sinLineas(modelo.actores)).toEqual(PROTOTIPO.actores);
  });

  it('las entidades coinciden con las del prototipo', () => {
    expect(sinLineas(modelo.entidades)).toEqual(PROTOTIPO.entidades);
  });

  it('las acciones coinciden con las del prototipo', () => {
    expect(sinLineas(modelo.acciones)).toEqual(PROTOTIPO.acciones);
  });

  it('los casos de uso coinciden con los del prototipo', () => {
    expect(sinLineas(modelo.casos)).toEqual(PROTOTIPO.casos);
  });

  it('los escenarios coinciden con los del prototipo', () => {
    expect(sinLineas(modelo.escenarios)).toEqual(PROTOTIPO.escenarios);
  });

  it('los diagramas de estados coinciden con los del prototipo', () => {
    expect(sinLineas(modelo.estados)).toEqual(PROTOTIPO.estados);
  });

  it('lee 2 diagramas de entidades, 3 de pantallas, 8 pantallas de breadboard y 8 wireframes', () => {
    expect(modelo.diagramas.entidades).toHaveLength(2);
    expect(modelo.diagramas.pantallas).toHaveLength(3);
    expect(modelo.breadboard).toHaveLength(8);
    expect(modelo.pantallas).toHaveLength(8);
  });

  it('los diagramas de entidades y de pantallas coinciden con los del prototipo', () => {
    expect(sinLineas(modelo.diagramas)).toEqual(PROTOTIPO.diagramas);
  });

  it('el breadboard coincide con el del prototipo', () => {
    expect(sinLineas(modelo.breadboard)).toEqual(PROTOTIPO.breadboard);
  });

  it('las pantallas (wireframes) coinciden con las del prototipo', () => {
    // `acciones` (acciones de pantalla) no existía en el prototipo
    const sinAcciones = modelo.pantallas.map((p) =>
      Object.fromEntries(Object.entries(p).filter(([k]) => k !== 'acciones')),
    );
    expect(sinLineas(sinAcciones)).toEqual(PROTOTIPO.pantallas);
  });

  it('todo escenario apunta a un caso de uso que existe', () => {
    const casos = new Set((modelo.casos as { id: string }[]).map((c) => c.id));
    for (const e of modelo.escenarios as { id: string; caso: string }[])
      expect(casos, e.id).toContain(e.caso);
  });

  it('las claves de las acciones son Entidad.Nombre y no se repiten', () => {
    const claves = (modelo.acciones as { key: string }[]).map((a) => a.key);
    expect(new Set(claves).size).toBe(14);
    expect(claves).toContain('Cuenta.Cerrar');
    expect(claves).toContain('Retencion.Cobrar');
    expect(claves).toContain('Tarjeta.Leer');
  });

  it('cada entidad tiene sus RES y CC y cada acción sus VAL y RN en el nivel correcto', () => {
    const cuenta = (
      modelo.entidades as {
        nombre: string;
        restricciones: unknown[];
        calculados: unknown[];
      }[]
    ).find((e) => e.nombre === 'Cuenta');
    expect(cuenta?.restricciones).toHaveLength(2);
    expect(cuenta?.calculados).toHaveLength(5);
    const cerrar = (
      modelo.acciones as { key: string; valida: unknown[]; hace: unknown[] }[]
    ).find((a) => a.key === 'Cuenta.Cerrar');
    expect(cerrar?.valida).toHaveLength(3);
    expect(cerrar?.hace).toHaveLength(1);
  });
});
