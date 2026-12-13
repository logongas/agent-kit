import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Route, UrlMatcher, UrlSegment, UrlSegmentGroup, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { matcherCaso, matcherParametro } from './matchers';

const segmentos = (...paths: string[]): UrlSegment[] => paths.map((p) => new UrlSegment(p, {}));
const grupo = new UrlSegmentGroup([], {});
const ruta: Route = {};

describe('matcherParametro', () => {
  const m = matcherParametro('id');

  it('sin segmentos coincide sin consumir nada ni parámetros', () => {
    expect(m([], grupo, ruta)).toEqual({ consumed: [] });
  });

  it('con un segmento lo consume y lo da como el parámetro con ese nombre', () => {
    const s = segmentos('R-01');
    const r = m(s, grupo, ruta)!;
    expect(r.consumed).toEqual(s);
    expect(r.posParams!['id'].path).toBe('R-01');
  });

  it('usa el nombre que se le pide', () => {
    const r = matcherParametro('diagrama')(segmentos('Cuentas'), grupo, ruta)!;
    expect(Object.keys(r.posParams!)).toEqual(['diagrama']);
    expect(r.posParams!['diagrama'].path).toBe('Cuentas');
  });

  it('con dos o más segmentos no coincide', () => {
    expect(m(segmentos('a', 'b'), grupo, ruta)).toBeNull();
    expect(m(segmentos('a', 'b', 'c'), grupo, ruta)).toBeNull();
  });
});

describe('matcherCaso', () => {
  it('sin segmentos coincide sin parámetros', () => {
    expect(matcherCaso([], grupo, ruta)).toEqual({ consumed: [] });
  });

  it('con un segmento da el parámetro id', () => {
    const s = segmentos('CU-04');
    const r = matcherCaso(s, grupo, ruta)!;
    expect(r.consumed).toEqual(s);
    expect(r.posParams!['id'].path).toBe('CU-04');
    expect(r.posParams!['pestana']).toBeUndefined();
  });

  it.each(['flujo', 'escenarios'])('con «id/%s» da los parámetros id y pestana', (pestana) => {
    const s = segmentos('CU-04', pestana);
    const r = matcherCaso(s, grupo, ruta)!;
    expect(r.consumed).toEqual(s);
    expect(r.posParams!['id'].path).toBe('CU-04');
    expect(r.posParams!['pestana'].path).toBe(pestana);
  });

  it('con una segunda parte que no es una pestaña no coincide', () => {
    expect(matcherCaso(segmentos('CU-04', 'otra'), grupo, ruta)).toBeNull();
    expect(matcherCaso(segmentos('CU-04', 'Flujo'), grupo, ruta)).toBeNull();
  });

  it('con tres o más segmentos no coincide', () => {
    expect(matcherCaso(segmentos('CU-04', 'flujo', 'x'), grupo, ruta)).toBeNull();
  });
});

describe('matchers con el router', () => {
  let construidos = 0;

  /** Página de prueba: cuenta cuántas veces se construye y recibe los parámetros como inputs. */
  @Component({ template: '{{ id() }}|{{ pestana() }}' })
  class Pagina {
    readonly id = input<string>();
    readonly pestana = input<string>();

    constructor() {
      construidos++;
    }
  }

  async function arrancar(matcher: UrlMatcher) {
    construidos = 0;
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: 'x', children: [{ matcher, component: Pagina }] }], withComponentInputBinding())],
    });
    return RouterTestingHarness.create();
  }

  const texto = (h: RouterTestingHarness) => (h.routeNativeElement as HTMLElement).textContent;

  it('matcherParametro: /x/a → /x/b → /x reutiliza una sola instancia de la página', async () => {
    const harness = await arrancar(matcherParametro('id'));

    const pagina = await harness.navigateByUrl('/x/a', Pagina);
    expect(texto(harness)).toBe('a|');
    await harness.navigateByUrl('/x/b');
    expect(harness.routeDebugElement!.componentInstance).toBe(pagina);
    expect(texto(harness)).toBe('b|');
    await harness.navigateByUrl('/x');
    expect(harness.routeDebugElement!.componentInstance).toBe(pagina);
    expect(texto(harness)).toBe('|');

    expect(construidos).toBe(1);
  });

  it('matcherParametro: /x/a/b no coincide con la ruta', async () => {
    const harness = await arrancar(matcherParametro('id'));
    await expect(harness.navigateByUrl('/x/a/b')).rejects.toThrow();
  });

  it('matcherCaso: /x → /x/CU-01 → /x/CU-01/escenarios → /x/CU-02 usa una sola instancia con id y pestana', async () => {
    const harness = await arrancar(matcherCaso);

    const pagina = await harness.navigateByUrl('/x', Pagina);
    expect(texto(harness)).toBe('|');
    await harness.navigateByUrl('/x/CU-01');
    expect(texto(harness)).toBe('CU-01|');
    await harness.navigateByUrl('/x/CU-01/escenarios');
    expect(texto(harness)).toBe('CU-01|escenarios');
    await harness.navigateByUrl('/x/CU-02');
    expect(texto(harness)).toBe('CU-02|');

    expect(harness.routeDebugElement!.componentInstance).toBe(pagina);
    expect(construidos).toBe(1);
  });

  it('matcherCaso: una pestaña desconocida no coincide con la ruta', async () => {
    const harness = await arrancar(matcherCaso);
    await expect(harness.navigateByUrl('/x/CU-01/otra')).rejects.toThrow();
  });
});
