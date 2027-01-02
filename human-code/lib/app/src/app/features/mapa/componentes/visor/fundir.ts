import {
  crearArbol,
  type Arbol,
  type AvisoDeMirar,
  type En,
  type Grafo,
  type Id,
  type IdEstado,
  type Nodo,
  type Pantalla,
  type Pieza,
  type Receta,
  type Relacion,
  type Salto,
  type Vista,
} from '../../../../../../../grafo/index.ts';

/** Si no coinciden, gana el primero: el que más pide mirarse. Lo borrado va aparte, en `estadoDe`. */
const ORDEN_ESTADOS: readonly IdEstado[] = ['nuevo', 'cambiado', 'receta', 'igual'];
/** Entre relaciones iguales queda el que más dice. */
const ORDEN_FLUJOS: readonly Relacion['flujo'][] = ['directo', 'inverso', 'no'];

/**
 * El mismo grafo con cada interfaz y las clases que la implementan como una sola pieza, la interfaz. No cambia el que recibe.
 * Sigue cumpliendo el contrato de un grafo, con dos salvedades: un paso puede ir de una pieza a ella misma, y una pieza `nuevo`
 * o `receta` puede estar en `ambas` versiones, si se añade una clase a una interfaz que ya existía.
 */
export function fundir(grafo: Grafo): Grafo {
  const arbol = crearArbol(grafo);
  const interfaces = interfacesDe(grafo, arbol);
  const destinos = (id: Id): readonly Id[] => interfaces.get(id) ?? [id];
  const sustitutas = masCercanas(arbol, interfaces);
  const sustituta = (id: Id): Id => sustitutas.get(id) ?? id;

  const nodos = fundirNodos(grafo, interfaces, sustituta);
  const quedan = new Set(nodos.map(({ id }) => id));
  return {
    ...grafo,
    nodos,
    relaciones: fundirRelaciones(grafo.relaciones, interfaces, destinos),
    pantallas: grafo.pantallas.map((pantalla) => fundirPantalla(pantalla, sustituta)),
    vistas: grafo.vistas.map((vista) => fundirVista(vista, arbol, quedan, sustituta)),
    avisos: grafo.avisos.map((aviso) => fundirAviso(aviso, arbol, quedan, sustituta)),
  };
}

const fundidos = new WeakMap<Grafo, Grafo>();

/** El grafo que se enseña: el que recibe o, sin las implementaciones, el fundido. Se funde una sola vez y da siempre el mismo. */
export function grafoQueSeVe(grafo: Grafo, implementaciones: boolean): Grafo {
  if (implementaciones) return grafo;
  const fundido = fundidos.get(grafo) ?? fundir(grafo);
  fundidos.set(grafo, fundido);
  return fundido;
}

/** Cada implementación, con la interfaz que va en su lugar al fundir. */
export function sustitutasDe(grafo: Grafo): ReadonlyMap<Id, Id> {
  const arbol = crearArbol(grafo);
  return masCercanas(arbol, interfacesDe(grafo, arbol));
}

/**
 * Las que implementan esa pieza, por orden de `id`, también las que implementan a una interfaz que la implementa. Las de una
 * interfaz fundida son justo las que lleva dentro.
 */
export function implementacionesDe(grafo: Grafo, id: Id): readonly Id[] {
  const directas = interfacesDirectas(grafo, crearArbol(grafo));
  const suyas = new Set<Id>();
  const buscar = (interfaz: Id): void => {
    for (const [implementacion, interfaces] of directas) {
      if (!interfaces.includes(interfaz) || suyas.has(implementacion)) continue;
      suyas.add(implementacion);
      buscar(implementacion);
    }
  };
  buscar(id);
  return [...suyas].sort();
}

/** Las implementaciones, cada una con las interfaces que nombra. Las piezas de un ciclo no lo son de ninguna. */
function interfacesDirectas(grafo: Grafo, arbol: Arbol): Map<Id, readonly Id[]> {
  const directas = new Map<Id, Id[]>();
  for (const { de, a, clase } of grafo.relaciones) {
    if (clase !== 'implementa' || !arbol.existe(de) || !arbol.existe(a)) continue;
    directas.set(de, [...(directas.get(de) ?? []), a]);
  }

  const enUnCiclo = (id: Id): boolean => {
    const alcanzadas = new Set<Id>();
    const pendientes = [id];
    for (let actual = pendientes.pop(); actual !== undefined; actual = pendientes.pop()) {
      const nuevas = (directas.get(actual) ?? []).filter((i) => !alcanzadas.has(i));
      nuevas.forEach((i) => alcanzadas.add(i));
      pendientes.push(...nuevas);
    }
    return alcanzadas.has(id);
  };
  return new Map([...directas].filter(([id]) => !enUnCiclo(id)));
}

/**
 * Las implementaciones, cada una con las interfaces en las que se funde. Si una interfaz implementa a otra, se sube hasta la
 * última.
 */
