import { TestBed } from '@angular/core/testing';

import { Contador } from './contador';

describe('Contador', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [Contador] }).compileComponents();
  });

  async function crear(entradas: Record<string, unknown>) {
    const fixture = TestBed.createComponent(Contador);
    for (const [clave, valor] of Object.entries(entradas)) {
      fixture.componentRef.setInput(clave, valor);
    }
    await fixture.whenStable();
    return fixture;
  }

  const contador = (f: { nativeElement: unknown }) => (f.nativeElement as HTMLElement).querySelector('.c-contador')!;

  it('se crea', async () => {
    const fixture = await crear({ valor: 2 });
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('pinta un número', async () => {
    const fixture = await crear({ valor: 2 });
    expect(contador(fixture).textContent!.trim()).toBe('2');
  });

  it('pinta una fracción', async () => {
    const fixture = await crear({ valor: '3/12' });
    expect(contador(fixture).textContent!.trim()).toBe('3/12');
  });

  it('pinta el cero', async () => {
    const fixture = await crear({ valor: 0 });
    expect(contador(fixture).textContent!.trim()).toBe('0');
  });

  it('usa el tono neutro por defecto', async () => {
    const fixture = await crear({ valor: 2 });
    const el = contador(fixture);
    expect(el.classList.contains('c-contador--neutro')).toBe(true);
    expect(el.classList.contains('c-contador--circulo')).toBe(false);
    expect(el.classList.contains('c-contador--invertido')).toBe(false);
  });

  it('pone la clase del tono', async () => {
    const fixture = await crear({ valor: 2, tono: 'aviso' });
    const el = contador(fixture);
    expect(el.classList.contains('c-contador--aviso')).toBe(true);
    expect(el.classList.contains('c-contador--neutro')).toBe(false);
  });

  it('pone las clases de forma circulo e invertido', async () => {
    const fixture = await crear({ valor: 2, forma: 'circulo', invertido: true });
    const el = contador(fixture);
    expect(el.classList.contains('c-contador--circulo')).toBe(true);
    expect(el.classList.contains('c-contador--invertido')).toBe(true);
  });

  it('vuelca el titulo en title solo si existe', async () => {
    const con = await crear({ valor: 2, titulo: 'Dos pendientes' });
    expect(contador(con).getAttribute('title')).toBe('Dos pendientes');

    const sin = await crear({ valor: 2 });
    expect(contador(sin).hasAttribute('title')).toBe(false);
  });
});
