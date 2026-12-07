import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { colorProgreso } from '../../progreso-color';
import { ProgresoRueda } from './progreso-rueda';

const CIRCUNFERENCIA = 2 * Math.PI * 40;

async function crear(entradas: Record<string, unknown>) {
  await TestBed.configureTestingModule({ imports: [ProgresoRueda] }).compileComponents();
  const fixture = TestBed.createComponent(ProgresoRueda);
  for (const [nombre, valor] of Object.entries(entradas)) fixture.componentRef.setInput(nombre, valor);
  await fixture.whenStable();
  const host = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    host,
    rueda: host.querySelector<HTMLElement>('.c-progreso-rueda')!,
    centro: host.querySelector<HTMLElement>('.c-progreso-rueda__centro')!,
    arco: host.querySelector<SVGCircleElement>('.c-progreso-rueda__arco'),
    pista: host.querySelector<SVGCircleElement>('.c-progreso-rueda__pista')!,
  };
}

describe('ProgresoRueda', () => {
  it('se crea', async () => {
    const { fixture } = await crear({ valor: 3, total: 12 });
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('el centro enseña lo que falta (total - valor), no lo hecho', async () => {
    const { centro } = await crear({ valor: 3, total: 12 });
    expect(centro.textContent!.trim()).toBe('9');
  });

  it('enseña ✓ cuando no falta nada', async () => {
    const { centro } = await crear({ valor: 12, total: 12 });
    expect(centro.textContent!.trim()).toBe('✓');
  });

  it('con total 0 enseña 0 (no ✓) y no hay NaN', async () => {
    const { centro, host } = await crear({ valor: 0, total: 0 });
    expect(centro.textContent!.trim()).toBe('0');
    expect(host.innerHTML).not.toContain('NaN');
  });

  it('no enseña números negativos si el valor supera el total', async () => {
    const { centro } = await crear({ valor: 15, total: 12 });
    expect(centro.textContent!.trim()).toBe('✓');
  });

  it('no pinta el arco con valor 0, pero sí la pista', async () => {
    const { arco, pista } = await crear({ valor: 0, total: 12 });
    expect(arco).toBeNull();
    expect(pista).not.toBeNull();
  });

  it('el arco es proporcional a valor/total sobre la circunferencia', async () => {
    const { arco } = await crear({ valor: 3, total: 12 });
    expect(arco).not.toBeNull();
    const [relleno, total] = arco!.getAttribute('stroke-dasharray')!.split(' ').map(Number);
    expect(total).toBeCloseTo(CIRCUNFERENCIA, 6);
    expect(relleno).toBeCloseTo(CIRCUNFERENCIA / 4, 6);
  });

  it('el arco completo cubre toda la circunferencia', async () => {
    const { arco } = await crear({ valor: 5, total: 5 });
    const [relleno, total] = arco!.getAttribute('stroke-dasharray')!.split(' ').map(Number);
    expect(relleno).toBeCloseTo(total, 6);
  });

  it('el arco arranca arriba (girado -90) y con trazo redondeado', async () => {
    const { arco } = await crear({ valor: 1, total: 4 });
    expect(arco!.getAttribute('transform')).toBe('rotate(-90 50 50)');
    expect(arco!.getAttribute('stroke-linecap')).toBe('round');
  });

  it('usa colorProgreso: trazo en el arco y en el número, pista en el fondo', async () => {
    const { arco, pista, centro } = await crear({ valor: 6, total: 12 });
    const color = colorProgreso(6, 12);
    expect(arco!.getAttribute('stroke')).toBe(color.trazo);
    expect(pista.getAttribute('stroke')).toBe(color.pista);
    expect(centro.style.color).toBe(toRgb(color.trazo, 'color'));
  });

  it('aria-label: «faltan X de N» y «las N revisadas»', async () => {
    const parcial = await crear({ valor: 3, total: 12 });
    expect(parcial.rueda.getAttribute('role')).toBe('img');
    expect(parcial.rueda.getAttribute('aria-label')).toBe('faltan 9 de 12');
    TestBed.resetTestingModule();
    const completa = await crear({ valor: 12, total: 12 });
    expect(completa.rueda.getAttribute('aria-label')).toBe('las 12 revisadas');
  });

  it('el título sustituye al aria-label por defecto', async () => {
    const { rueda } = await crear({ valor: 3, total: 12, titulo: 'Requisitos' });
    expect(rueda.getAttribute('aria-label')).toBe('Requisitos');
    expect(rueda.getAttribute('title')).toBe('Requisitos');
  });

  it('con tamano grande añade el modificador', async () => {
    const normal = await crear({ valor: 1, total: 2 });
    expect(normal.rueda.classList.contains('c-progreso-rueda--grande')).toBe(false);
    TestBed.resetTestingModule();
    const grande = await crear({ valor: 1, total: 2, tamano: 'grande' });
    expect(grande.rueda.classList.contains('c-progreso-rueda--grande')).toBe(true);
  });

  it('actualiza el centro y el arco al cambiar el valor', async () => {
    const { fixture, centro, host } = await crear({ valor: 0, total: 4 });
    expect(centro.textContent!.trim()).toBe('4');
    fixture.componentRef.setInput('valor', 2);
    await fixture.whenStable();
    expect(centro.textContent!.trim()).toBe('2');
    expect(host.querySelector('.c-progreso-rueda__arco')).not.toBeNull();
  });
});

@Component({
  imports: [ProgresoRueda],
  template: `<mlt-progreso-rueda [valor]="1" [total]="4"><b class="propio">Hola</b></mlt-progreso-rueda>`,
})
class Anfitrion {}

describe('ProgresoRueda con contenido proyectado', () => {
  it('el centro proyectado sustituye al número', async () => {
    await TestBed.configureTestingModule({ imports: [Anfitrion] }).compileComponents();
    const fixture = TestBed.createComponent(Anfitrion);
    await fixture.whenStable();
    const centro = (fixture.nativeElement as HTMLElement).querySelector('.c-progreso-rueda__centro')!;
    expect(centro.querySelector('.propio')).not.toBeNull();
    expect(centro.textContent!.trim()).toBe('Hola');
  });
});

/** jsdom normaliza los colores `hsl(...)` de `style` a `rgb(...)`; se compara pasando el esperado por el mismo camino. */
function toRgb(color: string, propiedad: 'color' | 'backgroundColor'): string {
  const el = document.createElement('div');
  el.style[propiedad] = color;
  return el.style[propiedad];
}
