import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';

import { SpecJson } from '../../../../api/spec/spec.model';
import { RevisionService } from '../../../../core/revision/revision.service';
import { Especificacion } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { Pestanas } from '../../../../shared/ui/componentes/pestanas/pestanas';
import { CasoPane, PestanaCaso } from './caso-pane';

const json: SpecJson = {
  formato: 'human-spec/spec@1',
  meta: { proyecto: 'Banco', modulo: 'Cuentas' },
  titulo: 'Cuentas',
  resumen: '',
  problema: '',
  actores: [],
  requisitos: [],
  datos: { entidades: [] },
  casosUso: [
    {
      id: 'CU-01',
      nombre: 'Consultar mis cuentas',
      actor: 'Cliente',
      requisitos: ['R-01', 'R-02'],
      pantallas: ['P-01'],
      pasos: [
        { n: '1', texto: 'El cliente entra en Cuentas', pantalla: 'P-01' },
        { n: '2', texto: 'Ve sus cuentas' },
      ],
      escenarios: [
        { id: 'ESC-01', nombre: 'Ve sus cuentas', tipo: 'feliz', pasos: [{ n: '1', texto: 'Ana entra' }], espera: [{ texto: 'Ve dos cuentas' }] },
        { id: 'ESC-02', nombre: 'No tiene cuentas', tipo: 'pantalla', pasos: [], espera: [{ texto: 'Ve un aviso' }] },
      ],
    },
    {
      id: 'CU-02',
      nombre: 'Abrir cuenta',
      actor: 'Cliente',
      pantallas: ['P-01'],
      pasos: [{ n: '1', texto: 'El cliente entra en Cuentas', pantalla: 'P-01' }],
    },
  ],
  pantallas: { lista: [{ id: 'P-01', nombre: 'Mis cuentas', filas: [[[{ tipo: 'titulo', textos: ['Mis cuentas'] }]]] }] },
};

