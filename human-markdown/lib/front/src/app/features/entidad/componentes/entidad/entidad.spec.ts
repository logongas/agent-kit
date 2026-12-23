import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { SpecJson } from '../../../../api/spec/spec.model';
import { FlashService } from '../../../../core/navegacion/flash.service';
import { contextoDe } from '../../../../core/peticion/peticion';
import { RevisionService } from '../../../../core/revision/revision.service';
import { Especificacion } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { Artefacto } from '../../../../shared/common/artefacto/artefacto';
import { EntidadArtefacto } from './entidad';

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
  actores: [],
  requisitos: [],
  datos: {
    entidades: [
      {
        nombre: 'Cuenta',
        descripcion: 'Una **cuenta** del banco',
        campos: [
          { nombre: 'titular', tipo: 'texto', tamano: 24, condiciones: ['requerido'], nota: 'Ver RN-01' },
          { nombre: 'estado', tipo: 'enum', valores: ['ABIERTA', 'CERRADA'] },
          { nombre: 'saldo', tipo: 'decimal', calculado: true },
        ],
        relaciones: [
          { verbo: 'tiene', cardinalidad: '0..N', destino: 'Movimiento' },
          { verbo: 'pertenece', cardinalidad: '1', destino: 'Banco' },
        ],
        restricciones: [{ id: 'RES-01', texto: 'El saldo no es negativo' }],
        calculados: [{ id: 'CC-01', texto: 'saldo', cuando: 'siempre', calculo: 'suma' }],
        operaciones: [
          { nombre: 'Crear', actor: 'Cliente', actores: ['Cliente'] },
          { nombre: 'Borrar', noSePermite: 'las cuentas no se borran' },
          { nombre: 'Cerrar', actor: 'Gestor', actores: ['Gestor'] },
        ],
      },
      { nombre: 'Movimiento', campos: [{ nombre: 'importe', tipo: 'decimal' }] },
      { nombre: 'Banco', campos: [] },
    ],
  },
  estados: [{ entidad: 'Cuenta', transiciones: [{ desde: 'ABIERTA', hasta: 'CERRADA', etiqueta: 'Cerrar' }] }],
  casosUso: [],
  pantallas: { lista: [] },
};

