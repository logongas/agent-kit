import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { GrupoContado } from '../../../../core/revision/progreso.service';
import { Cuenta } from '../../../../core/revision/revision.service';
import { ProgresoGrupo, textoProgreso } from './progreso-grupo';

const cuenta = (parcial: Partial<Cuenta>): Cuenta => ({ ok: 0, cambio: 0, no: 0, total: 0, falta: 0, ...parcial });

const grupo: GrupoContado = {
  nombre: 'Entidades',
  cuenta: cuenta({ ok: 3, no: 3, total: 6, falta: 3 }),
  tipos: [
    { nombre: 'Entidades', vista: 'entidades', claves: [], cuenta: cuenta({ ok: 2, no: 1, total: 3, falta: 1 }) },
    { nombre: 'Restricciones (RES)', vista: 'reglas', claves: [], cuenta: cuenta({ ok: 1, cambio: 2, total: 3, falta: 2 }) },
  ],
};

describe('textoProgreso', () => {
  it('con todo revisado dice «los T revisados»', () => {
    expect(textoProgreso(cuenta({ ok: 5, total: 5, falta: 0 }))).toBe('los 5 revisados');
  });

  it('con artefactos por revisar dice «faltan F de T»', () => {
    expect(textoProgreso(cuenta({ ok: 3, no: 2, total: 5, falta: 2 }))).toBe('faltan 2 de 5');
  });

  it('los cambiados cuentan como faltantes', () => {
    expect(textoProgreso(cuenta({ ok: 1, cambio: 1, total: 2, falta: 1 }))).toBe('faltan 1 de 2');
  });

  it('sin artefactos (total 0) dice «faltan 0 de 0», no «los 0 revisados»', () => {
    expect(textoProgreso(cuenta({}))).toBe('faltan 0 de 0');
  });
});

describe('ProgresoGrupo', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [ProgresoGrupo], providers: [provideRouter([])] }).compileComponents();
  });

  async function crear(g: GrupoContado) {
    const fixture = TestBed.createComponent(ProgresoGrupo);
    fixture.componentRef.setInput('grupo', g);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;
  const tipos = (f: { nativeElement: unknown }) => Array.from(raiz(f).querySelectorAll<HTMLAnchorElement>('a.c-progreso-grupo__tipo'));

  it('se crea', async () => {
    const fixture = await crear(grupo);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('pinta una tarjeta con el nombre del grupo como título', async () => {
    const fixture = await crear(grupo);
    expect(raiz(fixture).querySelector('mlt-tarjeta')!.classList.contains('c-progreso-grupo')).toBe(true);
    expect(raiz(fixture).querySelector('.c-tarjeta__titulo')!.textContent).toBe('Entidades');
  });

  it('el total del grupo sale en la cabecera con «faltan F de T»', async () => {
    const fixture = await crear(grupo);
    expect(raiz(fixture).querySelector('mlt-nota[acciones]')!.textContent!.trim()).toBe('faltan 3 de 6');
  });

  it('con todo el grupo revisado la cabecera dice «los T revisados»', async () => {
    const fixture = await crear({ ...grupo, cuenta: cuenta({ ok: 6, total: 6 }) });
    expect(raiz(fixture).querySelector('mlt-nota[acciones]')!.textContent!.trim()).toBe('los 6 revisados');
  });

  it('pinta un enlace por tipo, a su vista, con el nombre y el título del recuento', async () => {
    const fixture = await crear(grupo);
    const enlaces = tipos(fixture);
    expect(enlaces.length).toBe(2);
    expect(enlaces.map((a) => a.getAttribute('href'))).toEqual(['/entidades', '/reglas']);
    expect(enlaces.map((a) => a.getAttribute('title'))).toEqual(['faltan 1 de 3', 'faltan 2 de 3']);
    expect(enlaces[0].querySelector('mlt-nota')!.textContent!.trim()).toBe('Entidades');
    expect(enlaces[1].querySelector('mlt-nota')!.textContent!.trim()).toBe('Restricciones (RES)');
  });

  it('cada tipo pinta una rueda con su recuento', async () => {
    const fixture = await crear(grupo);
    const ruedas = Array.from(raiz(fixture).querySelectorAll('mlt-progreso-rueda .c-progreso-rueda'));
    expect(ruedas.map((r) => r.getAttribute('aria-label'))).toEqual(['faltan 1 de 3', 'faltan 2 de 3']);
    expect(ruedas.map((r) => r.querySelector('.c-progreso-rueda__centro')!.textContent!.trim())).toEqual(['1', '2']);
  });

  it('un tipo completo dice «los T revisados» en su título y ✓ en la rueda', async () => {
    const completo: GrupoContado = {
      nombre: 'G',
      cuenta: cuenta({ ok: 4, total: 4 }),
      tipos: [{ nombre: 'Actores', vista: 'actores', claves: [], cuenta: cuenta({ ok: 4, total: 4 }) }],
    };
    const fixture = await crear(completo);
    expect(tipos(fixture)[0].getAttribute('title')).toBe('los 4 revisados');
    expect(raiz(fixture).querySelector('.c-progreso-rueda__centro')!.textContent!.trim()).toBe('✓');
  });

  it('el chip de cambiados solo sale en los tipos con cambio > 0', async () => {
    const fixture = await crear(grupo);
    const enlaces = tipos(fixture);
    expect(enlaces[0].querySelector('mlt-chip')).toBeNull();
    const chip = enlaces[1].querySelector('mlt-chip')!;
    expect(chip.textContent!.trim()).toBe('⚠ 2 cambiados');
    expect(chip.querySelector('.c-chip--aviso')).not.toBeNull();
    expect(chip.querySelector('.c-chip--pequeno')).not.toBeNull();
  });

  it('un solo cambiado va en singular', async () => {
    const g: GrupoContado = {
      nombre: 'G',
      cuenta: cuenta({ cambio: 1, total: 2, falta: 1, ok: 1 }),
      tipos: [{ nombre: 'Actores', vista: 'actores', claves: [], cuenta: cuenta({ cambio: 1, total: 2, falta: 1, ok: 1 }) }],
    };
    const fixture = await crear(g);
    expect(raiz(fixture).querySelector('mlt-chip')!.textContent!.trim()).toBe('⚠ 1 cambiado');
  });

  it('un grupo sin tipos no pinta enlaces', async () => {
    const fixture = await crear({ nombre: 'Vacío', cuenta: cuenta({}), tipos: [] });
    expect(tipos(fixture).length).toBe(0);
  });
});
