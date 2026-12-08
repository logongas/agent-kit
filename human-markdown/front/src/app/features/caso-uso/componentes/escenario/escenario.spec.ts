import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { SpecJson } from '../../../../api/spec/spec.model';
import { RevisionService } from '../../../../core/revision/revision.service';
import { Escenario, Especificacion } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { Artefacto, EstiloArtefacto } from '../../../../shared/common/artefacto/artefacto';
import { EscenarioArtefacto } from './escenario';

const json: SpecJson = {
  formato: 'human-spec/spec@1',
  meta: { proyecto: 'Banco', modulo: 'Cuentas' },
  titulo: 'Cuentas',
  resumen: '',
  problema: '',
  actores: [],
  requisitos: [],
  datos: { entidades: [{ nombre: 'Cuenta', campos: [], operaciones: [{ nombre: 'Cerrar' }] }] },
  casosUso: [
    {
      id: 'CU-05',
      nombre: 'Cerrar cuenta',
      actor: 'Cliente',
      actores: ['Cliente'],
      pantallas: ['P-01', 'P-02'],
      pasos: [],
      escenarios: [
        {
          id: 'ESC-01',
          nombre: 'Cierra una cuenta sin saldo',
          tipo: 'feliz',
          prueba: ['VAL-01', 'RN-01'],
          partida: 'Ana tiene la cuenta ES91 con saldo 0 €',
          pasos: [
            { n: '1', texto: 'Ana entra en «Cuentas»', pantalla: 'P-01' },
            { n: '2', texto: 'Pulsa Cerrar cuenta', pantalla: 'P-02', operacion: { entidad: 'Cuenta', operacion: 'Cerrar' } },
            { n: '3', texto: 'Confirma y vuelve a P-01', pantalla: 'P-01' },
          ],
          espera: [{ texto: 'La cuenta sale en gris', pantalla: 'P-01' }, { texto: 'No se envía ningún correo' }],
        },
        {
          id: 'ESC-02',
          nombre: 'Cierra una cuenta con saldo',
          tipo: 'error',
          pasos: [{ n: '1', texto: 'Ana pulsa Cerrar cuenta', operacion: { entidad: 'Cuenta', operacion: 'Borrar' } }],
          espera: [{ texto: 'Se avisa «Salda la cuenta antes»' }],
        },
        { id: 'ESC-03', nombre: 'Cancela', tipo: 'alternativa', pasos: [], espera: [] },
        { id: 'ESC-04', nombre: 'Lista vacía', tipo: 'pantalla', pasos: [], espera: [{ texto: 'Ve «Aún no tienes cuentas»' }] },
      ],
    },
  ],
  pantallas: { lista: [] },
};

