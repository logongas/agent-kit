/** El mapa en la página. Es el único módulo que toca el DOM: los demás calculan y este pinta, encaja y avisa. */
import { crearArbol, type Arbol, type Grafo, type Id } from '../grafo/index.ts';
import { COLOR, FUENTE, MOVIMIENTO } from './ajustes.ts';
import { colocar } from './colocar.ts';
import { dibujar, type Escena } from './dibujar.ts';
import { enlacesDe, flechasDeGrupos, flechasFijas, subir, type Enlace } from './flechas.ts';
import { acercar, asomar, contornoDe, encajar, fotograma, siguiente, sujetar } from './iso.ts';
import { calcularOrden } from './orden.ts';
import { anclaDe, botonesCon, existe, ponerRotulos } from './rotulos.ts';
import type { Aviso, Boton, Cajas, Camara, Camino, EstadoMapa, Flecha, Fotograma, Grupo, MedirTexto, Punto, Rotulo, Visualizador } from './tipos.ts';
import { trazar } from './trazar.ts';

export function crearVisualizador(contenedor: HTMLElement, grafo: Grafo, avisar: (aviso: Aviso) => void): Visualizador {
  const arbol = crearArbol(grafo), orden = calcularOrden(arbol), limpiar = limpiador(arbol), medir = medidorDeTexto();
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  Object.assign(svg.style, { display: 'block', width: '100%', height: '100%', background: COLOR.fondo, userSelect: 'none', touchAction: 'none' });
  // Una sola parada de Tab: dentro se va con las flechas, y `aria-activedescendant` dice por dónde se va
  Object.assign(svg.style, { outline: 'none', outlineOffset: '-3px' }); // por dentro, que no lo corte la página
  svg.tabIndex = 0;
  svg.setAttribute('role', 'application');
  svg.setAttribute('aria-label', 'Mapa de carpetas y ficheros. Flechas: moverse. Intro: elegir. Más y menos: abrir y cerrar. C: centrar. Suprimir: esconder.');
  contenedor.append(svg);

  let estado: EstadoMapa | null = null, pintado = '';
  const cajasDe = memoria<Cajas>(), flechasDe = memoria<{ enlaces: Enlace[]; flechas: Flecha[]; caminos: Camino[] }>();
  const delRatonDe = memoria<{ flechas: Flecha[]; caminos: Camino[] }>(), rotulosDe = memoria<Rotulo[]>();

  // La cámara es cosa del mapa: no se avisa de ella. `movida`, si la ha tocado la persona; `pulsado`, el último nodo que pulsó
  let camara: Camara | null = null, movida = false, pulsado: Id | null = null;
  let cajasDeAntes: Cajas = new Map(), encuadreDeAntes = '', compactoDeAntes = false;
  /** La que había dejado la persona al entrar en `compacto`, y el mapa en el que vale. */
  let guardada: { camara: Camara; cajas: string; encuadre: string } | null = null;
  /**
   * Encaja, salvo si la persona la ha movido: entonces solo se corre para que lo último que pulsó siga en su sitio.
   * En `compacto` se empieza de nuevo y, al salir, se devuelve la de antes si el mapa es el mismo.
   */
  const moverCamara = (cajas: Cajas, { encuadre, compacto }: EstadoMapa, ancho: number, alto: number): Camara => {
    const clave = JSON.stringify(encuadre);
    if (compacto && !compactoDeAntes) guardada = camara && movida ? { camara, cajas: textoDe(cajasDeAntes), encuadre: encuadreDeAntes } : null;
    if (clave !== encuadreDeAntes || compacto !== compactoDeAntes) movida = false;
    if (!compacto && guardada) {
      if (guardada.encuadre === clave && guardada.cajas === textoDe(cajas)) {
        ({ camara } = guardada);
        movida = true;
        cajasDeAntes = cajas; // son las suyas: no hay nada que sujetar
      }
      guardada = null;
    }
    const antes = cajasDeAntes.get(pulsado ?? ''), ahora = cajas.get(pulsado ?? '');
    if (!camara || !movida) camara = encajar(arbol, cajas, encuadre, ancho, alto);
    else if (cajas !== cajasDeAntes && antes && ahora) camara = sujetar(camara, antes, ahora);
    cajasDeAntes = cajas;
    encuadreDeAntes = clave;
    compactoDeAntes = compacto;
    return camara;
  };
  /** La persona mueve la cámara. Si se está animando, se corre todo el recorrido: así sigue sin dar un salto. Falta pintar. */
  const llevar = (a: (c: Camara) => Camara): void => {
    if (!camara) return;
    camara = a(camara);
    movida = true;
    if (animacion) animacion.desde = { ...animacion.desde, camara: a(animacion.desde.camara) };
  };

  /** Lo último calculado, con todo ya en su sitio; y dónde está lo que se ve, que mientras se anima es otra cosa. */
  let escena: Escena | null = null, visto: Fotograma | null = null;
  let animacion: { desde: Fotograma; empieza: number } | null = null, turno = 0;
  const sinMoverse = matchMedia('(prefers-reduced-motion: reduce)');

  /** Desde que se aprieta hasta que se suelta. `x` e `y`, hasta dónde se ha llevado ya el mapa. */
  let gesto: { x: number; y: number; aviso: string; arrastra: boolean } | null = null;
  /** Dónde está el ratón en la ventana, o `null` si está fuera del mapa; el nodo que tiene debajo; y el último del que se avisó. */
  let raton: Raton | null = null, sobre: Id | null = null, avisado: Id | null = null;
  let espera: ReturnType<typeof setTimeout> | undefined;
  /** El nodo al que se ha llegado con el teclado, que se recuerda al salir del mapa; si el mapa tiene el foco; y si lo último que se ha usado es el teclado. */
  let foco: Id | null = null, dentro = false, teclado = false;
  const conFoco = (): Id | null => dentro ? foco : null;
  /** Dónde estaba la cámara al colocar los rótulos. */
  let sitio: Punto = [0, 0];

  /**
   * Solo repite lo que dependa de algo que haya cambiado. Mientras el mapa mida 0, espera.
   * Con `animar`, lo que haya cambiado de sitio va hasta él desde donde se ve ahora.
   */
  const pintar = (animar = false): void => {
    const { width: ancho, height: alto } = svg.getBoundingClientRect();
    if (!estado || !ancho || !alto) return;
    const e = estado, { version, lectura, abiertas, visibles } = e;

    const cajas = cajasDe([abiertas, visibles], () => colocar(arbol, orden, new Set(abiertas), visibles && new Set(visibles)));
    // Si su figura ya no está, pasa a la carpeta que lo contiene, que puede ser la que se ha cerrado
    if (foco !== null) foco = arbol.ruta(foco).findLast(id => cajas.has(id) && existe(arbol, e, id)) ?? null;
    const clave = [abiertas, visibles, version, lectura, e.flechas, e.extra, e.pasos];
    const { enlaces, flechas, caminos } = flechasDe(clave, () => {
      const enlaces = enlacesDe(arbol, e), flechas = flechasFijas(arbol, cajas, e, enlaces);
      return { enlaces, flechas, caminos: trazar(arbol, cajas, flechas) };
    });
    // Aparte y con las demás ya trazadas, que así no cambian
    const grupos = e.resaltado?.flechas ?? [], delRaton = delRatonDe([...clave, grupos], () => {
      const suyas = flechasDeGrupos(arbol, cajas, enlaces, grupos, flechas);
      return { flechas: suyas, caminos: trazar(arbol, cajas, suyas, caminos) };
    });
    const camara = moverCamara(cajas, e, ancho, alto);

    // Mientras se arrastra, cada rótulo va con su pieza: se recolocan al soltar
    if (!gesto?.arrastra) sitio = [camara.x, camara.y];
    // Sin `resaltado`: lo del ratón no mueve los rótulos
    const rotulos = rotulosDe([{ ...e, resaltado: null }, camara.s, sitio, ancho, alto], () =>
      ponerRotulos(arbol, cajas, camara, e, flechas, caminos, ancho, alto, medir).puestos);
    // Lo de debajo del ratón, o lo que tiene el foco, se señala al momento, sin esperar a que la app lo resalte
    const senalado = sobre ?? e.resaltado?.ids[0] ?? null, botones = botonesCon(arbol, cajas, camara, e, senalado);

    const antes = escena;
    escena = {
      arbol, estado: e, cajas, camara, flechas: [...flechas, ...delRaton.flechas], caminos: [...caminos, ...delRaton.caminos],
      fijas: flechas.length,
      rotulos, botones, senalado, foco: conFoco(), ancho, alto, medir, quieta: true,
    };
    if (animar && antes && visto && sitios(antes) !== sitios(escena)) {
      cancelAnimationFrame(turno);
      animacion = MOVIMIENTO.ms > 0 && !sinMoverse.matches ? { desde: visto, empieza: performance.now() } : null;
      if (animacion) {
        noAvisar(); // lo que había bajo el ratón se mueve: se mira al acabar
        turno = requestAnimationFrame(avanzar);
      }
    }
    ensenar();
  };

  /** Lleva a la página lo calculado o, si se está animando, por dónde va. */
  const ensenar = (): void => {
    if (!escena) return;
    const k = animacion ? (performance.now() - animacion.empieza) / MOVIMIENTO.ms : 1;
    if (k >= 1) animacion = null;
    svg.toggleAttribute('data-animando', animacion !== null);
    visto = animacion ? fotograma(arbol, animacion.desde, escena, k) : escena;
    const dibujo = dibujar({ ...escena, ...visto, quieta: !animacion });
    if (dibujo !== pintado) svg.innerHTML = pintado = dibujo;
    const activa = foco === null ? null : svg.querySelector(`[data-id="${CSS.escape(foco)}"]`);
    if (activa) svg.setAttribute('aria-activedescendant', activa.id);
    else svg.removeAttribute('aria-activedescendant');
  };
  const avanzar = (): void => {
    ensenar();
    if (animacion) turno = requestAnimationFrame(avanzar);
    else mirar();
  };

  const noAvisar = (): void => { clearTimeout(espera); espera = undefined; };
  /** Mira qué nodo hay bajo el ratón o con el foco: manda lo último que se ha usado. La ficha sale ya; el aviso espera, para no trazar las flechas de lo que solo se cruza. */
  const mirar = (): void => {
    if (gesto?.arrastra || animacion) return;
    const enfocado = conFoco(), id = (teclado ? enfocado : null) ?? (raton && nodoEn(svg, raton)) ?? enfocado;
    if (id !== sobre) {
      noAvisar();
      sobre = id;
      pintar();
    }
    if (id === avisado || espera !== undefined) return;
    espera = setTimeout(() => {
      espera = undefined;
      avisado = id;
      avisar({ accion: 'pasar', id });
    }, MOVIMIENTO.espera);
  };
  /** Con el ratón quieto, lo que tiene debajo cambia si se mueve el mapa. */
  const repintar = (animar = false): void => { pintar(animar); mirar(); };

  // Sin `click`: si se repinta con el botón del ratón apretado, el navegador no lo manda. Se mira qué hay debajo al apretar y al soltar.
  const oyentes = new AbortController(), { signal } = oyentes;
  svg.addEventListener('pointerdown', ev => {
    if (ev.button !== 0 || !ev.isPrimary) return;
    svg.setPointerCapture(ev.pointerId); // para enterarse aunque se suelte fuera
    gesto = { x: ev.clientX, y: ev.clientY, aviso: JSON.stringify(debajoDe(svg, ev)), arrastra: false };
    teclado = false;
    svg.style.outline = 'none';
    if (foco === null) return;
    foco = null; // con el ratón se empieza de nuevo
    repintar();
  }, { signal });
  svg.addEventListener('pointermove', ev => {
    if (!ev.isPrimary) return;
    // Al cambiar lo de debajo, el navegador puede avisar sin que se haya movido
    if (raton?.clientX !== ev.clientX || raton.clientY !== ev.clientY) teclado = false;
    raton = { clientX: ev.clientX, clientY: ev.clientY };
    if (!gesto || !camara) return mirar();
    // Con otro botón apretado a la vez, soltar el principal no manda `pointerup`
    if (!(ev.buttons & 1)) return soltar();
    const dx = ev.clientX - gesto.x, dy = ev.clientY - gesto.y;
    if (!gesto.arrastra && Math.hypot(dx, dy) < MOVIMIENTO.arrastre) return mirar();
    noAvisar();
    Object.assign(gesto, { x: ev.clientX, y: ev.clientY, arrastra: true });
    llevar(c => ({ s: c.s, x: c.x + dx, y: c.y + dy }));
    pintar();
  }, { signal });
  svg.addEventListener('pointerup', ev => {
    if (!gesto || !ev.isPrimary) return;
    const { aviso: antes, arrastra } = gesto, debajo = debajoDe(svg, ev);
    soltar();
    if (arrastra || ev.button !== 0 || !debajo || JSON.stringify(debajo) !== antes) return;
    pulsado = debajo.nodo ?? pulsado;
    avisar(debajo.aviso);
  }, { signal });
  svg.addEventListener('pointerleave', ev => {
    if (!ev.isPrimary) return;
    raton = null;
    mirar();
  }, { signal });
  svg.addEventListener('pointercancel', ev => { if (ev.isPrimary) soltar(); }, { signal });
  const soltar = (): void => {
    const arrastraba = gesto?.arrastra;
    gesto = null;
    if (arrastraba) repintar();
  };

  svg.addEventListener('wheel', ev => {
    ev.preventDefault(); // que no se desplace la página
    if (!camara) return;
    const { left, top } = svg.getBoundingClientRect(), giro = ev.deltaY * (ev.deltaMode ? 30 : 1); // hay navegadores que cuentan en líneas
    const nueva = (c: Camara): Camara => acercar(c, [ev.clientX - left, ev.clientY - top], Math.exp(-giro * MOVIMIENTO.rueda));
    if (nueva(camara).s === camara.s) return;
    llevar(nueva);
    repintar();
  }, { signal, passive: false });

  /** Lo que tiene el foco se enseña: con la cámara, si ha quedado fuera, y como si el ratón estuviera encima. */
  const ensenarFoco = (): void => {
    const caja = foco === null ? undefined : escena?.cajas.get(foco);
    if (!escena || !camara || foco === null || !caja) return;
    const [dx, dy] = asomar(contornoDe(arbol, camara, foco, caja), escena.ancho, escena.alto);
    if (dx || dy) llevar(c => ({ s: c.s, x: c.x + dx, y: c.y + dy }));
    teclado = true;
    noAvisar();
    sobre = foco;
    repintar();
  };
  const moverFoco = ({ estado: e, cajas, camara }: Escena, hacia: Punto): void => {
    const seVen = [...cajas.keys()].filter(id => existe(arbol, e, id));
    if (foco !== null) foco = siguiente(new Map(seVen.map(id => [id, anclaDe(arbol, cajas, camara, id)])), foco, hacia) ?? foco;
    else {
      // Si no existe en la versión, la carpeta que lo contiene
      const elegido = e.seleccionado === null ? null : subir(arbol, cajas, e.seleccionado);
      foco = arbol.ruta(elegido ?? '').findLast(id => seVen.includes(id)) ?? seVen.find(id => arbol.nodo(id).padre === null) ?? null;
    }
    ensenarFoco();
  };
  /** De quién se avisa con cada tecla; `undefined`, si ahí no hace nada. (−) cierra la carpeta abierta en la que se está. */
  const destinoDe = ({ cajas }: Escena, accion: AccionDeTecla, id: Id): Id | undefined => {
    if (accion === 'abrir') return cajas.get(id)?.figura === 'cerrada' ? id : undefined;
    if (accion === 'cerrar') return arbol.ruta(id).findLast(i => cajas.get(i)?.figura === 'abierta');
    return accion === 'centrar' && !arbol.esCarpeta(id) ? undefined : id;
  };
  svg.addEventListener('keydown', ev => {
    if (!escena || ev.ctrlKey || ev.altKey || ev.metaKey) return;
    const hacia = FLECHAS[ev.key], accion = TECLAS[ev.key];
    if (!hacia && !accion) return; // las demás son de la página
    ev.preventDefault();
    ev.stopPropagation();
    if (hacia) return moverFoco(escena, hacia);
    // Dejar apretada una tecla no va cerrando o escondiendo una cosa tras otra
    if (!accion || foco === null || ev.repeat) return;
    const id = destinoDe(escena, accion, foco);
    if (id === undefined) return;
    pulsado = id;
    avisar({ accion, id });
  }, { signal });
  svg.addEventListener('focus', () => {
    dentro = true;
    // El navegador lo marcaría también al pulsar con el ratón, y casi no se ve sobre el fondo
    if (!gesto) svg.style.outline = `3px solid ${COLOR.foco}`;
    ensenarFoco();
  }, { signal });
  svg.addEventListener('blur', () => { dentro = teclado = false; svg.style.outline = 'none'; repintar(); }, { signal });

  const tamano = new ResizeObserver(() => repintar());
  tamano.observe(svg);

  return {
    mostrar(nuevo) { estado = limpiar(nuevo); repintar(true); },
    encuadrar() { movida = false; guardada = null; repintar(true); },
    destruir() { noAvisar(); cancelAnimationFrame(turno); tamano.disconnect(); oyentes.abort(); svg.remove(); estado = null; },
  };
}

