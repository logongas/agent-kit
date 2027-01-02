import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';

import {
  FORMATO,
  type Grafo,
  type Id,
  type IdEstado,
  type Pieza,
} from '../../../../../../../grafo/index.ts';
import { provideIconos } from '../../../../core/iconos/iconos';
import { CodigoService } from './codigo-service';
import type { DatosCodigo } from './dialogo-codigo';

const pieza = (id: Id, estado: IdEstado, en: Pieza['en'], cambios: Partial<Pieza> = {}): Pieza => ({
  id,
  padre: null,
  nombre: id,
  en,
  clase: 'fichero',
  tipo: 'clase',
  estado,
  lineas: { mas: 0, menos: 0 },
  ficheros: [`src/${id}.java`],
  tests: [],
  ...cambios,
});

const GRAFO: Grafo = {
  formato: FORMATO,
  comparacion: { titulo: 'Una rama', base: 'develop', actual: 'rama' },
  estados: [
    { id: 'nuevo', nombre: 'Nuevo', color: '#f99b1c' },
    { id: 'cambiado', nombre: 'Cambiado', color: '#5bb8f5' },
    { id: 'igual', nombre: 'Sin cambios', color: '#3a5068' },
    { id: 'borrado', nombre: 'Borrado', color: '#ff8fa8' },
  ],
  tipos: [],
  nodos: [
    pieza('I', 'igual', 'ambas', { rutaAntes: { 'src/I.java': 'viejo/I.java' } }),
    pieza('Borrada', 'borrado', 'antes'),
    pieza('Nueva', 'nuevo', 'ahora'),
    // Su estado no es el de sus ficheros: cada pestaña va por el suyo
    pieza('Dos', 'igual', 'ambas', { ficheros: ['src/A.java', 'src/B.java', 'src/Igual.java'] }),
  ],
  relaciones: [{ de: 'Borrada', a: 'I', clase: 'implementa', flujo: 'inverso', en: 'antes' }],
  ficheros: {
    'src/I.java': {
      lenguaje: 'java',
      antes: 'interface <b>Vieja</b> {}',
      ahora: 'interface <b>I</b> {}',
    },
    'src/Borrada.java': { lenguaje: 'java', antes: 'class Borrada {}', ahora: null },
    'src/Nueva.java': { lenguaje: 'java', antes: null, ahora: 'class Nueva {}' },
    'src/A.java': { lenguaje: 'java', antes: 'class A {}', ahora: 'class AA {}' },
    'src/B.java': { lenguaje: 'java', antes: 'class B {}', ahora: 'class BB {}' },
    'src/Igual.java': { lenguaje: 'java', antes: 'class Igual {}', ahora: 'class Igual {}' },
  },
  pantallas: [],
  vistas: [],
  avisos: [],
  fuera: [],
};

