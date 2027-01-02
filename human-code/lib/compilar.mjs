/**
 * Compila la app de Angular y la junta en plantilla.html, la página entera sin datos, que se guarda en git.
 * `node compilar.mjs` la escribe; con `--comprobar` no toca nada y falla si la guardada no es la de este código.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FORMATO } from './grafo/index.ts';

const CARPETA = fileURLToPath(new URL('.', import.meta.url));
const PLANTILLA = join(CARPETA, 'plantilla.html');
const APP = join(CARPETA, 'app');
const NG = join(APP, 'node_modules', '@angular', 'cli', 'bin', 'ng.js');
const DATOS = '/*DATOS*/';
// El <meta> lo lee construir.py, que lo busca escrito así
const EN_LA_PAGINA = ['/*CSS*/', DATOS, '/*JS*/', `<meta name="human-code" content="formato=${FORMATO}">`];

function exigirUnaVez(texto, trozo, donde) {
  const veces = texto.split(trozo).length - 1;
  if (veces !== 1) throw new Error(`«${trozo}» tiene que estar una vez en ${donde}, y está ${veces}`);
}

/** Lo que deja `ng build`: la ruta de cada fichero, con `/`, y su contenido. */
function compilarApp() {
  if (!existsSync(NG)) throw new Error('faltan las dependencias de human-code/lib/app: lanza antes `just setup`');
  const salida = mkdtempSync(join(tmpdir(), 'human-code-'));
  try {
    const { status, stdout, stderr, error } = spawnSync(process.execPath, [NG, 'build', '--output-path', salida, '--progress', 'false'], {
      // Con CI, Angular no usa su caché, que está en la carpeta de la app
      cwd: APP, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, CI: 'true' },
    });
    if (error) throw error;
    if (status !== 0) throw new Error(`«ng build» ha fallado\n${stdout}${stderr}`);
    process.stderr.write(stderr);        // los avisos de Angular
    const navegador = join(salida, 'browser');
    return new Map(readdirSync(navegador, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => {
      const ruta = join(f.parentPath, f.name);
      return [ruta.slice(navegador.length + 1).replaceAll('\\', '/'), readFileSync(ruta)];
    }));
  } finally {
    rmSync(salida, { recursive: true, force: true });
  }
}

/** Saca de `ficheros` el único que acaba así. */
function sacarUnico(ficheros, extension, siHayMas) {
  const rutas = [...ficheros.keys()].filter(ruta => ruta.endsWith(extension));
  if (rutas.length !== 1) throw new Error(`«ng build» tiene que dejar un solo ${extension}, y deja ${rutas.length}: ${rutas.join(', ')}. ${siHayMas}`);
  const texto = ficheros.get(rutas[0]).toString('utf8').trim();
  ficheros.delete(rutas[0]);
  return texto;
}

/** Mete las letras en el CSS y las quita de `ficheros`. La página no puede pedir nada, ni un fichero de al lado. */
function incrustarLetras(css, ficheros) {
  const usadas = new Set();
  const hecho = css.replace(/url\(\s*(["']?)(?!["']?(?:data:|#))(.*?)\1\s*\)/gi, (_, comilla, url) => {
    const ruta = url.replace(/^\.\//, '');
    if (!ruta.endsWith('.woff2') || !ficheros.has(ruta)) throw new Error(`los estilos piden ${url}, y solo se saben incrustar letras .woff2`);
    usadas.add(ruta);
    return `url(data:font/woff2;base64,${ficheros.get(ruta).toString('base64')})`;
  });
  for (const ruta of usadas) ficheros.delete(ruta);
  return hecho;
}

function compilar() {
  const pagina = readFileSync(join(APP, 'src', 'index.html'), 'utf8');
  for (const trozo of EN_LA_PAGINA) exigirUnaVez(pagina, trozo, 'app/src/index.html');
  const ficheros = compilarApp();
  // Dentro de un <script>, estas secuencias lo cerrarían o cambiarían cómo se lee
  const js = sacarUnico(ficheros, '.js', 'Quita la carga diferida: `import()`, `loadComponent` o `@defer`').replace(/<(?=!--|\/?script)/gi, () => '\\x3c');
  const css = incrustarLetras(sacarUnico(ficheros, '.css', 'Todos los estilos van en src/styles.scss'), ficheros);
  if (ficheros.size) throw new Error(`«ng build» deja ficheros que la página no podría pedir: ${[...ficheros.keys()].join(', ')}`);
  // De una pasada, para no buscar huecos en lo ya metido, y con una función: en un texto, los `$&` del código se cambiarían
  const hecha = pagina.replace(/\/\*(CSS|JS)\*\//g, (_, cual) => (cual === 'CSS' ? css : js));
  exigirUnaVez(hecha, DATOS, 'la página compilada: el código no puede escribirlo');
  return Buffer.from(hecha);
}

try {
  const hecha = compilar();
  const igual = existsSync(PLANTILLA) && hecha.equals(readFileSync(PLANTILLA));
  if (process.argv.includes('--comprobar')) {
    if (!igual) throw new Error('human-code/lib/plantilla.html no es la de este código: lanza `just build`');
  } else if (!igual) {
    writeFileSync(PLANTILLA, hecha);
    console.log('plantilla.html ha cambiado: va en el commit');
  }
} catch (error) {
  console.error(`ERROR: ${error.message}`);
  process.exit(1);
}
