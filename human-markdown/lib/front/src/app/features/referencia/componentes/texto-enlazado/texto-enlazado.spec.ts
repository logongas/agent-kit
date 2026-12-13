import { TestBed } from '@angular/core/testing';

import { TextoEnlazado } from './texto-enlazado';

describe('TextoEnlazado', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [TextoEnlazado] }).compileComponents();
  });

  async function crear(texto: string | null | undefined) {
    const fixture = TestBed.createComponent(TextoEnlazado);
    fixture.componentRef.setInput('texto', texto);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;
  const ids = (el: HTMLElement) => Array.from(el.querySelectorAll('mlt-ref [data-ref]')).map((r) => r.getAttribute('data-ref'));

  it('se crea', async () => {
    const fixture = await crear('x');
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('pinta un texto plano sin strong, em ni refs', async () => {
    const el = raiz(await crear('Texto sin nada especial'));
    expect(el.querySelector('.c-texto-enlazado')!.textContent!.trim()).toBe('Texto sin nada especial');
    expect(el.querySelector('strong')).toBeNull();
    expect(el.querySelector('em')).toBeNull();
    expect(el.querySelector('mlt-ref')).toBeNull();
  });

  it('pinta la negrita con strong', async () => {
    const el = raiz(await crear('Se aplica **siempre** hoy'));
    const strong = el.querySelectorAll('strong');
    expect(strong.length).toBe(1);
    expect(strong[0].textContent).toBe('siempre');
    expect(el.textContent).not.toContain('**');
  });

  it('pinta la cursiva con em', async () => {
    const el = raiz(await crear('Se aplica *a veces* hoy'));
    const em = el.querySelectorAll('em');
    expect(em.length).toBe(1);
    expect(em[0].textContent).toBe('a veces');
    expect(el.textContent).not.toContain('*');
  });

  it('pinta negrita, cursiva y dos referencias', async () => {
    const el = raiz(await crear('Se aplica **siempre** y *a veces* con VAL-04 y R-01.'));
    expect(el.querySelectorAll('strong').length).toBe(1);
    expect(el.querySelectorAll('em').length).toBe(1);
    expect(el.querySelectorAll('mlt-ref').length).toBe(2);
    expect(ids(el)).toEqual(['VAL-04', 'R-01']);
    expect(el.textContent!.replace(/\s+/g, ' ').trim()).toBe('Se aplica siempre y a veces con VAL-04 y R-01.');
  });

  it('lo que va entre ** es negrita aunque parezca una referencia', async () => {
    const el = raiz(await crear('**VAL-04**'));
    expect(el.querySelector('mlt-ref')).toBeNull();
    expect(el.querySelector('strong')!.textContent).toBe('VAL-04');
  });

  it('quita los paréntesis de una referencia como (CU-02)', async () => {
    const el = raiz(await crear('Ver el caso (CU-02) para más'));
    expect(ids(el)).toEqual(['CU-02']);
    expect(el.textContent).not.toContain('(');
    expect(el.textContent).not.toContain(')');
    expect(el.textContent!.replace(/\s+/g, ' ').trim()).toBe('Ver el caso CU-02 para más');
  });

  it('no crea refs para textos que no son referencias', async () => {
    const el = raiz(await crear('Valor X-01 y R-1 y VAL04'));
    expect(el.querySelector('mlt-ref')).toBeNull();
  });

  it('con texto null no pinta nada', async () => {
    const el = raiz(await crear(null));
    expect(el.querySelector('.c-texto-enlazado')!.textContent!.trim()).toBe('');
    expect(el.querySelector('mlt-ref')).toBeNull();
    expect(el.querySelector('strong')).toBeNull();
    expect(el.querySelector('em')).toBeNull();
  });

  it('con texto undefined o vacío no pinta nada', async () => {
    for (const t of [undefined, '']) {
      const el = raiz(await crear(t));
      expect(el.querySelector('.c-texto-enlazado')!.textContent!.trim()).toBe('');
      expect(el.querySelector('mlt-ref')).toBeNull();
    }
  });

  it('no interpreta HTML del texto', async () => {
    const el = raiz(await crear('<b>hola</b>'));
    expect(el.querySelector('b')).toBeNull();
    expect(el.textContent).toContain('<b>hola</b>');
  });

  it('se actualiza al cambiar el texto', async () => {
    const fixture = await crear('R-01');
    expect(ids(raiz(fixture))).toEqual(['R-01']);
    fixture.componentRef.setInput('texto', 'RN-02 y VAL-03');
    await fixture.whenStable();
    expect(ids(raiz(fixture))).toEqual(['RN-02', 'VAL-03']);
  });
});