describe('CodigoService', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideIconos()] }));
  afterEach(async () => {
    TestBed.inject(MatDialog).closeAll();
    await vi.waitFor(() => expect(dialogos()).toHaveLength(0));
  });

  const dialogos = (): Element[] => [...document.querySelectorAll('hc-dialogo-codigo')];
  const texto = (selector: string): string | undefined =>
    dialogos()[0].querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim();
  const pestanas = (): HTMLElement[] => [
    ...dialogos()[0].querySelectorAll<HTMLElement>('[role="tab"]'),
  ];
  const pulsar = (nombre: string): void =>
    [...dialogos()[0].querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === nombre)
      ?.click();
  const modoPuesto = (): string | undefined => texto('[aria-pressed="true"]');
  const tipos = (): (string | undefined)[] =>
    [...dialogos()[0].querySelectorAll<HTMLElement>('[data-tipo]')].map((l) => l.dataset['tipo']);
  const esperar = (): Promise<void> => new Promise((listo) => setTimeout(listo));
  async function abrir(cambios: Partial<DatosCodigo>): Promise<void> {
    TestBed.inject(CodigoService).abrir({
      grafo: GRAFO,
      id: 'I',
      version: 'ahora',
      implementaciones: false,
      ...cambios,
    });
    await esperar();
  }

  it('enseña el nombre, las pestañas, la ruta, la de antes y el texto tal cual', async () => {
    await abrir({});
    expect(texto('h2')).toBe('I');
    expect(
      pestanas().map((p) =>
        [...p.querySelectorAll('.c-pestanas__titulo, small')]
          .map((e) => e.textContent)
          .filter(Boolean)
          .join(' '),
      ),
    ).toEqual(['I interfaz', 'Borrada implementación']);
    expect(pestanas().map((p) => p.getAttribute('aria-selected'))).toEqual(['true', 'false']);
    expect(texto('.c-dialogo-codigo__ruta')).toBe('src/I.java Antes: viejo/I.java');
    pulsar('Completo');
    await esperar();
    expect(texto('code')).toBe('interface <b>I</b> {}');
  });

  it('lo que ha cambiado abre con el diff, y «Completo» lo enseña entero', async () => {
    await abrir({});
    expect(modoPuesto()).toBe('Cambios');
    expect(tipos()).toEqual(['nueva', 'borrada']);
    pulsar('Completo');
    await esperar();
    expect(modoPuesto()).toBe('Completo');
    expect(tipos()).toEqual([]);
    pulsar('Cambios');
    await esperar();
    expect(tipos()).toEqual(['nueva', 'borrada']);
  });

  it('cada pestaña recuerda si enseña los cambios o el completo', async () => {
    await abrir({ id: 'Dos' });
    pulsar('Completo');
    pestanas()[1].click();
    await esperar();
    expect(modoPuesto()).toBe('Cambios');
    pestanas()[0].click();
    await esperar();
    expect(modoPuesto()).toBe('Completo');
  });

  it('lo que es igual, o solo está en una versión, sale completo y sin botón', async () => {
    await abrir({ id: 'Dos' });
    pestanas()[2].click();
    await esperar();
    expect(texto('code')).toBe('class Igual {}');
    expect(modoPuesto()).toBeUndefined();
    TestBed.inject(MatDialog).closeAll();
    await vi.waitFor(() => expect(dialogos()).toHaveLength(0));
    await abrir({ id: 'Nueva' });
    expect(texto('code')).toBe('class Nueva {}');
    expect(modoPuesto()).toBeUndefined();
  });

  it('el estado es el del edificio: con la interfaz fundida, el de todas', async () => {
    await abrir({});
    expect(texto('.c-dialogo-codigo__estado')).toBe('Cambiado');
  });

  it('con las implementaciones por separado, el estado es el suyo, y las pestañas las mismas', async () => {
    await abrir({ implementaciones: true });
    expect(texto('.c-dialogo-codigo__estado')).toBe('Sin cambios');
    expect(pestanas()).toHaveLength(2);
  });

  it('en «Antes» sale el texto de antes', async () => {
    await abrir({ version: 'antes' });
    expect(texto('code')).toBe('interface <b>Vieja</b> {}');
    expect(modoPuesto()).toBeUndefined();
    pestanas()[1].click();
    await esperar();
    expect(texto('code')).toBe('class Borrada {}');
  });

  it('lo que no está en la versión que se mira lo dice', async () => {
    await abrir({});
    pestanas()[1].click();
    await esperar();
    expect(texto('.c-dialogo-codigo__ruta')).toBe('src/Borrada.java');
    expect(texto('.c-dialogo-codigo__codigo')).toBe('Ya no existe');
    expect(dialogos()[0].querySelector('code')).toBeNull();
  });

  it('y lo que aún no estaba, también', async () => {
    await abrir({ id: 'Nueva', version: 'antes' });
    expect(texto('.c-dialogo-codigo__codigo')).toBe('No existía antes');
  });

  it('con uno abierto no abre otro, y al cerrarlo sí', async () => {
    await abrir({});
    await abrir({ id: 'Nueva' });
    expect(dialogos()).toHaveLength(1);
    expect(texto('h2')).toBe('I');
    dialogos()[0].querySelector<HTMLElement>('button[aria-label="Cerrar"]')?.click();
    await vi.waitFor(() => expect(dialogos()).toHaveLength(0));
    await abrir({ id: 'Nueva' });
    expect(texto('h2')).toBe('Nueva');
  });
});