describe('CasoPane', () => {
  const m = new Especificacion(json);
  const revisionFalsa = {
    has: () => true,
    estado: () => 'no',
    que: (k: string) => k,
    fecha: () => '',
    progreso: () => ({ hechos: 0, total: 1 }),
    toggle: () => undefined,
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CasoPane],
      providers: [
        provideRouter([]),
        { provide: SpecService, useValue: { m, modelo: signal(m) } },
        { provide: RevisionService, useValue: revisionFalsa },
      ],
    }).compileComponents();
  });

  async function crear(id: string, pestana?: PestanaCaso) {
    const fixture = TestBed.createComponent(CasoPane);
    fixture.componentRef.setInput('caso', m.caso(id));
    if (pestana) fixture.componentRef.setInput('pestana', pestana);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;
  const enlaces = (f: { nativeElement: unknown }) => [...raiz(f).querySelectorAll<HTMLElement>('a[mat-tab-link]')];
  const activas = (f: { nativeElement: unknown }) => enlaces(f).map((e) => e.classList.contains('mdc-tab--active'));

  it('se crea', async () => {
    const fixture = await crear('CU-01');
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('el host lleva el id del caso de uso y su data-ask', async () => {
    const fixture = await crear('CU-01');
    expect(raiz(fixture).getAttribute('id')).toBe('CU-01');
    expect(raiz(fixture).getAttribute('data-ask')).toBe('caso de uso CU-01 · Consultar mis cuentas');
  });

  describe('cabecera', () => {
    it('tiene el check, la referencia y el nombre como título', async () => {
      const fixture = await crear('CU-01');
      const cabecera = raiz(fixture).querySelector('.c-caso-pane__cabecera')!;
      expect(cabecera.querySelector('mlt-revision-check')).not.toBeNull();
      expect(cabecera.querySelector('mlt-ref [data-ref]')!.getAttribute('data-ref')).toBe('CU-01');
      expect(cabecera.querySelector('h2')!.textContent!.trim()).toBe('Consultar mis cuentas');
    });

    it('enseña una referencia por cada requisito del caso', async () => {
      const fixture = await crear('CU-01');
      const refs = [...raiz(fixture).querySelectorAll('.l-extremo__area-derecha [data-ref]')].map((r) => r.getAttribute('data-ref'));
      expect(refs).toEqual(['R-01', 'R-02']);
    });

    it('sin requisitos no enseña ninguna', async () => {
      const fixture = await crear('CU-02');
      expect(raiz(fixture).querySelectorAll('.l-extremo__area-derecha [data-ref]').length).toBe(0);
    });
  });

  describe('pestañas', () => {
    it('hay tres, Flujo, Escenarios y Descripción, Escenarios con el número de escenarios', async () => {
      const fixture = await crear('CU-01');
      expect(enlaces(fixture).map((e) => e.textContent!.replace(/\s+/g, ' ').trim())).toEqual(['Flujo', 'Escenarios 2', 'Descripción']);
      expect(enlaces(fixture)[1].querySelector('.c-pestanas__contador')!.textContent).toBe('2');
      expect(enlaces(fixture)[0].querySelector('.c-pestanas__contador')).toBeNull();
    });

    it('un caso sin escenarios cuenta 0', async () => {
      const fixture = await crear('CU-02');
      expect(enlaces(fixture)[1].querySelector('.c-pestanas__contador')!.textContent).toBe('0');
    });

    it('por defecto está activa Flujo', async () => {
      const fixture = await crear('CU-01');
      expect(fixture.componentInstance.pestana()).toBe('flujo');
      expect(activas(fixture)).toEqual([true, false, false]);
    });

    it('con pestana escenarios está activa Escenarios', async () => {
      const fixture = await crear('CU-01', 'escenarios');
      expect(activas(fixture)).toEqual([false, true, false]);
    });
  });

  describe('Flujo', () => {
    it('enseña el árbol, el check del flujo y el actor', async () => {
      const fixture = await crear('CU-01', 'flujo');
      const flujo = raiz(fixture).querySelector('.c-caso-pane__flujo')!;
      expect(flujo.querySelector('mlt-caso-arbol')).not.toBeNull();
      expect(flujo.querySelector('mlt-revision-check')).not.toBeNull();
      expect(flujo.querySelector('.c-caso-pane__revision mlt-nota')!.textContent).toContain('Actor: Cliente');
    });

    it('no enseña los escenarios ni su bloque', async () => {
      const fixture = await crear('CU-01', 'flujo');
      expect(raiz(fixture).querySelector('mlt-escenario')).toBeNull();
      expect(raiz(fixture).querySelector('.c-caso-pane__escenarios')).toBeNull();
    });
  });

  describe('Escenarios', () => {
    it('enseña un mlt-escenario por escenario del caso y su data-ask', async () => {
      const fixture = await crear('CU-01', 'escenarios');
      const bloque = raiz(fixture).querySelector('.c-caso-pane__escenarios')!;
      expect(bloque.getAttribute('data-ask')).toBe('escenarios de CU-01');
      expect([...bloque.querySelectorAll('mlt-escenario .c-escenario')].map((e) => e.getAttribute('id'))).toEqual(['ESC-01', 'ESC-02']);
    });

    it('no pinta el árbol del flujo', async () => {
      const fixture = await crear('CU-01', 'escenarios');
      expect(raiz(fixture).querySelector('mlt-caso-arbol')).toBeNull();
      expect(raiz(fixture).querySelector('.c-caso-pane__flujo')).toBeNull();
    });

    it('un caso sin escenarios enseña la nota', async () => {
      const fixture = await crear('CU-02', 'escenarios');
      expect(raiz(fixture).querySelector('mlt-escenario')).toBeNull();
      expect(raiz(fixture).querySelector('.c-caso-pane__escenarios mlt-nota')!.textContent!.trim()).toBe(
        'Este caso de uso todavía no tiene escenarios.',
      );
    });

    it('un caso con escenarios no enseña la nota', async () => {
      const fixture = await crear('CU-01', 'escenarios');
      expect(raiz(fixture).querySelector('.c-caso-pane__escenarios mlt-nota')).toBeNull();
    });
  });

  describe('cambiar de pestaña', () => {
    it('pulsar Escenarios cambia el model y el contenido; pulsar Flujo lo devuelve', async () => {
      const fixture = await crear('CU-01');
      const cambios: PestanaCaso[] = [];
      fixture.componentInstance.pestana.subscribe((p) => cambios.push(p));

      enlaces(fixture)[1].click();
      await fixture.whenStable();
      expect(fixture.componentInstance.pestana()).toBe('escenarios');
      expect(activas(fixture)).toEqual([false, true, false]);
      expect(raiz(fixture).querySelectorAll('mlt-escenario').length).toBe(2);
      expect(raiz(fixture).querySelector('mlt-caso-arbol')).toBeNull();

      enlaces(fixture)[0].click();
      await fixture.whenStable();
      expect(fixture.componentInstance.pestana()).toBe('flujo');
      expect(raiz(fixture).querySelector('mlt-caso-arbol')).not.toBeNull();
      expect(raiz(fixture).querySelector('mlt-escenario')).toBeNull();
      expect(cambios).toEqual(['escenarios', 'flujo']);
    });

    it('cambiar el model desde fuera cambia la pestaña visible', async () => {
      const fixture = await crear('CU-01');
      fixture.componentInstance.pestana.set('escenarios');
      await fixture.whenStable();
      expect(activas(fixture)).toEqual([false, true, false]);
      expect(raiz(fixture).querySelectorAll('mlt-escenario').length).toBe(2);
    });

    it('un id de pestaña que no es escenarios se trata como flujo', async () => {
      const fixture = await crear('CU-01', 'escenarios');
      fixture.debugElement.query(By.directive(Pestanas)).componentInstance.activa.set('otra-cosa');
      await fixture.whenStable();
      expect(fixture.componentInstance.pestana()).toBe('flujo');
    });

    it('al cambiar de caso conserva la pestaña elegida', async () => {
      const fixture = await crear('CU-01', 'escenarios');
      fixture.componentRef.setInput('caso', m.caso('CU-02'));
      await fixture.whenStable();
      expect(raiz(fixture).getAttribute('id')).toBe('CU-02');
      expect(fixture.componentInstance.pestana()).toBe('escenarios');
      expect(raiz(fixture).querySelector('.c-caso-pane__escenarios mlt-nota')).not.toBeNull();
    });
  });
});
