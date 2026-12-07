import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { PeticionService } from '../../../../core/peticion/peticion.service';
import { DecisionPendiente, PendienteService } from '../../../../core/revision/pendiente.service';
import { Pendiente } from '../../../../core/spec/modelo';
import { PendienteItem } from './pendiente-item';

const supuesto: Pendiente = { id: 'S-01', tipo: 'S', texto: 'El saldo nunca es negativo' };
const pregunta: Pendiente = { id: 'Q-01', tipo: 'Q', texto: '¿Hay límite diario?' };

describe('PendienteItem', () => {
  const decision = signal<DecisionPendiente | null>(null);
  const marcar = vi.fn();
  const enviar = vi.fn();
  const pendientesFalso = {
    decision: () => decision(),
    aviso: (d: DecisionPendiente) => `AVISO ${d.decision} ${d.texto ?? ''}`.trim(),
    marcar: (...args: unknown[]) => marcar(...args),
  };
  const peticionFalsa = { enviar: (...args: unknown[]) => enviar(...args) };

  beforeEach(async () => {
    decision.set(null);
    marcar.mockReset().mockResolvedValue(undefined);
    enviar.mockReset();
    enviar.mockResolvedValue({});
    await TestBed.configureTestingModule({
      imports: [PendienteItem],
      providers: [
        provideRouter([]),
        { provide: PendienteService, useValue: pendientesFalso },
        { provide: PeticionService, useValue: peticionFalsa },
      ],
    }).compileComponents();
  });

  async function crear(p: Pendiente) {
    const fixture = TestBed.createComponent(PendienteItem);
    fixture.componentRef.setInput('pendiente', p);
    await fixture.whenStable();
    return fixture;
  }

  type Fx = { nativeElement: unknown; whenStable(): Promise<unknown> };
  const raiz = (f: Fx) => f.nativeElement as HTMLElement;
  const botones = (f: Fx) => Array.from(raiz(f).querySelectorAll<HTMLButtonElement>('button[matButton]'));
  const boton = (f: Fx, texto: string) => botones(f).find((b) => b.textContent!.trim() === texto);
  const area = (f: Fx) => raiz(f).querySelector<HTMLTextAreaElement>('textarea');
  const check = (f: Fx) => raiz(f).querySelector<HTMLButtonElement>('mlt-check button')!;
  const errores = (f: Fx) => Array.from(raiz(f).querySelectorAll('mlt-mensajes li')).map((l) => l.textContent);

  async function asentar(f: Fx) {
    await new Promise((r) => setTimeout(r));
    await f.whenStable();
  }

  async function escribir(f: Fx, texto: string) {
    const a = area(f)!;
    a.value = texto;
    a.dispatchEvent(new Event('input', { bubbles: true }));
    await f.whenStable();
  }

  it('se crea', async () => {
    const fixture = await crear(supuesto);
    expect(fixture.componentInstance).toBeTruthy();
  });

  describe('supuesto sin decidir', () => {
    it('pone id y data-ask y pinta la referencia y el texto', async () => {
      const fixture = await crear(supuesto);
      const item = raiz(fixture).querySelector('.c-pendiente-item')!;
      expect(item.getAttribute('id')).toBe('S-01');
      expect(item.getAttribute('data-ask')).toBe('supuesto S-01');
      expect(item.querySelector('mlt-ref')!.textContent!.trim()).toBe('S-01');
      expect(item.querySelector('.c-pendiente-item__texto > span')!.textContent).toContain('El saldo nunca es negativo');
    });

    it('el check es automático, sin marcar y con su título', async () => {
      const el = check(await crear(supuesto));
      expect(el.disabled).toBe(true);
      expect(el.getAttribute('aria-checked')).toBe('false');
      expect(el.getAttribute('title')).toBe('Se marca solo al confirmar o corregir');
    });

    it('pinta los botones Confirmar y Corregir y no el campo', async () => {
      const fixture = await crear(supuesto);
      expect(botones(fixture).map((b) => b.textContent!.trim())).toEqual(['Confirmar', 'Corregir']);
      expect(area(fixture)).toBeNull();
      expect(errores(fixture)).toEqual([]);
    });

    it('Confirmar envía el pedido exacto con el contexto y marca como confirmado', async () => {
      const fixture = await crear(supuesto);
      boton(fixture, 'Confirmar')!.click();
      await asentar(fixture);
      expect(enviar).toHaveBeenCalledTimes(1);
      expect(enviar).toHaveBeenCalledWith(
        ['vista «Pendiente»', 'supuesto S-01 «El saldo nunca es negativo»'],
        'Supuesto confirmado.\nDéjalo escrito donde corresponda en la spec (si aún no lo está) y quita S-01 de «Supuestos».',
      );
      expect(marcar).toHaveBeenCalledTimes(1);
      expect(marcar).toHaveBeenCalledWith(supuesto, 'confirmado', undefined);
    });

    it('si el envío falla muestra el error en mlt-mensajes y no marca', async () => {
      enviar.mockRejectedValue(new Error('No hay conexión'));
      const fixture = await crear(supuesto);
      boton(fixture, 'Confirmar')!.click();
      await asentar(fixture);
      expect(marcar).not.toHaveBeenCalled();
      expect(errores(fixture)).toEqual(['No hay conexión']);
      expect(boton(fixture, 'Confirmar')!.disabled).toBe(false);
    });

    it('un error HTTP del API muestra sus mensajes', async () => {
      enviar.mockRejectedValue(new HttpErrorResponse({ status: 400, error: { mensajes: ['Panel inválido', 'Otro'] } }));
      const fixture = await crear(supuesto);
      boton(fixture, 'Confirmar')!.click();
      await asentar(fixture);
      expect(marcar).not.toHaveBeenCalled();
      expect(errores(fixture)).toEqual(['Panel inválido', 'Otro']);
    });

    it('un nuevo envío correcto borra el error anterior', async () => {
      enviar.mockRejectedValueOnce(new Error('Falló'));
      const fixture = await crear(supuesto);
      boton(fixture, 'Confirmar')!.click();
      await asentar(fixture);
      expect(errores(fixture)).toEqual(['Falló']);
      boton(fixture, 'Confirmar')!.click();
      await asentar(fixture);
      expect(errores(fixture)).toEqual([]);
      expect(marcar).toHaveBeenCalledTimes(1);
    });

    it('mientras envía deshabilita los botones', async () => {
      let resolver!: (v: unknown) => void;
      enviar.mockReturnValue(new Promise((r) => (resolver = r)));
      const fixture = await crear(supuesto);
      boton(fixture, 'Confirmar')!.click();
      await fixture.whenStable();
      expect(boton(fixture, 'Confirmar')!.disabled).toBe(true);
      expect(boton(fixture, 'Corregir')!.disabled).toBe(true);
      resolver({});
      await asentar(fixture);
      expect(marcar).toHaveBeenCalledTimes(1);
    });

    describe('Corregir', () => {
      async function corrigiendo() {
        const fixture = await crear(supuesto);
        boton(fixture, 'Corregir')!.click();
        await fixture.whenStable();
        return fixture;
      }

      it('enseña el campo y el botón de enviar y esconde Confirmar y Corregir', async () => {
        const fixture = await corrigiendo();
        expect(area(fixture)).not.toBeNull();
        expect(raiz(fixture).querySelector('mat-label')!.textContent).toBe('Cómo debe ser en realidad…');
        expect(botones(fixture).map((b) => b.textContent!.trim())).toEqual(['Enviar corrección']);
      });

      it('con el texto vacío el botón está deshabilitado', async () => {
        const fixture = await corrigiendo();
        expect(boton(fixture, 'Enviar corrección')!.disabled).toBe(true);
        await escribir(fixture, '   ');
        expect(boton(fixture, 'Enviar corrección')!.disabled).toBe(true);
        await escribir(fixture, 'algo');
        expect(boton(fixture, 'Enviar corrección')!.disabled).toBe(false);
      });

      it('con texto vacío o en blanco no envía, ni con Ctrl+Enter', async () => {
        const fixture = await corrigiendo();
        area(fixture)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true }));
        await asentar(fixture);
        await escribir(fixture, '   ');
        area(fixture)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true }));
        await asentar(fixture);
        expect(enviar).not.toHaveBeenCalled();
        expect(marcar).not.toHaveBeenCalled();
      });

      it('enviar la corrección manda el pedido exacto con el texto recortado y marca como corregido', async () => {
        const fixture = await corrigiendo();
        await escribir(fixture, '  Puede ser negativo hasta 100  ');
        boton(fixture, 'Enviar corrección')!.click();
        await asentar(fixture);
        expect(enviar).toHaveBeenCalledWith(
          ['vista «Pendiente»', 'supuesto S-01 «El saldo nunca es negativo»'],
          'Supuesto corregido: Puede ser negativo hasta 100\nCambia la spec donde corresponda según esta corrección y quita S-01 de «Supuestos».',
        );
        expect(marcar).toHaveBeenCalledWith(supuesto, 'corregido', 'Puede ser negativo hasta 100');
      });

      it('tras enviar bien oculta el campo y vuelve a los botones, con el texto borrado', async () => {
        const fixture = await corrigiendo();
        await escribir(fixture, 'algo');
        boton(fixture, 'Enviar corrección')!.click();
        await asentar(fixture);
        expect(area(fixture)).toBeNull();
        expect(botones(fixture).map((b) => b.textContent!.trim())).toEqual(['Confirmar', 'Corregir']);
        boton(fixture, 'Corregir')!.click();
        await fixture.whenStable();
        expect(area(fixture)!.value).toBe('');
      });

      it('Ctrl+Enter en el campo envía la corrección', async () => {
        const fixture = await corrigiendo();
        await escribir(fixture, 'otra cosa');
        area(fixture)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true }));
        await asentar(fixture);
        expect(enviar).toHaveBeenCalledTimes(1);
        expect(marcar).toHaveBeenCalledWith(supuesto, 'corregido', 'otra cosa');
      });

      it('Enter sin Ctrl no envía', async () => {
        const fixture = await corrigiendo();
        await escribir(fixture, 'otra cosa');
        area(fixture)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        await asentar(fixture);
        expect(enviar).not.toHaveBeenCalled();
      });

      it('si el envío falla muestra el error, no marca y conserva el campo y el texto', async () => {
        enviar.mockRejectedValue(new Error('Sin panel'));
        const fixture = await corrigiendo();
        await escribir(fixture, 'mi corrección');
        boton(fixture, 'Enviar corrección')!.click();
        await asentar(fixture);
        expect(marcar).not.toHaveBeenCalled();
        expect(errores(fixture)).toEqual(['Sin panel']);
        expect(area(fixture)!.value).toBe('mi corrección');
        expect(boton(fixture, 'Enviar corrección')!.disabled).toBe(false);
      });
    });
  });

  describe('pregunta abierta sin decidir', () => {
    it('data-ask de pregunta abierta y título del check', async () => {
      const fixture = await crear(pregunta);
      expect(raiz(fixture).querySelector('.c-pendiente-item')!.getAttribute('data-ask')).toBe('pregunta abierta Q-01');
      expect(check(fixture).getAttribute('title')).toBe('Se marca solo al enviar la respuesta');
    });

    it('enseña el campo desde el principio, sin Confirmar ni Corregir', async () => {
      const fixture = await crear(pregunta);
      expect(area(fixture)).not.toBeNull();
      expect(raiz(fixture).querySelector('mat-label')!.textContent).toBe('Tu respuesta…');
      expect(botones(fixture).map((b) => b.textContent!.trim())).toEqual(['Enviar respuesta']);
      expect(boton(fixture, 'Enviar respuesta')!.disabled).toBe(true);
    });

    it('enviar la respuesta manda el pedido exacto y marca como respondido', async () => {
      const fixture = await crear(pregunta);
      await escribir(fixture, 'Sí, 500 al día');
      boton(fixture, 'Enviar respuesta')!.click();
      await asentar(fixture);
      expect(enviar).toHaveBeenCalledWith(
        ['vista «Pendiente»', 'pregunta abierta Q-01 «¿Hay límite diario?»'],
        'Respuesta: Sí, 500 al día\nIncorpora la respuesta donde corresponda en la spec y quita Q-01 de «Preguntas abiertas».',
      );
      expect(marcar).toHaveBeenCalledWith(pregunta, 'respondido', 'Sí, 500 al día');
    });

    it('Ctrl+Enter (o Cmd+Enter) envía la respuesta', async () => {
      const fixture = await crear(pregunta);
      await escribir(fixture, 'No');
      area(fixture)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, bubbles: true, cancelable: true }));
      await asentar(fixture);
      expect(marcar).toHaveBeenCalledWith(pregunta, 'respondido', 'No');
    });

    it('con la respuesta vacía no envía', async () => {
      const fixture = await crear(pregunta);
      area(fixture)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true }));
      await asentar(fixture);
      expect(enviar).not.toHaveBeenCalled();
    });

    it('si el envío falla muestra el error y no marca', async () => {
      enviar.mockRejectedValue(new Error('Caído'));
      const fixture = await crear(pregunta);
      await escribir(fixture, 'Sí');
      boton(fixture, 'Enviar respuesta')!.click();
      await asentar(fixture);
      expect(marcar).not.toHaveBeenCalled();
      expect(errores(fixture)).toEqual(['Caído']);
    });
  });

  describe('ya decidido', () => {
    beforeEach(() => decision.set({ huella: 'h', decision: 'confirmado' }));

    it('el check sale ok con su título y no hay botones, campo ni errores', async () => {
      const fixture = await crear(supuesto);
      const el = check(fixture);
      expect(el.getAttribute('aria-checked')).toBe('true');
      expect(el.getAttribute('title')).toBe('Enviado a Claude. Lo ya enviado no se deshace.');
      expect(botones(fixture)).toEqual([]);
      expect(area(fixture)).toBeNull();
      expect(raiz(fixture).querySelector('mlt-mensajes')).toBeNull();
    });

    it('el texto sale en una nota y debajo el aviso del servicio', async () => {
      const fixture = await crear(supuesto);
      const notas = Array.from(raiz(fixture).querySelectorAll('mlt-nota'));
      expect(notas.length).toBe(2);
      expect(notas[0].textContent).toContain('El saldo nunca es negativo');
      expect(notas[1].textContent!.trim()).toBe('AVISO confirmado');
      expect(raiz(fixture).querySelector('.c-pendiente-item__texto > span')).toBeNull();
    });

    it('una pregunta respondida no enseña el campo y dice la respuesta', async () => {
      decision.set({ huella: 'h', decision: 'respondido', texto: 'Sí' });
      const fixture = await crear(pregunta);
      expect(area(fixture)).toBeNull();
      expect(botones(fixture)).toEqual([]);
      expect(raiz(fixture).textContent).toContain('AVISO respondido Sí');
    });
  });
});
