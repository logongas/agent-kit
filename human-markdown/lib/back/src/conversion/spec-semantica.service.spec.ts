import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';
import { ConversionModule } from './conversion.module.js';
import { MarkdownToSpecService } from './markdown-to-spec.service.js';
import type { ErrorConversion } from './parser/helpers.js';
import { parseSpec } from './parser/parse-spec.js';
import { SpecSemanticaService } from './spec-semantica.service.js';

const MD_ORO = readFileSync(
  join(import.meta.dirname, '../../test/fixtures/banco-cuentas/spec.md'),
  'utf8',
);

const F = '```';
const doc = (...lineas: string[]) => lineas.join('\n');

/**
 * spec.md pequeño y válido: cada test lo estropea en un solo sitio con `editar`,
 * `insertar` o `anadir` y comprueba el único error que sale. Lo que se estropea
 * lleva texto propio («Repetido…») para que la línea esperada no dependa del código.
 */
const BASE = doc(
  '---',
  'proyecto: Banco',
  'modulo: Cuentas',
  'version: 0.1',
  'estado: borrador',
  'origen: intent.md',
  '---',
  '',
  '# Mi spec',
  '',
  '## Resumen',
  '',
  'Un banco.',
  '',
  '## Actores',
  '',
  F + 'actor',
  'Cliente particular',
  '  icono: persona',
  '  puede: CU-01',
  F,
  '',
  F + 'actor',
  'VISA',
  '  icono: sistema',
  '  externo: sí',
  '  puede: CU-01',
  F,
  '',
  '## Requisitos',
  '',
  '| id   | requisito     | prioridad      |',
  '|------|---------------|----------------|',
  '| R-01 | Ver cuentas   | imprescindible |',
  '| R-02 | Cerrar cuenta | deseable       |',
  '',
  '## Entidades',
  '',
  F + 'entidad',
  'Cliente',
  '  descripcion: Persona.',
  '  id: entero, calculado',
  '  nombre: texto(100), requerido',
  '  relaciones:',
  '    tiene 0..N Cuenta',
  F,
  '',
  F + 'entidad',
  'Cuenta',
  '  descripcion: Donde se guarda el dinero.',
  '  id: entero, calculado',
  '  saldo: decimal(2), calculado',
  '  estado: enum(ABIERTA, CERRADA), requerido',
  '  relaciones:',
  '    pertenece a 1 Cliente',
  '  restricciones:',
  '    RES-01 · El saldo no es negativo',
  '      requisitos: R-01',
  '  calculados:',
  '    CC-01 · saldo',
  '      cuando: al abrir',
  '      calculo: empieza en 0',
  F,
  '',
  F + 'accion',
  'Cuenta · Leer',
  '  actor: Cliente particular',
  '  requisitos: R-01',
  F,
  '',
  F + 'accion',
  'Cuenta · Cerrar',
  '  actor: Cliente particular',
  '  requisitos: R-02',
  '  valida:',
  '    VAL-01 · La cuenta está abierta',
  '      mensaje: "Ya está cerrada"',
  '  hace:',
  '    RN-01 · La cuenta pasa a CERRADA',
  F,
  '',
  F + 'diagrama',
  'Todo',
  '  Cliente, Cuenta',
  F,
  '',
  '## Estados',
  '',
  F + 'estados',
  'Cuenta',
  '  [*] -> Abierta : abrir',
  '  Abierta -> Cerrada : cerrar',
  '  Cerrada -> [*]',
  F,
  '',
  '## Casos de uso',
  '',
  F + 'caso-uso',
  'CU-01 · Consultar cuentas',
  '  actor: Cliente particular',
  '  requisitos: R-01',
  '  pantallas: P-01, P-02',
  '  pasos:',
  '    1. Entra en cuentas -> P-01',
  '    2. Ve su cuenta [Cuenta.Leer] -> P-02',
  '    3. Cierra la cuenta [VAL-01] [Cuenta.Cerrar]',
  '  alternativas:',
  '    3b. Se arrepiente -> P-01',
  F,
  '',
  F + 'escenario',
  'ESC-01 · Ve sus cuentas',
  '  caso: CU-01',
  '  tipo: feliz',
  '  prueba: VAL-01, RUI-01',
  '  partida: Ana tiene una cuenta',
  '  pasos:',
  '    1. Ana entra -> P-01',
  '  espera:',
  '    - Ve la cuenta',
  F,
  '',
  '## Breadboards',
  '',
  F + 'breadboard',
  'P-01 Mis cuentas',
  '  - [Abrir] -> P-02 Detalle',
  '  - [Buscar] campo',
  '',
  'P-02 Detalle',
  '  - [Volver] -> P-01 Mis cuentas',
  '',
  'P-03 Cola de VISA',
  '  - [Atender]',
  F,
  '',
  F + 'diagrama',
  'Navegación',
  '  P-01 Mis cuentas, P-02 Detalle',
  F,
  '',
  '## Pantallas',
  '',
  F + 'wireframe',
  'P-01 Mis cuentas',
  'datos: Cuenta',
  'fila: [titulo "Mis cuentas"] [boton "Ver" -> P-02]',
  'ui: RUI-01 · Si no hay cuentas se avisa',
  F,
  '',
  F + 'wireframe',
  'P-02 Detalle',
  'datos: Cuenta, Cliente',
  'fila: [enlace "Volver" -> P-01]',
  'fila: [boton "Cerrar" lanza=Cuenta.Cerrar]',
  'accion: Cuenta.Leer · al cargar',
  F,
  '',
  F + 'wireframe',
  'P-03 Cola de VISA',
  'sistema: VISA',
  'datos: Cuenta',
  'fila: [cola "Retener"]',
  F,
  '',
  '## Supuestos',
  '',
  '- S-01 · Un supuesto.',
  '',
  '## Preguntas abiertas',
  '',
  '- Q-01 · ¿Una pregunta?',
  '',
);

/** Un spec.md cambiado, con la línea (desde 1) del cambio. */
interface Cambio {
  md: string;
  linea: number;
}

/** Sustituye `de` por `a` en la primera línea desde la que contiene `ancla` que contiene `de`. */
function editar(md: string, ancla: string, de: string, a: string): Cambio {
  const lineas = md.split('\n');
  const desde = lineas.findIndex((l) => l.includes(ancla));
  if (desde < 0) throw new Error(`No hay ninguna línea con «${ancla}»`);
  const i = lineas.findIndex((l, n) => n >= desde && l.includes(de));
  if (i < 0) throw new Error(`No hay «${de}» después de «${ancla}»`);
  lineas[i] = lineas[i].replace(de, a);
  return { md: lineas.join('\n'), linea: i + 1 };
}