function interfacesDe(grafo: Grafo, arbol: Arbol): Map<Id, readonly Id[]> {
  const directas = interfacesDirectas(grafo, arbol);
  const ultimas = new Map<Id, readonly Id[]>();
  const subir = (id: Id): readonly Id[] => {
    const interfaces = directas.get(id);
    if (!interfaces) return [id];
    const suyas = ultimas.get(id) ?? sinRepetir(interfaces.flatMap(subir));
    ultimas.set(id, suyas);
    return suyas;
  };
  [...directas.keys()].forEach(subir);
  return ultimas;
}

function masCercanas(arbol: Arbol, interfaces: ReadonlyMap<Id, readonly Id[]>): Map<Id, Id> {
  return new Map([...interfaces].map(([id, suyas]) => [id, masCercana(arbol, id, suyas)]));
}

/** La que comparte más carpetas con la implementación y, si empatan, la primera por `id`. */
function masCercana(arbol: Arbol, id: Id, interfaces: readonly Id[]): Id {
  const suyas = new Set(arbol.ruta(id));
  const compartidas = (otra: Id): number => arbol.ruta(otra).filter((i) => suyas.has(i)).length;
  return interfaces.reduce((mejor, otra) => {
    const diferencia = compartidas(otra) - compartidas(mejor);
    return diferencia > 0 || (diferencia === 0 && otra < mejor) ? otra : mejor;
  });
}

function fundirNodos(
  grafo: Grafo,
  interfaces: ReadonlyMap<Id, readonly Id[]>,
  sustituta: (id: Id) => Id,
): Nodo[] {
  const implementaciones = new Map<Id, Pieza[]>();
  for (const nodo of grafo.nodos) {
    if (nodo.clase !== 'fichero') continue;
    for (const id of interfaces.get(nodo.id) ?? []) {
      implementaciones.set(id, [...(implementaciones.get(id) ?? []), nodo]);
    }
  }

  const piezas = new Map<Id, Pieza>();
  for (const nodo of grafo.nodos) {
    if (nodo.clase !== 'fichero' || interfaces.has(nodo.id)) continue;
    piezas.set(nodo.id, fundirPieza(nodo, implementaciones.get(nodo.id) ?? [], sustituta));
  }

  // Una carpeta está en las versiones de lo que lleva dentro; si no le queda nada, se quita
  const padres = new Map(grafo.nodos.map(({ id, padre }) => [id, padre]));
  const enDeCarpeta = new Map<Id, En>();
  for (const { padre, en } of piezas.values()) {
    for (let id = padre; id !== null; id = padres.get(id) ?? null) {
      enDeCarpeta.set(id, unirEn(enDeCarpeta.get(id) ?? en, en));
    }
  }
  return grafo.nodos.flatMap((nodo): Nodo[] => {
    if (nodo.clase === 'carpeta') {
      const en = enDeCarpeta.get(nodo.id);
      return en ? [{ ...nodo, en }] : [];
    }
    const pieza = piezas.get(nodo.id);
    return pieza ? [pieza] : [];
  });
}

function fundirPieza(
  interfaz: Pieza,
  implementaciones: readonly Pieza[],
  sustituta: (id: Id) => Id,
): Pieza {
  const todas = [interfaz, ...implementaciones];
  // Un fichero es de una sola pieza: los de una clase con varias interfaces van a la que la sustituye
  const conSusFicheros = todas.filter(({ id }) => sustituta(id) === interfaz.id);
  const rutasAntes = conSusFicheros.flatMap(({ rutaAntes }) => (rutaAntes ? [rutaAntes] : []));
  const estado = estadoDe(todas.map((pieza) => pieza.estado));
  const receta = recetaDe(interfaz.id, estado, todas, sustituta);

  const { receta: _receta, rutaAntes: _rutaAntes, ...resto } = interfaz;
  return {
    ...resto,
    en: todas.map(({ en }) => en).reduce(unirEn),
    estado,
    lineas: {
      mas: todas.reduce((suma, { lineas }) => suma + lineas.mas, 0),
      menos: todas.reduce((suma, { lineas }) => suma + lineas.menos, 0),
    },
    ficheros: conSusFicheros.flatMap(({ ficheros }) => ficheros),
    tests: conSusFicheros.flatMap(({ tests }) => tests),
    ...(rutasAntes.length > 0 && { rutaAntes: Object.assign({}, ...rutasAntes) }),
    ...(receta && { receta }),
  };
}

/** Lo borrado no cuenta si queda algo, salvo que lo demás esté igual: al edificio le falta una parte, y ha cambiado. */
function estadoDe(estados: readonly IdEstado[]): IdEstado {
  const primero = ORDEN_ESTADOS.find((estado) => estados.includes(estado)) ?? 'borrado';
  return primero === 'igual' && estados.includes('borrado') ? 'cambiado' : primero;
}

