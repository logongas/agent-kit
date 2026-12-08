import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { PeticionService } from '../../../../core/peticion/peticion.service';
import { PendienteService } from '../../../../core/revision/pendiente.service';
import { Pendiente } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { Artefacto, EstiloArtefacto } from '../../../../shared/common/artefacto/artefacto';
import { PendienteArtefacto } from './pendiente';

const supuesto: Pendiente = { id: 'S-01', tipo: 'S', texto: 'El saldo nunca es **negativo**' };
const pregunta: Pendiente = { id: 'Q-01', tipo: 'Q', texto: '¿Hay límite diario?' };

describe('PendienteArtefacto', () => {
  const enviado = signal(false);
  const pendientesFalso = {
    enviado: () => enviado(),
    decision: () => (enviado() ? { huella: 'h', decision: 'confirmado' } : null),
    aviso: () => 'AVISO',
    marcar: vi.fn(),
  };

  beforeEach(async () => {
    enviado.set(false);
    await TestBed.configureTestingModule({
      imports: [PendienteArtefacto],
      providers: [
        provideRouter([]),
        { provide: PendienteService, useValue: pendientesFalso },
        { provide: PeticionService, useValue: { enviar: vi.fn() } },
        { provide: SpecService, useValue: { m: { byId: {} } } },
      ],
    }).compileComponents();
  });

  async function crear(p: Pendiente, estilo?: EstiloArtefacto, sinId = false) {
    const fixture = TestBed.createComponent(PendienteArtefacto);
    fixture.componentRef.setInput('artefacto', p);
    if (estilo) fixture.componentRef.setInput('estilo', estilo);
    fixture.componentRef.setInput('sinId', sinId);
    await fixture.whenStable();
    return fixture;
  }

  type Fx = { nativeElement: unknown };
  const raiz = (f: Fx) => f.nativeElement as HTMLElement;
  const item = (f: Fx) => raiz(f).querySelector('.c-pendiente')!;
  const check = (f: Fx) => raiz(f).querySelector<HTMLButtonElement>('mlt-check button')!;

  it('se crea y es un artefacto sin check de revisión, completo por defecto', async () => {
    const fixture = await crear(supuesto);
    expect(fixture.componentInstance).toBeInstanceOf(Artefacto);
    expect(fixture.componentInstance.claveRevision()).toBe('');
    expect(item(fixture)).not.toBeNull();
    expect(raiz(fixture).querySelector('mlt-revision-check')).toBeNull();
  });

  describe('completo', () => {
    it('pone id y data-ask y pinta la referencia, el texto y la respuesta', async () => {
      const fixture = await crear(supuesto);
      expect(item(fixture).getAttribute('id')).toBe('S-01');
      expect(item(fixture).getAttribute('data-ask')).toBe('supuesto S-01');
      expect(item(fixture).querySelector('mlt-ref')!.textContent!.trim()).toBe('S-01');
      expect(item(fixture).querySelector('.c-pendiente__texto > span')!.textContent).toContain('El saldo nunca es negativo');
      expect(item(fixture).querySelector('mlt-pendiente-respuesta button')).not.toBeNull();
    });

    it('con sinId no pone el id pero sí el data-ask', async () => {
      const fixture = await crear(pregunta, 'completo', true);
      expect(item(fixture).getAttribute('id')).toBeNull();
      expect(item(fixture).getAttribute('data-ask')).toBe('pregunta abierta Q-01');
    });

    it.each([
      [supuesto, 'Se marca solo al confirmar o corregir'],
      [pregunta, 'Se marca solo al enviar la respuesta'],
    ])('el check es automático, sin marcar y con su título', async (p, titulo) => {
      const el = check(await crear(p));
      expect(el.disabled).toBe(true);
      expect(el.getAttribute('aria-checked')).toBe('false');
      expect(el.getAttribute('title')).toBe(titulo);
    });

    it('ya decidido marca el check, apaga el texto en una nota y debajo dice lo enviado', async () => {
      enviado.set(true);
      const fixture = await crear(supuesto);
      expect(check(fixture).getAttribute('aria-checked')).toBe('true');
      expect(check(fixture).getAttribute('title')).toBe('Enviado a Claude. Lo ya enviado no se deshace.');
      expect(item(fixture).classList).toContain('c-pendiente--enviado');
      const notas = Array.from(raiz(fixture).querySelectorAll('mlt-nota'));
      expect(notas.length).toBe(2);
      expect(notas[0].textContent).toContain('El saldo nunca es negativo');
      expect(notas[1].textContent!.trim()).toBe('AVISO');
      expect(raiz(fixture).querySelector('.c-pendiente__texto > span')).toBeNull();
    });
  });

  describe('resumido', () => {
    it('es un chip «código · texto» recortado, sin marcas, que lleva al pendiente', async () => {
      const el = raiz(await crear(supuesto, 'resumido'));
      expect(el.querySelector('.c-pendiente, mlt-check, mlt-pendiente-respuesta')).toBeNull();
      expect(el.querySelector('mlt-chip-resumido')!.classList).toContain('c-chip-resumido--recortado');
      expect(el.querySelector('.c-chip-resumido__codigo')!.textContent).toBe('S-01');
      expect(el.querySelector('.c-chip-resumido__texto')!.textContent).toBe('El saldo nunca es negativo');
      const a = el.querySelector('a.c-chip')!;
      expect(a.getAttribute('href')).toBe('/pendiente/S-01');
      expect(a.getAttribute('title')).toBe('El saldo nunca es negativo');
      expect(a.getAttribute('data-ask')).toBe('supuesto S-01');
      expect(el.querySelector('[id="S-01"]')).toBeNull();
    });
  });

  describe('solo-codigo', () => {
    it('es solo la referencia', async () => {
      const el = raiz(await crear(pregunta, 'solo-codigo'));
      expect(el.querySelector('mlt-ref [data-ref="Q-01"]')).not.toBeNull();
      expect(el.textContent!.trim()).toBe('Q-01');
      expect(el.querySelector('[id="Q-01"]')).toBeNull();
    });
  });
});