/** Pone `nuevas` justo después de la primera línea que contiene `ancla`; `linea` es la de la primera nueva. */
function insertar(md: string, ancla: string, ...nuevas: string[]): Cambio {
  const lineas = md.split('\n');
  const i = lineas.findIndex((l) => l.includes(ancla));
  if (i < 0) throw new Error(`No hay ninguna línea con «${ancla}»`);
  lineas.splice(i + 1, 0, ...nuevas);
  return { md: lineas.join('\n'), linea: i + 2 };
}

/** Añade `lineas` al final (tras una línea en blanco); `linea` es la de la primera. */
function anadir(md: string, ...lineas: string[]): Cambio {
  const linea = md.split('\n').length + 1;
  return { md: `${md}\n${lineas.join('\n')}\n`, linea };
}

/** Convierte con `parseSpec` (sin errores) y valida. */
function validar(md: string): ErrorConversion[] {
  const { modelo, errores } = parseSpec(md);
  expect(errores).toEqual([]);
  return new SpecSemanticaService().validar(modelo);
}

/** Exige un único error en `linea` cuyo mensaje contiene todos los `fragmentos`. */
function unico(
  errores: ErrorConversion[],
  linea: number,
  ...fragmentos: string[]
) {
  expect(errores).toHaveLength(1);
  expect(errores[0].linea).toBe(linea);
  for (const f of fragmentos) expect(errores[0].mensaje).toContain(f);
}

/** Bloque suelto para añadir al final. */
const bloque = (tipo: string, ...lineas: string[]) => [F + tipo, ...lineas, F];

describe('SpecSemanticaService: spec.md válidos', () => {
  it('el spec.md mínimo de los tests no da errores', () => {
    expect(validar(BASE)).toEqual([]);
  });

  it('banco-cuentas no da ningún error semántico (validar sobre parseSpec)', () => {
    expect(validar(MD_ORO)).toEqual([]);
  });

  it('banco-cuentas no da ningún error con convertir', () => {
    const r = new MarkdownToSpecService(new SpecSemanticaService()).convertir(
      MD_ORO,
    );
    expect(r.errores).toEqual([]);
    expect(r.json).toBeDefined();
  });

  it('un spec.md vacío de contenido no da errores', () => {
    expect(validar('# Solo título\n')).toEqual([]);
  });

  it('valida sin modificar el modelo ni depender del estado de una llamada anterior', () => {
    const servicio = new SpecSemanticaService();
    const { modelo } = parseSpec(BASE);
    const antes = JSON.stringify(modelo);
    expect(servicio.validar(modelo)).toEqual([]);
    expect(servicio.validar(modelo)).toEqual([]);
    expect(JSON.stringify(modelo)).toBe(antes);
  });

  it('el actor de un caso de uso vale con el nombre entero, con su primera palabra y con varios separados por comas', () => {
    for (const actor of [
      'Cliente particular',
      'Cliente',
      'cliente',
      'Cliente, VISA',
    ])
      expect(
        validar(
          editar(
            BASE,
            'CU-01 · Consultar',
            'actor: Cliente particular',
            `actor: ${actor}`,
          ).md,
        ),
      ).toEqual([]);
  });

  it('los estados valen aunque cambien mayúsculas y tildes respecto al enum', () => {
    const { md } = anadir(
      BASE,
      ...bloque(
        'entidad',
        'Pedido',
        '  id: entero, calculado',
        '  estado: enum(PENDIENTE, TRANSITO), requerido',
      ),
      '',
      ...bloque(
        'estados',
        'Pedido',
        '  [*] -> pendiente',
        '  pendiente -> Tránsito',
        '  Tránsito -> [*]',
      ),
    );
    expect(validar(md)).toEqual([]);
  });

  it('un [VAL-nn] de un paso vale aunque la validación esté en otra operación', () => {
    const { md } = editar(
      BASE,
      'ESC-01',
      '1. Ana entra -> P-01',
      '1. Ana entra [RN-01] -> P-01',
    );
    expect(validar(md)).toEqual([]);
  });

  it('un wireframe con pestañas no repite los componentes comunes ni da falsos errores', () => {
    const { md } = insertar(
      BASE,
      'fila: [enlace "Volver" -> P-01]',
      'pestana: Movimientos',
      'fila: [tabla "Fecha" "Importe" alto=3 -> P-01]',
      'pestana: Retenciones',
      'fila: [nota "Solo las pendientes"]',
    );
    expect(validar(md)).toEqual([]);
  });
});

describe('SpecSemanticaService: actor de las operaciones', () => {
  const SIN_ACTOR =
    'La operación Cuenta · Leer no tiene actor (toda operación que se permite lo lleva)';
  const noExiste = (actor: string) =>
    `La operación Cuenta · Leer tiene como actor «${actor}», que no existe (no hay ningún bloque actor con ese nombre)`;

  /** BASE con `actor` como actor de `Cuenta · Leer`. */
  const conActor = (actor: string) =>
    editar(
      BASE,
      'Cuenta · Leer',
      'actor: Cliente particular',
      `actor: ${actor}`,
    );

  /** La línea (desde 1) de la cabecera de `Cuenta · Leer`. */
  const cabecera = BASE.split('\n').indexOf('Cuenta · Leer') + 1;

  it('vale con el nombre entero, con su primera palabra, con varios separados por comas y con una coma de más', () => {
    for (const actor of [
      'Cliente particular',
      'cliente',
      'Cliente, VISA',
      'VISA,',
    ])
      expect(validar(conActor(actor).md)).toEqual([]);
  });

  it('una operación que se permite sin línea actor', () => {
    const lineas = BASE.split('\n');
    lineas.splice(cabecera, 1);
    unico(validar(lineas.join('\n')), cabecera, SIN_ACTOR);
  });

  it('una operación que se permite con el actor vacío o solo con comas', () => {
    for (const actor of ['', ',', ' , '])
      unico(validar(conActor(actor).md), cabecera, SIN_ACTOR);
  });

  it('un actor que no existe: señala la línea de actor', () => {
    const c = conActor('Fantasma');
    unico(validar(c.md), c.linea, noExiste('Fantasma'));
  });

  it('uno que no existe entre varios: el mensaje solo lo nombra a él', () => {
    const c = conActor('Cliente, Fulano');
    unico(validar(c.md), c.linea, noExiste('Fulano'));
  });

  it('varios que no existen salen en un solo error', () => {
    const c = conActor('Fulano, VISA, Mengano,');
    unico(validar(c.md), c.linea, noExiste('Fulano, Mengano'));
  });

  it('una operación con no: no necesita actor ni se comprueba', () => {
    for (const lineas of [[], ['  actor: Fantasma']]) {
      const { md } = anadir(
        BASE,
        ...bloque(
          'accion',
          'Cuenta · Borrar',
          ...lineas,
          '  no: Las cuentas no se borran, se cierran',
        ),
      );
      expect(validar(md)).toEqual([]);
    }
  });

  it('una operación con no: vacío se permite: necesita actor', () => {
    const { md, linea } = anadir(
      BASE,
      ...bloque('accion', 'Cuenta · Borrar', '  no:'),
    );
    unico(
      validar(md),
      linea + 1,
      'La operación Cuenta · Borrar no tiene actor (toda operación que se permite lo lleva)',
    );
  });

  it('lo que hace la aplicación sola lo hace un actor declarado para ello', () => {
    const { md } = anadir(
      conActor('System').md,
      ...bloque('actor', 'System', '  icono: sistema'),
    );
    expect(validar(md)).toEqual([]);
  });
});

