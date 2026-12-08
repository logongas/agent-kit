import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { SpecJson } from '../../../../api/spec/spec.model';
import { FlashService } from '../../../../core/navegacion/flash.service';
import { RevisionService } from '../../../../core/revision/revision.service';
import { Especificacion } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { RequisitoPagina } from './requisito-pagina';

const revisionFalsa = {
  has: () => true,
  estado: () => 'no',
  que: (k: string) => `el artefacto ${k}`,
  fecha: () => '2026-12-01',
  progreso: () => ({ hechos: 0, total: 1 }),
  toggle: () => undefined,
};

const json: SpecJson = {
  formato: 'human-spec/spec@1',
  meta: { proyecto: 'Banco', modulo: 'Cuentas' },
  titulo: 'Banco',
  resumen: '',
  problema: '',
  actores: [],
  requisitos: [
    { id: 'R-01', texto: 'Abrir cuentas', prioridad: 'imprescindible' },
    { id: 'R-02', texto: 'Notificar al titular', prioridad: 'imprescindible' },
    { id: 'R-03', texto: 'Avisar por correo', prioridad: 'deseable' },
    { id: 'R-04', texto: 'Pagar con móvil', prioridad: 'fuera de alcance' },
  ],
  datos: { entidades: [] },
  casosUso: [{ id: 'CU-01', nombre: 'Abrir cuenta', actor: 'Cliente', actores: ['Cliente'], requisitos: ['R-01'], pantallas: [], pasos: [{ n: '1', texto: 'Abre' }] }],
  pantallas: { lista: [] },
};