type AccionDeTecla = 'pulsar' | Boton['accion'];
const TECLAS: Record<string, AccionDeTecla> = { Enter: 'pulsar', '+': 'abrir', '-': 'cerrar', c: 'centrar', C: 'centrar', Delete: 'esconder' };
/** Hacia dónde va cada una en la pantalla. */
const FLECHAS: Record<string, Punto> = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] };

/** Para saber si algo ha cambiado de sitio. */
const sitios = ({ cajas, camara }: Fotograma): string => JSON.stringify([camara, ...cajas]);
const textoDe = (cajas: Cajas): string => JSON.stringify([...cajas]);

type Raton = Pick<PointerEvent, 'clientX' | 'clientY'>;

/** Lo que dice de sí mismo lo pintado: de qué nodo, flecha, paso o botón es. */
const datosDe = (elemento: Element): DOMStringMap =>
  elemento.closest<SVGElement>('[data-accion], [data-flecha], [data-rotulo], [data-id]')?.dataset ?? {};

/**
 * El nodo que hay en ese punto, con sus botones y su rótulo. Se salta las flechas: si no, la que sale al pasar por una carpeta se
 * pondría bajo el ratón, lo sacaría de ella y se iría, y vuelta a empezar.
 */
function nodoEn(svg: SVGSVGElement, { clientX, clientY }: Raton): Id | null {
  const pila = document.elementsFromPoint(clientX, clientY);
  if (!pila[0] || !svg.contains(pila[0])) return null;
  for (const elemento of pila) {
    const { carpeta, rotulo, id = rotulo ?? carpeta } = datosDe(elemento);
    if (id !== undefined) return id;
  }
  return null;
}

