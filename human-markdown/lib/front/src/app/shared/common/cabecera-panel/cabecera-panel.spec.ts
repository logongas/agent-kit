import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { RevisionService } from '../../../core/revision/revision.service';
import { CabeceraPanel } from './cabecera-panel';

@Component({
  imports: [CabeceraPanel],
  template: `<mlt-cabecera-panel titulo="Requisito R-01" clave="R-01"><button class="accion">Acción</button></mlt-cabecera-panel>`,
})
class HostProyectado {}

describe('CabeceraPanel', () => {
  const revisionFalsa = {
    has: () => true,
    estado: () => 'no',
    que: (k: string) => `el artefacto ${k}`,
    fecha: () => '2026-12-01',
    progreso: () => ({ hechos: 1, total: 3 }),
    toggle: () => undefined,
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CabeceraPanel, HostProyectado],
      providers: [provideRouter([]), { provide: RevisionService, useValue: revisionFalsa }],
    }).compileComponents();
  });

  async function crear(entradas: Record<string, unknown> = { titulo: 'Título' }) {
    const fixture = TestBed.createComponent(CabeceraPanel);
    for (const [clave, valor] of Object.entries(entradas)) {
      fixture.componentRef.setInput(clave, valor);
    }
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;

  it('se crea con titulo', async () => {
    const fixture = await crear({ titulo: 'Cuenta' });
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('enseña el título como un h2', async () => {
    const fixture = await crear({ titulo: 'Cuenta' });
    const h2 = raiz(fixture).querySelector('mlt-titulo h2');
    expect(h2).not.toBeNull();
    expect(h2!.textContent).toContain('Cuenta');
  });

  it('sin clave no pinta el check de revisión', async () => {
    const fixture = await crear({ titulo: 'Cuenta' });
    expect(raiz(fixture).querySelector('mlt-revision-check')).toBeNull();
  });

  it('con clave pinta el check de revisión antes del título', async () => {
    const fixture = await crear({ titulo: 'Cuenta', clave: 'R-01' });
    const el = raiz(fixture);
    const check = el.querySelector('mlt-revision-check');
    expect(check).not.toBeNull();
    const izquierda = el.querySelector('.l-extremo__area-izquierda')!;
    expect(izquierda.contains(check)).toBe(true);
    expect(check!.compareDocumentPosition(el.querySelector('mlt-titulo')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('con clave y sinTotal el check no enseña el progreso', async () => {
    const con = await crear({ titulo: 'Cuenta', clave: 'R-01' });
    expect(raiz(con).querySelector('mlt-revision-progreso')).not.toBeNull();

    const sin = await crear({ titulo: 'Cuenta', clave: 'R-01', sinTotal: true });
    expect(raiz(sin).querySelector('mlt-revision-check')).not.toBeNull();
    expect(raiz(sin).querySelector('mlt-revision-progreso')).toBeNull();
  });

  it('el atributo ask va al data-ask del host y sin él no hay data-ask', async () => {
    const con = await crear({ titulo: 'Cuenta', ask: 'Cabecera de la cuenta' });
    expect(raiz(con).getAttribute('data-ask')).toBe('Cabecera de la cuenta');
    const sin = await crear({ titulo: 'Cuenta' });
    expect(raiz(sin).hasAttribute('data-ask')).toBe(false);
  });

  it('proyecta el contenido en el área derecha', async () => {
    const fixture = TestBed.createComponent(HostProyectado);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const accion = el.querySelector('.accion')!;
    expect(accion).not.toBeNull();
    expect(el.querySelector('.l-extremo__area-derecha')!.contains(accion)).toBe(true);
    expect(el.querySelector('.l-extremo__area-izquierda')!.contains(accion)).toBe(false);
    expect(el.querySelector('mlt-revision-check')).not.toBeNull();
    expect(el.querySelector('h2')!.textContent).toContain('Requisito R-01');
  });
});
