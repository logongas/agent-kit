import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { SpecJson } from '../../../../api/spec/spec.model';
import { RevisionService } from '../../../../core/revision/revision.service';
import { Especificacion } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { Artefacto } from '../../../../shared/common/artefacto/artefacto';
import { ActorArtefacto } from './actor';

const revisionFalsa = {
  has: () => true,
  estado: () => 'no',
  que: (k: string) => `el artefacto ${k}`,
  fecha: () => '2026-12-01',
  progreso: () => ({ hechos: 0, total: 1 }),
  toggle: () => undefined,
};

const json: SpecJson = {
  formato: 'human-spec/spec@1',
  meta: { proyecto: 'Banco', modulo: 'Cuentas' },
  titulo: 'Banco',
  resumen: '',
  problema: '',
  actores: [
    { nombre: 'Cliente', icono: 'persona', identifica: 'su DNI', puede: ['CU-01', 'Consultar su saldo'], nota: 'Ver R-01' },
    { nombre: 'Pasarela', icono: 'sistema', externo: true },
    { nombre: 'Gestor', icono: 'persona' },
  ],
  requisitos: [{ id: 'R-01', texto: 'Abrir cuentas', prioridad: 'imprescindible' }],
  datos: {
    entidades: [
      {
        nombre: 'Cuenta',
        campos: [{ nombre: 'titular', tipo: 'texto' }],
        operaciones: [
          { nombre: 'Crear', actor: 'Cliente', actores: ['Cliente'] },
          {
            nombre: 'Cerrar',
            actor: 'Cliente',
            actores: ['Cliente'],
            requisitos: ['R-01'],
            valida: [{ id: 'VAL-01', texto: 'Sin saldo' }],
            hace: [
              { id: 'RN-01', texto: 'Cierra' },
              { id: 'RN-02', texto: 'Avisa' },
            ],
          },
        ],
      },
    ],
  },
  casosUso: [
    {
      id: 'CU-01',
      nombre: 'Abrir cuenta',
      actor: 'Cliente',
      actores: ['Cliente'],
      requisitos: ['R-01'],
      pantallas: [],
      pasos: [
        { n: '1', texto: 'Pide una cuenta' },
        { n: '2', texto: 'Se crea', operacion: { entidad: 'Cuenta', operacion: 'Crear' } },
      ],
      alternativas: [{ n: '2b', texto: 'Falla' }],
    },
  ],
  pantallas: { lista: [] },
};

