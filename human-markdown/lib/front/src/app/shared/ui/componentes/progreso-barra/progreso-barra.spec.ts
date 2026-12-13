import { TestBed } from '@angular/core/testing';

import { colorProgreso } from '../../progreso-color';
import { ProgresoRueda } from '../progreso-rueda/progreso-rueda';
import { ProgresoBarra } from './progreso-barra';

async function crear(entradas: Record<string, unknown>) {
  await TestBed.configureTestingModule({ imports: [ProgresoBarra] }).compileComponents();
  const fixture = TestBed.createComponent(ProgresoBarra);
  for (const [nombre, valor] of Object.entries(entradas)) fixture.componentRef.setInput(nombre, valor);
  await fixture.whenStable();
  const host = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    host,
    pista: host.querySelector<HTMLElement>('.c-progreso-barra__pista')!,
    relleno: host.querySelector<HTMLElement>('.c-progreso-barra__relleno')!,
  };
}

describe('ProgresoBarra', () => {
  it('se crea', async () => {
    const { fixture } = await crear({ valor: 3, total: 12 });
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('el relleno mide valor/total del ancho', async () => {
    const { relleno } = await crear({ valor: 3, total: 12 });
    expect(relleno.style.width).toBe('25%');
  });

  it('la barra llena mide el 100 %', async () => {
    const { relleno } = await crear({ valor: 8, total: 8 });
    expect(relleno.style.width).toBe('100%');
  });

  it('con total 0 el relleno mide 0 % y no hay NaN', async () => {
    const { relleno, pista } = await crear({ valor: 0, total: 0 });
    expect(relleno.style.width).toBe('0%');
    expect(pista.getAttribute('aria-valuenow')).toBe('0');
    expect(pista.getAttribute('aria-valuemax')).toBe('0');
    expect(pista.outerHTML).not.toContain('NaN');
  });

  it('no pasa del 100 % si el valor supera el total', async () => {
    const { relleno } = await crear({ valor: 15, total: 10 });
    expect(relleno.style.width).toBe('100%');
  });

  it('expone el progreso con role progressbar y atributos aria', async () => {
    const { pista } = await crear({ valor: 3, total: 12 });
    expect(pista.getAttribute('role')).toBe('progressbar');
    expect(pista.getAttribute('aria-valuemin')).toBe('0');
    expect(pista.getAttribute('aria-valuemax')).toBe('12');
    expect(pista.getAttribute('aria-valuenow')).toBe('3');
  });

  it('el título va en aria-label y en title; sin título no hay ninguno', async () => {
    const con = await crear({ valor: 1, total: 2, titulo: 'Avance total' });
    expect(con.pista.getAttribute('aria-label')).toBe('Avance total');
    expect(con.pista.getAttribute('title')).toBe('Avance total');
    TestBed.resetTestingModule();
    const sin = await crear({ valor: 1, total: 2 });
    expect(sin.pista.hasAttribute('aria-label')).toBe(false);
    expect(sin.pista.hasAttribute('title')).toBe(false);
  });

  it('pinta el relleno con el trazo y la pista con la pista de colorProgreso', async () => {
    const { relleno, pista } = await crear({ valor: 6, total: 12 });
    const color = colorProgreso(6, 12);
    expect(relleno.style.backgroundColor).toBe(toRgb(color.trazo));
    expect(pista.style.backgroundColor).toBe(toRgb(color.pista));
  });

  it('actualiza ancho y color al cambiar el valor', async () => {
    const { fixture, relleno } = await crear({ valor: 0, total: 10 });
    expect(relleno.style.width).toBe('0%');
    fixture.componentRef.setInput('valor', 10);
    await fixture.whenStable();
    expect(relleno.style.width).toBe('100%');
    expect(relleno.style.backgroundColor).toBe(toRgb(colorProgreso(10, 10).trazo));
  });

  it('con alto grande añade el modificador', async () => {
    const normal = await crear({ valor: 1, total: 2 });
    expect(normal.host.querySelector('.c-progreso-barra--grande')).toBeNull();
    TestBed.resetTestingModule();
    const grande = await crear({ valor: 1, total: 2, alto: 'grande' });
    expect(grande.host.querySelector('.c-progreso-barra--grande')).not.toBeNull();
  });

  it('tiene el mismo color que la rueda con los mismos datos', async () => {
    const barra = await crear({ valor: 7, total: 9 });
    const colorBarra = barra.relleno.style.backgroundColor;
    const pistaBarra = barra.pista.style.backgroundColor;
    TestBed.resetTestingModule();

    await TestBed.configureTestingModule({ imports: [ProgresoRueda] }).compileComponents();
    const rueda = TestBed.createComponent(ProgresoRueda);
    rueda.componentRef.setInput('valor', 7);
    rueda.componentRef.setInput('total', 9);
    await rueda.whenStable();
    const el = rueda.nativeElement as HTMLElement;
    const arco = el.querySelector('.c-progreso-rueda__arco')!;
    const fondo = el.querySelector('.c-progreso-rueda__pista')!;
    expect(colorBarra).toBe(toRgb(arco.getAttribute('stroke')!));
    expect(pistaBarra).toBe(toRgb(fondo.getAttribute('stroke')!));
  });
});

/** jsdom normaliza los colores `hsl(...)` de `style` a `rgb(...)`; se compara pasando el esperado por el mismo camino. */
function toRgb(color: string): string {
  const el = document.createElement('div');
  el.style.backgroundColor = color;
  return el.style.backgroundColor;
}
