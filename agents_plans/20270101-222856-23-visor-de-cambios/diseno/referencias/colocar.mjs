// Coloca carpetas y componentes por capas (Sugiyama) y traza las flechas sin pisar bloques.
//   1) ordenar(elk, nodos, relaciones, {peso}) -> orden : UNA vez por rama. El único que necesita ELK. Es JSON: se guarda.
//   2) colocar({nodos, orden, abiertas, visible, flechas, alto, fuera}) -> {pos, rutas} : en cada vista. Sin dependencias, síncrono.
// Lo que se usa va siempre más a la derecha (x); lo que va a la par, en la misma columna (y). El orden no cambia nunca:
// al cerrar o esconder algo solo se encoge el hueco. Unidades: las del mapa (un bloque mide 1,1).
export const HUECO = { x: [2.2, 1.7, 1.5, 1.2, 1, 1], y: [2.8, 1.1, .8, .7, .7, .7], lado: .45, arriba: .35, rotulo: .85 };
const RAIZ = '';
const padreDe = n => n.padre ?? RAIZ;

function indice(nodos) {
  const N = new Map(nodos.map(n => [n.id, n])), hijos = new Map([[RAIZ, []]]);
  for (const n of nodos) { const p = padreDe(n); if (!hijos.has(p)) hijos.set(p, []); hijos.get(p).push(n.id); }
  const ruta = id => { const r = []; for (let i = id; i; i = N.get(i)?.padre) r.unshift(i); return r; };
  return { N, hijos, ruta };
}

// ---- 1. El orden: un grafo por carpeta (sus hijos, con las relaciones de todo lo que llevan dentro) y ELK layered en cada uno
export async function ordenar(elk, nodos, relaciones, { peso = () => 1, maxColumna = 4, pasadas = 4 } = {}) {
  const { hijos, ruta } = indice(nodos), Q = new Map();
  for (const r of relaciones) {
    const w = peso(r); if (!w) continue; // peso 0: no cuenta
    const A = ruta(r[0]), B = ruta(r[1]);
    let i = 0; while (A[i] && A[i] === B[i]) i++;
    if (!A[i] || !B[i]) continue;
    const c = A[i - 1] ?? RAIZ; if (!Q.has(c)) Q.set(c, new Map());
    const k = A[i] + '\n' + B[i]; Q.get(c).set(k, (Q.get(c).get(k) || 0) + w);
  }
  const orden = {};
  for (const [c, its] of hijos) {
    const pares = Q.get(c) || new Map(), ne = new Map();
    // dos sentidos: manda el más usado
    for (const [k, w] of pares) { const [a, b] = k.split('\n'), v = pares.get(b + '\n' + a) || 0; if (w > v || w === v && its.indexOf(a) < its.indexOf(b)) ne.set(k, w - v || .5); }
    const con = new Set([...ne.keys()].flatMap(k => k.split('\n')));
    const g = await elk.layout({ id: 'g', layoutOptions: {
        'elk.algorithm': 'layered', 'elk.direction': 'RIGHT', 'elk.layered.crossingMinimization.strategy': 'LAYER_SWEEP', 'elk.layered.thoroughness': '40',
        'elk.layered.considerModelOrder.strategy': 'NONE', 'elk.separateConnectedComponents': 'false', 'elk.randomSeed': '1' },
      children: its.filter(i => con.has(i)).map(i => ({ id: i, width: 10, height: 10 })),
      edges: [...ne].map(([k, w]) => { const [a, b] = k.split('\n'); return { id: k, sources: [a], targets: [b], layoutOptions: { 'elk.layered.priority.direction': String(Math.round(w * 10)), 'elk.layered.priority.shortness': String(Math.round(w * 10)) } }; }) });
    const cols = new Map();
    for (const n of g.children) { const x = Math.round(n.x + n.width / 2); if (!cols.has(x)) cols.set(x, []); cols.get(x).push(n); }
    const capas = [...cols].sort((a, b) => a[0] - b[0]).map(([, l]) => l.sort((a, b) => a.y - b.y).map(n => n.id));
    const sueltos = its.filter(i => !con.has(i)); if (sueltos.length) capas.push(sueltos);
    // una columna muy larga se parte en varias, para siempre
    orden[c] = capas.flatMap(l => { const t = Math.ceil(l.length / maxColumna), m = Math.ceil(l.length / t), o = []; for (let i = 0; i < l.length; i += m) o.push(l.slice(i, i + m)); return o; });
  }
  return afina(nodos, orden, relaciones.map(r => ({ de: r[0], a: r[1], peso: peso(r) })).filter(f => f.peso), pasadas);
}

