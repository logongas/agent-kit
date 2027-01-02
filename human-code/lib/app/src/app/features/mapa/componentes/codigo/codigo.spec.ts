import { TestBed } from '@angular/core/testing';

import { Codigo } from './codigo';
import { colorear } from './colorear';

async function pintar(texto: string, lenguaje: string): Promise<HTMLElement> {
  const fixture = TestBed.createComponent(Codigo);
  fixture.componentRef.setInput('codigo', colorear(texto, lenguaje));
  await fixture.whenStable();
  return fixture.nativeElement;
}

describe('Codigo', () => {
  it('pinta el texto como texto, tal cual, con sus líneas numeradas fuera de él', async () => {
    const texto = '<b onclick="x()">\n\n  {{ hola }} &amp;  \n</b>\n';
    const codigo = await pintar(texto, 'angular-html');
    expect(codigo.querySelector('code')?.textContent).toBe(texto);
    expect(codigo.querySelector('b')).toBeNull();
    expect(
      [...codigo.querySelectorAll<HTMLElement>('[data-numero]')].map((l) => l.dataset['numero']),
    ).toEqual(['1', '2', '3', '4']);
    expect(codigo.querySelector('p')).toBeNull();
  });

  it('colorea los trozos, y lo que sale sin color lo dice', async () => {
    const conColor = await pintar('class A {}', 'java');
    expect(conColor.querySelectorAll('span[style*="color"]').length).toBeGreaterThan(1);
    const sinColor = await pintar('class A', 'python');
    expect(sinColor.querySelector('p')?.textContent).toContain('python');
    expect(sinColor.querySelector('span[style*="color"]')).toBeNull();
    expect(sinColor.querySelector('code')?.textContent).toBe('class A\n');
  });
});
