import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { provideIconos } from '../../../core/iconos/iconos';
import { BarraEstado } from './barra-estado';
import type { ResumenMapa } from './resumen-mapa';

const RESUMEN: ResumenMapa = {
  ficheros: { seVen: 11, total: 156 },
  lineas: 616,
  carpetas: { abiertas: 18, total: 46 },
  ocultas: 2,
  paso: null,
};

describe('BarraEstado', () => {
  let barra: ComponentFixture<BarraEstado>;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideIconos()] });
    barra = TestBed.createComponent(BarraEstado);
    barra.componentRef.setInput('vista', 'Listado por páginas');
  });

  async function poner(resumen: ResumenMapa | null): Promise<void> {
    barra.componentRef.setInput('resumen', resumen);
    await barra.whenStable();
  }
  const elemento = (): HTMLElement => barra.nativeElement as HTMLElement;
  const textoDe = ({ textContent }: Element): string => textContent.replace(/\s+/g, ' ').trim();
  /** Cada parte de la barra, menos el botón. */
  const textos = (): string[] =>
    [...elemento().querySelectorAll('.c-barra-estado > span')].map(textoDe);

  it('dice lo que se ve y el nombre de la vista', async () => {
    await poner(RESUMEN);
    expect(textos()).toEqual([
      '11 de 156 ficheros',
      'Altura total: 616 líneas',
      '18 de 46 carpetas expandidas',
      '2 carpetas ocultas',
      'Vista: Listado por páginas',
    ]);
  });

  it('sin resumen, solo el nombre de la vista', async () => {
    await poner(null);
    expect(textos()).toEqual(['Vista: Listado por páginas']);
  });

  it('en singular, lo que es uno', async () => {
    await poner({
      ficheros: { seVen: 1, total: 1 },
      lineas: 1,
      carpetas: { abiertas: 1, total: 1 },
      ocultas: 1,
      paso: null,
    });
    expect(textos().slice(0, 4)).toEqual([
      '1 de 1 fichero',
      'Altura total: 1 línea',
      '1 de 1 carpeta expandida',
      '1 carpeta oculta',
    ]);
  });

  it('en plural, uno de varios y ninguno', async () => {
    await poner({
      ficheros: { seVen: 1, total: 156 },
      lineas: 0,
      carpetas: { abiertas: 1, total: 46 },
      ocultas: 0,
      paso: null,
    });
    expect(textos().slice(0, 4)).toEqual([
      '1 de 156 ficheros',
      'Altura total: 0 líneas',
      '1 de 46 carpetas expandidas',
      '0 carpetas ocultas',
    ]);
  });

  it.each([
    [999, '999'],
    [1234, '1.234'],
    [12094, '12.094'],
    [1234567, '1.234.567'],
  ])('los miles, con punto: %i', async (lineas, texto) => {
    await poner({ ...RESUMEN, lineas });
    expect(textos()[1]).toBe(`Altura total: ${texto} líneas`);
  });

  it('con un paso, su número y su frase, que está entera en el title', async () => {
    const frase = 'Con el total que vuelve, pinta las páginas';
    await poner({ ...RESUMEN, paso: { numero: 9, frase } });
    expect(textos()).toContain(`Paso 9: ${frase}`);
    expect(elemento().querySelector(`[title="${frase}"]`)).not.toBeNull();
  });

  it('«Ver todo» avisa', async () => {
    let veces = 0;
    barra.componentInstance.verTodo.subscribe(() => veces++);
    await poner(RESUMEN);
    const boton = elemento().querySelector('button');
    expect(boton && textoDe(boton)).toBe('Ver todo');
    expect(boton?.querySelector('svg')).not.toBeNull();
    boton?.click();
    expect(veces).toBe(1);
  });
});