describe('EntidadArtefacto', () => {
  let m: Especificacion;

  beforeEach(async () => {
    m = new Especificacion(json);
    await TestBed.configureTestingModule({
      imports: [EntidadArtefacto],
      providers: [
        provideRouter([]),
        { provide: SpecService, useValue: { m } },
        { provide: RevisionService, useValue: revisionFalsa },
      ],
    }).compileComponents();
  });

  async function crear(nombre = 'Cuenta', entradas: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(EntidadArtefacto);
    fixture.componentRef.setInput('artefacto', m.entidad(nombre)!);
    for (const [clave, valor] of Object.entries(entradas)) fixture.componentRef.setInput(clave, valor);
    await fixture.whenStable();
    return fixture;
  }

  const raiz = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;
  /** Las filas del panel de campos: las de los campos y después las de las relaciones. */
  const filas = (f: { nativeElement: unknown }) => Array.from(raiz(f).querySelectorAll('.c-ficha-entidad__campos tr.c-tabla__fila'));
  const celdas = (fila: Element) => Array.from(fila.querySelectorAll('td')).map((c) => c.textContent!.replace(/\s+/g, ' ').trim());

  it('se crea', async () => {
    const fixture = await crear();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('el host lleva data-ask con la entidad', async () => {
    expect(raiz(await crear()).getAttribute('data-ask')).toBe('entidad Cuenta');
  });

  it('cada fila de la tabla lleva data-ask «campo <nombre>», también las relaciones', async () => {
    const fixture = await crear();
    expect(filas(fixture).map((f) => f.getAttribute('data-ask'))).toEqual([
      'campo titular',
      'campo estado',
      'campo saldo',
      'campo movimientos',
      'campo banco',
    ]);
  });

  it('desde una celda el contexto es la entidad y el campo', async () => {
    const fixture = await crear();
    const celda = filas(fixture)[2].querySelector('td')!;
    expect(contextoDe(celda, 'Entidades')).toEqual(['vista «Entidades»', 'entidad Cuenta', 'campos de Cuenta', 'campo saldo']);
  });

  it('pinta el título con el nombre y el check de la entidad', async () => {
    const fixture = await crear();
    expect(raiz(fixture).querySelector('h2')!.textContent!.trim()).toBe('Cuenta');
    expect(raiz(fixture).querySelector('.c-ficha-entidad__cabecera mlt-revision-check')).not.toBeNull();
  });

  it('pinta la descripción con negrita', async () => {
    const texto = raiz(await crear()).querySelector('.c-ficha-entidad__datos mlt-texto')!;
    expect(texto.textContent).toContain('Una cuenta del banco');
    expect(texto.querySelector('strong')!.textContent).toBe('cuenta');
  });

  it('pinta una fila por campo y por relación', async () => {
    const fixture = await crear();
    expect(filas(fixture).length).toBe(5);
    expect(filas(fixture).map((f) => celdas(f)[0])).toEqual(['titular', 'estado', 'saldo', 'movimientos', 'banco']);
  });

  it('un campo normal pinta su tipo en un chip mono sin enlace, sus restricciones y su nota', async () => {
    const titular = filas(await crear())[0];
    const chip = titular.querySelector('mlt-chip')!;
    expect(chip.textContent!.trim()).toBe('texto(24)');
    expect(chip.querySelector('.c-chip--mono')).not.toBeNull();
    expect(chip.querySelector('a')).toBeNull();
    expect(celdas(titular)).toEqual(['titular', 'texto(24)', 'requerido', 'Ver RN-01']);
    expect(titular.querySelector('mlt-texto-enlazado')!.textContent).toContain('Ver');
    expect(titular.querySelector('mlt-ref')!.textContent!.trim()).toBe('RN-01');
  });

  it('un enum enseña sus valores y un calculado sin condiciones solo «Calculado» en las restricciones', async () => {
    const campos = filas(await crear());
    expect(celdas(campos[1])[2]).toBe('Valores: ABIERTA · CERRADA');
    expect(celdas(campos[2])[2]).toBe('Calculado');
  });

  it('el campo de estado enlaza a /estados/<entidad> y lista los valores en las restricciones', async () => {
    const estado = filas(await crear())[1];
    const enlace = estado.querySelector('a')!;
    expect(enlace.textContent!.trim()).toBe('Enumerado EstadoCuenta');
    expect(enlace.getAttribute('href')).toBe('/estados/Cuenta');
    expect(enlace.getAttribute('title')).toBe('Ver Enumerado EstadoCuenta');
    expect(celdas(estado)[2]).toBe('Valores: ABIERTA · CERRADA');
    expect(celdas(estado)[3]).toBe('');
  });

  it('una relación a muchos pinta «Lista de …», enlaza a la entidad y la fila tiene la clase de relación', async () => {
    const fixture = await crear();
    const relacion = filas(fixture)[3];
    const enlace = relacion.querySelector('a')!;
    expect(enlace.querySelector('.c-chip-resumido__texto')!.textContent).toBe('Lista de Movimientos');
    expect(enlace.getAttribute('href')).toBe('/entidades/Movimiento');
    expect(relacion.classList.contains('c-ficha-entidad__fila--relacion')).toBe(true);
    expect(celdas(relacion)[2]).toBe('0 o más');
    expect(filas(fixture)[0].classList.contains('c-ficha-entidad__fila--relacion')).toBe(false);
  });

  it('una relación a uno pinta el destino y «obligatorio»', async () => {
    const relacion = filas(await crear())[4];
    expect(relacion.querySelector('mlt-entidad a .c-chip-resumido__texto')!.textContent).toBe('Banco');
    expect(celdas(relacion)[2]).toBe('obligatorio');
  });

  it('diagrama hace que las relaciones enlacen a /diagramas-entidades/<diagrama>?entidad=<destino>', async () => {
    const fixture = await crear('Cuenta', { diagrama: 'Cuentas' });
    expect(filas(fixture)[3].querySelector('a')!.getAttribute('href')).toBe('/diagramas-entidades/Cuentas?entidad=Movimiento');
    expect(filas(fixture)[1].querySelector('a')!.getAttribute('href')).toBe('/estados/Cuenta');
  });

  const textos = (f: { nativeElement: unknown }, selector: string) => Array.from(raiz(f).querySelectorAll(selector)).map((e) => e.textContent!.trim());

  it('pinta un panel de campos y otro de reglas, con sus filas y lo que hay en cada uno', async () => {
    const fixture = await crear();
    expect(textos(fixture, '.c-ficha-entidad__datos .c-ficha__titulo')).toEqual(['Campos', 'Reglas']);
    expect(textos(fixture, '.c-ficha-entidad__datos .c-ficha__resumen')).toEqual(['3 campos · 2 relaciones', '1 restricción · 1 cálculo']);
    expect(textos(fixture, '.c-ficha-entidad__datos .c-ficha-fila__rotulo')).toEqual(['Campos', 'Relaciones', 'Siempre se cumple', 'Lo calcula el sistema']);
  });

  it('el panel de reglas lleva las restricciones y los cálculos en formato de ficha', async () => {
    const fixture = await crear();
    const reglas = raiz(fixture).querySelector('.c-ficha-entidad__reglas')!;
    expect(Array.from(reglas.querySelectorAll('mlt-restricciones tr[id]')).map((f) => f.getAttribute('id'))).toEqual(['RES-01']);
    expect(Array.from(reglas.querySelectorAll('mlt-campos-calculados tr[id]')).map((f) => f.getAttribute('id'))).toEqual(['CC-01']);
    expect(reglas.querySelector('mlt-restricciones .c-restricciones--ficha')).not.toBeNull();
    expect(reglas.querySelector('mlt-campos-calculados .c-campos-calculados--ficha')).not.toBeNull();
    expect(reglas.querySelector('mlt-restricciones mlt-revision-check')).not.toBeNull();
    expect(raiz(fixture).querySelector('.c-ficha-entidad__datos mlt-regla-donde')).toBeNull();
  });

  it('una entidad sin relaciones, restricciones ni cálculos pinta esas filas y el panel de reglas con «Sin …»', async () => {
    const fixture = await crear('Movimiento');
    expect(textos(fixture, '.c-ficha-entidad__datos .c-ficha-fila__rotulo')).toEqual(['Campos', 'Relaciones', 'Siempre se cumple', 'Lo calcula el sistema']);
    expect(textos(fixture, '.c-ficha-entidad__datos .c-ficha__resumen')).toEqual(['1 campo']);
    expect(textos(fixture, '.c-ficha-entidad__datos mlt-nota')).toEqual(['Sin relaciones.', 'Sin restricciones.', 'Sin campos calculados.']);
    expect(filas(fixture).length).toBe(1);
  });

  it('una entidad sin campos ni relaciones pinta el panel de campos con «Sin campos.»', async () => {
    const fixture = await crear('Banco');
    expect(raiz(fixture).querySelector('.c-ficha-entidad__campos')).not.toBeNull();
    expect(textos(fixture, '.c-ficha-entidad__campos mlt-nota')).toEqual(['Sin campos.', 'Sin relaciones.']);
  });

  it('los paneles y sus filas tienen data-ask, para poder pedir uno nuevo', async () => {
    const r = raiz(await crear('Banco'));
    const ask = (selector: string) => Array.from(r.querySelectorAll(selector)).map((e) => e.getAttribute('data-ask'));
    expect(ask('.c-ficha-entidad__campos, .c-ficha-entidad__campos mlt-ficha-fila')).toEqual(['campos de Banco', 'campos de Banco', 'relaciones de Banco']);
    expect(ask('.c-ficha-entidad__reglas, .c-ficha-entidad__reglas mlt-ficha-fila')).toEqual([
      'reglas de Banco',
      'restricciones de Banco',
      'campos calculados de Banco',
    ]);
  });

  it('el panel derecho tiene data-ask de las acciones', async () => {
    expect(raiz(await crear()).querySelector('.c-ficha-entidad__acciones')!.getAttribute('data-ask')).toBe('acciones de Cuenta');
  });

  it('pinta las cuatro operaciones básicas, en orden, y las permitidas con su id', async () => {
    const fixture = await crear();
    const basicas = Array.from(raiz(fixture).querySelectorAll('.c-ficha-entidad__acciones mlt-operacion'));
    expect(basicas.length).toBe(5);
    expect(basicas.slice(0, 4).map((o) => o.querySelector('.c-operacion__titulo')!.textContent!.trim())).toEqual(['Crear', 'Leer', 'Modificar', 'Borrar']);
    const ids = Array.from(raiz(fixture).querySelectorAll('.c-ficha-entidad__acciones mlt-tarjeta[id]')).map((t) => t.getAttribute('id'));
    expect(ids).toEqual(['Cuenta.Crear', 'Cuenta.Cerrar']);
  });

  it('abre en los datos y, si se llega a una operación, abre su pestaña y la destaca', async () => {
    const destacar = vi.spyOn(TestBed.inject(FlashService), 'destacar').mockImplementation(() => undefined);
    const activa = (f: { nativeElement: unknown }) => raiz(f).querySelector('[role="tab"][aria-selected="true"]')!.textContent!.trim();
    expect(activa(await crear())).toBe('Datos');
    expect(destacar).not.toHaveBeenCalled();

    const fixture = await crear('Cuenta', { operacion: 'Cerrar' });
    expect(activa(fixture)).toContain('Operaciones');
    expect(destacar).toHaveBeenCalledWith('Cuenta.Cerrar');
  });

  it('si se llega a un campo, abre los datos y lo destaca', async () => {
    const destacar = vi.spyOn(TestBed.inject(FlashService), 'destacar').mockImplementation(() => undefined);
    const fixture = await crear('Cuenta', { operacion: 'Cerrar' });
    fixture.componentRef.setInput('operacion', undefined);
    fixture.componentRef.setInput('campo', 'iban');
    await fixture.whenStable();
    expect(raiz(fixture).querySelector('[role="tab"][aria-selected="true"]')!.textContent!.trim()).toBe('Datos');
    expect(destacar).toHaveBeenLastCalledWith('campo:Cuenta.iban');
  });

  it('las no permitidas (declaradas con «no» o implícitas) salen como no permitidas', async () => {
    const fixture = await crear();
    const ops = Array.from(raiz(fixture).querySelectorAll('.c-ficha-entidad__acciones mlt-operacion'));
    const noPermitidas = ops.filter((o) => o.querySelector('.c-operacion--no')).map((o) => o.querySelector('.c-operacion__titulo')!.textContent!.trim());
    expect(noPermitidas).toEqual(['Leer', 'Modificar', 'Borrar']);
    expect(ops[3].textContent).toContain('las cuentas no se borran');
  });

  it('pinta «Otras operaciones» con las que no son básicas', async () => {
    const fixture = await crear();
    const etiquetas = Array.from(raiz(fixture).querySelectorAll('.c-ficha-entidad__acciones mlt-etiqueta-seccion')).map((e) => e.textContent!.trim());
    expect(etiquetas).toEqual(['Operaciones básicas', 'Otras operaciones']);
    const ops = raiz(fixture).querySelectorAll('.c-ficha-entidad__acciones mlt-operacion');
    expect(ops[4].querySelector('.c-operacion__titulo')!.textContent!.trim()).toBe('Cerrar');
  });

  it('sin operaciones propias no pinta «Otras operaciones»', async () => {
    const fixture = await crear('Movimiento');
    const etiquetas = Array.from(raiz(fixture).querySelectorAll('.c-ficha-entidad__acciones mlt-etiqueta-seccion')).map((e) => e.textContent!.trim());
    expect(etiquetas).toEqual(['Operaciones básicas']);
    expect(raiz(fixture).querySelectorAll('.c-ficha-entidad__acciones mlt-operacion').length).toBe(4);
  });

  it('es un artefacto con la clave de revisión de la entidad y sin id', async () => {
    const entidad = (await crear()).componentInstance;
    expect(entidad).toBeInstanceOf(Artefacto);
    expect(entidad.claveRevision()).toBe('entidad:Cuenta');
    expect(entidad.idDom()).toBeNull();
    expect(entidad.ask()).toBe('entidad Cuenta');
  });

  describe('resumido', () => {
    const resumida = (entradas: Record<string, unknown> = {}) => crear('Cuenta', { estilo: 'resumido', ...entradas });
    const enlace = (f: { nativeElement: unknown }) => raiz(f).querySelector('a.c-chip')!;
    const texto = (f: { nativeElement: unknown }) => raiz(f).querySelector('.c-chip-resumido__texto')!.textContent;

    it('es solo el chip con el nombre y la flecha, en neutro', async () => {
      const fixture = await resumida();
      expect(texto(fixture)).toBe('Cuenta');
      expect(enlace(fixture).classList.contains('c-chip--neutro')).toBe(true);
      expect(enlace(fixture).querySelector('mat-icon')!.textContent).toBe('arrow_forward');
      expect(raiz(fixture).querySelector('mlt-revision-check')).toBeNull();
      expect(raiz(fixture).querySelector('mlt-pestanas')).toBeNull();
      expect(raiz(fixture).classList.contains('c-ficha-entidad--resumido')).toBe(true);
    });

    it('lleva a la ficha de la entidad, con su título y sin data-ask en el chip ni en el host', async () => {
      const fixture = await resumida();
      expect(enlace(fixture).getAttribute('href')).toBe('/entidades/Cuenta');
      expect(enlace(fixture).getAttribute('title')).toBe('Ver la entidad Cuenta');
      expect(enlace(fixture).getAttribute('data-ask')).toBeNull();
      expect(raiz(fixture).hasAttribute('data-ask')).toBe(false);
    });

    it('con `texto` pone ese texto en vez del nombre', async () => {
      const fixture = await resumida({ texto: 'Lista de Cuentas' });
      expect(texto(fixture)).toBe('Lista de Cuentas');
      expect(enlace(fixture).getAttribute('title')).toBe('Ver la entidad Cuenta');
    });

    it('con `diagrama` lleva al detalle dentro de ese diagrama', async () => {
      const fixture = await resumida({ diagrama: 'Cuentas' });
      expect(enlace(fixture).getAttribute('href')).toBe('/diagramas-entidades/Cuentas?entidad=Cuenta');
    });
  });
});
