/** Cualquier estado, también con cosas que no tienen sentido, da un mapa sin números rotos y que cumple las reglas. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crearArbol, type Id } from '../../grafo/index.ts';
import { colocar } from '../colocar.ts';
import { dibujar } from '../dibujar.ts';
import { enlacesDe, flechasDeGrupos, flechasFijas, subir } from '../flechas.ts';
import { encajar, fotograma } from '../iso.ts';
import { TAMANOS, anchoAproximado, medirRotulos, pisados } from '../medir.ts';
import { calcularOrden } from '../orden.ts';
import { botonesCon, existe, ponerRotulos } from '../rotulos.ts';
import type { EstadoMapa, Grupo } from '../tipos.ts';
import { trazar } from '../trazar.ts';
import { limpiador } from '../visualizador.ts';
import { azar, grafo, grafoDeVersiones } from './apoyo.ts';

const al = azar(300);
const entero = (hasta: number): number => Math.floor(al() * hasta);
const uno = <T>(lista: readonly T[]): T => lista[entero(lista.length)]!;
const siNo = (parte = 0.5): boolean => al() < parte;
const varios = <T>(hasta: number, hacer: () => T): T[] => Array.from({ length: entero(hasta + 1) }, hacer);

/** Con todos los campos. De cada diez `id`, uno no existe; las listas salen a veces vacías. */
function estadoAlAzar(ids: readonly Id[]): EstadoMapa {
  const id = (): Id => siNo(0.1) ? uno(['', 'no/existe', `${uno(ids)}/nada`]) : uno(ids);
  const parte = (cuanta: number): Id[] => [...ids.filter(() => siNo(cuanta)), ...varios(2, id)];
  const lista = (): Id[] => varios(4, id), lado = (): Id[] | null => siNo(0.4) ? null : lista();
  // Todas a la vez, pocas veces: con mucho abierto salen cientos y se tarda segundos
  const grupos = (): Grupo[] => siNo(0.05) ? [{ de: null, a: null }] : varios(3, () => siNo() ? { de: lado(), a: lista() } : { de: lista(), a: lado() });
  const textos = (...de: string[]): Record<Id, string> => Object.fromEntries(varios(4, () => [id(), uno(de)]));
  const pasos = varios(9, () => ({ de: siNo(0.2) ? null : id(), a: id(), ...siNo() && { vuelta: siNo() } }));
  return {
    version: uno(['antes', 'ahora']), lectura: uno(['dependencia', 'ejecucion']),
    abiertas: siNo(0.05) ? [] : parte(al()), visibles: siNo(0.3) ? null : siNo(0.05) ? [] : parte(al()),
    apagados: siNo() ? [] : parte(al() / 2), seleccionado: siNo() ? null : id(),
    flechas: grupos(), resaltado: siNo() ? null : { ids: lista(), flechas: grupos() },
    extra: varios(5, () => ({ de: id(), a: id(), papel: uno(['acompaña', 'comparar']) })),
    pasos, pasoActual: siNo() ? null : entero(pasos.length + 2),
    rotulos: textos('', 'otro', 'un nombre <largo> & "raro", que no cabe en ningún sitio'), marcas: textos('A', 'B', '▣'),
    encuadre: siNo() ? 'todo' : lista(), compacto: siNo(0.1),
  };
}

const grafos = [grafo, grafoDeVersiones()].map(g => {
  const arbol = crearArbol(g);
  return { arbol, orden: calcularOrden(arbol), limpiar: limpiador(arbol), ids: g.nodos.map(n => n.id) };
});

test('300 estados al azar: nada falla, no sale ningún número roto, ninguna flecha pisa un edificio y ningún rótulo se pisa ni se pierde un paso', t => {
  t.mock.method(console, 'warn', () => {}); // de los `id` que no existen
  const hay = { flechas: 0, rotulos: 0, pasos: 0, vacios: 0 };
  for (let k = 0; k < 300; k++) {
    // Uno de cada tres, con el grafo pequeño, que es el que tiene piezas borradas
    const { arbol, orden, limpiar, ids } = grafos[k % 3 === 2 ? 1 : 0]!, [ancho, alto] = uno([...TAMANOS, [435, 301] as const]);
    const crudo = estadoAlAzar(ids), donde = `estado ${k}, ${ancho}×${alto}: ${JSON.stringify(crudo)}`;
    try {
      // Lo mismo que hace la página con cada `mostrar`
      const e = limpiar(crudo), cajas = colocar(arbol, orden, new Set(e.abiertas), e.visibles && new Set(e.visibles));
      const enlaces = enlacesDe(arbol, e), fijas = flechasFijas(arbol, cajas, e, enlaces), caminos = trazar(arbol, cajas, fijas);
      const suyas = flechasDeGrupos(arbol, cajas, enlaces, e.resaltado?.flechas ?? [], fijas), flechas = [...fijas, ...suyas];
      const todos = [...caminos, ...trazar(arbol, cajas, suyas, caminos)], camara = encajar(arbol, cajas, e.encuadre, ancho, alto);
      const { puestos } = ponerRotulos(arbol, cajas, camara, e, fijas, caminos, ancho, alto, anchoAproximado);
      const seVen = [...cajas.keys()].filter(id => existe(arbol, e, id));
      const senalado = siNo() ? null : uno(ids), foco = siNo() || !seVen.length ? null : uno(seVen);
      const escena = {
        arbol, estado: e, cajas, camara, flechas, fijas: fijas.length, caminos: todos, rotulos: puestos,
        botones: botonesCon(arbol, cajas, camara, e, senalado), senalado, foco, ancho, alto, medir: anchoAproximado, quieta: true,
      };
      const nada = { cajas: new Map(), camara: { s: 20, x: 0, y: 0 } };
      for (const svg of [dibujar(escena), dibujar({ ...escena, ...fotograma(arbol, nada, escena, al()), quieta: false })])
        assert.doesNotMatch(svg, /NaN|undefined|Infinity|="null"/);

      flechas.forEach((f, i) => {
        assert.ok(todos[i], `${f.de} → ${f.a} no tiene camino`);
        assert.deepEqual(pisados(cajas, f, todos[i]), [], `${f.de} → ${f.a} pisa`);
      });
      assert.equal(medirRotulos(arbol, cajas, camara, e, fijas, caminos, puestos, anchoAproximado).pisados, 0);
      // Llevan número o marca los nodos en los que se ve algún paso o alguna marca
      const seVenEn = (piezas: readonly Id[]): Id[] => [...new Set(piezas.flatMap(id => subir(arbol, cajas, id) ?? []))].sort();
      const conNumero = puestos.filter(r => r.numero).map(r => r.id).sort(), conMarca = puestos.filter(r => r.marca).map(r => r.id).sort();
      if (!e.compacto) {
        assert.deepEqual(conNumero, seVenEn(e.pasos.map(p => p.a)));
        // Lo que no existe en la versión solo lleva rótulo si es de un paso
        assert.deepEqual(conMarca, seVenEn(Object.keys(e.marcas)).filter(id => existe(arbol, e, id) || conNumero.includes(id)));
      }

      hay.flechas += flechas.length; hay.rotulos += puestos.length; hay.pasos += conNumero.length; hay.vacios += cajas.size ? 0 : 1;
    } catch (error) {
      throw new Error(donde, { cause: error });
    }
  }
  // Que de verdad se ha probado con algo
  assert.ok(hay.flechas > 1000 && hay.rotulos > 2000 && hay.pasos > 300 && hay.vacios > 3, JSON.stringify(hay));
});
