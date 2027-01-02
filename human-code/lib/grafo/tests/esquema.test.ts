import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Ajv2020 } from 'ajv/dist/2020.js';
import {
  FORMATO,
  type AvisoDeMirar, type Carpeta, type Codigo, type Comparacion, type Comparar, type Estado, type Fichero, type Fuera, type Grafo,
  type Nombres, type Nota, type Pantalla, type Paso, type Pieza, type Receta, type Relacion, type Salto, type Tipo, type Vista, type Zona,
} from '../index.ts';
import { leerEjemplo, leerEsquema, leerMinimo, type Esquema } from './datos.ts';

const ajv = new Ajv2020({ strict: true, strictRequired: false, allowUnionTypes: true, allErrors: true });
const vale = ajv.compile(leerEsquema());

/** Los errores del grafo mínimo después de romperlo, como «sitio palabra». */
function errores(romper: (grafo: any) => void): string[] {
  const grafo = leerMinimo();
  romper(grafo);
  vale(grafo);
  return (vale.errors ?? []).map((e) => `${e.instancePath} ${e.keyword}`);
}

test('el grafo mínimo cumple el esquema', () => {
  assert.deepEqual(errores(() => {}), []);
});

test('el ejemplo cumple el esquema', () => {
  vale(leerEjemplo());
  assert.deepEqual(vale.errors ?? [], []);
});

test('un campo de más no vale', () => {
  assert.deepEqual(errores((g) => { g.comparacion.rama = 'x'; }), ['/comparacion additionalProperties']);
});

test('otro formato no vale', () => {
  assert.deepEqual(errores((g) => { g.formato = FORMATO + 1; }), ['/formato const']);
});

test('sin un campo obligatorio no vale', () => {
  assert.deepEqual(errores((g) => { delete g.vistas[0].pasos[0].frase; }), ['/vistas/0/pasos/0 required']);
});

// Los campos de cada tipo, a mano: si falta uno, sobra o deja de ser opcional, no compila; si no coincide con el esquema, falla el test.
type Campos<X> = { [K in keyof X]-?: undefined extends X[K] ? 'opcional' : 'va' };

const grafo: Campos<Grafo> = {
  formato: 'va', comparacion: 'va', estados: 'va', tipos: 'va', nodos: 'va', relaciones: 'va', ficheros: 'va', pantallas: 'va', vistas: 'va',
  avisos: 'va', fuera: 'va',
};
const pantallaDeVista: Campos<NonNullable<Vista['pantalla']>> = { id: 'va', zonas: 'va' };

/** Por su nombre en `$defs`. */
const definiciones: {
  comparacion: Campos<Comparacion>; estado: Campos<Estado>; tipo: Campos<Tipo>; carpeta: Campos<Carpeta>; pieza: Campos<Pieza>;
  lineas: Campos<Pieza['lineas']>; receta: Campos<Receta>; nombres: Campos<Nombres>; relacion: Campos<Relacion>; fichero: Campos<Fichero>;
  pantalla: Campos<Pantalla>; zona: Campos<Zona>; flecha: Campos<Salto>; codigo: Campos<Codigo>; paso: Campos<Paso>; nota: Campos<Nota>;
  comparar: Campos<Comparar>; vista: Campos<Vista>; aviso: Campos<AvisoDeMirar>; fuera: Campos<Fuera>;
} = {
  comparacion: { titulo: 'va', base: 'va', actual: 'va' },
  estado: { id: 'va', nombre: 'va', color: 'va' },
  tipo: { id: 'va', nombre: 'va' },
  carpeta: { id: 'va', padre: 'va', nombre: 'va', clase: 'va', en: 'va' },
  pieza: {
    id: 'va', padre: 'va', nombre: 'va', clase: 'va', en: 'va', tipo: 'va', estado: 'va', lineas: 'va', ficheros: 'va', rutaAntes: 'opcional',
    tests: 'va', receta: 'opcional',
  },
  lineas: { mas: 'va', menos: 'va' },
  receta: { de: 'va', parecido: 'va', nombres: 'opcional' },
  nombres: { mio: 'va', suyo: 'va' },
  relacion: { de: 'va', a: 'va', clase: 'va', flujo: 'va', en: 'va', detalle: 'opcional' },
  fichero: { lenguaje: 'va', antes: 'va', ahora: 'va' },
  pantalla: { id: 'va', nombre: 'va', imagen: 'va', ancho: 'va', alto: 'va', raiz: 'va', nota: 'opcional', zonas: 'va' },
  zona: { id: 'va', x: 'va', y: 'va', ancho: 'va', alto: 'va', nodo: 'va', accion: 'va', rotulo: 'opcional', fuera: 'opcional' },
  flecha: { de: 'va', a: 'va' },
  codigo: { fichero: 'va', desde: 'va', hasta: 'va', marca: 'opcional' },
  paso: { de: 'va', a: 'va', frase: 'va', vuelta: 'opcional', codigo: 'opcional' },
  nota: { titulo: 'va', texto: 'va' },
  comparar: { nombre: 'va', visibles: 'va', flechas: 'va' },
  vista: {
    id: 'va', nombre: 'va', grupo: 'va', ejemplo: 'opcional', abiertas: 'va', visibles: 'va', flechas: 'va', pasos: 'va', rotulos: 'opcional',
    pantalla: 'opcional', notas: 'opcional', comparar: 'opcional',
  },
  aviso: { titulo: 'va', texto: 'va', nodos: 'va', codigo: 'opcional' },
  fuera: { ruta: 'va', motivo: 'va' },
};

/** Los campos de un objeto del esquema, con la forma de `Campos`. */
function camposDe(esquema: Esquema | undefined) {
  assert.ok(esquema?.properties, 'no es un objeto del esquema');
  const obligatorios = esquema.required ?? [];
  assert.deepEqual(obligatorios.filter((k) => !(k in esquema.properties!)), [], 'obligatorios que no están en properties');
  return Object.fromEntries(Object.keys(esquema.properties).map((k) => [k, obligatorios.includes(k) ? 'va' : 'opcional']));
}

test('los tipos tienen los mismos campos que el esquema', async (t) => {
  const esquema = leerEsquema();
  const defs = esquema.$defs!;
  await t.test('la raíz', () => assert.deepEqual(camposDe(esquema), grafo));
  await t.test('vista.pantalla', () => assert.deepEqual(camposDe(defs.vista?.properties?.pantalla), pantallaDeVista));
  for (const [nombre, campos] of Object.entries(definiciones)) {
    await t.test(nombre, () => assert.deepEqual(camposDe(defs[nombre]), campos));
  }
  await t.test('no falta ninguna definición en la tabla', () => {
    const objetos = Object.keys(defs).filter((k) => defs[k]!.properties);
    assert.deepEqual(objetos.sort(), Object.keys(definiciones).sort());
  });
});