/** La de la interfaz o, si no tiene, la de la primera implementación que la tenga. Solo la lleva lo nuevo. */
function recetaDe(
  id: Id,
  estado: IdEstado,
  piezas: readonly Pieza[],
  sustituta: (id: Id) => Id,
): Receta | undefined {
  if (estado !== 'nuevo' && estado !== 'receta') return undefined;
  return piezas
    .flatMap(({ receta }) => (receta ? [{ ...receta, de: sustituta(receta.de) }] : []))
    .find(({ de }) => de !== id);
}

function fundirRelaciones(
  relaciones: readonly Relacion[],
  interfaces: ReadonlyMap<Id, readonly Id[]>,
  destinos: (id: Id) => readonly Id[],
): Relacion[] {
  const unidas = new Map<string, Relacion>();
  for (const relacion of relaciones) {
    // Heredarla uniría entre sí las interfaces de una misma clase
    if (relacion.clase === 'implementa' && interfaces.has(relacion.de)) continue;
    for (const de of destinos(relacion.de)) {
      for (const a of destinos(relacion.a)) {
        if (de === a) continue;
        const clave = JSON.stringify([de, a, relacion.clase]);
        const otra = unidas.get(clave);
        const esta = { ...relacion, de, a };
        unidas.set(clave, otra ? unirRelaciones(otra, esta) : esta);
      }
    }
  }
  return [...unidas.values()];
}

function unirRelaciones(una: Relacion, otra: Relacion): Relacion {
  const detalle = sinRepetir([...(una.detalle ?? []), ...(otra.detalle ?? [])]);
  return {
    ...una,
    en: unirEn(una.en, otra.en),
    flujo: ORDEN_FLUJOS.find((flujo) => flujo === una.flujo || flujo === otra.flujo) ?? una.flujo,
    ...(detalle.length > 0 && { detalle }),
  };
}

function fundirPantalla(pantalla: Pantalla, sustituta: (id: Id) => Id): Pantalla {
  return {
    ...pantalla,
    // Puede quedar alguna repetida: el orden importa, porque la última es la página
    raiz: pantalla.raiz.map(sustituta),
    zonas: pantalla.zonas.map((zona) => ({ ...zona, nodo: sustituta(zona.nodo) })),
  };
}

function fundirVista(
  vista: Vista,
  arbol: Arbol,
  quedan: ReadonlySet<Id>,
  sustituta: (id: Id) => Id,
): Vista {
  const visibles = sinRepetir(vista.visibles.map(sustituta));
  const comparar = vista.comparar && {
    ...vista.comparar,
    visibles: sinRepetir(vista.comparar.visibles.map(sustituta)),
    flechas: fundirFlechas(vista.comparar.flechas, sustituta),
  };
  const carpetasDe = (id: Id): readonly Id[] => arbol.ruta(id).slice(0, -1);
  const paraVerlas = vista.visibles
    .filter((id) => sustituta(id) !== id)
    .flatMap((id) => carpetasDe(sustituta(id)));
  const conRotulo = new Set(
    [...visibles, ...(comparar?.visibles ?? [])].filter(arbol.existe).flatMap(arbol.ruta),
  );

  return {
    ...vista,
    abiertas: sinRepetir([...vista.abiertas, ...paraVerlas]).filter((id) => quedan.has(id)),
    visibles,
    flechas: fundirFlechas(vista.flechas, sustituta),
    // Aunque las dos puntas sean ya la misma pieza: cada paso conserva su número y su frase
    pasos: vista.pasos.map((paso) => ({
      ...paso,
      de: paso.de === null ? null : sustituta(paso.de),
      a: sustituta(paso.a),
    })),
    ...(vista.rotulos && {
      rotulos: Object.fromEntries(
        Object.entries(vista.rotulos).filter(([id]) => conRotulo.has(id)),
      ),
    }),
    ...(comparar && { comparar }),
  };
}

function fundirFlechas(flechas: readonly Salto[], sustituta: (id: Id) => Id): Salto[] {
  const unidas = new Map<string, Salto>();
  for (const flecha of flechas) {
    const de = sustituta(flecha.de);
    const a = sustituta(flecha.a);
    if (de !== a) unidas.set(JSON.stringify([de, a]), { de, a });
  }
  return [...unidas.values()];
}

/** Una carpeta que se ha quitado solo llevaba implementaciones: en su lugar van las interfaces de todas ellas. */
function fundirAviso(
  aviso: AvisoDeMirar,
  arbol: Arbol,
  quedan: ReadonlySet<Id>,
  sustituta: (id: Id) => Id,
): AvisoDeMirar {
  const enSuLugar = (id: Id): readonly Id[] =>
    quedan.has(id) || !arbol.existe(id) ? [id] : arbol.piezas(id).map(sustituta);
  return { ...aviso, nodos: sinRepetir(aviso.nodos.flatMap(enSuLugar)) };
}

function unirEn(una: En, otra: En): En {
  return una === otra ? una : 'ambas';
}

function sinRepetir<T>(valores: readonly T[]): T[] {
  return [...new Set(valores)];
}