// Repaso con el mapa entero: se cambian de sitio dos vecinos de columna si así se cruzan menos flechas. Cuenta a la vez
// con las carpetas cerradas y abiertas a cada nivel, para que el mismo orden sirva en todas las vistas.
function afina(nodos, orden, fl, pasadas) {
  const { hijos, ruta } = indice(nodos), carp = [...hijos.keys()].filter(c => c), prof = Math.max(...carp.map(c => ruta(c).length)), niveles = [];
  for (let d = 1; d <= prof; d++) { const ab = new Set(carp.filter(c => ruta(c).length <= d)), m = new Map();
    for (const f of fl) { const v = r => r.find(i => !ab.has(i)) ?? r.at(-1), a = v(ruta(f.de)), b = v(ruta(f.a)); if (a === b) continue; const k = a + '\n' + b; if (!m.has(k)) m.set(k, { de: a, a: b, peso: 0 }); m.get(k).peso += f.peso; }
    for (const f of m.values()) f.peso = Math.min(3, f.peso); niveles.push([ab, [...m.values()]]); }
  const coste = o => { let t = 0; for (const [ab, fs] of niveles) { const { pos } = colocar({ nodos, orden: o, abiertas: ab, flechas: fs, trazar: false }), S = fs.map(f => { const a = pos[f.de], b = pos[f.a]; return [a.x + a.w / 2, a.y + a.h / 2, b.x + b.w / 2, b.y + b.h / 2, f.peso]; });
      let c = 0, l = 0; const g = (p, q, x, y) => (q[2] - q[0]) * (y - q[1]) - (q[3] - q[1]) * (x - q[0]);
      for (let i = 0; i < S.length; i++) { const p = S[i]; l += Math.hypot(p[2] - p[0], p[3] - p[1]) * p[4]; for (let j = 0; j < i; j++) { const q = S[j]; if (g(0, q, p[0], p[1]) * g(0, q, p[2], p[3]) < -1e-9 && g(0, p, q[0], q[1]) * g(0, p, q[2], q[3]) < -1e-9) c += p[4] * q[4]; } }
      t += (c + l * .15) / (1 + S.length); } return t; };
  let mejor = coste(orden);
  for (let p = 0; p < pasadas; p++) { let va = false;
    for (const c in orden) for (const l of orden[c]) for (let i = 1; i < l.length; i++) { [l[i - 1], l[i]] = [l[i], l[i - 1]]; const k = coste(orden); if (k < mejor - 1e-6) { mejor = k; va = true; } else [l[i - 1], l[i]] = [l[i], l[i - 1]]; }
    if (!va) break; }
  return orden;
}