/** Lo que se avisaría al pulsar en ese punto, y el nodo que se pulsa: ni el fondo ni una flecha lo son. `null`, fuera del mapa. */
function debajoDe(svg: SVGSVGElement, { clientX, clientY }: Raton): { aviso: Aviso; nodo: Id | null } | null {
  // No vale `target`: con el puntero capturado es siempre el <svg>
  const debajo = document.elementFromPoint(clientX, clientY);
  if (!debajo || !svg.contains(debajo)) return null;
  const { accion, carpeta, flecha, paso, rotulo, id = rotulo } = datosDe(debajo);
  if (accion && carpeta !== undefined) return { aviso: { accion: accion as Boton['accion'], id: carpeta }, nodo: carpeta };
  if (flecha) {
    const [de, a] = JSON.parse(flecha) as [Id, Id];
    return { aviso: { accion: 'pulsar-flecha', de, a }, nodo: null };
  }
  const nodo = id ?? null;
  return { aviso: paso !== undefined ? { accion: 'pulsar-paso', paso: Number(paso) } : { accion: 'pulsar', id: nodo }, nodo };
}

/** Guarda lo último calculado y solo lo repite si cambia el contenido de la clave, aunque los objetos sean otros. */
function memoria<T>() {
  let ultimo: { clave: string; valor: T } | null = null;
  return (partes: readonly unknown[], calcular: () => T): T => {
    const clave = JSON.stringify(partes);
    if (ultimo?.clave !== clave) ultimo = { clave, valor: calcular() };
    return ultimo.valor;
  };
}