describe('ActorArtefacto', () => {
  let m: Especificacion;

  beforeEach(async () => {
    m = new Especificacion(json);
    await TestBed.configureTestingModule({
      imports: [ActorArtefacto],
      providers: [
        provideRouter([]),
        { provide: SpecService, useValue: { get m() { return m; } } },
        { provide: RevisionService, useValue: revisionFalsa },
      ],
    }).compileComponents();
  });

  async function crear(nombre: string, estilo?: 'completo' | 'resumido') {
    const fixture = TestBed.createComponent(ActorArtefacto);
    fixture.componentRef.setInput('artefacto', m.actores.find((a) => a.nombre === nombre)!);
    if (estilo) fixture.componentRef.setInput('estilo', estilo);
    await fixture.whenStable();
    return fixture;
  }

  type Raiz = { nativeElement: unknown };
  const raiz = (f: Raiz) => f.nativeElement as HTMLElement;
  const lineas = (f: Raiz) => Array.from(raiz(f).querySelectorAll<HTMLElement>('.c-actor__lista > li'));
  const textos = (f: Raiz) =>
    lineas(f).map((li) => li.textContent!.replace('arrow_forward', '').replace(/\s+/g, ' ').trim());

  it('se crea, es un artefacto y no pone id', async () => {
    const fixture = await crear('Cliente');
    expect(fixture.componentInstance).toBeInstanceOf(Artefacto);
    expect(fixture.componentInstance.idDom()).toBeNull();
    expect(fixture.componentInstance.claveRevision()).toBe('actor:Cliente');
  });

  it('pone data-ask, título y el check del actor', async () => {
    const fixture = await crear('Cliente');
    expect(raiz(fixture).querySelector('.c-actor')!.getAttribute('data-ask')).toBe('actor Cliente');
    expect(raiz(fixture).querySelector('h2')!.textContent!.trim()).toBe('Cliente');
    expect(raiz(fixture).querySelector('.c-actor__cabecera mlt-revision-check')).not.toBeNull();
  });

  describe('descripción', () => {
    it('une con « · » lo que se identifica, el texto libre de «puede» y la nota enlazada', async () => {
      const nota = raiz(await crear('Cliente')).querySelector('.c-actor > mlt-nota')!;
      expect(nota.textContent!.replace(/\s+/g, ' ').trim()).toBe('Se identifica con su DNI · Puede: Consultar su saldo · Ver R-01');
      expect(nota.querySelector('mlt-texto-enlazado mlt-ref')!.textContent!.trim()).toBe('R-01');
    });

    it('un sistema externo lo dice y no pone «·» al final si no hay nota', async () => {
      const nota = raiz(await crear('Pasarela')).querySelector('.c-actor > mlt-nota')!;
      expect(nota.textContent!.replace(/\s+/g, ' ').trim()).toBe('Sistema externo');
    });

    it('un actor sin datos no pinta la nota de descripción', async () => {
      const fixture = await crear('Gestor');
      const notas = Array.from(raiz(fixture).querySelectorAll('.c-actor > mlt-nota'));
      expect(notas.map((n) => n.textContent!.trim())).toEqual(['Este actor no tiene casos de uso.']);
    });
  });

  describe('lista', () => {
    it('pinta un chip por línea, primero los casos de uso y luego las operaciones sueltas', async () => {
      const fixture = await crear('Cliente');
      expect(textos(fixture)).toEqual(['CU-01 · Abrir cuenta', 'Cuenta › Cerrar']);
      expect(lineas(fixture).map((li) => li.querySelectorAll('a.c-chip').length)).toEqual([1, 1]);
    });

    it('el chip de un caso de uso lleva a él, con su data-ask', async () => {
      const chip = lineas(await crear('Cliente'))[0].querySelector('mlt-caso-uso a')!;
      expect(chip.getAttribute('href')).toBe('/casos/CU-01');
      expect(chip.getAttribute('data-ask')).toBe('caso de uso CU-01 · Abrir cuenta');
    });

    it('el chip de una operación suelta lleva a su entidad', async () => {
      const chip = lineas(await crear('Cliente'))[1].querySelector('mlt-operacion a')!;
      expect(chip.getAttribute('href')).toBe('/entidades/Cuenta');
    });

    it('no hay tarjetas, requisitos ni recuentos', async () => {
      const fixture = await crear('Cliente');
      expect(raiz(fixture).querySelector('mlt-tarjeta')).toBeNull();
      expect(raiz(fixture).querySelector('.c-actor__lista mlt-ref')).toBeNull();
      expect(raiz(fixture).textContent).not.toMatch(/paso|alternativa|validaci|regla/);
    });

    it('una operación que lanza un paso de un caso no sale como suelta', async () => {
      const fixture = await crear('Cliente');
      expect(raiz(fixture).textContent).not.toContain('Cuenta › Crear');
    });

    it('un actor que solo «puede» un caso lo enseña aunque no sea suyo', async () => {
      const json2 = structuredClone(json);
      json2.casosUso[0].actores = ['Gestor'];
      json2.actores[2].puede = ['CU-01'];
      m = new Especificacion(json2);
      const fixture = await crear('Gestor');
      expect(textos(fixture)).toEqual(['CU-01 · Abrir cuenta']);
    });

    it('un actor sin casos ni operaciones dice que no tiene casos de uso', async () => {
      const fixture = await crear('Gestor');
      expect(raiz(fixture).querySelector('.c-actor__lista')).toBeNull();
      expect(raiz(fixture).textContent).toContain('Este actor no tiene casos de uso.');
    });

    it('un actor con lista no pinta el texto de vacío', async () => {
      expect(raiz(await crear('Cliente')).textContent).not.toContain('Este actor no tiene casos de uso.');
    });
  });

  describe('resumido', () => {
    it('es solo un chip neutro con el nombre que lleva al actor', async () => {
      const fixture = await crear('Cliente', 'resumido');
      const chip = raiz(fixture).querySelector('mlt-chip-resumido a.c-chip')!;
      expect(chip.getAttribute('href')).toBe('/actores/Cliente');
      expect(chip.getAttribute('data-ask')).toBe('actor Cliente');
      expect(chip.querySelector('.c-chip-resumido__texto')!.textContent).toBe('Cliente');
      expect(raiz(fixture).querySelector('.c-actor, mlt-revision-check, h2')).toBeNull();
    });

    it('el host no pinta panel ni lleva data-ask', async () => {
      const host = raiz(await crear('Cliente', 'resumido'));
      expect(host.classList).toContain('c-actor--resumido');
      expect(host.getAttribute('data-ask')).toBeNull();
    });
  });
});
