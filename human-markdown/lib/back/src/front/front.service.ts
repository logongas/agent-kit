import { readFile, stat } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import { Injectable } from '@nestjs/common';
import { ArranqueConfig } from '../config/arranque.config.js';

/** Nombre del meta que lleva el token al front (decisión 11 de fases.md). */
export const META_TOKEN = 'hm-token';

/** Lo que dice la página cuando el front no está compilado. */
export const COMANDO_COMPILAR_FRONT = 'cd lib/front && pnpm exec ng build';

/** Escapa lo que va dentro de un texto o de un atributo HTML entre comillas. */
function escaparHtml(valor: string): string {
  return valor
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

/** Lo que hay que hacer con los ficheros del front compilado: lógica sin HTTP. */
@Injectable()
export class FrontService {
  constructor(private readonly config: ArranqueConfig) {}

  /** Carpeta absoluta del front compilado. */
  get carpeta(): string {
    return this.config.front;
  }

  /**
   * `index.html` del front con `<meta name="hm-token" content="…">` dentro de
   * `<head>`. Se lee del disco en cada petición (con `ng build --watch` cambia
   * mientras el servidor está arrancado) y nunca se sirve tal cual.
   * `undefined` si el front no está compilado.
   */
  async indexConToken(): Promise<string | undefined> {
    let html: string;
    try {
      html = await readFile(join(this.config.front, 'index.html'), 'utf8');
    } catch (error) {
      if (esFicheroInexistente(error)) return undefined;
      throw error;
    }
    const meta = `<meta name="${META_TOKEN}" content="${escaparHtml(this.config.token)}">`;
    // Una función como reemplazo: el token no debe interpretarse como `$&`, `$1`...
    const conMeta = html.replace(
      /<head(\s[^>]*)?>/i,
      (cabecera) => `${cabecera}\n    ${meta}`,
    );
    // Sin `<head>` (no pasa con el build de Angular) el meta va al principio.
    return conMeta === html ? `${meta}\n${html}` : conMeta;
  }

  /**
   * Ruta, relativa a la carpeta del front, del fichero que pide `rutaUrl`
   * (la parte `path` de la URL, sin decodificar), o `undefined` si no es un
   * fichero que se pueda servir tal cual: no existe, es una carpeta, sale de
   * la carpeta del front (`..`), es un fichero oculto o es el propio
   * `index.html` (que solo se sirve con el token, ver `indexConToken`).
   */
  async ficheroEstatico(rutaUrl: string): Promise<string | undefined> {
    let decodificada: string;
    try {
      decodificada = decodeURIComponent(rutaUrl);
    } catch {
      return undefined;
    }
    if (decodificada.includes('\0') || decodificada.includes('\\')) {
      return undefined;
    }
    const segmentos = decodificada.split('/').filter((s) => s !== '');
    if (segmentos.some((s) => s.startsWith('.'))) return undefined;

    const raiz = resolve(this.config.front);
    const absoluta = resolve(raiz, ...segmentos);
    if (!absoluta.startsWith(raiz + sep)) return undefined;
    const relativa = relative(raiz, absoluta);
    if (relativa === 'index.html') return undefined;

    try {
      return (await stat(absoluta)).isFile() ? relativa : undefined;
    } catch {
      return undefined;
    }
  }

  /** Página que se sirve si el front no está compilado. */
  paginaSinFront(): string {
    const carpeta = escaparHtml(this.config.front);
    return `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8">
    <title>Falta compilar el front</title>
  </head>
  <body>
    <h1>Falta compilar el front</h1>
    <p>No hay un front compilado en <code>${carpeta}</code>. Compílalo con:</p>
    <pre>${COMANDO_COMPILAR_FRONT}</pre>
  </body>
</html>
`;
  }
}

function esFicheroInexistente(error: unknown): boolean {
  const codigo = (error as NodeJS.ErrnoException | undefined)?.code;
  return codigo === 'ENOENT' || codigo === 'ENOTDIR' || codigo === 'EISDIR';
}
