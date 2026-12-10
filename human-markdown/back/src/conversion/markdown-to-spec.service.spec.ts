import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Test } from '@nestjs/testing';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { ConversionModule } from './conversion.module.js';
import { MarkdownToSpecService } from './markdown-to-spec.service.js';
import { ErrorConversion } from './parser/helpers.js';
import { SpecSemanticaService } from './spec-semantica.service.js';
import { SpecValidatorService } from './spec-validator.service.js';
import type { SpecJson, SpecVista } from './spec.model.js';

const FIXTURES = join(import.meta.dirname, '../../test/fixtures/banco-cuentas');
const MD_ORO = readFileSync(join(FIXTURES, 'spec.md'), 'utf8');
const JSON_ORO_TEXTO = readFileSync(join(FIXTURES, 'spec.json'), 'utf8');

const F = '```';
const bloque = (tipo: string, ...lineas: string[]) =>
  [F + tipo, ...lineas, F, ''].join('\n');
const doc = (...partes: string[]) => partes.join('\n');

const CABECERA = doc(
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
);

const servicio = new MarkdownToSpecService(new SpecSemanticaService());

/**
 * Servicio con las validaciones semánticas apagadas: los `spec.md` pequeños de
 * estos tests prueban el armado del JSON y no definen todo lo que citan (actores,
 * entidades, requisitos…). Las validaciones se prueban en `spec-semantica.service.spec.ts`
 * y, con el servicio real, en la prueba de oro y en «validaciones semánticas».
 */
const servicioArmado = new MarkdownToSpecService({
  validar: () => [],
} as unknown as SpecSemanticaService);

/** Convierte y exige que no haya errores. */
function convertir(md: string, vista?: SpecVista) {
  const r = servicioArmado.convertir(md, vista);
  expect(r.errores).toEqual([]);
  return r.json as unknown as Record<string, any>;
}

describe('MarkdownToSpecService: prueba de oro (banco-cuentas)', () => {
  const vistaOro = (JSON.parse(JSON_ORO_TEXTO) as SpecJson).vista;

  it('spec.md con la vista de su spec.json da exactamente el spec.json del fixture', () => {
    const { json, errores } = servicio.convertir(MD_ORO, vistaOro);
    expect(errores).toEqual([]);
    expect(JSON.stringify(json, null, 2)).toBe(
      JSON.stringify(JSON.parse(JSON_ORO_TEXTO), null, 2),
    );
  });

  it('el JSON de la prueba de oro tiene las mismas claves, en el mismo orden, que el fixture', () => {
    const { json } = servicio.convertir(MD_ORO, vistaOro);
    expect(Object.keys(json as object)).toEqual(
      Object.keys(JSON.parse(JSON_ORO_TEXTO)),
    );
  });

  it('el JSON de la prueba de oro valida con SpecValidatorService', () => {
    const { json } = servicio.convertir(MD_ORO, vistaOro);
    expect(new SpecValidatorService().validar(json)).toEqual([]);
  });

  it('sin vista anterior da lo mismo que el fixture salvo la vista, que es {}', () => {
    const esperado = JSON.parse(JSON_ORO_TEXTO);
    esperado.vista = {};
    const { json } = servicio.convertir(MD_ORO);
    expect(JSON.stringify(json, null, 2)).toBe(
      JSON.stringify(esperado, null, 2),
    );
  });
});

describe('MarkdownToSpecService: documento mínimo', () => {
  it('sin estados, supuestos ni preguntas da un JSON que valida con SpecValidatorService', () => {
    const json = convertir(CABECERA);
    expect(new SpecValidatorService().validar(json)).toEqual([]);
  });

  it('emite siempre actores, requisitos, estados, supuestos y preguntas como []', () => {
    const json = convertir(CABECERA);
    for (const k of [
      'actores',
      'requisitos',
      'estados',
      'supuestos',
      'preguntas',
    ])
      expect(json[k]).toEqual([]);
  });

  it('emite siempre resumen y problema como cadena vacía', () => {
    const json = convertir(CABECERA);
    expect(json.resumen).toBe('');
    expect(json.problema).toBe('');
  });

  it('emite casosUso, datos.entidades y pantallas.lista vacíos, y no otras claves vacías', () => {
    const json = convertir(CABECERA);
    expect(json.casosUso).toEqual([]);
    expect(json.datos).toEqual({ entidades: [] });
    expect(json.pantallas).toEqual({ lista: [] });
  });

  it('formato es human-spec/spec@1 y no hay $schema', () => {
    const json = convertir(CABECERA);
    expect(json.formato).toBe('human-spec/spec@1');
    expect(json).not.toHaveProperty('$schema');
  });

  it('copia el front-matter en meta y el título', () => {
    const json = convertir(CABECERA);
    expect(json.meta).toEqual({
      proyecto: 'Banco',
      modulo: 'Cuentas',
      version: '0.1',
      estado: 'borrador',
      origen: 'intent.md',
    });
    expect(json.titulo).toBe('Mi spec');
  });

  it('acepta la cabecera de los planes de /do-plan (description y sources) y valida', () => {
    const r = servicioArmado.convertir(
      doc(
        '---',
        'description: Cuentas del cliente: alta, consulta y cierre.',
        'sources:',
        '  - resource: intencion.md',
        "  - resource: '/agents_wiki/dominio/cuentas.md'",
        'proyecto: Banco',
        'modulo: Cuentas',
        '---',
        '',
        '# Mi spec',
        '',
      ),
    );
    expect(r.errores).toEqual([]);
    const json = r.json as unknown as Record<string, any>;
    expect(json.meta).toEqual({
      description: 'Cuentas del cliente: alta, consulta y cierre.',
      sources: [
        { resource: 'intencion.md' },
        { resource: '/agents_wiki/dominio/cuentas.md' },
      ],
      proyecto: 'Banco',
      modulo: 'Cuentas',
    });
    expect(new SpecValidatorService().validar(json)).toEqual([]);
  });

  it('las claves salen en el orden de human-spec/spec@1', () => {
    expect(Object.keys(convertir(CABECERA))).toEqual([
      'formato',
      'meta',
      'titulo',
      'resumen',
      'problema',
      'actores',
      'requisitos',
      'datos',
      'estados',
      'casosUso',
      'pantallas',
      'supuestos',
      'preguntas',
      'vista',
    ]);
  });

  it('un texto vacío da un JSON válido con vista {}', () => {
    const r = servicio.convertir('');
    expect(r.errores).toEqual([]);
    expect(r.json?.vista).toEqual({});
    expect(r.json?.formato).toBe('human-spec/spec@1');
  });
});