describe('RequisitoPagina', () => {
  const destacar = vi.fn();

  function configurar(j: SpecJson) {
    const m = new Especificacion(j);
    TestBed.configureTestingModule({
      imports: [RequisitoPagina],
      providers: [
        provideRouter([]),
        { provide: SpecService, useValue: { m } },
        { provide: RevisionService, useValue: revisionFalsa },
        { provide: FlashService, useValue: { destacar } },
      ],
    });
  }

  beforeEach(() => {
    destacar.mockReset();
  });

  async function crear(id?: string, j: SpecJson = json) {
    configurar(j);
    await TestBed.compileComponents();
    const fixture = TestBed.createComponent(RequisitoPagina);
    if (id !== undefined) fixture.componentRef.setInput('id', id);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;
  const items = (f: { nativeElement: unknown }) => Array.from(raiz(f).querySelectorAll<HTMLElement>('mlt-vista-partida-item'));
  const filas = (f: { nativeElement: unknown }) => Array.from(raiz(f).querySelectorAll('mlt-requisitos tr.c-tabla__fila')).map((r) => r.textContent);

  it('se crea con un R-nn', async () => {
    const fixture = await crear('R-01');
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('se crea sin parámetro', async () => {
    const fixture = await crear();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('el h1 es «Requisitos»', async () => {
    const fixture = await crear('R-01');
    expect(raiz(fixture).querySelector('h1')!.textContent).toContain('Requisitos');
  });

  it('la lista tiene las tres prioridades, con el recuento y su explicación', async () => {
    const fixture = await crear('R-01');
    const lista = items(fixture);
    expect(lista.map((i) => i.querySelector('.c-vista-partida-item__titulo')!.textContent)).toEqual(['Imprescindibles', 'Deseables', 'Fuera de alcance']);
    expect(lista[0].querySelector('.c-vista-partida-item__sub')!.textContent).toBe('2 requisitos · tienen que estar cubiertos');
    expect(lista[1].querySelector('.c-vista-partida-item__sub')!.textContent).toBe('1 requisito · se hacen si da tiempo');
  });

  it('los enlaces de la lista van a /requisitos/<clave>', async () => {
    const fixture = await crear('R-01');
    const hrefs = items(fixture).map((i) => i.querySelector('a')!.getAttribute('href'));
    expect(hrefs).toEqual(['/requisitos/imprescindible', '/requisitos/deseable', '/requisitos/fuera-de-alcance']);
  });

  it('sin parámetro está activo el primer grupo y pinta sus requisitos', async () => {
    const fixture = await crear();
    const activos = raiz(fixture).querySelectorAll('.c-vista-partida-item--activo');
    expect(activos.length).toBe(1);
    expect(activos[0].getAttribute('data-key')).toBe('imprescindible');
    expect(filas(fixture).length).toBe(2);
  });

  it('con una clave de prioridad está activa esa prioridad', async () => {
    const fixture = await crear('deseable');
    expect(raiz(fixture).querySelector('.c-vista-partida-item--activo')!.getAttribute('data-key')).toBe('deseable');
    expect(filas(fixture).length).toBe(1);
    expect(filas(fixture)[0]).toContain('Avisar por correo');
  });

  it('con un R-nn está activa la prioridad de ese requisito', async () => {
    const fixture = await crear('R-04');
    expect(raiz(fixture).querySelector('.c-vista-partida-item--activo')!.getAttribute('data-key')).toBe('fuera-de-alcance');
    expect(filas(fixture)[0]).toContain('Pagar con móvil');
  });

  it('un id desconocido elige el primer grupo', async () => {
    const fixture = await crear('R-99');
    expect(raiz(fixture).querySelector('.c-vista-partida-item--activo')!.getAttribute('data-key')).toBe('imprescindible');
  });

  it('con un R-nn hace flash de ese requisito', async () => {
    await crear('R-03');
    expect(destacar).toHaveBeenLastCalledWith('R-03');
  });

  it('los requisitos van en una tabla con tarjeta, y la fila del destacado tiene su id', async () => {
    const fixture = await crear('R-02');
    expect(raiz(fixture).querySelector('mlt-requisitos mat-card')).not.toBeNull();
    expect(raiz(fixture).querySelector('tr#R-02')!.textContent).toContain('Notificar al titular');
  });

  it('con una prioridad no hace flash (null)', async () => {
    await crear('deseable');
    expect(destacar).toHaveBeenLastCalledWith(null);
  });

  it('sin parámetro no hace flash (null)', async () => {
    await crear();
    expect(destacar).toHaveBeenLastCalledWith(null);
  });

  it('al cambiar el id, la misma página cambia de grupo y destaca el nuevo', async () => {
    const fixture = await crear('imprescindible');
    fixture.componentRef.setInput('id', 'R-03');
    await fixture.whenStable();
    expect(raiz(fixture).querySelector('.c-vista-partida-item--activo')!.getAttribute('data-key')).toBe('deseable');
    expect(destacar).toHaveBeenLastCalledWith('R-03');
  });

  it('en imprescindibles avisa de los que no están cubiertos', async () => {
    const fixture = await crear('imprescindible');
    // R-02 no lo cubre nada
    expect(raiz(fixture).querySelector('mlt-cabecera-panel mlt-chip')!.textContent!.trim()).toBe('1 imprescindibles sin cubrir');
  });

  it('en imprescindibles con todo cubierto lo dice', async () => {
    const cubierto: SpecJson = { ...json, requisitos: [json.requisitos[0]] };
    const fixture = await crear('imprescindible', cubierto);
    expect(raiz(fixture).querySelector('mlt-cabecera-panel mlt-chip')).toBeNull();
    expect(raiz(fixture).querySelector('mlt-cabecera-panel mlt-nota')!.textContent).toContain('todos los imprescindibles están cubiertos');
  });

  it('en otras prioridades no pinta el aviso de cobertura', async () => {
    const fixture = await crear('deseable');
    expect(raiz(fixture).querySelector('mlt-cabecera-panel mlt-chip')).toBeNull();
    expect(raiz(fixture).querySelector('mlt-cabecera-panel mlt-nota')).toBeNull();
  });

  it('una prioridad sin requisitos pinta una nota y ninguna fila', async () => {
    const sinDeseables: SpecJson = { ...json, requisitos: json.requisitos.filter((r) => r.prioridad !== 'deseable') };
    const fixture = await crear('deseable', sinDeseables);
    expect(raiz(fixture).querySelector('mlt-tabla')).toBeNull();
    expect(raiz(fixture).textContent).toContain('No hay requisitos con esta prioridad.');
  });

  it('el panel lleva data-ask con la prioridad', async () => {
    const fixture = await crear('deseable');
    expect(raiz(fixture).querySelector('[data-ask="requisitos: deseables"]')).not.toBeNull();
  });
});