// ---- 2. Posiciones
export function colocar({ nodos, orden, abiertas, visible = () => true, flechas = [], alto = () => .6, fuera = () => false, tam, trazar = true, hueco = HUECO, pliega = true }) {
  const { N, hijos, ruta } = indice(nodos), ab = abiertas instanceof Set ? abiertas : new Set(abiertas);
  const med = tam || (id => N.get(id).hoja ? 1.1 : fuera(id) ? 1.3 : 1.9);
  const enlaces = flechas.map(f => [ruta(f.de), ruta(f.a), f.peso || 1]);
  const mide = (c, d) => {
    const pad = c ? hueco.lado : 0, gx = hueco.x[Math.min(d, 5)], gy = hueco.y[Math.min(d, 5)];
    const capas = (orden[c] || [hijos.get(c) || []]).map(l => l.filter(i => visible(i)).map(i => {
      const q = ab.has(i) && hijos.get(i)?.length ? mide(i, d + 1) : { w: med(i), h: med(i), it: [] };
      return { i, ...q, t: N.get(i).hoja ? 'hoja' : ab.has(i) ? 'abierta' : 'cerrada' };
    })).filter(l => l.length);
    // centro vertical de un extremo dentro de este hijo (para que la flecha salga recta)
    const centro = (n, r) => { let y = 0, q = n, k = r.indexOf(n.i) + 1; while (k < r.length) { const s = q.it.find(z => z.i === r[k]); if (!s) break; y += s.y; q = s; k++; } return y + q.h / 2; };
    const de = new Map(capas.flat().map(n => [n.i, n])), v = new Map([...de.keys()].map(k => [k, []])), D = ruta(c).length;
    for (const [A, B, w] of enlaces) { const a = de.get(A[D]), b = de.get(B[D]); if (!a || !b || a === b || (c && (A[D - 1] !== c || B[D - 1] !== c))) continue;
      const ca = centro(a, A), cb = centro(b, B); v.get(a.i).push([b, cb - ca, w]); v.get(b.i).push([a, ca - cb, w]); }
    const pasa = k => capas.slice(0, k + 1).flat().some(a => v.get(a.i).some(([b]) => capas.slice(k + 1).some(l => l.includes(b))));
    let x = pad, ult = 0;
    for (const [k, l] of capas.entries()) { const w = Math.max(...l.map(n => n.w)); let y = 0; for (const n of l) { n.x = x + (w - n.w) / 2; n.y = y; y += n.h + gy; } x += w; ult = k === capas.length - 1 ? 0 : pasa(k) ? gx : Math.min(gx, .6); x += ult; }
    // cada uno se acerca a la altura de sus vecinos, sin adelantar a nadie
    for (let it = 0; it < 24; it++) for (const l of it % 2 ? [...capas].reverse() : capas) {
      const q = l.map(n => { const s = v.get(n.i); let t = 0, w = 0; for (const [m, o, k] of s) { t += (m.y + o) * k; w += k; } return w ? t / w : n.y; });
      const g = []; l.forEach((n, i) => { const off = l.slice(0, i).reduce((s, m) => s + m.h + gy, 0); let b = { z: [n], s: q[i] - off, k: 1, off: [off] }; // regresión monótona (PAVA)
        while (g.length && g.at(-1).s / g.at(-1).k > b.s / b.k) { const a = g.pop(); b = { z: [...a.z, ...b.z], s: a.s + b.s, k: a.k + b.k, off: [...a.off, ...b.off] }; } g.push(b); });
      for (const b of g) b.z.forEach((n, i) => { n.y = b.s / b.k + b.off[i]; });
    }
    const it = capas.flat(); if (!it.length) return { w: 2, h: 1.9, it: [] };
    const y0 = Math.min(...it.map(n => n.y)) - (c ? hueco.arriba : 0); for (const n of it) n.y -= y0;
    const nom = c ? Math.min(6, (N.get(c).nombre || '').length * .3 + .6) : 0;
    return { w: Math.max(x + pad, nom), h: Math.max(...it.map(n => n.y + n.h)) + (c ? hueco.rotulo : 0), it };
  };
  const todo = mide(RAIZ, 0), espejo = q => { for (const n of q.it) { n.x = q.w - n.x - n.w; espejo(n); } };
  // en U: las partes (front, back) una debajo de otra, la segunda de derecha a izquierda, con la entrada de una bajo la salida de la otra
  if (pliega && todo.it.length > 1) { const partes = todo.it, cx = (n, r) => { let x = n.x, q = n; for (const i of r.slice(r.indexOf(n.i) + 1)) { const s = q.it.find(z => z.i === i); if (!s) break; x += s.x; q = s; } return x + q.w / 2; };
    let y = 0; partes.forEach((n, k) => { n.x = 0; n.y = y; y += n.h + hueco.y[0]; if (k % 2) espejo(n); if (!k) return;
      const a = partes[k - 1], e = enlaces.filter(([A, B]) => A[0] === a.i && B[0] === n.i).map(([A, B]) => cx(a, A) - cx(n, B)); n.x = e.length ? e.reduce((s, d) => s + d, 0) / e.length : 0; });
    const x0 = Math.min(...partes.map(n => n.x)); for (const n of partes) n.x -= x0; }
  const pos = {}, pon = (q, x, y) => q.it.forEach(n => { pos[n.i] = { x: x + n.x, y: y + n.y, w: n.w, h: n.h, t: n.t, ...(fuera(n.i) ? { fuera: 1 } : {}) }; pon(n, x + n.x, y + n.y); });
  pon(todo, 0, 0);
  return { pos, rutas: trazar ? rutas({ pos, flechas, alto, ruta }) : null };
}