describe('EscenarioArtefacto', () => {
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
      imports: [EscenarioArtefacto],
      providers: [provideRouter([]), { provide: SpecService, useValue: { m } }, { provide: RevisionService, useValue: revisionFalsa }],
    }).compileComponents();
  });

  async function crear(escenario: Escenario) {
    const fixture = TestBed.createComponent(EscenarioArtefacto);
    fixture.componentRef.setInput('artefacto', escenario);
    await fixture.whenStable();
    return fixture;
  }

  const esc = (id: string) => m.escenario(id)!;
  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;
  const tarjeta = (f: { nativeElement: unknown }) => raiz(f).querySelector('.c-escenario')!;
  const matCard = (f: { nativeElement: unknown }) => raiz(f).querySelector('.c-escenario mat-card')!;
  const chipTipo = (f: { nativeElement: unknown }) => raiz(f).querySelector('.c-escenario__cabecera > mlt-chip')!;
  const cabecera = (f: { nativeElement: unknown }) => raiz(f).querySelector('.c-escenario__cabecera')!;
  const etiquetas = (f: { nativeElement: unknown }) => [...raiz(f).querySelectorAll('mlt-etiqueta-seccion')].map((e) => e.textContent!.trim());

  async function crearCon(estilo: EstiloArtefacto) {
    const fixture = TestBed.createComponent(EscenarioArtefacto);
    fixture.componentRef.setInput('artefacto', esc('ESC-01'));
    fixture.componentRef.setInput('estilo', estilo);
    await fixture.whenStable();
    return fixture;
  }

  it('se crea y es un artefacto, completo por defecto', async () => {
    const fixture = await crear(esc('ESC-01'));
    expect(fixture.componentInstance).toBeInstanceOf(Artefacto);
    expect(fixture.componentInstance.estilo()).toBe('completo');
    expect(fixture.componentInstance.claveRevision()).toBe('ESC-01');
  });

  it('con sinId no pone el id y conserva el data-ask y el check', async () => {
    const fixture = await crear(esc('ESC-01'));
    fixture.componentRef.setInput('sinId', true);
    await fixture.whenStable();
    expect(raiz(fixture).querySelector('[id="ESC-01"]')).toBeNull();
    expect(tarjeta(fixture).getAttribute('data-ask')).toBe('escenario ESC-01 · Cierra una cuenta sin saldo');
    expect(cabecera(fixture).querySelector('mlt-revision-check')).not.toBeNull();
  });

  describe('resumido', () => {
    it('es un chip «código · nombre» sin recortar, que lleva a su caso, al escenario, sin tarjeta ni check', async () => {
      const fixture = await crearCon('resumido');
      const enlace = raiz(fixture).querySelector('mlt-chip-resumido a')!;
      expect(enlace.getAttribute('href')).toBe('/casos/ESC-01');
      expect(enlace.querySelector('.c-chip-resumido__codigo')!.textContent).toBe('ESC-01');
      expect(enlace.querySelector('.c-chip-resumido__texto')!.textContent).toBe('Cierra una cuenta sin saldo');
      expect(enlace.classList).toContain('c-chip--neutro');
      expect(enlace.getAttribute('title')).toBeNull();
      expect(raiz(fixture).querySelector('.c-chip-resumido--recortado')).toBeNull();
      expect(raiz(fixture).querySelector('mlt-tarjeta')).toBeNull();
      expect(raiz(fixture).querySelector('mlt-revision-check')).toBeNull();
    });

    it('el data-ask va en el chip, y no hay id', async () => {
      const fixture = await crearCon('resumido');
      expect(raiz(fixture).querySelector('[id]')).toBeNull();
      expect(raiz(fixture).getAttribute('data-ask')).toBeNull();
      expect(raiz(fixture).querySelector('a')!.getAttribute('data-ask')).toBe('escenario ESC-01 · Cierra una cuenta sin saldo');
    });
  });

  it('solo-codigo es la referencia, sin tarjeta, id ni data-ask', async () => {
    const fixture = await crearCon('solo-codigo');
    expect(raiz(fixture).querySelector('mlt-ref [data-ref]')!.getAttribute('data-ref')).toBe('ESC-01');
    expect(raiz(fixture).textContent!.trim()).toBe('ESC-01');
    expect(raiz(fixture).querySelector('mlt-tarjeta')).toBeNull();
    expect(raiz(fixture).querySelector('[id], [data-ask]')).toBeNull();
  });

  it('la tarjeta tiene el id del escenario y su data-ask', async () => {
    const fixture = await crear(esc('ESC-01'));
    expect(tarjeta(fixture).getAttribute('id')).toBe('ESC-01');
    expect(tarjeta(fixture).getAttribute('data-ask')).toBe('escenario ESC-01 · Cierra una cuenta sin saldo');
  });

  it('la cabecera tiene el check, la referencia y el nombre', async () => {
    const fixture = await crear(esc('ESC-01'));
    expect(cabecera(fixture).querySelector('mlt-revision-check')).not.toBeNull();
    expect(cabecera(fixture).querySelector('[data-ref]')!.getAttribute('data-ref')).toBe('ESC-01');
    expect(cabecera(fixture).querySelector('.c-escenario__nombre')!.textContent).toBe('Cierra una cuenta sin saldo');
  });

  describe('tipos', () => {
    it.each([
      ['ESC-01', 'Camino feliz', 'exito'],
      ['ESC-02', 'Error', 'peligro'],
      ['ESC-03', 'Alternativa', 'neutro'],
      ['ESC-04', 'Lo que se ve', 'acento'],
    ])('%s se llama «%s» y usa el tono %s en la tarjeta y en el chip', async (id, nombre, tono) => {
      const fixture = await crear(esc(id));
      expect(chipTipo(fixture).textContent!.trim()).toBe(nombre);
      expect(chipTipo(fixture).querySelector('.c-chip')!.classList).toContain(`c-chip--${tono}`);
      expect(matCard(fixture).classList).toContain(`c-tarjeta--${tono}`);
      expect(matCard(fixture).classList).toContain('c-tarjeta--borde-izquierdo');
    });

    it('un tipo desconocido sale con su propio nombre y en tono neutro', async () => {
      const fixture = await crear({ ...esc('ESC-01'), tipoEsc: 'rarisimo' });
      expect(chipTipo(fixture).textContent!.trim()).toBe('rarisimo');
      expect(matCard(fixture).classList).toContain('c-tarjeta--neutro');
    });
  });

  describe('prueba y partida', () => {
    it('si hay «Prueba» enseña las referencias de las reglas que prueba', async () => {
      const fixture = await crear(esc('ESC-01'));
      const prueba = raiz(fixture).querySelector('.c-escenario__prueba')!;
      expect(prueba.querySelector('mlt-etiqueta-seccion')!.textContent!.trim()).toBe('Prueba');
      expect([...prueba.querySelectorAll('[data-ref]')].map((r) => r.getAttribute('data-ref'))).toEqual(['VAL-01', 'RN-01']);
      expect(etiquetas(fixture)).toContain('Prueba');
    });

    it('si no prueba nada no enseña «Prueba»', async () => {
      const fixture = await crear(esc('ESC-02'));
      expect(raiz(fixture).querySelector('.c-escenario__prueba')).toBeNull();
      expect(etiquetas(fixture)).not.toContain('Prueba');
    });

    it('si hay partida la enseña bajo «Partida»', async () => {
      const fixture = await crear(esc('ESC-01'));
      expect(etiquetas(fixture)).toContain('Partida');
      expect(raiz(fixture).querySelector('mlt-texto')!.textContent).toContain('Ana tiene la cuenta ES91 con saldo 0 €');
    });

    it('sin partida no enseña «Partida» ni el texto', async () => {
      const fixture = await crear(esc('ESC-02'));
      expect(etiquetas(fixture)).not.toContain('Partida');
      expect(raiz(fixture).querySelector('mlt-texto')).toBeNull();
    });

    it('siempre enseña «Pasos» y «Se espera»', async () => {
      const fixture = await crear(esc('ESC-03'));
      expect(etiquetas(fixture)).toEqual(['Pasos', 'Se espera']);
    });
  });

  describe('pasos y «Se espera»', () => {
    it('pinta un paso por elemento, en orden', async () => {
      const fixture = await crear(esc('ESC-01'));
      const pasos = [...raiz(fixture).querySelectorAll('.c-escenario__pasos li')];
      expect(pasos.length).toBe(3);
      expect(pasos[0].textContent).toContain('Ana entra en «Cuentas»');
      expect(pasos[2].textContent).toContain('Confirma');
    });

    it('un paso con pantalla que su texto no nombra añade → y la referencia', async () => {
      const fixture = await crear(esc('ESC-01'));
      const paso = raiz(fixture).querySelector('.c-escenario__pasos li')!;
      expect(paso.textContent).toContain('→');
      expect(paso.querySelector('mlt-ref [data-ref]')!.getAttribute('data-ref')).toBe('P-01');
    });

    it('un paso cuyo texto ya nombra la pantalla no repite la referencia con flecha', async () => {
      const fixture = await crear(esc('ESC-01'));
      const paso = raiz(fixture).querySelectorAll('.c-escenario__pasos li')[2];
      expect(paso.textContent).not.toContain('→');
    });

    it('un paso sin pantalla no lleva flecha', async () => {
      const fixture = await crear(esc('ESC-02'));
      const paso = raiz(fixture).querySelector('.c-escenario__pasos li')!;
      expect(paso.textContent).not.toContain('→');
      expect(paso.querySelector('mlt-ref')).toBeNull();
    });

    it('un paso con operación enseña el chip Entidad › Operación', async () => {
      const fixture = await crear(esc('ESC-01'));
      const pasos = raiz(fixture).querySelectorAll('.c-escenario__pasos li');
      expect(pasos[1].querySelector('mlt-operacion .c-chip-resumido__texto')!.textContent!.trim()).toBe('Cuenta › Cerrar');
      expect(pasos[1].querySelector('mlt-operacion a')!.getAttribute('href')).toBe('/entidades/Cuenta');
      expect(pasos[1].querySelector('mlt-operacion mlt-tarjeta')).toBeNull();
      expect(pasos[0].querySelector('mlt-operacion')).toBeNull();
    });

    it('un paso con una operación que no existe en la spec no enseña el chip', async () => {
      const fixture = await crear(esc('ESC-02'));
      expect(raiz(fixture).querySelector('.c-escenario__pasos mlt-operacion')).toBeNull();
    });

    it('«Se espera» pinta cada resultado, con la flecha solo si lleva pantalla', async () => {
      const fixture = await crear(esc('ESC-01'));
      const espera = [...raiz(fixture).querySelectorAll('.c-escenario__espera li')];
      expect(espera.length).toBe(2);
      expect(espera[0].textContent).toContain('La cuenta sale en gris');
      expect(espera[0].querySelector('[data-ref]')!.getAttribute('data-ref')).toBe('P-01');
      expect(espera[1].textContent).toContain('No se envía ningún correo');
      expect(espera[1].querySelector('mlt-ref')).toBeNull();
    });

    it('sin pasos la lista queda vacía', async () => {
      const fixture = await crear(esc('ESC-04'));
      expect(raiz(fixture).querySelectorAll('.c-escenario__pasos li').length).toBe(0);
      expect(raiz(fixture).querySelectorAll('.c-escenario__espera li').length).toBe(1);
    });
  });

  it('se actualiza si cambia el escenario', async () => {
    const fixture = await crear(esc('ESC-01'));
    fixture.componentRef.setInput('artefacto', esc('ESC-02'));
    await fixture.whenStable();
    expect(tarjeta(fixture).getAttribute('id')).toBe('ESC-02');
    expect(matCard(fixture).classList).toContain('c-tarjeta--peligro');
  });
});