describe('MarkdownToSpecService: errores de parseSpec', () => {
  it('un spec.md con errores devuelve json undefined y los errores con su línea', () => {
    const md = doc(CABECERA, '## Entidades', '', bloque('inventado', 'algo'));
    const { json, errores } = servicio.convertir(md);
    expect(json).toBeUndefined();
    expect(errores.length).toBeGreaterThan(0);
    expect(errores[0].linea).toBeGreaterThan(0);
    expect(errores[0].mensaje).toMatch(/inventado/);
  });

  it('devuelve todos los errores, no solo el primero', () => {
    const md = doc(
      CABECERA,
      bloque('inventado', 'a'),
      bloque('otro-raro', 'b'),
    );
    const { json, errores } = servicio.convertir(md);
    expect(json).toBeUndefined();
    expect(errores.length).toBeGreaterThanOrEqual(2);
  });

  it('con errores no se devuelve la vista aunque se pase', () => {
    const { json } = servicio.convertir('---\nproyecto: X\n# Título\n', {
      posiciones: {},
    });
    expect(json).toBeUndefined();
  });
});

describe('MarkdownToSpecService: textos y requisitos', () => {
  const md = doc(
    CABECERA,
    '## Resumen',
    '',
    'Primera línea',
    'cortada del párrafo.',
    '',
    'Segundo párrafo.',
    '',
    '## Problema',
    '',
    'El problema.',
    '',
    '## Requisitos',
    '',
    '| id   | requisito       | prioridad      |',
    '|------|-----------------|----------------|',
    '| R-01 | Ver cuentas.    | imprescindible |',
    '| R-02 | Exportar.       | fuera de alcance |',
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

  it('resumen y problema son texto: líneas cortadas unidas y párrafos separados por línea en blanco', () => {
    const json = convertir(md);
    expect(json.resumen).toBe(
      'Primera línea cortada del párrafo.\n\nSegundo párrafo.',
    );
    expect(json.problema).toBe('El problema.');
  });

  it('requisitos con id, texto y prioridad', () => {
    const json = convertir(md);
    expect(json.requisitos).toEqual([
      { id: 'R-01', texto: 'Ver cuentas.', prioridad: 'imprescindible' },
      { id: 'R-02', texto: 'Exportar.', prioridad: 'fuera de alcance' },
    ]);
  });

  it('supuestos y preguntas con id y texto', () => {
    const json = convertir(md);
    expect(json.supuestos).toEqual([{ id: 'S-01', texto: 'Un supuesto.' }]);
    expect(json.preguntas).toEqual([{ id: 'Q-01', texto: '¿Una pregunta?' }]);
  });
});

describe('MarkdownToSpecService: actores', () => {
  it('conserva icono, identifica, externo, puede y nota, y quita lo que no hay', () => {
    const md = doc(
      CABECERA,
      '## Actores',
      '',
      bloque(
        'actor',
        'Cliente',
        '  icono: persona',
        '  identifica: DNI',
        '  puede: CU-01, CU-02',
      ),
      bloque(
        'actor',
        'VISA',
        '  icono: sistema',
        '  externo: sí',
        '  nota: sin pantallas',
      ),
    );
    const json = convertir(md);
    expect(json.actores).toEqual([
      {
        nombre: 'Cliente',
        icono: 'persona',
        identifica: 'DNI',
        puede: ['CU-01', 'CU-02'],
      },
      {
        nombre: 'VISA',
        icono: 'sistema',
        externo: true,
        nota: 'sin pantallas',
      },
    ]);
  });
});

const ENTIDADES = doc(
  '## Entidades',
  '',
  'Texto de antes.',
  '',
  bloque(
    'entidad',
    'Cuenta',
    '  descripcion: Donde está el dinero.',
    '  id: entero, calculado',
    '  estado: enum(ABIERTA, CERRADA), requerido',
    '  iban: texto(24), calculado',
    '  alias: texto(30), opcional, solo letras — para mostrar',
    '  saldo: decimal(2)',
    '  tope: decimal(2), requerido, > 0',
    '  relaciones:',
    '    pertenece a 1 Cliente',
    '    tiene 0..N Movimiento',
    '  restricciones:',
    '    RES-01 · Nunca negativo',
    '      campo: saldo',
    '      mensaje: "No puede ser negativo"',
    '      requisitos: R-07',
    '  calculados:',
    '    CC-01 · iban',
    '      cuando: al abrir',
    '      calculo: ES + 22 dígitos',
    '      ejemplo: ES91 1234',
  ),
  bloque(
    'accion',
    'Cuenta · Crear',
    '  actor: Cliente',
    '  requisitos: R-02',
    '  hace:',
    '    RN-01 · Crea la cuenta',
    '      ejemplo: Ana abre una cuenta',
  ),
  bloque(
    'accion',
    'Cuenta · Cerrar',
    '  actor: Cliente',
    '  alcance: solo las suyas',
    '  valida:',
    '    VAL-01 · La cuenta está abierta',
    '      mensaje: "Ya está cerrada"',
    '    VAL-02 · Saldo 0',
    '      campo: saldo',
    '      mensaje: "Solo con saldo 0"',
    '  hace:',
    '    RN-02 · Cancela las tarjetas',
  ),
  bloque('accion', 'Cuenta · Borrar', '  no: una cuenta no se borra'),
  bloque('entidad', 'Cliente', '  nombre: texto(100), requerido'),
  bloque('accion', 'Cliente · Leer', '  actor: Cliente'),
  bloque('diagrama', 'Cuentas', '  Cliente, Cuenta'),
  bloque('actor', 'Cliente particular', '  icono: persona'),
  bloque('actor', 'Cliente empresa', '  icono: empresa'),
);

describe('MarkdownToSpecService: entidades', () => {
  const datos = () => convertir(doc(CABECERA, ENTIDADES)).datos;

  it('el texto libre de la sección va en datos.texto y el diagrama en datos.diagramas', () => {
    const d = datos();
    expect(d.texto).toBe('Texto de antes.');
    expect(d.diagramas).toEqual([
      { nombre: 'Cuentas', entidades: ['Cliente', 'Cuenta'] },
    ]);
    expect(Object.keys(d)).toEqual(['texto', 'entidades', 'diagramas']);
  });

  it('campos: tipo, tamaño, valores de enum y modificadores', () => {
    const campos = datos().entidades[0].campos;
    expect(campos[0]).toEqual({
      nombre: 'id',
      tipo: 'entero',
      calculado: true,
    });
    expect(campos[1]).toEqual({
      nombre: 'estado',
      tipo: 'enum',
      valores: ['ABIERTA', 'CERRADA'],
      condiciones: ['requerido'],
    });
    expect(campos[2]).toEqual({
      nombre: 'iban',
      tipo: 'texto',
      tamano: 24,
      calculado: true,
    });
  });

  it('campos: opcional no genera nada; un modificador desconocido va en condiciones y la nota en nota', () => {
    const campos = datos().entidades[0].campos;
    expect(campos[3]).toEqual({
      nombre: 'alias',
      tipo: 'texto',
      tamano: 30,
      condiciones: ['solo letras'],
      nota: 'para mostrar',
    });
    expect(campos[3]).not.toHaveProperty('opcional');
  });

  it('campos: decimal(2) lleva tamano 2 como número', () => {
    expect(datos().entidades[0].campos[4]).toEqual({
      nombre: 'saldo',
      tipo: 'decimal',
      tamano: 2,
    });
  });

  it('campos: `requerido` y `> 0` van a condiciones, en el orden en que se escriben', () => {
    expect(datos().entidades[0].campos[5]).toEqual({
      nombre: 'tope',
      tipo: 'decimal',
      tamano: 2,
      condiciones: ['requerido', '> 0'],
    });
  });

  it('campos: `obligatorio` falla con su mensaje y la línea del campo (servicio con validaciones)', () => {
    const md = doc(
      CABECERA,
      '## Entidades',
      '',
      bloque('entidad', 'Titular', '  documento: texto(9), obligatorio'),
    );
    const { json, errores } = servicio.convertir(md);
    expect(json).toBeUndefined();
    expect(errores).toHaveLength(1);
    expect(errores[0]).toBeInstanceOf(ErrorConversion);
    expect(errores[0].linea).toBe(
      md.split('\n').findIndex((l) => l.includes('documento: texto(9)')) + 1,
    );
    expect(errores[0].mensaje).toContain(
      '`obligatorio` ya no es un modificador: escribe `requerido`',
    );
  });

  it('relaciones: verbo, cardinalidad y destino', () => {
    expect(datos().entidades[0].relaciones).toEqual([
      { verbo: 'pertenece a', cardinalidad: '1', destino: 'Cliente' },
      { verbo: 'tiene', cardinalidad: '0..N', destino: 'Movimiento' },
    ]);
  });

  it('restricciones y calculados: id, texto, extras, ejemplos y requisitos', () => {
    const e = datos().entidades[0];
    expect(e.restricciones).toEqual([
      {
        id: 'RES-01',
        texto: 'Nunca negativo',
        campo: 'saldo',
        mensaje: 'No puede ser negativo',
        requisitos: ['R-07'],
      },
    ]);
    expect(e.calculados).toEqual([
      {
        id: 'CC-01',
        texto: 'iban',
        cuando: 'al abrir',
        calculo: 'ES + 22 dígitos',
        ejemplos: ['ES91 1234'],
      },
    ]);
  });

  it('las operaciones de una entidad son las acciones con esa entidad, en orden', () => {
    const [cuenta, cliente] = datos().entidades;
    expect(cuenta.operaciones.map((o: any) => o.nombre)).toEqual([
      'Crear',
      'Cerrar',
      'Borrar',
    ]);
    expect(cliente.operaciones.map((o: any) => o.nombre)).toEqual(['Leer']);
  });

  it('operación con sus requisitos, sus actores y sus reglas', () => {
    const crear = datos().entidades[0].operaciones[0];
    expect(crear).toEqual({
      nombre: 'Crear',
      actor: 'Cliente',
      actores: ['Cliente particular', 'Cliente empresa'],
      requisitos: ['R-02'],
      hace: [
        {
          id: 'RN-01',
          texto: 'Crea la cuenta',
          ejemplos: ['Ana abre una cuenta'],
        },
      ],
    });
  });

  it('operación con alcance, validaciones y reglas', () => {
    const cerrar = datos().entidades[0].operaciones[1];
    expect(cerrar.alcance).toBe('solo las suyas');
    expect(cerrar.valida).toEqual([
      {
        id: 'VAL-01',
        texto: 'La cuenta está abierta',
        mensaje: 'Ya está cerrada',
      },
      {
        id: 'VAL-02',
        texto: 'Saldo 0',
        campo: 'saldo',
        mensaje: 'Solo con saldo 0',
      },
    ]);
    expect(cerrar.hace).toEqual([
      { id: 'RN-02', texto: 'Cancela las tarjetas' },
    ]);
  });

  it('operación no permitida: solo nombre y noSePermite', () => {
    expect(datos().entidades[0].operaciones[2]).toEqual({
      nombre: 'Borrar',
      noSePermite: 'una cuenta no se borra',
    });
  });

  it('una entidad sin relaciones, restricciones ni operaciones no las emite', () => {
    const json = convertir(
      doc(CABECERA, bloque('entidad', 'Sola', '  id: entero')),
    );
    expect(json.datos.entidades).toEqual([
      { nombre: 'Sola', campos: [{ nombre: 'id', tipo: 'entero' }] },
    ]);
  });

  it('una entidad sin campos conserva campos: []', () => {
    const json = convertir(doc(CABECERA, bloque('entidad', 'Vacia')));
    expect(json.datos.entidades).toEqual([{ nombre: 'Vacia', campos: [] }]);
  });

  it('un tipo mal formado se emite tal cual, sin lanzar', () => {
    const json = convertir(
      doc(CABECERA, bloque('entidad', 'E', '  x: texto(10')),
    );
    expect(json.datos.entidades[0].campos).toEqual([
      { nombre: 'x', tipo: 'texto(10' },
    ]);
  });
});

const CASOS = doc(
  '## Casos de uso',
  '',
  bloque(
    'caso-uso',
    'CU-01 · Abrir',
    '  actor: Cliente',
    '  requisitos: R-02',
    '  pantallas: P-01, P-03',
    '  pasos:',
    '    1. Entra -> P-01',
    '    2. Confirma [Cuenta.Crear]',
    '  alternativas:',
    '    2b. Cancela -> P-01',
  ),
  bloque(
    'escenario',
    'ESC-01 · Abre',
    '  caso: CU-01',
    '  tipo: feliz',
    '  prueba: RN-01, CC-01',
    '  partida: Ana sin cuentas',
    '  pasos:',
    '    1. Ana entra -> P-01',
    '    2. Pulsa Confirmar [Cuenta.Crear]',
    '  espera:',
    '    - Ve la cuenta -> P-02',
    '    - Saldo 1.000 €',
  ),
  bloque(
    'caso-uso',
    'CU-02 · Cerrar',
    '  actor: Cliente',
    '  pasos:',
    '    1. Cierra',
  ),
  bloque(
    'escenario',
    'ESC-02 · Cierra',
    '  caso: CU-02',
    '  tipo: feliz',
    '  pasos:',
    '    1. Cierra [Cuenta.Cerrar]',
    '  espera:',
    '    - Queda cerrada',
  ),
  bloque(
    'escenario',
    'ESC-03 · Cancela',
    '  caso: CU-01',
    '  tipo: alternativa',
    '  pasos:',
    '    1. Cancela',
    '  espera:',
    '    - Nada cambia',
  ),
  bloque('actor', 'Cliente particular', '  icono: persona'),
  bloque('actor', 'Cliente empresa', '  icono: empresa'),
);

describe('MarkdownToSpecService: casos de uso y escenarios', () => {
  const casos = () => convertir(doc(CABECERA, CASOS)).casosUso;

  it('cada caso lleva id, nombre, actor, actores, requisitos y pantallas', () => {
    const [cu1] = casos();
    expect(cu1).toMatchObject({
      id: 'CU-01',
      nombre: 'Abrir',
      actor: 'Cliente',
      actores: ['Cliente particular', 'Cliente empresa'],
      requisitos: ['R-02'],
      pantallas: ['P-01', 'P-03'],
    });
  });

  it('los pasos llevan n, texto, pantalla, ocurreEn y operación; el paso con alternativas pierde la letra a', () => {
    const [cu1] = casos();
    expect(cu1.pasos).toEqual([
      { n: '1', texto: 'Entra', pantalla: 'P-01', ocurreEn: 'P-01' },
      {
        n: '2',
        texto: 'Confirma',
        ocurreEn: 'P-01',
        operacion: { entidad: 'Cuenta', operacion: 'Crear' },
      },
    ]);
  });

  it('las alternativas conservan su letra (2b)', () => {
    const [cu1] = casos();
    expect(cu1.alternativas).toEqual([
      { n: '2b', texto: 'Cancela', pantalla: 'P-01', ocurreEn: 'P-01' },
    ]);
  });

  it('un caso sin alternativas no emite la clave, pero sí los pasos', () => {
    const cu2 = casos()[1];
    expect(cu2).not.toHaveProperty('alternativas');
    expect(cu2.pasos).toEqual([{ n: '1', texto: 'Cierra' }]);
  });

  it('los escenarios van anidados en su caso de uso, en orden, sin mezclarse con los de otro', () => {
    const [cu1, cu2] = casos();
    expect(cu1.escenarios.map((e: any) => e.id)).toEqual(['ESC-01', 'ESC-03']);
    expect(cu2.escenarios.map((e: any) => e.id)).toEqual(['ESC-02']);
  });

  it('un escenario lleva nombre, tipo, prueba, partida, pasos y espera', () => {
    const [esc] = casos()[0].escenarios;
    expect(esc).toEqual({
      id: 'ESC-01',
      nombre: 'Abre',
      tipo: 'feliz',
      prueba: ['RN-01', 'CC-01'],
      partida: 'Ana sin cuentas',
      pasos: [
        { n: '1', texto: 'Ana entra', pantalla: 'P-01', ocurreEn: 'P-01' },
        {
          n: '2',
          texto: 'Pulsa Confirmar',
          ocurreEn: 'P-01',
          esAccion: true,
          operacion: { entidad: 'Cuenta', operacion: 'Crear' },
        },
      ],
      espera: [
        { texto: 'Ve la cuenta', pantalla: 'P-02' },
        { texto: 'Saldo 1.000 €' },
      ],
    });
  });

  it('un escenario sin partida ni prueba no las emite', () => {
    const esc = casos()[1].escenarios[0];
    expect(esc).not.toHaveProperty('partida');
    expect(esc).not.toHaveProperty('prueba');
  });

  it('un caso sin escenarios no emite la clave escenarios', () => {
    const json = convertir(
      doc(
        CABECERA,
        bloque(
          'caso-uso',
          'CU-09 · Solo',
          '  actor: A',
          '  pasos:',
          '    1. Hace',
        ),
      ),
    );
    expect(json.casosUso[0]).not.toHaveProperty('escenarios');
  });

  it('ocurreEn sigue la regla de pantalla-del-paso en pasos, alternativas y escenarios', () => {
    const json = convertir(
      doc(
        CABECERA,
        bloque('actor', 'A', '  icono: persona'),
        bloque(
          'caso-uso',
          'CU-05 · Navegar',
          '  actor: A',
          '  pantallas: P-01, P-02, P-03',
          '  pasos:',
          '    1. Entra',
          '    2. Pulsa «Ver» -> P-02',
          '    3. Va al detalle -> P-03',
          '    4. Mira',
          '  alternativas:',
          '    2b. Cancela',
          '    4b. Vuelve',
        ),
        bloque(
          'escenario',
          'ESC-05 · Navega',
          '  caso: CU-05',
          '  tipo: feliz',
          '  partida: Sin nada',
          '  pasos:',
          '    1. Toca «Ver» -> P-02',
          '    2. Mira',
          '  espera:',
          '    - Ve el detalle',
        ),
      ),
    );
    const [cu] = json.casosUso;
    expect(cu.pasos.map((p: any) => p.ocurreEn)).toEqual([
      'P-01',
      'P-01',
      'P-03',
      'P-03',
    ]);
    expect(cu.alternativas.map((p: any) => [p.n, p.ocurreEn])).toEqual([
      ['2b', 'P-01'],
      ['4b', 'P-03'],
    ]);
    expect(cu.escenarios[0].pasos.map((p: any) => p.ocurreEn)).toEqual([
      'P-01',
      'P-02',
    ]); // y el JSON, con ocurreEn en los tres sitios, valida con el schema
    expect(new SpecValidatorService().validar(json)).toEqual([]);
  });

  it('esAccion sale en los pasos, alternativas y pasos de escenario que son una acción de la persona, y no en los demás ni en espera', () => {
    const json = convertir(
      doc(
        CABECERA,
        bloque('actor', 'A', '  icono: persona'),
        bloque(
          'caso-uso',
          'CU-07 · Acciones',
          '  actor: A',
          '  pantallas: P-01, P-02',
          '  pasos:',
          '    1. Ve la lista',
          '    2. Elige una cuenta -> P-02',
          '  alternativas:',
          '    2b. Escribe el IBAN',
          '    2c. Se cancela',
        ),
        bloque(
          'escenario',
          'ESC-07 · Elige',
          '  caso: CU-07',
          '  tipo: feliz',
          '  partida: Sin nada',
          '  pasos:',
          '    1. Marca «Recordar»',
          '    2. Llega el aviso',
          '  espera:',
          '    - Pulsa «Ver» y ve la cuenta -> P-02',
        ),
      ),
    );
    const [cu] = json.casosUso;
    expect(cu.pasos.map((p: any) => p.esAccion)).toEqual([undefined, true]);
    expect(cu.pasos[0]).not.toHaveProperty('esAccion');
    expect(cu.alternativas.map((p: any) => [p.n, p.esAccion])).toEqual([
      ['2b', true],
      ['2c', undefined],
    ]);
    expect(cu.alternativas[1]).not.toHaveProperty('esAccion');
    const [esc] = cu.escenarios;
    expect(esc.pasos[0].esAccion).toBe(true);
    expect(esc.pasos[1]).not.toHaveProperty('esAccion');
    for (const e of esc.espera) expect(e).not.toHaveProperty('esAccion');
    // y el JSON, con esAccion en los tres sitios, valida con el schema
    expect(new SpecValidatorService().validar(json)).toEqual([]);
  });

  it('sin pantallas en el caso de uso, ni sus pasos ni sus alternativas ni sus escenarios llevan ocurreEn', () => {
    const cu2 = casos()[1];
    expect(cu2.pasos[0]).not.toHaveProperty('ocurreEn');
    expect(cu2.escenarios[0].pasos[0]).not.toHaveProperty('ocurreEn');
    const json = convertir(
      doc(
        CABECERA,
        bloque(
          'caso-uso',
          'CU-06 · Sin pantallas',
          '  actor: A',
          '  pasos:',
          '    1. Hace -> P-01',
          '    2. Sigue',
          '  alternativas:',
          '    2b. Cancela',
        ),
      ),
    );
    const cu = json.casosUso[0];
    for (const p of [...cu.pasos, ...cu.alternativas])
      expect(p).not.toHaveProperty('ocurreEn');
  });
});

describe('MarkdownToSpecService: estados', () => {
  it('transiciones con desde, hasta, etiqueta y guarda', () => {
    const md = doc(
      CABECERA,
      '## Estados',
      '',
      bloque(
        'estados',
        'Cuenta',
        '  [*] -> Abierta : crear',
        '  Abierta -> Cerrada : cerrar [saldo = 0]',
        '  Cerrada -> [*]',
      ),
    );
    expect(convertir(md).estados).toEqual([
      {
        entidad: 'Cuenta',
        transiciones: [
          { desde: '[*]', hasta: 'Abierta', etiqueta: 'crear' },
          {
            desde: 'Abierta',
            hasta: 'Cerrada',
            etiqueta: 'cerrar',
            guarda: 'saldo = 0',
          },
          { desde: 'Cerrada', hasta: '[*]' },
        ],
      },
    ]);
  });
});

const PANTALLAS = doc(
  '## Pantallas',
  '',
  bloque(
    'wireframe',
    'P-01 Mis cuentas',
    'datos: Cuenta',
    'fila: [titulo "Mis cuentas"] [boton "Abrir" lanza=Cuenta.Crear -> P-03]',
    'accion: Cuenta.Leer · al cargar',
    'fila: [tabla "Fecha" "Importe" alto=5 -> P-02 lanza=Movimiento.Leer]',
    'ui: RUI-01 · Si no hay cuentas se avisa',
  ),
  bloque(
    'wireframe',
    'P-02 Detalle',
    'datos: Cuenta, Movimiento',
    'dialogo: Detalle de cuenta',
    'fila: [dato "Saldo" "1.200 €"]',
    'pestana: Movimientos',
    'fila: [campo "Desde"]',
    'pestana: Retenciones',
    'fila: [nota "Solo pendientes"]',
  ),
  bloque('wireframe', 'P-08 Cola', 'sistema: VISA', 'fila: [cola "Retener 1"]'),
  '## Breadboards',
  '',
  'Texto del breadboard.',
  '',
  bloque(
    'breadboard',
    'P-01 Mis cuentas',
    '  - [Abrir cuenta] -> P-03 Abrir cuenta',
    '  - [Pestañas] A · B',
    '  - [Desde / Hasta] campo',
    '',
    'P-02 Detalle',
    '  - [Volver] -> P-01 Mis cuentas',
    '',
    'P-03 Abrir cuenta',
    '  - [Confirmar] -> P-02 Detalle',
  ),
  bloque('diagrama', 'Flujo', '  P-01 Mis cuentas, P-02 Detalle'),
);

describe('MarkdownToSpecService: pantallas', () => {
  const pantallas = () => convertir(doc(CABECERA, PANTALLAS)).pantallas;

  it('fusiona wireframe y breadboard por id: el lugar del breadboard sin boceto va después de los bocetos', () => {
    expect(pantallas().lista.map((p: any) => p.id)).toEqual([
      'P-01',
      'P-02',
      'P-08',
      'P-03',
    ]);
  });

  it('el lugar solo del breadboard lleva id, nombre y affordances, sin filas ni datos', () => {
    const p03 = pantallas().lista[3];
    expect(p03).toEqual({
      id: 'P-03',
      nombre: 'Abrir cuenta',
      affordances: [{ nombre: 'Confirmar', destino: 'P-02' }],
    });
  });

  it('la pantalla con boceto y breadboard lleva nombre, datos, affordances, filas y ui', () => {
    const p01 = pantallas().lista[0];
    expect(p01.id).toBe('P-01');
    expect(p01.nombre).toBe('Mis cuentas');
    expect(p01.datos).toEqual(['Cuenta']);
    expect(p01.ui).toEqual([
      { id: 'RUI-01', texto: 'Si no hay cuentas se avisa' },
    ]);
  });

  it('affordances: nombre, destino, campo y detalle', () => {
    expect(pantallas().lista[0].affordances).toEqual([
      { nombre: 'Abrir cuenta', destino: 'P-03' },
      { nombre: 'Pestañas', detalle: 'A · B' },
      { nombre: 'Desde / Hasta', campo: true },
    ]);
  });

  it('una pantalla con boceto y sin breadboard no emite affordances y el JSON valida', () => {
    const p08 = pantallas().lista[2];
    expect(p08).not.toHaveProperty('affordances');
    const { json } = servicioArmado.convertir(doc(CABECERA, PANTALLAS));
    expect(new SpecValidatorService().validar(json)).toEqual([]);
  });

  it('filas: celdas con tipo, textos, alto y destino', () => {
    const { filas } = pantallas().lista[0];
    expect(filas).toEqual([
      [
        [
          { tipo: 'titulo', textos: ['Mis cuentas'] },
          { tipo: 'boton', textos: ['Abrir'], destino: 'P-03' },
        ],
      ],
      [
        [
          {
            tipo: 'tabla',
            textos: ['Fecha', 'Importe'],
            alto: 5,
            destino: 'P-02',
          },
        ],
      ],
    ]);
  });

  it('diálogo, sistema y pestañas', () => {
    const lista = pantallas().lista;
    expect(lista[1].dialogo).toBe('Detalle de cuenta');
    expect(lista[1].pestanas.map((t: any) => t.nombre)).toEqual([
      'Movimientos',
      'Retenciones',
    ]);
    expect(lista[1].pestanas[0].filas).toEqual([
      [[{ tipo: 'campo', textos: ['Desde'] }]],
    ]);
    expect(lista[2].sistema).toBe('VISA');
  });

  it('acciones: entidad, nombre y cuándo, en orden de aparición y sin línea', () => {
    expect(pantallas().lista[0].acciones).toEqual([
      { entidad: 'Cuenta', nombre: 'Crear', cuando: 'al pulsar «Abrir»' },
      { entidad: 'Cuenta', nombre: 'Leer', cuando: 'al cargar' },
      {
        entidad: 'Movimiento',
        nombre: 'Leer',
        cuando: 'al pulsar un elemento',
      },
    ]);
  });

  it('una pantalla sin acciones (o solo del breadboard) no emite la clave acciones', () => {
    const lista = pantallas().lista;
    expect(lista[1]).not.toHaveProperty('acciones');
    expect(lista[3]).not.toHaveProperty('acciones');
  });

  it('las pantallas con acciones validan con el schema', () => {
    const { json } = servicioArmado.convertir(doc(CABECERA, PANTALLAS));
    expect(new SpecValidatorService().validar(json)).toEqual([]);
  });

  it('texto del breadboard y diagramas de pantallas', () => {
    const p = pantallas();
    expect(p.texto).toBe('Texto del breadboard.');
    expect(p.diagramas).toEqual([
      { nombre: 'Flujo', pantallas: ['P-01', 'P-02'] },
    ]);
  });
});

describe('MarkdownToSpecService: limpieza de vacíos', () => {
  it('quita null, cadenas vacías, false y listas vacías, pero deja las listas campos, filas, pasos y transiciones', () => {
    const md = doc(
      CABECERA,
      bloque('entidad', 'E'),
      bloque('caso-uso', 'CU-01 · C', '  actor: A'),
      bloque('estados', 'E'),
      bloque('wireframe', 'P-01 Pantalla'),
    );
    const json = convertir(md);
    expect(json.datos.entidades).toEqual([{ nombre: 'E', campos: [] }]);
    expect(json.casosUso).toEqual([
      { id: 'CU-01', nombre: 'C', actor: 'A', pasos: [] },
    ]);
    expect(json.estados).toEqual([{ entidad: 'E', transiciones: [] }]);
    expect(json.pantallas.lista).toEqual([
      { id: 'P-01', nombre: 'Pantalla', filas: [] },
    ]);
  });

  it('un actor externo false no emite externo y las listas vacías anidadas se quitan', () => {
    const md = doc(CABECERA, bloque('actor', 'Cliente', '  icono: persona'));
    const [a] = convertir(md).actores;
    expect(a).toEqual({ nombre: 'Cliente', icono: 'persona' });
  });

  it('en pantallas, texto y diagramas vacíos no se emiten', () => {
    const json = convertir(doc(CABECERA, bloque('wireframe', 'P-01 X')));
    expect(Object.keys(json.pantallas)).toEqual(['lista']);
  });

  it('mantiene las claves de la raíz que el schema exige aunque estén vacías, en el mismo sitio', () => {
    const json = convertir(CABECERA);
    expect(json.actores).toEqual([]);
    expect(json.estados).toEqual([]);
    expect(json.supuestos).toEqual([]);
    expect(json.preguntas).toEqual([]);
  });
});

describe('MarkdownToSpecService: vista', () => {
  const vista: SpecVista = {
    posiciones: { 'diagramas-entidades': { Cuenta: { x: 1, y: 2 } } },
    revisado: { 'R-01': { huella: 'deadbeef', fecha: '2026-01-01' } },
    pendiente: { 'Q-01': { huella: 'abc12345', decision: 'confirmado' } },
  };

  it('sin vista anterior (undefined) da vista {}', () => {
    expect(convertir(CABECERA).vista).toEqual({});
  });

  it('la vista anterior se conserva tal cual, con el mismo contenido', () => {
    expect(convertir(CABECERA, vista).vista).toEqual(vista);
  });

  it('la vista va la última', () => {
    const claves = Object.keys(convertir(CABECERA, vista));
    expect(claves.at(-1)).toBe('vista');
  });

  it('las claves antiguas de la vista anterior se migran', () => {
    const antigua = {
      posiciones: { datos: { Cuenta: { x: 1, y: 2 } } },
      revisado: {
        'diagrama:datos': { huella: 'deadbeef', fecha: '2026-01-01' },
      },
    } as unknown as SpecVista;
    const v = convertir(CABECERA, antigua).vista;
    expect(Object.keys(v.posiciones)).toEqual(['diagramas-entidades']);
    expect(Object.keys(v.revisado)).toEqual(['diagrama:entidades']);
  });

  it('la vista anterior no se limpia: una vista con listas o textos vacíos se conserva', () => {
    const v = { posiciones: {}, revisado: {} } as SpecVista;
    expect(convertir(CABECERA, v).vista).toEqual({
      posiciones: {},
      revisado: {},
    });
  });

  it('no muta la vista que recibe', () => {
    const antigua = {
      posiciones: { datos: { Cuenta: { x: 1, y: 2 } } },
    } as unknown as SpecVista;
    const copia = structuredClone(antigua);
    servicio.convertir(CABECERA, antigua);
    expect(antigua).toEqual(copia);
  });

  it('el JSON con la vista migrada sigue validando', () => {
    const antigua = {
      posiciones: { 'pantallas-wf': { 'P-01': { x: 1, y: 2 } } },
    } as unknown as SpecVista;
    const { json } = servicio.convertir(CABECERA, antigua);
    expect(new SpecValidatorService().validar(json)).toEqual([]);
  });
});

describe('MarkdownToSpecService: pureza', () => {
  it('convertir dos veces el mismo texto da el mismo resultado', () => {
    const a = servicio.convertir(MD_ORO);
    const b = servicio.convertir(MD_ORO);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('un resultado no comparte objetos con otro: modificar uno no cambia el siguiente', () => {
    const a = servicio.convertir(CABECERA, { posiciones: {} });
    (a.json as any).titulo = 'cambiado';
    (a.json as any).vista.posiciones = { x: 1 };
    const b = servicio.convertir(CABECERA, { posiciones: {} });
    expect(b.json?.titulo).toBe('Mi spec');
    expect(b.json?.vista).toEqual({ posiciones: {} });
  });
});

describe('MarkdownToSpecService: validaciones semánticas', () => {
  /** Línea (desde 1) de la primera línea de `md` que contiene `texto`. */
  const lineaDe = (md: string, texto: string) =>
    md.split('\n').findIndex((l) => l.includes(texto)) + 1;

  /** Las claves de todos los objetos de `valor`, a cualquier profundidad. */
  const claves = (valor: unknown): string[] =>
    Array.isArray(valor)
      ? valor.flatMap(claves)
      : valor && typeof valor === 'object'
        ? Object.entries(valor).flatMap(([k, v]) => [k, ...claves(v)])
        : [];

  const CASO_ROTO = doc(
    CABECERA,
    '## Casos de uso',
    '',
    bloque(
      'caso-uso',
      'CU-01 · Uno',
      '  requisitos: R-09',
      '  pasos:',
      '    1. Algo',
    ),
  );

  it('una referencia rota devuelve json undefined y el error con su línea', () => {
    const { json, errores } = servicio.convertir(CASO_ROTO);
    expect(json).toBeUndefined();
    expect(errores).toHaveLength(1);
    expect(errores[0]).toBeInstanceOf(ErrorConversion);
    expect(errores[0].linea).toBe(lineaDe(CASO_ROTO, 'requisitos: R-09'));
    expect(errores[0].mensaje).toContain('R-09');
    expect(errores[0].mensaje).toContain('CU-01');
  });

  it('una referencia rota no devuelve la vista aunque se pase', () => {
    const { json } = servicio.convertir(CASO_ROTO, { posiciones: {} });
    expect(json).toBeUndefined();
  });

  it('con errores de parseo no se ejecutan las validaciones semánticas: solo salen los de parseo', () => {
    const md = doc(
      CABECERA,
      '## Casos de uso',
      '',
      bloque(
        'caso-uso',
        'CU-01 · Uno',
        '  requisitos: R-09',
        '  pasos:',
        '    1. Algo -> P-05',
      ),
      bloque('inventado', 'algo'),
    );
    const { json, errores } = servicio.convertir(md);
    expect(json).toBeUndefined();
    expect(errores).toHaveLength(1);
    expect(errores[0].linea).toBe(lineaDe(md, '```inventado'));
    expect(errores[0].mensaje).toContain('inventado');
    expect(errores.some((e) => /R-09|P-05/.test(e.mensaje))).toBe(false);
  });

  it('con errores de parseo no se llama a SpecSemanticaService.validar', () => {
    const validar = vi.fn(() => [new ErrorConversion(1, 'no debería salir')]);
    const s = new MarkdownToSpecService({
      validar,
    } as unknown as SpecSemanticaService);
    const { errores } = s.convertir(doc(CABECERA, bloque('inventado', 'a')));
    expect(validar).not.toHaveBeenCalled();
    expect(errores.map((e) => e.mensaje).join()).not.toContain(
      'no debería salir',
    );
  });

  it('sin errores de parseo se llama a validar una vez con el modelo y sus errores se devuelven sin json', () => {
    const error = new ErrorConversion(7, 'algo roto');
    const validar = vi.fn(() => [error]);
    const s = new MarkdownToSpecService({
      validar,
    } as unknown as SpecSemanticaService);
    const r = s.convertir(CABECERA);
    expect(validar).toHaveBeenCalledTimes(1);
    expect(r.json).toBeUndefined();
    expect(r.errores).toEqual([error]);
  });

  it('si validar no da errores se genera el json', () => {
    const validar = vi.fn(() => []);
    const s = new MarkdownToSpecService({
      validar,
    } as unknown as SpecSemanticaService);
    const r = s.convertir(CABECERA);
    expect(r.errores).toEqual([]);
    expect(r.json?.titulo).toBe('Mi spec');
  });

  it('varios errores semánticos salen juntos y ordenados por línea', () => {
    // El escenario va antes que el caso de uso, pero se comprueba después: el orden de salida es el del fichero
    const md = doc(
      CABECERA,
      '## Requisitos',
      '',
      '| id   | requisito | prioridad |',
      '|------|-----------|-----------|',
      '| R-01 | Uno       | urgente   |',
      '',
      '## Escenarios',
      '',
      bloque(
        'escenario',
        'ESC-01 · Uno',
        '  caso: CU-09',
        '  pasos:',
        '    1. Algo',
      ),
      '## Casos de uso',
      '',
      bloque(
        'caso-uso',
        'CU-01 · Uno',
        '  requisitos: R-09',
        '  pantallas: P-08',
        '  pasos:',
        '    1. Algo -> P-05',
      ),
    );
    const { json, errores } = servicio.convertir(md);
    expect(json).toBeUndefined();
    expect(errores.map((e) => e.linea)).toEqual([
      lineaDe(md, '| R-01 |'),
      lineaDe(md, 'caso: CU-09'),
      lineaDe(md, 'requisitos: R-09'),
      lineaDe(md, 'pantallas: P-08'),
      lineaDe(md, '1. Algo -> P-05'),
    ]);
    expect(errores[0].mensaje).toContain('urgente');
    expect(errores[1].mensaje).toContain('CU-09');
    expect(errores[2].mensaje).toContain('R-09');
    expect(errores[3].mensaje).toContain('P-08');
    expect(errores[4].mensaje).toContain('P-05');
  });

  it('un id duplicado también impide generar el json', () => {
    const md = doc(
      CABECERA,
      '## Requisitos',
      '',
      '| id   | requisito | prioridad      |',
      '|------|-----------|----------------|',
      '| R-01 | Uno       | imprescindible |',
      '| R-01 | Dos       | imprescindible |',
    );
    const { json, errores } = servicio.convertir(md);
    expect(json).toBeUndefined();
    expect(errores).toHaveLength(1);
    expect(errores[0].linea).toBe(lineaDe(md, '| R-01 | Dos'));
    expect(errores[0].mensaje).toContain('R-01');
  });

  it('la prueba de oro no da errores semánticos', () => {
    const { json, errores } = servicio.convertir(MD_ORO);
    expect(errores).toEqual([]);
    expect(json).toBeDefined();
  });

  it('el json de la prueba de oro no tiene ninguna clave de línea (linea*)', () => {
    const { json } = servicio.convertir(MD_ORO);
    expect(json).toBeDefined();
    const conLinea = claves(json).filter((k) => /^linea/i.test(k));
    expect(conLinea).toEqual([]);
  });

  it('el json de un spec.md pequeño con casos, reglas y pantallas no tiene claves de línea', () => {
    const md = doc(
      CABECERA,
      '## Entidades',
      '',
      bloque(
        'entidad',
        'Cuenta',
        '  id: entero, calculado',
        '  saldo: decimal(2), calculado',
        '  restricciones:',
        '    RES-01 · Sin negativo',
        '      requisitos: R-01',
        '  calculados:',
        '    CC-01 · saldo',
        '      cuando: al abrir',
      ),
      bloque(
        'accion',
        'Cuenta · Leer',
        '  actor: Cliente',
        '  requisitos: R-01',
      ),
      '## Requisitos',
      '',
      '| id   | requisito | prioridad      |',
      '|------|-----------|----------------|',
      '| R-01 | Uno       | imprescindible |',
      '',
      '## Actores',
      '',
      bloque('actor', 'Cliente', '  icono: persona', '  puede: CU-01'),
      '## Casos de uso',
      '',
      bloque(
        'caso-uso',
        'CU-01 · Uno',
        '  actor: Cliente',
        '  requisitos: R-01',
        '  pantallas: P-01',
        '  pasos:',
        '    1. Entra [Cuenta.Leer] -> P-01',
      ),
      bloque(
        'escenario',
        'ESC-01 · Uno',
        '  caso: CU-01',
        '  prueba: RES-01',
        '  pasos:',
        '    1. Entra -> P-01',
        '  espera:',
        '    - Ve algo',
      ),
      '## Pantallas',
      '',
      bloque(
        'wireframe',
        'P-01 Inicio',
        'datos: Cuenta',
        'fila: [boton "Ir" -> P-01]',
        'accion: Cuenta.Leer · al cargar',
        'ui: RUI-01 · Aviso',
      ),
    );
    const { json, errores } = servicio.convertir(md);
    expect(errores).toEqual([]);
    expect(json).toBeDefined();
    expect(claves(json).filter((k) => /^linea/i.test(k))).toEqual([]);
  });
});

describe('ConversionModule', () => {
  let modulo: Awaited<
    ReturnType<ReturnType<typeof Test.createTestingModule>['compile']>
  >;

  beforeAll(async () => {
    modulo = await Test.createTestingModule({
      imports: [ConversionModule],
    }).compile();
  });

  it('provee MarkdownToSpecService', () => {
    expect(modulo.get(MarkdownToSpecService)).toBeInstanceOf(
      MarkdownToSpecService,
    );
  });

  it('el servicio inyectado convierte un spec.md', () => {
    const r = modulo.get(MarkdownToSpecService).convertir(CABECERA);
    expect(r.errores).toEqual([]);
    expect(r.json?.titulo).toBe('Mi spec');
  });

  it('sigue proveyendo SpecValidatorService', () => {
    expect(modulo.get(SpecValidatorService)).toBeInstanceOf(
      SpecValidatorService,
    );
  });
});
