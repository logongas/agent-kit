import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { SpecJson } from '../../../../api/spec/spec.model';
import { Especificacion } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { Artefacto } from '../../../../shared/common/artefacto/artefacto';
import { CampoArtefacto } from './campo';

const json: SpecJson = {
  formato: 'human-spec/spec@1',
  meta: { proyecto: 'Banco', modulo: 'Cuentas' },
  titulo: 'Banco',
  resumen: '',
  problema: '',
  actores: [],
  requisitos: [],
  datos: {
    entidades: [
      {
        nombre: 'Cuenta',
        campos: [
          { nombre: 'iban', tipo: 'texto', tamano: 24, obligatorio: true, nota: 'Es **único** (VAL-01)' },
          { nombre: 'saldo', tipo: 'decimal', calculado: true },
          { nombre: 'alias', tipo: 'texto' },
        ],
        restricciones: [{ id: 'RES-01', texto: 'No negativo', campo: 'saldo' }],
        calculados: [{ id: 'CC-01', texto: 'saldo', calculo: 'suma' }],
        operaciones: [{ nombre: 'Crear', valida: [{ id: 'VAL-01', texto: 'IBAN válido', campo: 'iban' }] }],
      },
    ],
  },
  casosUso: [],
  pantallas: { lista: [] },
};

/** Anfitrión que pone `conEntidad` como atributo sin valor. */
@Component({
  imports: [CampoArtefacto],
  template: `<mlt-campo [artefacto]="campo" estilo="resumido" conEntidad />`,
})
class Anfitrion {
  readonly campo = new Especificacion(json).campoMencionado('Cuenta', 'saldo');
}

describe('CampoArtefacto', () => {
  const m = new Especificacion(json);

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CampoArtefacto, Anfitrion],
      providers: [provideRouter([]), { provide: SpecService, useValue: { m } }],
    }).compileComponents();
  });

  async function crear(nombre: string, entradas: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(CampoArtefacto);
    fixture.componentRef.setInput('artefacto', m.campoMencionado('Cuenta', nombre));
    for (const [clave, valor] of Object.entries(entradas)) fixture.componentRef.setInput(clave, valor);
    await fixture.whenStable();
    return fixture;
  }

  type Raiz = { nativeElement: unknown };
  const raiz = (f: Raiz) => f.nativeElement as HTMLElement;
  const refs = (f: Raiz) => Array.from(raiz(f).querySelectorAll(':scope > div > mlt-ref')).map((r) => r.textContent!.trim());

  it('es un artefacto sin check ni id, que se nombra con su entidad', async () => {
    const campo = (await crear('iban')).componentInstance;
    expect(campo).toBeInstanceOf(Artefacto);
    expect(campo.claveRevision()).toBe('');
    expect(campo.idDom()).toBeNull();
    expect(campo.ask()).toBe('campo iban de Cuenta');
  });

  describe('completo', () => {
    it('pinta el nombre, el tipo en un chip mono, «obligatorio», las notas y sus reglas, sin check', async () => {
      const fixture = await crear('iban');
      expect(raiz(fixture).getAttribute('data-ask')).toBe('campo iban de Cuenta');
      expect(raiz(fixture).querySelector('.c-campo__nombre')!.textContent).toBe('iban');
      expect(raiz(fixture).querySelector('.c-chip--mono')!.textContent!.trim()).toBe('texto(24)');
      expect(raiz(fixture).querySelector('mlt-nota')!.textContent!.trim()).toBe('obligatorio');
      expect(raiz(fixture).querySelector('mlt-texto-enlazado strong')!.textContent).toBe('único');
      expect(refs(fixture)).toEqual(['VAL-01']);
      expect(raiz(fixture).querySelector('mlt-revision-check')).toBeNull();
    });

    it('un campo calculado dice «calculado» y lleva las reglas de ese campo', async () => {
      const fixture = await crear('saldo');
      expect(raiz(fixture).querySelector('mlt-nota')!.textContent!.trim()).toBe('calculado');
      expect(refs(fixture)).toEqual(['RES-01', 'CC-01']);
    });

    it('sin marcas, notas ni reglas solo pinta el nombre y el tipo', async () => {
      const fixture = await crear('alias');
      expect(raiz(fixture).textContent!.replace(/\s+/g, ' ').trim()).toBe('aliastexto');
      expect(raiz(fixture).querySelector('mlt-nota, mlt-texto-enlazado, mlt-ref')).toBeNull();
    });
  });

  describe('resumido', () => {
    const enlace = (f: Raiz) => raiz(f).querySelector('a.c-chip')!;
    const texto = (f: Raiz) => raiz(f).querySelector('.c-chip-resumido__texto')!.textContent;

    it('es solo el chip con el nombre y la flecha, en neutro, que lleva a la entidad', async () => {
      const fixture = await crear('iban', { estilo: 'resumido' });
      expect(texto(fixture)).toBe('iban');
      expect(enlace(fixture).getAttribute('href')).toBe('/entidades/Cuenta?campo=iban');
      expect(enlace(fixture).classList.contains('c-chip--neutro')).toBe(true);
      expect(enlace(fixture).querySelector('mat-icon')!.textContent).toBe('arrow_forward');
      expect(raiz(fixture).querySelector('mlt-ref, mlt-nota, mlt-revision-check')).toBeNull();
      expect(raiz(fixture).classList.contains('c-campo--resumido')).toBe(true);
    });

    it('ni el chip ni el host llevan data-ask', async () => {
      const fixture = await crear('iban', { estilo: 'resumido' });
      expect(enlace(fixture).getAttribute('data-ask')).toBeNull();
      expect(raiz(fixture).hasAttribute('data-ask')).toBe(false);
    });

    it('con conEntidad (vale como atributo sin valor) pone «Entidad.nombre»', async () => {
      const fixture = TestBed.createComponent(Anfitrion);
      await fixture.whenStable();
      expect(texto(fixture)).toBe('Cuenta.saldo');
    });

    it('un nombre que no es un campo (una relación) lleva igual a la entidad', async () => {
      const fixture = await crear('movimientos', { estilo: 'resumido' });
      expect(texto(fixture)).toBe('movimientos');
      expect(enlace(fixture).getAttribute('href')).toBe('/entidades/Cuenta?campo=movimientos');
    });
  });
});