describe('SpecSemanticaService: ids duplicados', () => {
  it('requisito R-nn repetido: señala la segunda fila e indica la línea de la primera', () => {
    const primera =
      BASE.split('\n').findIndex((l) => l.startsWith('| R-01')) + 1;
    const { md, linea } = insertar(
      BASE,
      '| R-02 |',
      '| R-01 | Repetido | deseable |',
    );
    unico(validar(md), linea, 'R-01', 'repetido', `línea ${primera}`);
  });

  it('caso de uso CU-nn repetido', () => {
    const primera = BASE.split('\n').indexOf('CU-01 · Consultar cuentas') + 1;
    const { md, linea } = anadir(
      BASE,
      ...bloque(
        'caso-uso',
        'CU-01 · Repetido',
        '  actor: Cliente particular',
        '  requisitos: R-01',
        '  pantallas: P-01',
        '  pasos:',
        '    1. Entra -> P-01',
      ),
    );
    unico(validar(md), linea + 1, 'CU-01', 'repetido', `línea ${primera}`);
  });

  it('escenario ESC-nn repetido', () => {
    const primera = BASE.split('\n').indexOf('ESC-01 · Ve sus cuentas') + 1;
    const { md, linea } = anadir(
      BASE,
      ...bloque(
        'escenario',
        'ESC-01 · Repetido',
        '  caso: CU-01',
        '  tipo: feliz',
        '  pasos:',
        '    1. Ana entra -> P-01',
      ),
    );
    unico(validar(md), linea + 1, 'ESC-01', 'repetido', `línea ${primera}`);
  });

  it('pantalla P-nn repetida en los wireframes', () => {
    const primera =
      BASE.split('\n').indexOf(
        'P-02 Detalle',
        BASE.split('\n').indexOf('## Pantallas'),
      ) + 1;
    const { md, linea } = anadir(
      BASE,
      ...bloque('wireframe', 'P-02 Repetida', 'fila: [titulo "x"]'),
    );
    unico(
      validar(md),
      linea + 1,
      'P-02',
      'repetida',
      'wireframe',
      `línea ${primera}`,
    );
  });

  it('pantalla P-nn repetida en el breadboard', () => {
    const { md, linea } = insertar(
      BASE,
      '  - [Atender]',
      '',
      'P-02 Repetida',
      '  - [Volver] -> P-01 Mis cuentas',
    );
    unico(validar(md), linea + 1, 'P-02', 'repetida', 'breadboard');
  });

  it('una misma P-nn en wireframe y en breadboard no es un duplicado', () => {
    expect(validar(BASE)).toEqual([]);
  });

  it('supuesto S-nn repetido', () => {
    const primera =
      BASE.split('\n').findIndex((l) => l.startsWith('- S-01')) + 1;
    const { md, linea } = insertar(BASE, '- S-01 ·', '- S-01 · Repetido');
    unico(validar(md), linea, 'S-01', 'repetido', `línea ${primera}`);
  });

  it('pregunta Q-nn repetida', () => {
    const primera =
      BASE.split('\n').findIndex((l) => l.startsWith('- Q-01')) + 1;
    const { md, linea } = insertar(BASE, '- Q-01 ·', '- Q-01 · ¿Repetida?');
    unico(validar(md), linea, 'Q-01', 'repetida', `línea ${primera}`);
  });

  it('regla RES repetida (en otra entidad)', () => {
    const primera =
      BASE.split('\n').findIndex((l) => l.includes('RES-01 ·')) + 1;
    const { md, linea } = anadir(
      BASE,
      ...bloque(
        'entidad',
        'Otra',
        '  id: entero, calculado',
        '  restricciones:',
        '    RES-01 · Repetida',
      ),
    );
    unico(validar(md), linea + 4, 'RES-01', 'repetida', `línea ${primera}`);
  });
  it('regla CC repetida (en otra entidad)', () => {
    const primera =
      BASE.split('\n').findIndex((l) => l.includes('CC-01 ·')) + 1;
    const { md, linea } = anadir(
      BASE,
      ...bloque(
        'entidad',
        'Otra',
        '  nombre: texto(10)',
        '  calculados:',
        '    CC-01 · nombre',
      ),
    );
    unico(validar(md), linea + 4, 'CC-01', 'repetida', `línea ${primera}`);
  });
  it('regla VAL repetida (en otra operación)', () => {
    const primera =
      BASE.split('\n').findIndex((l) => l.includes('VAL-01 ·')) + 1;
    const { md, linea } = anadir(
      BASE,
      ...bloque(
        'accion',
        'Cliente · Leer',
        '  actor: Cliente particular',
        '  valida:',
        '    VAL-01 · Repetida',
        '      mensaje: "x"',
      ),
    );
    unico(validar(md), linea + 4, 'VAL-01', 'repetida', `línea ${primera}`);
  });
  it('regla RN repetida (en otra operación)', () => {
    const primera =
      BASE.split('\n').findIndex((l) => l.includes('RN-01 ·')) + 1;
    const { md, linea } = anadir(
      BASE,
      ...bloque(
        'accion',
        'Cliente · Leer',
        '  actor: Cliente particular',
        '  hace:',
        '    RN-01 · Repetida',
      ),
    );
    unico(validar(md), linea + 4, 'RN-01', 'repetida', `línea ${primera}`);
  });
  it('regla RUI repetida (en otro wireframe)', () => {
    const primera =
      BASE.split('\n').findIndex((l) => l.includes('RUI-01 ·')) + 1;
    const c = insertar(BASE, 'fila: [enlace "Volver"', 'ui: RUI-01 · Repetida');
    unico(validar(c.md), c.linea, 'RUI-01', 'repetida', `línea ${primera}`);
  });

  it('el id de una regla es único aunque se repita dentro de la misma operación', () => {
    const c = insertar(BASE, 'RN-01 · La cuenta pasa', '    RN-01 · Repetida');
    unico(validar(c.md), c.linea, 'RN-01', 'repetida');
  });

  it('nombre de entidad repetido', () => {
    const primera = BASE.split('\n').indexOf('Cliente') + 1;
    const { md, linea } = anadir(
      BASE,
      ...bloque('entidad', 'Cliente', '  id: entero, calculado'),
    );
    unico(validar(md), linea + 1, 'Cliente', 'repetida', `línea ${primera}`);
  });

  it('actor repetido', () => {
    const primera = BASE.split('\n').indexOf('Cliente particular') + 1;
    const { md, linea } = anadir(
      BASE,
      ...bloque('actor', 'Cliente particular', '  icono: persona'),
    );
    unico(
      validar(md),
      linea + 1,
      'Cliente particular',
      'repetido',
      `línea ${primera}`,
    );
  });

  it('operación (Entidad · Operación) repetida', () => {
    const primera = BASE.split('\n').indexOf('Cuenta · Leer') + 1;
    const { md, linea } = anadir(
      BASE,
      ...bloque('accion', 'Cuenta · Leer', '  actor: Cliente particular'),
    );
    unico(
      validar(md),
      linea + 1,
      'Cuenta · Leer',
      'repetida',
      `línea ${primera}`,
    );
  });

  it('la misma operación en otra entidad no es un duplicado', () => {
    const { md } = anadir(
      BASE,
      ...bloque('accion', 'Cliente · Leer', '  actor: Cliente particular'),
    );
    expect(validar(md)).toEqual([]);
  });

  it('campo de una entidad repetido', () => {
    const c = insertar(BASE, 'nombre: texto(100)', '  nombre: texto(50)');
    unico(validar(c.md), c.linea, 'nombre', 'Cliente', 'repetido');
  });

  it('dos bloques estados de la misma entidad', () => {
    const primera =
      BASE.split('\n').indexOf(
        'Cuenta',
        BASE.split('\n').indexOf('## Estados'),
      ) + 1;
    const { md, linea } = anadir(
      BASE,
      ...bloque(
        'estados',
        'Cuenta',
        '  [*] -> Abierta',
        '  Abierta -> Cerrada',
      ),
    );
    unico(
      validar(md),
      linea + 1,
      'Cuenta',
      'dos bloques estados',
      `línea ${primera}`,
    );
  });

  it('entidad repetida en un diagrama de entidades', () => {
    const c = editar(
      BASE,
      'Todo',
      'Cliente, Cuenta',
      'Cliente, Cuenta, Cliente',
    );
    unico(validar(c.md), c.linea, 'Todo', 'Cliente', 'repite');
  });

  it('pantalla repetida en un diagrama de pantallas', () => {
    const c = editar(
      BASE,
      'Navegación',
      'P-01 Mis cuentas, P-02 Detalle',
      'P-01 Mis cuentas, P-02 Detalle, P-01 Otra vez',
    );
    unico(validar(c.md), c.linea, 'Navegación', 'P-01', 'repite');
  });
});

