import { type ComponentFixture, TestBed } from '@angular/core/testing';

import ejemplo from '../../../../../../../../example/grafo.json';
import type { Grafo, IdEstado, Nodo } from '../../../../../../../grafo/index.ts';
import { BORDE } from '../visor/borde-estado';
import { PanelEstado } from './panel-estado';

const EJEMPLO = ejemplo as unknown as Grafo;

describe('PanelEstado', () => {
  let panel: ComponentFixture<PanelEstado>;
  let avisos: (readonly IdEstado[])[];

  async function abrir(grafo: Grafo, estados: IdEstado[]): Promise<void> {
    panel = TestBed.createComponent(PanelEstado);
    panel.componentRef.setInput('grafo', grafo);
    panel.componentRef.setInput('estados', estados);
    avisos = [];
    panel.componentInstance.estados.subscribe((marcados) => avisos.push(marcados));
    await panel.whenStable();
  }

  const filas = (): HTMLElement[] => [
    ...(panel.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('hc-check'),
  ];
  const control = (fila: HTMLElement): HTMLInputElement =>
    fila.querySelector('input') as HTMLInputElement;
  const nombre = (fila: HTMLElement): string | undefined =>
    control(fila).labels?.[0]?.textContent?.trim();
  const fila = (buscado: string): HTMLElement =>
    filas().find((f) => nombre(f) === buscado) as HTMLElement;

  it('tiene un check por estado, con su nombre, su número y si está marcado', async () => {
    await abrir(EJEMPLO, ['nuevo', 'cambiado', 'receta', 'borrado']);
    expect(
      filas().map((f) => [
        nombre(f),
        f.querySelector('.c-check__numero')?.textContent,
        control(f).checked,
      ]),
    ).toEqual([
      ['Nuevo', '25', true],
      ['Cambiado', '20', true],
      ['Receta repetida', '47', true],
      ['Sin cambios', '64', false],
    ]);
  });

  it('avisa de los que quedan marcados, sin tocar «Borrado» aunque no salga', async () => {
    await abrir(EJEMPLO, ['nuevo', 'cambiado', 'receta', 'borrado']);
    control(fila('Cambiado')).click();
    expect(avisos).toEqual([['nuevo', 'receta', 'borrado']]);
    control(fila('Sin cambios')).click();
    expect(avisos.at(-1)).toEqual(['nuevo', 'receta', 'borrado', 'igual']);
  });

  it('los números no cambian al quitar estados', async () => {
    await abrir(EJEMPLO, []);
    expect(fila('Nuevo').textContent).toContain('25');
  });

  it('la muestra lleva el color del grafo y el borde que tiene el rótulo en el mapa', async () => {
    const nodos = EJEMPLO.nodos.map((n, k): Nodo =>
      n.clase === 'fichero' && k % 2 ? { ...n, estado: 'borrado' } : n,
    );
    await abrir({ ...EJEMPLO, nodos }, []);
    expect(filas()).toHaveLength(EJEMPLO.estados.length);
    for (const { id, nombre, color } of EJEMPLO.estados) {
      const muestra = fila(nombre).querySelector('svg[muestra]');
      expect(muestra?.querySelector(`[fill="${color}"]`), nombre).not.toBeNull();
      const borde = muestra?.querySelector('[stroke-width]');
      expect(Number(borde?.getAttribute('stroke-width') ?? 0), nombre).toBe(BORDE[id].grosor);
      expect(borde?.getAttribute('stroke-dasharray') ?? null, nombre).toBe(BORDE[id].trazos);
    }
  });
});
