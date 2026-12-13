import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { Componente } from '../../../../core/spec/modelo';
import { WireframeComponente } from './wireframe-componente';

describe('WireframeComponente', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [WireframeComponente], providers: [provideRouter([])] }).compileComponents();
  });

  const comp = (tipo: string, textos: string[] = [], extra: Partial<Componente> = {}): Componente => ({ tipo, textos, alto: 0, ...extra });

  async function crear(componente: Componente, id = '0.0.0') {
    const fixture = TestBed.createComponent(WireframeComponente);
    fixture.componentRef.setInput('componente', componente);
    fixture.componentRef.setInput('id', id);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;
  const caja = (f: { nativeElement: unknown }) => raiz(f).querySelector('.c-wireframe__componente') as HTMLElement;
  const texto = (el: Element | null) => el!.textContent!.replace(/\s+/g, ' ').trim();

  it('se crea', async () => {
    const fixture = await crear(comp('titulo', ['Hola']));
    expect(fixture.componentInstance).toBeTruthy();
  });

  describe('contenedor', () => {
    it('lleva la clase del tipo y el data-wf con el id', async () => {
      const el = caja(await crear(comp('boton', ['Ok']), '1.2.3'));
      expect(el.classList.contains('c-wireframe__componente--boton')).toBe(true);
      expect(el.getAttribute('data-wf')).toBe('1.2.3');
    });

    it('sin destino no pone data-destino', async () => {
      expect(caja(await crear(comp('boton'))).hasAttribute('data-destino')).toBe(false);
    });

    it('con destino pone data-destino', async () => {
      expect(caja(await crear(comp('boton', ['Ir'], { destino: 'P-02' }))).getAttribute('data-destino')).toBe('P-02');
    });

    it('con alto pone el min-height en px (22 por unidad)', async () => {
      expect(caja(await crear(comp('area', ['Notas'], { alto: 3 }))).style.minHeight).toBe('66px');
    });

    it('sin alto no pone min-height', async () => {
      expect(caja(await crear(comp('area', ['Notas']))).style.minHeight).toBe('');
    });

    it('en una tabla el alto no pone min-height', async () => {
      expect(caja(await crear(comp('tabla', ['A', 'B'], { alto: 5 }))).style.minHeight).toBe('');
    });
  });

  describe('tipos', () => {
    it('titulo', async () => {
      const f = await crear(comp('titulo', ['Mi título']));
      expect(texto(raiz(f).querySelector('.c-wireframe__titulo'))).toBe('Mi título');
    });

    it('titulo sin texto usa «Título»', async () => {
      expect(texto(raiz(await crear(comp('titulo'))).querySelector('.c-wireframe__titulo'))).toBe('Título');
    });

    it('texto', async () => {
      expect(texto(raiz(await crear(comp('texto', ['Un párrafo']))).querySelector('.c-wireframe__texto'))).toBe('Un párrafo');
    });

    it('texto sin texto queda vacío', async () => {
      expect(texto(raiz(await crear(comp('texto'))).querySelector('.c-wireframe__texto'))).toBe('');
    });

    it('boton', async () => {
      expect(texto(raiz(await crear(comp('boton', ['Guardar']))).querySelector('.c-wireframe__boton'))).toBe('Guardar');
    });

    it('boton sin texto usa «Botón»', async () => {
      expect(texto(raiz(await crear(comp('boton'))).querySelector('.c-wireframe__boton'))).toBe('Botón');
    });

    it('enlace', async () => {
      expect(texto(raiz(await crear(comp('enlace', ['Ver más']))).querySelector('.c-wireframe__enlace'))).toBe('Ver más');
    });

    it('enlace sin texto usa «enlace»', async () => {
      expect(texto(raiz(await crear(comp('enlace'))).querySelector('.c-wireframe__enlace'))).toBe('enlace');
    });

    it('nota enlaza las referencias con mlt-ref', async () => {
      const el = raiz(await crear(comp('nota', ['Ver VAL-04 y R-01'])));
      const nota = el.querySelector('.c-wireframe__nota')!;
      expect(nota.querySelector('mlt-texto-enlazado')).not.toBeNull();
      expect(Array.from(nota.querySelectorAll('mlt-ref [data-ref]')).map((r) => r.getAttribute('data-ref'))).toEqual(['VAL-04', 'R-01']);
    });

    it('campo: etiqueta y caja de entrada', async () => {
      const el = raiz(await crear(comp('campo', ['Nombre'])));
      expect(texto(el.querySelector('.c-wireframe__etiqueta'))).toBe('Nombre');
      const input = el.querySelector('.c-wireframe__input')!;
      expect(input.classList.contains('c-wireframe__input--area')).toBe(false);
      expect(input.classList.contains('c-wireframe__input--selector')).toBe(false);
    });

    it('area: entrada con modificador area', async () => {
      const el = raiz(await crear(comp('area', ['Notas'])));
      expect(texto(el.querySelector('.c-wireframe__etiqueta'))).toBe('Notas');
      expect(el.querySelector('.c-wireframe__input--area')).not.toBeNull();
    });

    it('selector: entrada con modificador selector', async () => {
      const el = raiz(await crear(comp('selector', ['País'])));
      expect(texto(el.querySelector('.c-wireframe__etiqueta'))).toBe('País');
      expect(el.querySelector('.c-wireframe__input--selector')).not.toBeNull();
    });

    it('dato: etiqueta y valor', async () => {
      const el = raiz(await crear(comp('dato', ['Saldo', '120 €'])));
      expect(texto(el.querySelector('.c-wireframe__etiqueta'))).toBe('Saldo');
      expect(texto(el.querySelector('b.c-wireframe__valor'))).toBe('120 €');
    });

    it('dato sin valor deja el valor vacío', async () => {
      expect(texto(raiz(await crear(comp('dato', ['Saldo']))).querySelector('.c-wireframe__valor'))).toBe('');
    });

    it('pestanas: una por texto, con data-wf-item y la primera activa por defecto', async () => {
      const el = raiz(await crear(comp('pestanas', ['Datos', 'Historial', 'Notas'])));
      const items = Array.from(el.querySelectorAll('.c-wireframe__pestana'));
      expect(items.map((i) => texto(i))).toEqual(['Datos', 'Historial', 'Notas']);
      expect(items.map((i) => i.getAttribute('data-wf-item'))).toEqual(['0', '1', '2']);
      expect(items.map((i) => i.classList.contains('c-wireframe__pestana--activa'))).toEqual([true, false, false]);
    });

    it('pestanas: marca la activa indicada', async () => {
      const el = raiz(await crear(comp('pestanas', ['Datos', 'Historial', 'Notas'], { activa: 1 })));
      const items = Array.from(el.querySelectorAll('.c-wireframe__pestana'));
      expect(items.map((i) => i.classList.contains('c-wireframe__pestana--activa'))).toEqual([false, true, false]);
    });

    it('menu: una opción por texto con data-wf-item', async () => {
      const el = raiz(await crear(comp('menu', ['Inicio', 'Cuentas'])));
      const items = Array.from(el.querySelectorAll('.c-wireframe__opcion'));
      expect(items.map((i) => texto(i))).toEqual(['Inicio', 'Cuentas']);
      expect(items.map((i) => i.getAttribute('data-wf-item'))).toEqual(['0', '1']);
    });

    it('tarjeta: el primer texto es el título y el resto texto', async () => {
      const el = raiz(await crear(comp('tarjeta', ['Resumen', 'línea 1', 'línea 2'])));
      expect(texto(el.querySelector('b.c-wireframe__tarjeta-titulo'))).toBe('Resumen');
      expect(Array.from(el.querySelectorAll('.c-wireframe__tarjeta-texto')).map((t) => texto(t))).toEqual(['línea 1', 'línea 2']);
    });

    it('tabla: cabecera con los textos y 3 filas como mínimo', async () => {
      const el = raiz(await crear(comp('tabla', ['Fecha', 'Importe'])));
      const filas = el.querySelectorAll('.c-wireframe__fila-tabla');
      expect(filas.length).toBe(1 + 3);
      const cabecera = el.querySelector('.c-wireframe__fila-tabla--cabecera')!;
      expect(Array.from(cabecera.querySelectorAll('.c-wireframe__celda')).map((c) => texto(c))).toEqual(['Fecha', 'Importe']);
      expect(filas[1].querySelectorAll('.c-wireframe__celda').length).toBe(2);
      expect(filas[1].querySelectorAll('.c-wireframe__barra').length).toBe(2);
    });

    it('tabla: alto grande da una fila por unidad', async () => {
      const el = raiz(await crear(comp('tabla', ['A'], { alto: 5 })));
      expect(el.querySelectorAll('.c-wireframe__fila-tabla').length).toBe(1 + 5);
    });

    it('tabla: las barras tienen un ancho determinista entre 40 y 89 %', async () => {
      const a = raiz(await crear(comp('tabla', ['A', 'B', 'C'])));
      const b = raiz(await crear(comp('tabla', ['A', 'B', 'C'])));
      const anchos = (el: HTMLElement) => Array.from(el.querySelectorAll<HTMLElement>('.c-wireframe__barra')).map((x) => x.style.width);
      expect(anchos(a)).toEqual(anchos(b));
      for (const w of anchos(a)) {
        const n = parseFloat(w);
        expect(n).toBeGreaterThanOrEqual(40);
        expect(n).toBeLessThan(90);
      }
    });

    it('lista: un elemento por texto', async () => {
      const el = raiz(await crear(comp('lista', ['Uno', 'Dos'])));
      const elementos = Array.from(el.querySelectorAll('.c-wireframe__elemento'));
      expect(elementos.map((e) => texto(e))).toEqual(['Uno', 'Dos']);
      expect(el.querySelector('.c-wireframe__barra')).toBeNull();
    });

    it('lista sin textos pinta tres barras', async () => {
      const el = raiz(await crear(comp('lista')));
      expect(el.querySelectorAll('.c-wireframe__elemento').length).toBe(3);
      expect(el.querySelectorAll('.c-wireframe__elemento .c-wireframe__barra').length).toBe(3);
    });

    it('imagen', async () => {
      expect(texto(raiz(await crear(comp('imagen', ['Logo']))).querySelector('.c-wireframe__imagen'))).toBe('Logo');
    });

    it('imagen sin texto usa «imagen»', async () => {
      expect(texto(raiz(await crear(comp('imagen'))).querySelector('.c-wireframe__imagen'))).toBe('imagen');
    });

    it('check: caja y texto', async () => {
      const el = raiz(await crear(comp('check', ['Acepto'])));
      expect(el.querySelector('.c-wireframe__caja')).not.toBeNull();
      expect(texto(el.querySelector('.c-wireframe__check'))).toBe('Acepto');
    });

    it('cola: los sobres van en orden inverso y el último (el que se atiende) está activo', async () => {
      const el = raiz(await crear(comp('cola', ['primero', 'segundo', 'tercero'])));
      const sobres = Array.from(el.querySelectorAll('.c-wireframe__sobre'));
      expect(sobres.map((s) => s.getAttribute('title'))).toEqual(['tercero', 'segundo', 'primero']);
      expect(sobres.map((s) => s.classList.contains('c-wireframe__sobre--activo'))).toEqual([false, false, true]);
      expect(el.querySelector('.c-wireframe__motor-texto')).not.toBeNull();
    });

    it('cola: el pie dice cuál se atiende (el primer texto)', async () => {
      const el = raiz(await crear(comp('cola', ['primero', 'segundo'])));
      expect(texto(el.querySelector('.c-wireframe__cola-pie'))).toBe('Se atiende: primero');
    });

    it('cola sin textos no pinta sobres ni pie', async () => {
      const el = raiz(await crear(comp('cola')));
      expect(el.querySelectorAll('.c-wireframe__sobre').length).toBe(0);
      expect(el.querySelector('.c-wireframe__cola-pie')).toBeNull();
    });

    it('tipo desconocido: texto «[tipo] textos»', async () => {
      const f = await crear(comp('mapa', ['uno', 'dos']));
      expect(texto(raiz(f).querySelector('.c-wireframe__texto'))).toBe('[mapa] uno dos');
      expect(caja(f).classList.contains('c-wireframe__componente--mapa')).toBe(true);
    });
  });
});