describe('SpecSemanticaService: referencias rotas', () => {
  it('requisitos de un caso de uso a un R-nn inexistente', () => {
    const c = editar(
      BASE,
      'CU-01 · Consultar',
      'requisitos: R-01',
      'requisitos: R-01, R-09',
    );
    unico(validar(c.md), c.linea, 'CU-01', 'R-09', 'no existe');
  });

  it('requisitos de una operación a un R-nn inexistente', () => {
    const c = editar(
      BASE,
      'Cuenta · Cerrar',
      'requisitos: R-02',
      'requisitos: R-09',
    );
    unico(validar(c.md), c.linea, 'Cuenta · Cerrar', 'R-09', 'no existe');
  });

  it('requisitos de una regla a un R-nn inexistente (señala la línea de requisitos)', () => {
    const c = editar(BASE, 'RES-01 ·', 'requisitos: R-01', 'requisitos: R-09');
    unico(validar(c.md), c.linea, 'RES-01', 'R-09', 'no existe');
  });

  it('requisitos de una regla de una operación a un R-nn inexistente', () => {
    const c = insertar(
      BASE,
      'RN-01 · La cuenta pasa',
      '      requisitos: R-09',
    );
    unico(validar(c.md), c.linea, 'RN-01', 'R-09');
  });

  it('puede de un actor a un caso de uso inexistente', () => {
    const c = editar(
      BASE,
      'Cliente particular',
      'puede: CU-01',
      'puede: CU-01, CU-09',
    );
    unico(validar(c.md), c.linea, 'Cliente particular', 'CU-09', 'no existe');
  });

  it('caso de un escenario a un caso de uso inexistente', () => {
    const c = editar(BASE, 'ESC-01', 'caso: CU-01', 'caso: CU-09');
    unico(validar(c.md), c.linea, 'ESC-01', 'CU-09', 'no existe');
  });

  it('prueba de un escenario a una regla inexistente', () => {
    const c = editar(
      BASE,
      'ESC-01',
      'prueba: VAL-01, RUI-01',
      'prueba: VAL-01, RUI-01, VAL-99',
    );
    unico(validar(c.md), c.linea, 'ESC-01', 'VAL-99', 'no existe');
  });

  it('prueba de un escenario que cita algo que no es una regla', () => {
    const c = editar(BASE, 'ESC-01', 'prueba: VAL-01, RUI-01', 'prueba: R-01');
    unico(validar(c.md), c.linea, 'ESC-01', 'R-01', 'no es una regla');
  });

  it('-> P-nn de un paso de un caso de uso a una pantalla inexistente', () => {
    const c = editar(
      BASE,
      'CU-01 · Consultar',
      '1. Entra en cuentas -> P-01',
      '1. Entra en cuentas -> P-09',
    );
    unico(validar(c.md), c.linea, 'paso 1', 'CU-01', 'P-09', 'no existe');
  });

  it('-> P-nn de una alternativa de un caso de uso a una pantalla inexistente', () => {
    const c = editar(
      BASE,
      'CU-01 · Consultar',
      '3b. Se arrepiente -> P-01',
      '3b. Se arrepiente -> P-09',
    );
    unico(validar(c.md), c.linea, 'alternativa 3b', 'CU-01', 'P-09');
  });

  it('-> P-nn de un paso de un escenario a una pantalla inexistente', () => {
    const c = editar(
      BASE,
      'ESC-01',
      '1. Ana entra -> P-01',
      '1. Ana entra -> P-09',
    );
    unico(validar(c.md), c.linea, 'paso 1', 'ESC-01', 'P-09');
  });

  it('-> P-nn de una línea de espera de un escenario a una pantalla inexistente', () => {
    const c = editar(
      BASE,
      'ESC-01',
      '- Ve la cuenta',
      '- Ve la cuenta -> P-09',
    );
    unico(validar(c.md), c.linea, 'espera', 'ESC-01', 'P-09');
  });

  it('[VAL-nn] de un paso de un caso de uso a una regla inexistente', () => {
    const c = editar(BASE, 'CU-01 · Consultar', '[VAL-01]', '[VAL-99]');
    unico(validar(c.md), c.linea, 'paso 3', 'CU-01', 'VAL-99', 'no existe');
  });

  it('[VAL-nn] de un paso de un escenario a una regla inexistente', () => {
    const c = editar(
      BASE,
      'ESC-01',
      '1. Ana entra -> P-01',
      '1. Ana entra [VAL-99] -> P-01',
    );
    unico(validar(c.md), c.linea, 'paso 1', 'ESC-01', 'VAL-99');
  });

  it('[Entidad.Operación] de un paso con una entidad inexistente', () => {
    const c = editar(
      BASE,
      'CU-01 · Consultar',
      '[Cuenta.Leer]',
      '[Fantasma.Leer]',
    );
    unico(validar(c.md), c.linea, 'paso 2', 'CU-01', 'Fantasma', 'no existe');
  });

  it('[Entidad.Operación] de un paso con una operación inexistente', () => {
    const c = editar(
      BASE,
      'CU-01 · Consultar',
      '[Cuenta.Leer]',
      '[Cuenta.Borrar]',
    );
    unico(validar(c.md), c.linea, 'paso 2', 'CU-01', 'Cuenta.Borrar', 'Borrar');
  });

  it('[Entidad.Operación] de un paso de un escenario con una operación inexistente', () => {
    const c = editar(
      BASE,
      'ESC-01',
      '1. Ana entra -> P-01',
      '1. Ana entra [Cuenta.Borrar] -> P-01',
    );
    unico(validar(c.md), c.linea, 'ESC-01', 'Cuenta.Borrar');
  });

  it('item de un diagrama de entidades a una entidad inexistente', () => {
    const c = editar(
      BASE,
      'Todo',
      'Cliente, Cuenta',
      'Cliente, Cuenta, Fantasma',
    );
    unico(validar(c.md), c.linea, 'Todo', 'Fantasma', 'no existe');
  });

  it('item de un diagrama de pantallas a una pantalla inexistente', () => {
    const c = editar(BASE, 'Navegación', 'P-02 Detalle', 'P-09 Detalle');
    unico(validar(c.md), c.linea, 'Navegación', 'P-09', 'no existe');
  });

  it('item de un diagrama de pantallas que no es una pantalla', () => {
    const c = editar(BASE, 'Navegación', 'P-02 Detalle', 'Cuenta');
    unico(validar(c.md), c.linea, 'Navegación', 'Cuenta', 'no es una pantalla');
  });

  it('destino de una affordance del breadboard a una pantalla inexistente', () => {
    const c = editar(
      BASE,
      'P-01 Mis cuentas',
      '[Abrir] -> P-02 Detalle',
      '[Abrir] -> P-09 Detalle',
    );
    unico(validar(c.md), c.linea, 'Abrir', 'P-01', 'P-09', 'no existe');
  });

  it('destino de un componente del wireframe a una pantalla inexistente', () => {
    const c = editar(
      BASE,
      'P-01 Mis cuentas',
      '[boton "Ver" -> P-02]',
      '[boton "Ver" -> P-09]',
    );
    unico(validar(c.md), c.linea, 'boton', 'P-01', 'P-09', 'no existe');
  });

  it('destino de un componente de una pestaña del wireframe a una pantalla inexistente', () => {
    const c = insertar(
      BASE,
      'fila: [enlace "Volver" -> P-01]',
      'pestana: Movimientos',
      'fila: [tabla "Fecha" alto=3 -> P-09]',
    );
    unico(validar(c.md), c.linea + 1, 'tabla', 'P-02', 'P-09');
  });

  it('entidad de una operación inexistente', () => {
    const { md, linea } = anadir(
      BASE,
      ...bloque('accion', 'Fantasma · Leer', '  actor: Cliente particular'),
    );
    unico(validar(md), linea + 1, 'Fantasma · Leer', 'Fantasma', 'no existe');
  });

  it('entidad de un bloque estados inexistente', () => {
    const { md, linea } = anadir(
      BASE,
      ...bloque('estados', 'Fantasma', '  [*] -> Abierta'),
    );
    unico(validar(md), linea + 1, 'Fantasma', 'no existe');
  });

  it('destino de una relación a una entidad inexistente', () => {
    const c = editar(
      BASE,
      'Cliente',
      'tiene 0..N Cuenta',
      'tiene 0..N Fantasma',
    );
    unico(validar(c.md), c.linea, 'Cliente', 'Fantasma', 'no existe');
  });

  it('pantallas de un caso de uso a una pantalla inexistente', () => {
    const c = editar(
      BASE,
      'CU-01 · Consultar',
      'pantallas: P-01, P-02',
      'pantallas: P-01, P-09',
    );
    unico(validar(c.md), c.linea, 'CU-01', 'P-09', 'no existe');
  });

  it('pantallas de un caso de uso que solo está en el breadboard vale', () => {
    const c = editar(
      BASE,
      'CU-01 · Consultar',
      'pantallas: P-01, P-02',
      'pantallas: P-01, P-02, P-03',
    );
    expect(validar(c.md)).toEqual([]);
  });

  it('actor de un caso de uso inexistente', () => {
    const c = editar(
      BASE,
      'CU-01 · Consultar',
      'actor: Cliente particular',
      'actor: Fantasma',
    );
    unico(validar(c.md), c.linea, 'CU-01', 'Fantasma', 'no existe');
  });

  it('actor de un caso de uso inexistente entre varios', () => {
    const c = editar(
      BASE,
      'CU-01 · Consultar',
      'actor: Cliente particular',
      'actor: Cliente particular, Fantasma',
    );
    unico(validar(c.md), c.linea, 'CU-01', 'Fantasma');
  });

  it('datos de un wireframe a una entidad inexistente', () => {
    const c = editar(
      BASE,
      'P-01 Mis cuentas',
      'datos: Cuenta',
      'datos: Cuenta, Fantasma',
    );
    unico(validar(c.md), c.linea, 'P-01', 'Fantasma', 'no existe');
  });

  it('sistema de un wireframe a un actor inexistente', () => {
    const c = editar(
      BASE,
      'P-03 Cola de VISA',
      'sistema: VISA',
      'sistema: Nadie',
    );
    unico(validar(c.md), c.linea, 'P-03', 'Nadie', 'no existe');
  });

  it('campo de un campo calculado (CC) que la entidad no tiene', () => {
    const c = editar(BASE, 'CC-01 ·', 'CC-01 · saldo', 'CC-01 · fantasma');
    unico(validar(c.md), c.linea, 'CC-01', 'fantasma', 'Cuenta');
  });

  describe('campo: de una RES', () => {
    const conCampo = (campo: string) =>
      insertar(BASE, 'RES-01 ·', `      campo: ${campo}`);

    it('un atributo de su entidad no da error', () => {
      expect(validar(conCampo('estado').md)).toEqual([]);
    });

    it('un campo que la entidad no tiene', () => {
      const c = conCampo('fantasma');
      unico(
        validar(c.md),
        c.linea - 1,
        'RES-01',
        'fantasma',
        'Cuenta',
        'no tiene',
      );
    });

    it('una relación: una regla sobre una relación es de entidad', () => {
      const c = conCampo('Cliente');
      unico(
        validar(c.md),
        c.linea - 1,
        'RES-01',
        'Cliente',
        'relación',
        'es de entidad',
      );
    });

    it('un campo calculado: admite restricciones (el contrato de su CC)', () => {
      expect(validar(conCampo('saldo').md)).toEqual([]);
    });

    it('el campo: de una VAL no se comprueba', () => {
      const c = insertar(BASE, 'VAL-01 ·', '      campo: fantasma');
      expect(validar(c.md)).toEqual([]);
    });
  });
});

