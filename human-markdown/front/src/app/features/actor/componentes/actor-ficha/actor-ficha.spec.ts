import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { SpecJson } from '../../../../api/spec/spec.model';
import { RevisionService } from '../../../../core/revision/revision.service';
import { Especificacion } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { ActorFicha } from './actor-ficha';

const revisionFalsa = {
  has: () => true,
  estado: () => 'no',
  que: (k: string) => `la pieza ${k}`,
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
          { nombre: 'Crear', actor: 'Cliente' },
          {
            nombre: 'Cerrar',
            actor: 'Cliente',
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

describe('ActorFicha', () => {
  let m: Especificacion;
  let navegar: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    m = new Especificacion(json);
    await TestBed.configureTestingModule({
      imports: [ActorFicha],
      providers: [
        provideRouter([]),
        { provide: SpecService, useValue: { get m() { return m; } } },
        { provide: RevisionService, useValue: revisionFalsa },
      ],
    }).compileComponents();
    navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  async function crear(nombre: string) {
    const fixture = TestBed.createComponent(ActorFicha);
    fixture.componentRef.setInput('actor', m.actores.find((a) => a.nombre === nombre)!);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;
  const tarjetas = (f: { nativeElement: unknown }) => Array.from(raiz(f).querySelectorAll<HTMLElement>('mlt-tarjeta'));

  it('se crea', async () => {
    const fixture = await crear('Cliente');
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('pone data-ask, título y el check del actor', async () => {
    const fixture = await crear('Cliente');
    expect(raiz(fixture).querySelector('.c-actor-ficha')!.getAttribute('data-ask')).toBe('actor Cliente');
    expect(raiz(fixture).querySelector('h2')!.textContent!.trim()).toBe('Cliente');
    expect(raiz(fixture).querySelector('.c-actor-ficha__cabecera mlt-revision-check')).not.toBeNull();
  });

  describe('descripción', () => {
    it('une con « · » lo que se identifica, el texto libre de «puede» y la nota enlazada', async () => {
      const nota = raiz(await crear('Cliente')).querySelector('.c-actor-ficha > mlt-nota')!;
      expect(nota.textContent!.replace(/\s+/g, ' ').trim()).toBe('Se identifica con su DNI · Puede: Consultar su saldo · Ver R-01');
      expect(nota.querySelector('mlt-texto-enlazado mlt-ref')!.textContent!.trim()).toBe('R-01');
    });

    it('un sistema externo lo dice y no pone «·» al final si no hay nota', async () => {
      const nota = raiz(await crear('Pasarela')).querySelector('.c-actor-ficha > mlt-nota')!;
      expect(nota.textContent!.replace(/\s+/g, ' ').trim()).toBe('Sistema externo');
    });

    it('un actor sin datos no pinta la nota de descripción', async () => {
      const fixture = await crear('Gestor');
      const notas = Array.from(raiz(fixture).querySelectorAll('.c-actor-ficha > mlt-nota'));
      expect(notas.map((n) => n.textContent!.trim())).toEqual(['Este actor no tiene casos de uso.']);
    });
  });

  describe('filas', () => {
    it('pinta una tarjeta pulsable por caso de uso y por operación suelta, los casos primero', async () => {
      const fixture = await crear('Cliente');
      const t = tarjetas(fixture);
      expect(t.length).toBe(2);
      expect(t.every((x) => x.getAttribute('role') === 'button' && x.getAttribute('tabindex') === '0')).toBe(true);
      expect(t.map((x) => x.getAttribute('data-ask'))).toEqual(['caso de uso CU-01 · Abrir cuenta', 'acción Cerrar de Cuenta']);
    });

    it('la fila de un caso lleva su referencia, nombre, requisitos y el recuento de pasos y alternativas', async () => {
      const caso = tarjetas(await crear('Cliente'))[0];
      expect(caso.querySelector('.c-actor-ficha__fila .l-extremo__area-izquierda mlt-ref')!.textContent!.trim()).toBe('CU-01');
      expect(caso.querySelector('b')!.textContent).toBe('Abrir cuenta');
      expect(Array.from(caso.querySelectorAll('.l-extremo__area-derecha mlt-ref')).map((r) => r.textContent!.trim())).toEqual(['R-01']);
      expect(caso.querySelector('mlt-nota')!.textContent!.trim()).toBe('2 pasos · 1 alternativa');
    });

    it('la fila de una operación suelta lleva «Entidad › nombre», sin referencia propia, y su recuento de validaciones y reglas', async () => {
      const op = tarjetas(await crear('Cliente'))[1];
      expect(op.querySelector('b')!.textContent).toBe('Cuenta › Cerrar');
      expect(op.querySelector('.l-extremo__area-izquierda mlt-ref')).toBeNull();
      expect(Array.from(op.querySelectorAll('.l-extremo__area-derecha mlt-ref')).map((r) => r.textContent!.trim())).toEqual(['R-01']);
      expect(op.querySelector('mlt-nota')!.textContent!.trim()).toBe('1 validación · 2 reglas');
    });

    it('una operación que lanza un paso de un caso no sale como suelta', async () => {
      const fixture = await crear('Cliente');
      expect(raiz(fixture).textContent).not.toContain('Cuenta › Crear');
    });

    it('un actor que solo «puede» un caso lo enseña aunque no sea suyo', async () => {
      const json2 = structuredClone(json);
      json2.casosUso[0].actor = 'Gestor';
      json2.actores[2].puede = ['CU-01'];
      m = new Especificacion(json2);
      const fixture = await crear('Gestor');
      expect(tarjetas(fixture).map((x) => x.getAttribute('data-ask'))).toEqual(['caso de uso CU-01 · Abrir cuenta']);
    });

    it('un actor sin casos ni operaciones dice que no tiene casos de uso', async () => {
      const fixture = await crear('Gestor');
      expect(tarjetas(fixture).length).toBe(0);
      expect(raiz(fixture).textContent).toContain('Este actor no tiene casos de uso.');
    });

    it('un actor con filas no pinta el texto de vacío', async () => {
      expect(raiz(await crear('Cliente')).textContent).not.toContain('Este actor no tiene casos de uso.');
    });
  });

  describe('clic en una fila', () => {
    it('en la tarjeta de un caso navega a su ruta', async () => {
      const fixture = await crear('Cliente');
      tarjetas(fixture)[0].click();
      expect(navegar).toHaveBeenCalledTimes(1);
      expect(navegar).toHaveBeenCalledWith(['/casos', 'CU-01']);
    });

    it('en una parte de dentro (el título) también navega', async () => {
      const fixture = await crear('Cliente');
      tarjetas(fixture)[0].querySelector('b')!.click();
      expect(navegar).toHaveBeenCalledWith(['/casos', 'CU-01']);
    });

    it('en la tarjeta de una operación suelta navega a su entidad', async () => {
      const fixture = await crear('Cliente');
      tarjetas(fixture)[1].click();
      expect(navegar).toHaveBeenCalledWith(['/entidades', 'Cuenta']);
    });

    it('en una referencia (.c-ref) no navega', async () => {
      const fixture = await crear('Cliente');
      const ref = tarjetas(fixture)[0].querySelector<HTMLElement>('.c-ref')!;
      ref.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      expect(navegar).not.toHaveBeenCalled();
    });

    it('en un elemento dentro de una referencia no navega', async () => {
      const fixture = await crear('Cliente');
      const boton = tarjetas(fixture)[0].querySelector<HTMLElement>('.c-ref button')!;
      boton.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      expect(navegar).not.toHaveBeenCalled();
    });

    it('en un enlace (a) de dentro no navega', async () => {
      const fixture = await crear('Cliente');
      const tarjeta = tarjetas(fixture)[0];
      const enlace = document.createElement('a');
      enlace.textContent = 'enlace';
      tarjeta.querySelector('.c-actor-ficha__fila')!.appendChild(enlace);
      enlace.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      expect(navegar).not.toHaveBeenCalled();
    });

    it('con Enter sobre la tarjeta enfocada navega', async () => {
      const fixture = await crear('Cliente');
      tarjetas(fixture)[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      expect(navegar).toHaveBeenCalledWith(['/casos', 'CU-01']);
    });
  });
});
