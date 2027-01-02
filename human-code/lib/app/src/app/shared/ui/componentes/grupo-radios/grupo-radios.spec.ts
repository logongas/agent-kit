import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { GrupoRadios, type OpcionRadio } from './grupo-radios';

const OPCIONES: OpcionRadio[] = [
  { valor: 'lineas', nombre: 'Líneas' },
  { valor: 'todas', nombre: 'Todas' },
  { valor: 'cc', nombre: 'CC', apagada: true, nota: 'más adelante' },
];

describe('GrupoRadios', () => {
  let grupo: ComponentFixture<GrupoRadios>;

  beforeEach(async () => {
    grupo = TestBed.createComponent<GrupoRadios>(GrupoRadios);
    grupo.componentRef.setInput('nombre', 'Altura');
    grupo.componentRef.setInput('opciones', OPCIONES);
    grupo.componentRef.setInput('elegido', 'lineas');
    await grupo.whenStable();
  });

  const pagina = (): HTMLElement => grupo.nativeElement as HTMLElement;
  const radios = (): HTMLInputElement[] => [...pagina().querySelectorAll('input')];
  const elegidos = (): boolean[] => radios().map(({ checked }) => checked);

  it('tiene nombre y pinta las opciones en su orden, con la elegida', () => {
    expect(pagina().querySelector('[role="radiogroup"]')?.getAttribute('aria-label')).toBe(
      'Altura',
    );
    expect(radios().map(({ labels }) => labels?.[0]?.textContent?.trim())).toEqual([
      'Líneas',
      'Todas',
      'CC',
    ]);
    expect(elegidos()).toEqual([true, false, false]);
  });

  it('avisa de la que se elige, y solo queda esa', async () => {
    const avisos: string[] = [];
    grupo.componentInstance.elegido.subscribe((valor) => avisos.push(valor));
    radios()[1]?.click();
    await grupo.whenStable();
    expect(avisos).toEqual(['todas']);
    expect(elegidos()).toEqual([false, true, false]);
  });

  it('sigue a quien lo usa', async () => {
    grupo.componentRef.setInput('elegido', 'todas');
    await grupo.whenStable();
    expect(elegidos()).toEqual([false, true, false]);
  });

  it('una apagada no se puede elegir, y su nota la describe', async () => {
    const apagada = radios()[2] as HTMLInputElement;
    apagada.click();
    await grupo.whenStable();
    expect(apagada.disabled).toBe(true);
    expect(grupo.componentInstance.elegido()).toBe('lineas');
    const nota = pagina().querySelector(`[id="${apagada.getAttribute('aria-describedby')}"]`);
    expect(nota?.textContent).toBe('más adelante');
  });

  it('dos grupos a la vez no se quitan la elegida', async () => {
    const otro = TestBed.createComponent<GrupoRadios>(GrupoRadios);
    otro.componentRef.setInput('nombre', 'Otra');
    otro.componentRef.setInput('opciones', OPCIONES);
    otro.componentRef.setInput('elegido', 'todas');
    await otro.whenStable();
    expect(elegidos()).toEqual([true, false, false]);
  });
});