describe('SpecSemanticaService: valores', () => {
  it('icono de un actor que no existe', () => {
    const c = editar(
      BASE,
      'Cliente particular',
      'icono: persona',
      'icono: robot',
    );
    unico(validar(c.md), c.linea, 'robot', 'Cliente particular', 'persona');
  });

  it('prioridad de un requisito que no existe', () => {
    const c = editar(BASE, '| R-02 |', 'deseable', 'urgente');
    unico(validar(c.md), c.linea, 'urgente', 'R-02', 'imprescindible');
  });

  it('las tres prioridades válidas, también «fuera de alcance»', () => {
    const c = editar(BASE, '| R-02 |', 'deseable', 'fuera de alcance');
    expect(validar(c.md)).toEqual([]);
  });

  it('tipo de un escenario que no existe', () => {
    const c = editar(BASE, 'ESC-01', 'tipo: feliz', 'tipo: raro');
    unico(validar(c.md), c.linea, 'raro', 'ESC-01', 'feliz');
  });

  it('los cuatro tipos de escenario válidos', () => {
    for (const tipo of ['feliz', 'error', 'alternativa', 'pantalla'])
      expect(
        validar(editar(BASE, 'ESC-01', 'tipo: feliz', `tipo: ${tipo}`).md),
      ).toEqual([]);
  });

  it('tipo de campo mal formado: paréntesis sin cerrar', () => {
    const c = editar(BASE, 'Cliente', 'texto(100)', 'texto(10');
    unico(
      validar(c.md),
      c.linea,
      'nombre',
      'Cliente',
      'texto(10',
      'mal formado',
    );
  });

  it('tipo de campo mal formado: enum sin paréntesis', () => {
    const c = insertar(
      BASE,
      'nombre: texto(100)',
      '  tipoCliente: enum, requerido',
    );
    unico(validar(c.md), c.linea, 'tipoCliente', 'Cliente', 'enum');
  });

  it('tipo de campo que no existe', () => {
    const c = editar(BASE, 'Cliente', 'texto(100)', 'cadena(100)');
    unico(validar(c.md), c.linea, 'nombre', 'cadena', 'no existe');
  });

  it('argumento de un tipo de campo que no es un número', () => {
    const c = editar(BASE, 'Cliente', 'texto(100)', 'texto(abc)');
    unico(validar(c.md), c.linea, 'nombre', 'texto(abc)');
  });

  it('valor de un enum que no está en mayúsculas', () => {
    const c = insertar(
      BASE,
      'nombre: texto(100)',
      '  tipoCliente: enum(Particular, EMPRESA)',
    );
    unico(validar(c.md), c.linea, 'tipoCliente', 'Particular');
  });

  it('valor de un enum repetido', () => {
    const c = insertar(
      BASE,
      'nombre: texto(100)',
      '  tipoCliente: enum(EMPRESA, EMPRESA)',
    );
    unico(validar(c.md), c.linea, 'tipoCliente', 'EMPRESA', 'repite');
  });

  it('los tipos de campo válidos no dan error', () => {
    const c = insertar(
      BASE,
      'nombre: texto(100)',
      '  a: entero',
      '  b: decimal(2)',
      '  c: fecha',
      '  d: fecha-hora',
      '  e: booleano',
      '  f: enum(UNO, DOS_2)',
      '  g: texto',
    );
    expect(validar(c.md)).toEqual([]);
  });

  it('tipo de componente de un wireframe que no existe', () => {
    const c = editar(
      BASE,
      'P-01 Mis cuentas',
      '[boton "Ver" -> P-02]',
      '[caja "Ver" -> P-02]',
    );
    unico(validar(c.md), c.linea, 'caja', 'P-01', 'boton');
  });

  it('cardinalidad de una relación mal formada', () => {
    const c = editar(BASE, 'Cliente', 'tiene 0..N Cuenta', 'tiene 0.N Cuenta');
    unico(validar(c.md), c.linea, '0.N', 'Cliente', 'cardinalidad');
  });

  it('las cardinalidades válidas no dan error', () => {
    for (const card of ['1', '0..1', '0..N', '1..2', 'N'])
      expect(validar(editar(BASE, 'Cliente', '0..N', card).md)).toEqual([]);
  });

  it('una regla RN bajo valida:', () => {
    const c = insertar(BASE, 'valida:', '    RN-09 · Mal puesta');
    unico(validar(c.md), c.linea, 'RN-09', 'valida:', 'VAL');
  });

  it('una regla VAL bajo hace:', () => {
    const c = insertar(
      BASE,
      'hace:',
      '    VAL-09 · Mal puesta',
      '      mensaje: "x"',
    );
    unico(validar(c.md), c.linea, 'VAL-09', 'hace:', 'RN');
  });

  it('una regla CC bajo restricciones:', () => {
    const c = insertar(BASE, 'restricciones:', '    CC-09 · saldo');
    unico(validar(c.md), c.linea, 'CC-09', 'restricciones:', 'RES');
  });

  it('una regla RES bajo calculados:', () => {
    const c = insertar(BASE, 'calculados:', '    RES-09 · Mal puesta');
    unico(validar(c.md), c.linea, 'RES-09', 'calculados:', 'CC');
  });

  it('una VAL sin mensaje', () => {
    const c = editar(
      BASE,
      'VAL-01 ·',
      '      mensaje: "Ya está cerrada"',
      '      ejemplo: algo',
    );
    unico(validar(c.md), c.linea - 1, 'VAL-01', 'mensaje');
  });

  it('estados que no coinciden con el enum de la entidad', () => {
    const c = editar(
      BASE,
      '## Estados',
      'Abierta -> Cerrada',
      'Abierta -> Cancelada',
    );
    const { md } = c;
    const linea =
      md.split('\n').indexOf('Cuenta', md.split('\n').indexOf('## Estados')) +
      1;
    unico(validar(md), linea, 'Cuenta', 'Cancelada');
  });

  it('estados de una entidad sin ningún campo enum', () => {
    const { md, linea } = anadir(
      BASE,
      ...bloque(
        'estados',
        'Cliente',
        '  [*] -> Abierta',
        '  Abierta -> Cerrada',
      ),
    );
    unico(validar(md), linea + 1, 'Cliente', 'Abierta');
  });
});

