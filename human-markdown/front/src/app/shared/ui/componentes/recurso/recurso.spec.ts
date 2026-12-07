import { HttpErrorResponse, HttpResourceRef } from '@angular/common/http';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { mensajeDeError, Recurso } from './recurso';

describe('mensajeDeError', () => {
  it('lee el message de un Error', () => {
    expect(mensajeDeError(new Error('Falló la carga'))).toBe('Falló la carga');
  });

  it('lee el message de un HttpErrorResponse, que no es un Error', () => {
    const error = new HttpErrorResponse({ status: 500, statusText: 'Server Error', url: '/api/spec.json' });
    expect(error instanceof Error).toBe(false);
    expect(mensajeDeError(error)).toBe(error.message);
    expect(mensajeDeError(error)).toContain('500');
  });

  it('lee el message de un objeto con message de texto', () => {
    expect(mensajeDeError({ message: 'Sin red' })).toBe('Sin red');
  });

  it('usa un texto legible de respaldo con un valor raro', () => {
    for (const raro of [{}, { message: 3 }, { message: '' }, 42, null, undefined, new Error('')]) {
      const texto = mensajeDeError(raro);
      expect(texto).toBe('No se han podido cargar los datos.');
      expect(texto).not.toContain('[object Object]');
    }
  });
});

describe('Recurso', () => {
  function crear(error: unknown) {
    TestBed.configureTestingModule({ imports: [Recurso] });
    const fixture = TestBed.createComponent(Recurso);
    const recurso = { isLoading: signal(false), error: signal(error), hasValue: signal(false) } as unknown as HttpResourceRef<unknown>;
    fixture.componentRef.setInput('recurso', recurso);
    return fixture;
  }

  it('enseña el message de un HttpErrorResponse y no [object Object]', async () => {
    const error = new HttpErrorResponse({ status: 500, statusText: 'Server Error', url: '/api/spec.json' });
    const fixture = crear(error);
    await fixture.whenStable();
    const texto = (fixture.nativeElement as HTMLElement).textContent!;
    expect(texto).toContain('500');
    expect(texto).not.toContain('[object Object]');
  });
});

@Component({
  selector: 'mlt-recurso-prueba',
  imports: [Recurso],
  template: `<mlt-recurso [recurso]="recurso()"><p id="contenido">Contenido cargado</p></mlt-recurso>`,
})
class Anfitrion {
  readonly recurso = signal<HttpResourceRef<unknown>>(null as unknown as HttpResourceRef<unknown>);
}

describe('Recurso (recarga con valor)', () => {
  function recursoFalso() {
    const isLoading = signal(false);
    const hasValue = signal(false);
    const error = signal<unknown>(undefined);
    const recurso = { isLoading, hasValue, error } as unknown as HttpResourceRef<unknown>;
    return { recurso, isLoading, hasValue, error };
  }

  function crear(recurso: HttpResourceRef<unknown>) {
    TestBed.configureTestingModule({ imports: [Anfitrion] });
    const fixture = TestBed.createComponent(Anfitrion);
    fixture.componentInstance.recurso.set(recurso);
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;
  const contenido = (f: { nativeElement: unknown }) => raiz(f).querySelector('#contenido');
  const barra = (f: { nativeElement: unknown }) => raiz(f).querySelector('mat-progress-bar');

  it('mientras no hay valor enseña la barra de carga y oculta el contenido', async () => {
    const { recurso, isLoading } = recursoFalso();
    isLoading.set(true);
    const fixture = crear(recurso);
    await fixture.whenStable();
    expect(barra(fixture)).not.toBeNull();
    expect(contenido(fixture)).toBeNull();
  });

  it('con valor enseña el contenido y no la barra', async () => {
    const { recurso, hasValue } = recursoFalso();
    hasValue.set(true);
    const fixture = crear(recurso);
    await fixture.whenStable();
    expect(contenido(fixture)).not.toBeNull();
    expect(barra(fixture)).toBeNull();
  });

  it('en una recarga con valor no destruye el contenido ni enseña la barra', async () => {
    const { recurso, hasValue, isLoading } = recursoFalso();
    hasValue.set(true);
    const fixture = crear(recurso);
    await fixture.whenStable();
    const antes = contenido(fixture);
    expect(antes).not.toBeNull();

    isLoading.set(true);
    await fixture.whenStable();
    expect(barra(fixture)).toBeNull();
    expect(contenido(fixture)).toBe(antes);
    expect(raiz(fixture).contains(antes)).toBe(true);

    isLoading.set(false);
    await fixture.whenStable();
    expect(contenido(fixture)).toBe(antes);
  });

  it('si la recarga falla (el recurso en error ya no tiene valor), mantiene el contenido y no enseña el error', async () => {
    const { recurso, hasValue, isLoading, error } = recursoFalso();
    hasValue.set(true);
    const fixture = crear(recurso);
    await fixture.whenStable();
    const antes = contenido(fixture);

    isLoading.set(true);
    await fixture.whenStable();
    isLoading.set(false);
    hasValue.set(false);
    error.set(new Error('Back caído'));
    await fixture.whenStable();

    expect(contenido(fixture)).toBe(antes);
    expect(barra(fixture)).toBeNull();
    expect(raiz(fixture).textContent).not.toContain('Back caído');
  });

  it('el reintento tras un error con valor previo tampoco tapa el contenido', async () => {
    const { recurso, hasValue, isLoading, error } = recursoFalso();
    hasValue.set(true);
    const fixture = crear(recurso);
    await fixture.whenStable();
    const antes = contenido(fixture);

    hasValue.set(false);
    error.set(new Error('Back caído'));
    await fixture.whenStable();
    isLoading.set(true);
    error.set(undefined);
    await fixture.whenStable();

    expect(barra(fixture)).toBeNull();
    expect(contenido(fixture)).toBe(antes);

    isLoading.set(false);
    hasValue.set(true);
    await fixture.whenStable();
    expect(contenido(fixture)).toBe(antes);
  });

  it('un error sin ningún valor previo sigue enseñando el error y no el contenido', async () => {
    const { recurso, error } = recursoFalso();
    error.set(new Error('No hay spec'));
    const fixture = crear(recurso);
    await fixture.whenStable();
    expect(raiz(fixture).textContent).toContain('No hay spec');
    expect(contenido(fixture)).toBeNull();
    expect(barra(fixture)).toBeNull();
  });

  it('un reintento tras un error sin valor previo enseña la barra', async () => {
    const { recurso, isLoading, error } = recursoFalso();
    error.set(new Error('No hay spec'));
    const fixture = crear(recurso);
    await fixture.whenStable();
    isLoading.set(true);
    error.set(undefined);
    await fixture.whenStable();
    expect(barra(fixture)).not.toBeNull();
    expect(contenido(fixture)).toBeNull();
  });

  it('si se le pasa otro recurso sin valor, vuelve a tapar con la barra mientras carga', async () => {
    const primero = recursoFalso();
    primero.hasValue.set(true);
    const fixture = crear(primero.recurso);
    await fixture.whenStable();
    expect(contenido(fixture)).not.toBeNull();

    const segundo = recursoFalso();
    segundo.isLoading.set(true);
    fixture.componentInstance.recurso.set(segundo.recurso);
    await fixture.whenStable();
    expect(barra(fixture)).not.toBeNull();
    expect(contenido(fixture)).toBeNull();
  });
});
