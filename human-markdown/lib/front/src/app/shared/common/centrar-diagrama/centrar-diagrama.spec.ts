import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { PosicionesService } from '../../../core/vista/posiciones.service';
import { CentrarDiagrama } from './centrar-diagrama';

describe('CentrarDiagrama', () => {
  const personalizada = signal(true);
  const consultadas: string[] = [];
  const centrar = vi.fn();
  const posicionesFalso = {
    personalizada: (clave: string) => {
      consultadas.push(clave);
      return personalizada();
    },
    centrar: (clave: string) => centrar(clave),
  };

  beforeEach(async () => {
    personalizada.set(true);
    consultadas.length = 0;
    centrar.mockReset();
    await TestBed.configureTestingModule({
      imports: [CentrarDiagrama],
      providers: [provideRouter([]), { provide: PosicionesService, useValue: posicionesFalso }],
    }).compileComponents();
  });

  async function crear(clave = 'diagramas-entidades/Cuentas') {
    const fixture = TestBed.createComponent(CentrarDiagrama);
    fixture.componentRef.setInput('clave', clave);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;

  it('se crea', async () => {
    const fixture = await crear();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('el host lleva la clase c-centrar-diagrama', async () => {
    expect(raiz(await crear()).classList.contains('c-centrar-diagrama')).toBe(true);
  });

  it('con posiciones personalizadas se ve y pinta un button con el texto', async () => {
    const el = raiz(await crear());
    expect(el.hidden).toBe(false);
    const boton = el.querySelector('button')!;
    expect(boton).not.toBeNull();
    expect(boton.textContent).toContain('Centrar');
  });

  it('sin posiciones personalizadas el host está oculto', async () => {
    personalizada.set(false);
    expect(raiz(await crear()).hidden).toBe(true);
  });

  it('pregunta por la clave recibida', async () => {
    await crear('diagramas-pantallas');
    expect(consultadas).toContain('diagramas-pantallas');
  });

  it('se oculta y se muestra al cambiar personalizada', async () => {
    const fixture = await crear();
    personalizada.set(false);
    await fixture.whenStable();
    expect(raiz(fixture).hidden).toBe(true);
    personalizada.set(true);
    await fixture.whenStable();
    expect(raiz(fixture).hidden).toBe(false);
  });

  it('al pulsar el button llama a centrar con la clave', async () => {
    const fixture = await crear('diagramas-entidades/Cuentas');
    raiz(fixture).querySelector('button')!.click();
    expect(centrar).toHaveBeenCalledTimes(1);
    expect(centrar).toHaveBeenCalledWith('diagramas-entidades/Cuentas');
  });
});