/** BASE con la operación `Cuenta · Borrar`, que no se permite (`no:`). */
const CON_NO = anadir(
  BASE,
  ...bloque(
    'accion',
    'Cuenta · Borrar',
    '  actor: Cliente particular',
    '  no: Las cuentas no se borran, se cierran',
  ),
).md;

describe('SpecSemanticaService: operaciones de pantalla', () => {
  it('el spec.md con la operación con no: sin usar no da errores', () => {
    expect(validar(CON_NO)).toEqual([]);
  });

  it('accion: de un wireframe con una entidad inexistente', () => {
    const c = insertar(
      BASE,
      'fila: [titulo "Mis cuentas"]',
      'accion: Fantasma.Leer · al cargar',
    );
    unico(
      validar(c.md),
      c.linea,
      'La pantalla P-01 declara Fantasma.Leer, pero la entidad Fantasma no existe',
    );
  });

  it('lanza= de un componente con una operación inexistente', () => {
    const c = insertar(
      BASE,
      'fila: [titulo "Mis cuentas"]',
      'fila: [boton "Borrar" lanza=Cuenta.Borrar]',
    );
    unico(
      validar(c.md),
      c.linea,
      'La pantalla P-01 declara Cuenta.Borrar, pero la entidad Cuenta no tiene la operación «Borrar» (falta su bloque accion «Cuenta · Borrar»)',
    );
  });

  it('lanza= de un componente de una pestaña con una operación inexistente', () => {
    const c = anadir(
      BASE,
      ...bloque(
        'wireframe',
        'P-04 Con pestañas',
        'fila: [titulo "Arriba"]',
        'pestana: Una',
        'fila: [texto "a"]',
        'pestana: Otra',
        'fila: [boton "Borrar" lanza=Cuenta.Borrar]',
      ),
    );
    unico(
      validar(c.md),
      c.linea + 6,
      'La pantalla P-04 declara Cuenta.Borrar',
      'no tiene la operación',
    );
  });

  it('una pantalla que declara una operación con no:', () => {
    const c = insertar(
      CON_NO,
      'fila: [titulo "Mis cuentas"]',
      'accion: Cuenta.Borrar · al cargar',
    );
    unico(
      validar(c.md),
      c.linea,
      'La pantalla P-01 declara Cuenta.Borrar, pero esa operación no se permite',
    );
  });

  it('una operación declarada que ningún paso usa no da error', () => {
    const c = insertar(
      BASE,
      'fila: [titulo "Mis cuentas"]',
      'accion: Cuenta.Cerrar · al cargar',
    );
    expect(validar(c.md)).toEqual([]);
  });

  it('paso de un caso de uso que dispara una operación con no: (y no da además el de no la declara)', () => {
    const c = editar(
      CON_NO,
      'CU-01 · Consultar',
      '[Cuenta.Leer]',
      '[Cuenta.Borrar]',
    );
    unico(
      validar(c.md),
      c.linea,
      'El paso 2 del caso de uso CU-01 dispara [Cuenta.Borrar], pero esa operación no se permite',
    );
  });

  it('alternativa que dispara una operación con no:', () => {
    const c = editar(
      CON_NO,
      'CU-01 · Consultar',
      '3b. Se arrepiente -> P-01',
      '3b. Se arrepiente [Cuenta.Borrar] -> P-01',
    );
    unico(
      validar(c.md),
      c.linea,
      'La alternativa 3b del caso de uso CU-01 dispara [Cuenta.Borrar], pero esa operación no se permite',
    );
  });

  it('paso de un escenario que dispara una operación con no:', () => {
    const c = editar(
      CON_NO,
      'ESC-01',
      '1. Ana entra -> P-01',
      '1. Ana entra [Cuenta.Borrar] -> P-01',
    );
    unico(
      validar(c.md),
      c.linea,
      'El paso 1 del escenario ESC-01 dispara [Cuenta.Borrar], pero esa operación no se permite',
    );
  });

  it('paso de un caso de uso que dispara una operación que su pantalla no declara', () => {
    const c = editar(
      BASE,
      'CU-01 · Consultar',
      '1. Entra en cuentas -> P-01',
      '1. Entra en cuentas [Cuenta.Leer] -> P-01',
    );
    unico(
      validar(c.md),
      c.linea,
      'El paso 1 del caso de uso CU-01 dispara [Cuenta.Leer] en P-01, pero P-01 no la declara (añade lanza=Cuenta.Leer a un componente o una línea «accion: Cuenta.Leer · cuándo» en su wireframe)',
    );
  });

  it('un paso con «pulsa» ocurre en la pantalla en la que está, no en la de su -> P-nn', () => {
    const c = editar(
      BASE,
      'CU-01 · Consultar',
      '1. Entra en cuentas -> P-01',
      '1. Pulsa «Ver» [Cuenta.Leer] -> P-02',
    );
    unico(validar(c.md), c.linea, 'dispara [Cuenta.Leer] en P-01');
  });

  it('el número del paso sale sin la letra de letraPrincipal', () => {
    const c = editar(
      BASE,
      'CU-01 · Consultar',
      '3. Cierra la cuenta [VAL-01] [Cuenta.Cerrar]',
      '3. Cierra la cuenta [VAL-01] [Cuenta.Cerrar] -> P-01',
    );
    unico(
      validar(c.md),
      c.linea,
      'El paso 3 del caso de uso CU-01 dispara [Cuenta.Cerrar] en P-01',
    );
  });

  it('alternativa que dispara una operación que no declara la pantalla del paso del que sale', () => {
    const c = editar(
      BASE,
      'CU-01 · Consultar',
      '3b. Se arrepiente -> P-01',
      '1b. Se arrepiente [Cuenta.Leer] -> P-01',
    );
    unico(
      validar(c.md),
      c.linea,
      'La alternativa 1b del caso de uso CU-01 dispara [Cuenta.Leer] en P-01, pero P-01 no la declara',
    );
  });

  it('alternativa que dispara una operación que sí declara la pantalla del paso del que sale', () => {
    const c = editar(
      BASE,
      'CU-01 · Consultar',
      '3b. Se arrepiente -> P-01',
      '3b. Se arrepiente [Cuenta.Leer] -> P-01',
    );
    expect(validar(c.md)).toEqual([]);
  });

  it('paso de un escenario que dispara una operación que su pantalla no declara', () => {
    const c = editar(
      BASE,
      'ESC-01',
      '1. Ana entra -> P-01',
      '1. Ana entra [Cuenta.Cerrar] -> P-01',
    );
    unico(
      validar(c.md),
      c.linea,
      'El paso 1 del escenario ESC-01 dispara [Cuenta.Cerrar] en P-01, pero P-01 no la declara',
    );
  });

  it('paso de un escenario en una pantalla que sí declara la operación', () => {
    const c = editar(
      BASE,
      'ESC-01',
      '1. Ana entra -> P-01',
      '1. Ana entra [Cuenta.Leer] -> P-02',
    );
    expect(validar(c.md)).toEqual([]);
  });

  it('no se comprueba si la pantalla en la que ocurre el paso no tiene wireframe (solo breadboard)', () => {
    const a = insertar(
      BASE,
      '  - [Atender]',
      '',
      'P-04 Solo boceto',
      '  - [Ir]',
    );
    const c = editar(
      a.md,
      'CU-01 · Consultar',
      '1. Entra en cuentas -> P-01',
      '1. Entra en cuentas [Cuenta.Leer] -> P-04',
    );
    expect(validar(c.md)).toEqual([]);
  });

  it('no se comprueba si el caso de uso no tiene pantallas (ni en sus escenarios)', () => {
    const c = anadir(
      BASE,
      ...bloque(
        'caso-uso',
        'CU-02 · Sin pantallas',
        '  pasos:',
        '    1. Ve su cuenta [Cuenta.Leer]',
        '  alternativas:',
        '    1b. Cierra [Cuenta.Cerrar]',
      ),
      '',
      ...bloque(
        'escenario',
        'ESC-02 · Sin pantallas',
        '  caso: CU-02',
        '  tipo: feliz',
        '  pasos:',
        '    1. Cierra [Cuenta.Cerrar]',
      ),
    );
    expect(validar(c.md)).toEqual([]);
  });
});