/**
 * Una copia del estado sin los ids que el grafo no tiene: pueden venir de un enlace viejo. De cada uno se avisa una vez en la consola.
 * Además pone en orden lo que es un conjunto: el mismo contenido da siempre el mismo mapa.
 */
export function limpiador(arbol: Arbol): (e: EstadoMapa) => EstadoMapa {
  const avisados = new Set<Id>();
  const existe = (id: Id): boolean => {
    if (arbol.existe(id)) return true;
    if (!avisados.has(id)) console.warn(`El mapa no tiene «${id}»: se ignora`);
    avisados.add(id);
    return false;
  };
  const conjunto = (ids: readonly Id[]): Id[] => [...new Set(ids)].filter(existe).sort();
  // Un grupo que se queda sin ids pide «ninguno» ([]), no «cualquiera» (null)
  const grupos = (lista: readonly Grupo[]): Grupo[] => lista.map(({ de, a }) => ({ de: de && conjunto(de), a: a && conjunto(a) }));
  const textos = (r: Readonly<Record<Id, string>>): Record<Id, string> => Object.fromEntries(Object.entries(r).filter(([id]) => existe(id)));

  return e => ({
    ...e,
    abiertas: conjunto(e.abiertas),
    visibles: e.visibles && conjunto(e.visibles),
    apagados: conjunto(e.apagados),
    seleccionado: e.seleccionado !== null && existe(e.seleccionado) ? e.seleccionado : null,
    flechas: grupos(e.flechas),
    resaltado: e.resaltado && { ids: e.resaltado.ids.filter(existe), flechas: grupos(e.resaltado.flechas) },
    extra: e.extra.map(({ de, a, papel }) => ({ de, a, papel })).filter(x => [x.de, x.a].filter(existe).length === 2),
    // Un paso cuyo destino no existe no se pinta, pero conserva su sitio: si se quitara, cambiarían los números de los siguientes
    pasos: e.pasos.map(({ de, a, vuelta = false }) => {
      existe(a);
      return { de: de !== null && existe(de) ? de : null, a, vuelta };
    }),
    rotulos: textos(e.rotulos),
    marcas: textos(e.marcas),
    encuadre: e.encuadre === 'todo' ? 'todo' : conjunto(e.encuadre),
  });
}

/** Con la letra de los rótulos, de verdad. */
function medidorDeTexto(): MedirTexto {
  const lienzo = document.createElement('canvas').getContext('2d')!;
  return (texto, px) => {
    lienzo.font = `600 ${px}px ${FUENTE}`;
    return lienzo.measureText(texto).width;
  };
}
