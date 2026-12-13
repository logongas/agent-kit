import { TestBed } from '@angular/core/testing';

import { VistaPartida } from './vista-partida';

describe('VistaPartida', () => {
  async function crear() {
    await TestBed.configureTestingModule({ imports: [VistaPartida] }).compileComponents();
    return TestBed.createComponent(VistaPartida);
  }

  it('se crea', async () => {
    const fixture = await crear();
    fixture.componentRef.setInput('seleccion', 'a');
    await fixture.whenStable();
    expect(fixture.componentInstance).toBeTruthy();
    expect(fixture.componentInstance.seleccion()).toBe('a');
  });

  it('el host lleva la clase de layout y tiene las dos áreas', async () => {
    const fixture = await crear();
    await fixture.whenStable();
    const raiz = fixture.nativeElement as HTMLElement;
    expect(raiz.classList).toContain('l-vista-partida');
    expect(raiz.querySelector('.l-vista-partida__area-lista')).toBeTruthy();
    expect(raiz.querySelector('.l-vista-partida__area-panel')).toBeTruthy();
  });

  it('ask se vuelca en data-ask de la lista, y sin ask no hay atributo', async () => {
    const fixture = await crear();
    await fixture.whenStable();
    const lista = (fixture.nativeElement as HTMLElement).querySelector('.l-vista-partida__area-lista')!;
    expect(lista.hasAttribute('data-ask')).toBe(false);
    fixture.componentRef.setInput('ask', 'Lista de entidades');
    await fixture.whenStable();
    expect(lista.getAttribute('data-ask')).toBe('Lista de entidades');
  });
});