describe('SpecSemanticaService: modificadores de campo que ya no existen', () => {
  const conCampo = (def: string) =>
    doc('# Spec', '', '## Entidades', '', ...bloque('entidad', 'Titular', def));

  it('`obligatorio` y `único` dan un error cada uno, con la línea del campo', () => {
    const md = conCampo('  documento: texto(9), obligatorio, único');
    const errores = validar(md);
    expect(errores).toHaveLength(2);
    expect(errores.map((e) => e.linea)).toEqual([7, 7]);
    expect(errores[0].mensaje).toContain(
      '`obligatorio` ya no es un modificador: escribe `requerido`',
    );
    expect(errores[1].mensaje).toContain(
      '`único` es una restricción de entidad: escribe una `RES` sin `campo:`',
    );
  });

  it('`unico` (sin tilde) también da error', () => {
    const errores = validar(conCampo('  documento: texto(9), unico'));
    expect(errores).toHaveLength(1);
    expect(errores[0].mensaje).toContain('`único` es una restricción');
  });

  it('`autogenerado` da error y dice qué escribir', () => {
    const errores = validar(conCampo('  id: entero, autogenerado'));
    expect(errores).toHaveLength(1);
    expect(errores[0].linea).toBe(7);
    expect(errores[0].mensaje).toContain(
      '`autogenerado` ya no es un modificador: escribe `calculado` y una `CC` con `calculo: número consecutivo`',
    );
  });

  it('`requerido`, `calculado`, `opcional` y una condición libre no dan error', () => {
    expect(validar(conCampo('  documento: texto(9), requerido, > 0'))).toEqual(
      [],
    );
    expect(validar(conCampo('  id: entero, calculado'))).toEqual([]);
    expect(validar(conCampo('  nota: texto(9), opcional'))).toEqual([]);
  });
});

