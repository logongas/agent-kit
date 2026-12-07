import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { RevisionService } from '../../../../core/revision/revision.service';
import { Regla } from '../../../../core/spec/modelo';
import { GrupoReglas } from './grupo-reglas';

const revisionFalsa = {
  has: () => true,
  estado: () => 'no',
  que: (k: string) => `la pieza ${k}`,
  fecha: () => '2026-12-01',
  progreso: () => ({ hechos: 0, total: 1 }),
  toggle: () => undefined,
};

const regla = (id: string, tipo: Regla['tipo']): Regla => ({ id, tipo, texto: `Texto ${id}`, ejemplos: [], requisitos: [], raw: { id, texto: '' } });

describe('GrupoReglas', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [GrupoReglas],
      providers: [provideRouter([]), { provide: RevisionService, useValue: revisionFalsa }],
    }).compileComponents();
  });

  async function crear(tipo: 'val' | 'rn' | 'res' | 'cc', reglas: Regla[]) {
    const fixture = TestBed.createComponent(GrupoReglas);
    fixture.componentRef.setInput('tipo', tipo);
    fixture.componentRef.setInput('reglas', reglas);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;

  it('se crea', async () => {
    const fixture = await crear('val', [regla('VAL-01', 'VAL')]);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it.each(['val', 'rn', 'res', 'cc'] as const)('con la lista vacía (%s) no pinta nada', async (tipo) => {
    const fixture = await crear(tipo, []);
    expect(raiz(fixture).querySelector('.c-grupo-reglas')).toBeNull();
    expect(raiz(fixture).querySelector('h4')).toBeNull();
    expect(raiz(fixture).textContent!.trim()).toBe('');
  });

  it.each([
    ['val', '✋ Antes comprueba', 'si algo falla, no cambia nada y se ve el mensaje', 'peligro'],
    ['rn', '⚙ Después hace', 'automáticamente, una vez aceptada', 'acento'],
    ['res', '🔒 Siempre se cumple', 'en todas sus acciones', 'neutro'],
    ['cc', '🧮 Lo calcula el sistema', 'nadie lo escribe', 'neutro'],
  ] as const)('el grupo %s tiene el título «%s», su nota y el tono %s', async (tipo, titulo, nota, tono) => {
    const fixture = await crear(tipo, [regla('X-01', 'VAL')]);
    const cabecera = raiz(fixture).querySelector('h4.c-etiqueta-seccion')!;
    expect(cabecera.textContent).toContain(titulo);
    expect(cabecera.querySelector('.c-etiqueta-seccion__nota')!.textContent).toBe(nota);
    expect(cabecera.classList.contains(`c-etiqueta-seccion--${tono}`)).toBe(true);
  });

  it('pinta una mlt-regla-fila por regla, en orden', async () => {
    const fixture = await crear('val', [regla('VAL-01', 'VAL'), regla('VAL-02', 'VAL'), regla('VAL-03', 'VAL')]);
    const filas = Array.from(raiz(fixture).querySelectorAll('mlt-regla-fila .c-regla-fila'));
    expect(filas.map((f) => f.getAttribute('id'))).toEqual(['VAL-01', 'VAL-02', 'VAL-03']);
  });

  it('no pasa conPropietario a las filas', async () => {
    const fixture = await crear('val', [regla('VAL-01', 'VAL')]);
    expect(raiz(fixture).querySelector('.c-regla-fila__propietario')).toBeNull();
  });

  it('se actualiza al pasar de vacío a con reglas', async () => {
    const fixture = await crear('rn', []);
    fixture.componentRef.setInput('reglas', [regla('RN-01', 'RN')]);
    await fixture.whenStable();
    expect(raiz(fixture).querySelectorAll('mlt-regla-fila').length).toBe(1);
  });
});
