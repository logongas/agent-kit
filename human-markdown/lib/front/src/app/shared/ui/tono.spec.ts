import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Aviso } from './componentes/aviso/aviso';
import { Chip } from './componentes/chip/chip';
import { Contador } from './componentes/contador/contador';
import { EtiquetaSeccion } from './componentes/etiqueta-seccion/etiqueta-seccion';
import { Llamada } from './componentes/llamada/llamada';
import { Punto } from './componentes/punto/punto';
import { Tono } from './tono';

/** Cada clave obliga a que la lista cubra todos los valores de `Tono`. */
const TONOS_POR_CLAVE = { neutro: true, acento: true, peligro: true, exito: true, aviso: true, oscuro: true } satisfies Record<Tono, true>;
const TONOS = Object.keys(TONOS_POR_CLAVE) as Tono[];

describe('Tono · clase modificador --<tono>', () => {
  const componentes: [string, Type<unknown>, string, Record<string, unknown>][] = [
    ['chip', Chip, 'c-chip', {}],
    ['contador', Contador, 'c-contador', { valor: 3 }],
    ['punto', Punto, 'c-punto', {}],
    ['aviso', Aviso, 'c-aviso', {}],
    ['llamada', Llamada, 'c-llamada', {}],
    ['etiqueta-seccion', EtiquetaSeccion, 'c-etiqueta-seccion', {}],
  ];

  it('la lista de tonos del test no está vacía', () => {
    expect(TONOS.length).toBe(6);
  });

  describe.each(componentes)('%s', (_nombre, componente, base, entradas) => {
    async function crear(tono: Tono) {
      await TestBed.configureTestingModule({ imports: [componente] }).compileComponents();
      const fixture = TestBed.createComponent(componente);
      for (const [clave, valor] of Object.entries(entradas)) fixture.componentRef.setInput(clave, valor);
      fixture.componentRef.setInput('tono', tono);
      await fixture.whenStable();
      return (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`.${base}`)!;
    }

    it.each(TONOS)('con tono %s pone la clase del tono y ninguna de otro', async (tono) => {
      const el = await crear(tono);
      expect(el.classList.contains(`${base}--${tono}`)).toBe(true);
      for (const otro of TONOS.filter((t) => t !== tono)) {
        expect(el.classList.contains(`${base}--${otro}`)).toBe(false);
      }
    });
  });
});