describe('SpecSemanticaService: varios errores', () => {
  it('devuelve todos los errores ordenados por línea, aunque se encuentren en otro orden', () => {
    // Un error en un wireframe (al final), otro en un caso de uso y otro en un requisito (al principio)
    const a = editar(BASE, '| R-02 |', 'deseable', 'urgente');
    const b = editar(
      a.md,
      'CU-01 · Consultar',
      'pantallas: P-01, P-02',
      'pantallas: P-01, P-09',
    );
    const c = editar(
      b.md,
      'P-01 Mis cuentas',
      '[boton "Ver" -> P-02]',
      '[caja "Ver" -> P-02]',
    );
    const errores = validar(c.md);
    expect(errores.map((e) => e.linea)).toEqual([a.linea, b.linea, c.linea]);
    expect(errores[0].mensaje).toContain('urgente');
    expect(errores[1].mensaje).toContain('P-09');
    expect(errores[2].mensaje).toContain('caja');
  });

  it('varios errores en la misma línea salen todos', () => {
    const c = editar(
      BASE,
      'CU-01 · Consultar',
      'requisitos: R-01',
      'requisitos: R-08, R-09',
    );
    const errores = validar(c.md);
    expect(errores.map((e) => e.linea)).toEqual([c.linea, c.linea]);
    expect(errores[0].mensaje).toContain('R-08');
    expect(errores[1].mensaje).toContain('R-09');
  });

  it('los errores son ErrorConversion con linea y mensaje', () => {
    const c = editar(BASE, '| R-02 |', 'deseable', 'urgente');
    const [e] = validar(c.md);
    expect(e.linea).toBe(c.linea);
    expect(typeof e.mensaje).toBe('string');
    expect(e.message).toBe(`línea ${e.linea}: ${e.mensaje}`);
  });
});

describe('SpecSemanticaService: líneas con un spec.md escrito a mano', () => {
  // Las líneas están contadas a mano sobre este texto (1: '---').
  const MD = doc(
    '---', // 1
    'proyecto: X', // 2
    '---', // 3
    '', // 4
    '# T', // 5
    '', // 6
    '## Requisitos', // 7
    '', // 8
    '| id   | requisito | prioridad      |', // 9
    '|------|-----------|----------------|', // 10
    '| R-01 | Uno       | imprescindible |', // 11
    '| R-01 | Dos       | urgente        |', // 12
    '',
    '## Casos de uso', // 14
    '',
    F + 'caso-uso', // 16
    'CU-01 · Uno', // 17
    '  requisitos: R-07', // 18
    '  pasos:', // 19
    '    1. Hace algo -> P-05', // 20
    F, // 21
  );

  it('da la línea exacta de cada error, ordenada', () => {
    const errores = validar(MD).map((e) => [e.linea, e.mensaje] as const);
    expect(errores).toHaveLength(4);
    expect(errores.map(([l]) => l)).toEqual([12, 12, 18, 20]);
    const textos = errores.map(([, m]) => m);
    expect(
      textos.some((m) => m.includes('R-01') && m.includes('línea 11')),
    ).toBe(true);
    expect(textos.some((m) => m.includes('urgente'))).toBe(true);
    expect(textos[2]).toContain('R-07');
    expect(textos[3]).toContain('P-05');
  });
});

describe('ConversionModule: SpecSemanticaService', () => {
  it('se provee y se inyecta en MarkdownToSpecService', async () => {
    const modulo = await Test.createTestingModule({
      imports: [ConversionModule],
    }).compile();
    expect(modulo.get(SpecSemanticaService)).toBeInstanceOf(
      SpecSemanticaService,
    );
    const r = modulo
      .get(MarkdownToSpecService)
      .convertir(editar(BASE, '| R-02 |', 'deseable', 'urgente').md);
    expect(r.json).toBeUndefined();
    expect(r.errores).toHaveLength(1);
  });
});
