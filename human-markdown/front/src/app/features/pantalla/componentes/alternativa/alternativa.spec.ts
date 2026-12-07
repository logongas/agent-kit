import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { Paso } from '../../../../core/spec/modelo';
import { Alternativa } from './alternativa';

const paso = (n: string, text: string): Paso => ({ n, text, screen: null, rules: [], accion: null });

describe('Alternativa', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [Alternativa], providers: [provideRouter([])] }).compileComponents();
  });

  async function crear(texto: string, { pantalla = 'P-02', caso = 'CU-03', n = '3a' } = {}) {
    const fixture = TestBed.createComponent(Alternativa);
    fixture.componentRef.setInput('paso', paso(n, texto));
    fixture.componentRef.setInput('pantalla', pantalla);
    fixture.componentRef.setInput('caso', caso);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;
  const condicion = (f: { nativeElement: unknown }) => raiz(f).querySelector('.c-alternativa__condicion')!;
  const resultado = (f: { nativeElement: unknown }) => raiz(f).querySelector('.c-alternativa__resultado');

  it('se crea', async () => {
    const fixture = await crear('El IBAN es incorrecto -> P-04 marca el campo: "IBAN no válido"');
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('pone data-ask con el número del paso y el caso de uso', async () => {
    const fixture = await crear('El IBAN es incorrecto -> P-04', { n: '3b', caso: 'CU-04' });
    expect(raiz(fixture).querySelector('.c-alternativa')!.getAttribute('data-ask')).toBe('alternativa 3b de CU-04');
  });

  it('la condición lleva el contador «Si» y el texto anterior a ->', async () => {
    const fixture = await crear('El IBAN es incorrecto -> P-04 marca el campo');
    expect(condicion(fixture).querySelector('mlt-contador')!.textContent!.trim()).toBe('Si');
    expect(condicion(fixture).querySelector('b')!.textContent!.trim()).toBe('El IBAN es incorrecto');
  });

  it('el resultado enseña lo posterior a -> y la referencia a la pantalla destino', async () => {
    const fixture = await crear('El IBAN es incorrecto -> P-04 marca el campo');
    expect(resultado(fixture)!.textContent).toContain('marca el campo');
    expect(resultado(fixture)!.textContent).not.toContain('->');
    expect(resultado(fixture)!.querySelector('mlt-ref')!.textContent!.trim()).toBe('P-04');
    expect(resultado(fixture)!.querySelector('mlt-ref [data-ref]')!.getAttribute('data-ref')).toBe('P-04');
  });

  it('si lleva a la propia pantalla no enseña la referencia', async () => {
    const fixture = await crear('El IBAN es incorrecto -> P-02 marca el campo', { pantalla: 'P-02' });
    expect(resultado(fixture)!.textContent).toContain('marca el campo');
    expect(resultado(fixture)!.querySelector('mlt-ref')).toBeNull();
  });

  it('si lleva a otra pantalla sin más resultado solo enseña la flecha y la referencia', async () => {
    const fixture = await crear('Cancela -> P-01');
    expect(resultado(fixture)!.textContent).toContain('→');
    expect(resultado(fixture)!.querySelector('mlt-ref')!.textContent!.trim()).toBe('P-01');
  });

  it('sin -> no hay resultado ni referencia', async () => {
    const fixture = await crear('No hay saldo suficiente');
    expect(condicion(fixture).textContent).toContain('No hay saldo suficiente');
    expect(resultado(fixture)).toBeNull();
    expect(raiz(fixture).querySelector('mlt-llamada')).toBeNull();
  });

  it('si lleva a la propia pantalla y no hay más resultado no pinta el bloque de resultado', async () => {
    const fixture = await crear('Cancela -> P-02', { pantalla: 'P-02' });
    expect(resultado(fixture)).toBeNull();
  });

  it('pinta cada mensaje entre comillas como una llamada con cita', async () => {
    const fixture = await crear('IBAN incorrecto -> P-04 marca el campo: "IBAN no válido" y avisa "Revisa los datos"');
    const llamadas = [...raiz(fixture).querySelectorAll('mlt-llamada')];
    expect(llamadas.length).toBe(2);
    expect(llamadas[0].textContent).toContain('IBAN no válido');
    expect(llamadas[1].textContent).toContain('Revisa los datos');
    expect(llamadas.every((l) => l.querySelector('.c-llamada__comilla') !== null)).toBe(true);
  });

  it('los mensajes no se repiten en el texto del resultado', async () => {
    const fixture = await crear('IBAN incorrecto -> P-04 marca el campo: "IBAN no válido"');
    expect(resultado(fixture)!.textContent).not.toContain('IBAN no válido');
    expect(resultado(fixture)!.textContent).toContain('marca el campo');
  });

  it('sin mensajes no hay llamadas', async () => {
    const fixture = await crear('IBAN incorrecto -> P-04 marca el campo');
    expect(raiz(fixture).querySelector('mlt-llamada')).toBeNull();
  });

  it('se actualiza si cambia el paso', async () => {
    const fixture = await crear('Uno -> P-04');
    fixture.componentRef.setInput('paso', paso('4a', 'Dos -> P-05'));
    await fixture.whenStable();
    expect(condicion(fixture).textContent).toContain('Dos');
    expect(resultado(fixture)!.querySelector('mlt-ref')!.textContent!.trim()).toBe('P-05');
  });
});
