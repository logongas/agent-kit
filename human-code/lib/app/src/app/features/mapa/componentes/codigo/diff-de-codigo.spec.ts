import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { provideIconos } from '../../../../core/iconos/iconos';
import { colorear } from './colorear';
import { calcularDiff } from './diff';
import { DiffDeCodigo } from './diff-de-codigo';

describe('DiffDeCodigo', () => {
  let fixture: ComponentFixture<DiffDeCodigo>;
  async function pintar(antes: string, ahora: string, lenguaje = 'java'): Promise<HTMLElement> {
    TestBed.configureTestingModule({ providers: [provideIconos()] });
    fixture = TestBed.createComponent(DiffDeCodigo);
    fixture.componentRef.setInput('diff', calcularDiff(antes, ahora));
    fixture.componentRef.setInput('antes', colorear(antes, lenguaje));
    fixture.componentRef.setInput('ahora', colorear(ahora, lenguaje));
    await fixture.whenStable();
    return fixture.nativeElement;
  }
  const lineas = (diff: HTMLElement): HTMLElement[] => [
    ...diff.querySelectorAll<HTMLElement>('[data-tipo]'),
  ];

  it('cada línea dice lo que es sin contar con el color: al copiarla, al verla y al oírla', async () => {
    const diff = await pintar(
      'int a;\n  return uno + total;\n  cerrar();\n',
      'int a;\n  return dos + total;\n  // Un comentario\n',
    );
    expect(lineas(diff).map((linea) => linea.textContent)).toEqual([
      '  int a;\n',
      '−   return uno + total;\n',
      '~   return dos + total;\n',
      '+   // Un comentario\n',
      '−   cerrar();\n',
    ]);
    expect(lineas(diff)[1].dataset).toMatchObject({ margen: 'antes', lectura: 'Antes:' });
    expect(lineas(diff)[2].dataset).toMatchObject({ margen: '2', lectura: 'Línea 2, cambiada:' });
    expect(lineas(diff)[1].querySelector('[role="deletion"]')?.textContent).toBe('uno');
    expect(lineas(diff)[2].querySelector('[role="insertion"]')?.textContent).toBe('dos');
  });

  it('lo plegado se despliega al pulsarlo, y se vuelve a plegar', async () => {
    const iguales = Array.from({ length: 120 }, (_, i) => `int a${i};`).join('\n');
    const diff = await pintar(iguales, `${iguales}\nint nueva;`);
    const boton = diff.querySelector('button')!;
    expect(boton.textContent?.trim()).toBe('119 líneas iguales');
    expect(boton.getAttribute('aria-expanded')).toBe('false');
    expect(lineas(diff)).toHaveLength(2);
    boton.click();
    await fixture.whenStable();
    expect(boton.getAttribute('aria-expanded')).toBe('true');
    expect(lineas(diff).map((linea) => linea.dataset['margen'])).toEqual(
      Array.from({ length: 121 }, (_, i) => String(i + 1)),
    );
    boton.click();
    await fixture.whenStable();
    expect(lineas(diff)).toHaveLength(2);
  });

  it('dice que solo cambian los finales de línea, y por qué sale sin color', async () => {
    const finales = await pintar('a\nb', 'a\r\nb\n', 'python');
    const avisos = [...finales.querySelectorAll('p')].map((p) => p.textContent?.trim());
    expect(avisos[0]).toContain('python');
    expect(avisos[1]).toContain('Solo cambian los finales de línea');
  });

  it('pinta el texto como texto', async () => {
    const diff = await pintar('<b>uno dos tres</b>', '<b>uno dos cuatro</b>', 'angular-html');
    expect(diff.querySelector('b')).toBeNull();
    expect(lineas(diff).at(-1)?.textContent).toBe('~ <b>uno dos cuatro</b>\n');
  });
});
