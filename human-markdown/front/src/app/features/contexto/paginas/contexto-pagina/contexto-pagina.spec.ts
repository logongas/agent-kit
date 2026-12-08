import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { SpecJson } from '../../../../api/spec/spec.model';
import { RevisionService } from '../../../../core/revision/revision.service';
import { Especificacion } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { ContextoPagina } from './contexto-pagina';

const revisionFalsa = {
  has: () => true,
  estado: () => 'no',
  que: (k: string) => `el artefacto ${k}`,
  fecha: () => '',
  progreso: () => ({ hechos: 0, total: 1 }),
  toggle: () => undefined,
};

const json: SpecJson = {
  formato: 'human-spec/spec@1',
  meta: { proyecto: 'Banco', modulo: 'Cuentas' },
  titulo: 'Banco',
  resumen: 'Es un **banco**.\n\nSirve a los clientes.',
  problema: 'Todo es manual.',
  actores: [],
  requisitos: [],
  datos: { entidades: [] },
  casosUso: [],
  pantallas: { lista: [] },
};

describe('ContextoPagina', () => {
  beforeEach(async () => {
    const m = new Especificacion(json);
    await TestBed.configureTestingModule({
      imports: [ContextoPagina],
      providers: [
        provideRouter([]),
        { provide: SpecService, useValue: { m } },
        { provide: RevisionService, useValue: revisionFalsa },
      ],
    }).compileComponents();
  });

  async function crear() {
    const fixture = TestBed.createComponent(ContextoPagina);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;

  it('se crea', async () => {
    const fixture = await crear();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('el h1 es «Contexto»', async () => {
    const fixture = await crear();
    expect(raiz(fixture).querySelector('h1')!.textContent).toContain('Contexto');
  });

  it('pinta dos secciones', async () => {
    const fixture = await crear();
    expect(raiz(fixture).querySelectorAll('mlt-contexto-seccion').length).toBe(2);
  });

  it('las secciones son «Qué es» y «Qué duele hoy», en ese orden', async () => {
    const fixture = await crear();
    const titulos = Array.from(raiz(fixture).querySelectorAll('mlt-contexto-seccion .c-tarjeta__titulo')).map((t) => t.textContent!.trim());
    expect(titulos).toEqual(['Qué es', 'Qué duele hoy']);
  });

  it('cada sección lleva su data-ask para el robot', async () => {
    const fixture = await crear();
    const asks = Array.from(raiz(fixture).querySelectorAll('mlt-contexto-seccion')).map((s) => s.getAttribute('data-ask') ?? s.querySelector('[data-ask]')?.getAttribute('data-ask'));
    expect(asks).toEqual(['sección «Qué es»', 'sección «Qué duele hoy»']);
  });

  it('pinta los párrafos del resumen y del problema', async () => {
    const fixture = await crear();
    const [que, duele] = Array.from(raiz(fixture).querySelectorAll('mlt-contexto-seccion'));
    expect(que.querySelectorAll('mlt-texto').length).toBeGreaterThanOrEqual(1);
    expect(que.textContent).toContain('Sirve a los clientes.');
    expect(duele.querySelectorAll('mlt-texto').length).toBe(1);
    expect(duele.textContent).toContain('Todo es manual.');
    expect(que.textContent).toContain('banco');
  });
});