// ---- 3. Flechas: el camino más barato por una cuadrícula. Cuesta girar, cruzar o ir encima de otra flecha y, sobre todo, pisar un bloque
export function rutas({ pos, flechas, alto, ruta }) {
  const P = .2, M = 2, V = Object.entries(pos); if (!V.length) return [];
  const X0 = Math.min(...V.map(([, v]) => v.x)) - M, Y0 = Math.min(...V.map(([, v]) => v.y)) - M;
  const nx = Math.ceil((Math.max(...V.map(([, v]) => v.x + v.w)) + M - X0) / P) + 1, ny = Math.ceil((Math.max(...V.map(([, v]) => v.y + v.h)) + M - Y0) / P) + 1;
  const T = nx * ny, suelo = new Float32Array(T).fill(1), due = new Int16Array(T).fill(-1), hz = new Uint8Array(T), vt = new Uint8Array(T);
  const ix = x => Math.round((x - X0) / P), iy = y => Math.round((y - Y0) / P);
  const caja = (x, y, w, h, f) => { for (let j = Math.max(0, iy(y)); j <= Math.min(ny - 1, iy(y + h)); j++) for (let i = Math.max(0, ix(x)); i <= Math.min(nx - 1, ix(x + w)); i++) f(j * nx + i); };
  V.forEach(([id, v], k) => { if (v.t === 'abierta') return;
    const z = Math.min(alto(id), 1.6); caja(v.x - z, v.y - z, v.w + z, v.h + z, c => { suelo[c] += 1.6; }); // lo que tapa el bloque en isométrico
    caja(v.x - .1, v.y - .1, v.w + .2, v.h + .2, c => { suelo[c] += 1.5; }); caja(v.x, v.y, v.w, v.h, c => { due[c] = k; }); });
  for (const [, v] of V) if (v.t === 'abierta') caja(v.x, v.y + v.h - .75, Math.min(v.w, 4), .6, c => { suelo[c] += .6; }); // el nombre escrito en el suelo
  const num = new Map(V.map(([id], k) => [id, k])), sal = [], orden = flechas.map((f, i) => i).sort((a, b) => { const l = f => { const a = pos[f.de], b = pos[f.a]; return a && b ? Math.abs(a.x - b.x) + Math.abs(a.y - b.y) : 0; }; return (flechas[b].paso ? 1 : 0) - (flechas[a].paso ? 1 : 0) || l(flechas[a]) - l(flechas[b]); });
  const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1], coste = new Float64Array(T * 4), prev = new Int32Array(T * 4);
  for (const q of orden) {
    const f = flechas[q], a = pos[f.de], b = pos[f.a]; if (!a || !b) { sal[q] = null; continue; }
    const ka = num.get(f.de), kb = num.get(f.a), dentroA = ruta(f.a).includes(f.de), dentroB = ruta(f.de).includes(f.a);
    coste.fill(Infinity); prev.fill(-1); const H = monton();
    // sale por cualquier lado del origen, mejor por el centro; llega por cualquier lado del destino
    const borde = (v, dentro) => { const o = []; for (let d = 0; d < 4; d++) { const hor = d % 2 === 0, L = hor ? v.h : v.w, n = Math.max(1, Math.floor((L - .3) / P)); for (let i = 0; i <= n; i++) { const t = .15 + (L - .3) * i / n, x = hor ? (d === 0 ? v.x + v.w : v.x) : v.x + t, y = hor ? v.y + t : d === 1 ? v.y + v.h : v.y; o.push([ix(x), iy(y), dentro ? (d + 2) % 4 : d, Math.abs(t - L / 2) * .8]); } } return o; };
    for (const [i, j, d, e] of borde(a, dentroA)) { const c = j * nx + i, s = c * 4 + d, k = e + (hz[c] || vt[c] ? 3 : 0); if (k < coste[s]) { coste[s] = k; H.mete(k, s); } }
    const fin = new Map(); for (const [i, j, d, e] of borde(b, dentroB)) { const s = (j * nx + i) * 4 + (d + 2) % 4, c = j * nx + i, k = e + (hz[c] || vt[c] ? 3 : 0); if (!fin.has(s) || fin.get(s) > k) fin.set(s, k); }
    let mejor = Infinity, ult = -1;
    while (H.n()) { const [k, s] = H.saca(); if (k > coste[s]) continue; if (k >= mejor) break;
      if (fin.has(s) && k + fin.get(s) < mejor) { mejor = k + fin.get(s); ult = s; }
      const c = s >> 2, d = s & 3, i = c % nx, j = (c - i) / nx;
      for (let e = 0; e < 4; e++) { if (e === (d + 2) % 4) continue; const x = i + DX[e], y = j + DY[e]; if (x < 0 || y < 0 || x >= nx || y >= ny) continue;
        const z = y * nx + x, o = due[z]; let w = suelo[z] * P;
        if (o >= 0 && o !== ka && o !== kb) w += 6; else if (o === ka || o === kb) w += .5;
        const h = e % 2 === 0; if (h ? hz[z] : vt[z]) w += 1.2; else if (h ? vt[z] : hz[z]) w += 1.6;
        if (h ? (z >= nx && hz[z - nx]) || hz[z + nx] : vt[z - 1] || vt[z + 1]) w += .12;
        if (e !== d) w += .9;
        const t = z * 4 + e, n = k + w; if (n < coste[t]) { coste[t] = n; prev[t] = s; H.mete(n, t); } } }
    const cel = []; for (let s = ult; s >= 0; s = prev[s]) cel.unshift(s);
    const pts = []; cel.forEach((s, i) => { const c = s >> 2, x = c % nx, y = (c - x) / nx; (s & 1 ? vt : hz)[c] = 1; if (i && (cel[i - 1] & 1) !== (s & 1)) (s & 1 ? vt : hz)[cel[i - 1] >> 2] = 1;
      const p = [X0 + x * P, Y0 + y * P]; if (pts.length > 1) { const [u, v] = pts.slice(-2); if (Math.abs((v[0] - u[0]) * (p[1] - v[1]) - (v[1] - u[1]) * (p[0] - v[0])) < 1e-9) { pts[pts.length - 1] = p; return; } } pts.push(p); });
    // por detrás, el propio bloque tapa el suelo: la flecha acaba (o empieza) donde deja de taparlo
    const corta = (p, n, v, id) => { if (v.t === 'abierta' || !n) return; const dx = n[0] - p[0], dy = n[1] - p[1], L = Math.hypot(dx, dy); if (dx > .01 || dy > .01 || !L) return; const z = Math.min(alto(id), L * .5, 1); p[0] += dx / L * z; p[1] += dy / L * z; };
    if (pts.length > 1) { corta(pts.at(-1), pts.at(-2), b, f.a); corta(pts[0], pts[1], a, f.de); }
    sal[q] = pts;
  }
  return sal;
}
function monton() { const a = []; return { n: () => a.length,
  mete(k, v) { a.push([k, v]); let i = a.length - 1; while (i) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } },
  saca() { const r = a[0], u = a.pop(); if (a.length) { a[0] = u; let i = 0; for (;;) { let m = i, l = 2 * i + 1; if (l < a.length && a[l][0] < a[m][0]) m = l; if (l + 1 < a.length && a[l + 1][0] < a[m][0]) m = l + 1; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } } return r; } }; }
