/**
 * Genera la página de prueba: el mapa solo, sin la app, en un HTML que se abre con file://.
 * `node visualizador/tests/prueba.ts [grafo.json]` la deja en visualizador/tests/salida/; sin fichero, con el ejemplo.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
import type { Grafo } from '../../grafo/index.ts';
import { leerEjemplo } from '../../grafo/tests/datos.ts';

const rutaDe = (relativa: string): string => fileURLToPath(new URL(relativa, import.meta.url));

export function hacerPrueba(grafo: Grafo, fichero: string): void {
  const { outputFiles } = buildSync({
    entryPoints: [rutaDe('./prueba-pagina.ts')], bundle: true, write: false, format: 'iife', target: 'es2022',
  });
  // Ni los datos ni el código pueden cerrar su <script> antes de tiempo
  const datos = JSON.stringify(grafo).replaceAll('<', '\\u003c');
  const codigo = outputFiles[0]!.text.replace(/<\/(script)/gi, '<\\/$1');
  mkdirSync(dirname(fichero), { recursive: true });
  writeFileSync(fichero, pagina(datos, codigo));
}

/** Con la misma política de seguridad que la app, para que lo que no permita se vea ya aquí. */
const pagina = (datos: string, codigo: string): string => `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>Mapa de prueba</title>
<style>
  body { margin: 0; height: 100vh; display: flex; flex-direction: column; font: 14px system-ui, sans-serif; }
  header { display: flex; flex-wrap: wrap; gap: 6px 14px; align-items: center; padding: 6px 10px; }
  #mapa { flex: 1; min-height: 0; }
</style>
</head>
<body>
<header>
  <label>Vista <select id="vista"></select></label>
  <label>Versión <select id="version"><option value="antes">Antes</option><option value="ahora">Ahora</option></select></label>
  <label>Lectura <select id="lectura"><option value="dependencia">Dependencia</option><option value="ejecucion">Ejecución</option></select></label>
  <label><input type="checkbox" id="comparar"> Comparar</label>
  <label><input type="checkbox" id="compacto"> Compacto</label>
  <button type="button" id="encuadrar">Encuadrar</button>
</header>
<div id="mapa"></div>
<script type="application/json" id="grafo">${datos}</script>
<script>${codigo}</script>
</body>
</html>
`;

if (import.meta.main) {
  const fichero = rutaDe('./salida/prueba.html'), origen = process.argv[2];
  hacerPrueba(origen ? JSON.parse(readFileSync(origen, 'utf8')) : leerEjemplo(), fichero);
  console.log(fichero);
}
