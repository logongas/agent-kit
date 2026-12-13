import { Injectable } from '@nestjs/common';
import type { ErrorObject } from 'ajv';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** `back/schema/spec.schema.json` (desde `src/conversion` o `dist/conversion`). */
export const RUTA_SCHEMA = resolve(
  import.meta.dirname,
  '..',
  '..',
  'schema',
  'spec.schema.json',
);

/** Valida un `spec.json` contra `schema/spec.schema.json` y da los errores legibles. */
@Injectable()
export class SpecValidatorService {
  private readonly validate;

  constructor() {
    const schema = JSON.parse(readFileSync(RUTA_SCHEMA, 'utf8')) as object;
    const ajv = new Ajv2020.default({
      allErrors: true,
      // El schema (de human-spec, sin tocar) usa `properties` sin `type` en
      // los `if/then` y los `allOf`: lo demás de strict sigue activo.
      strictTypes: false,
    });
    addFormats.default(ajv);
    this.validate = ajv.compile(schema);
  }

  /**
   * Devuelve un error por línea con el formato `ruta/en/el/json: mensaje`
   * (`(raíz)` si es del objeto entero). Sin errores, devuelve `[]`.
   */
  validar(json: unknown): string[] {
    if (this.validate(json)) return [];
    const errores = (this.validate.errors ?? [])
      // `if` solo envuelve al error de verdad, y el `pattern` de dentro de
      // `propertyNames` lo cuenta el propio error `propertyNames`.
      .filter(
        (e) => e.keyword !== 'if' && !e.schemaPath.includes('/propertyNames/'),
      )
      .map(formatearError);
    return [...new Set(errores)];
  }
}

/** De `/a/b~1c/0` a `a/b/c/0`. */
function rutaLegible(instancePath: string, extra?: string): string {
  const partes = instancePath
    .split('/')
    .slice(1)
    .map((p) => p.replaceAll('~1', '/').replaceAll('~0', '~'));
  if (extra !== undefined) partes.push(extra);
  return partes.length === 0 ? '(raíz)' : partes.join('/');
}

function formatearError(e: ErrorObject): string {
  const p = e.params as Record<string, unknown>;
  switch (e.keyword) {
    case 'required':
      return `${rutaLegible(e.instancePath, String(p.missingProperty))}: falta la clave obligatoria`;
    case 'additionalProperties':
      return `${rutaLegible(e.instancePath, String(p.additionalProperty))}: clave desconocida`;
    case 'unevaluatedProperties':
      return `${rutaLegible(e.instancePath, String(p.unevaluatedProperty))}: clave desconocida`;
    case 'type':
      return `${rutaLegible(e.instancePath)}: debe ser de tipo ${String(p.type)}`;
    case 'enum':
      return `${rutaLegible(e.instancePath)}: debe ser uno de ${(p.allowedValues as unknown[]).map((v) => JSON.stringify(v)).join(', ')}`;
    case 'const':
      return `${rutaLegible(e.instancePath)}: debe ser ${JSON.stringify(p.allowedValue)}`;
    case 'format':
      return `${rutaLegible(e.instancePath)}: no cumple el formato ${String(p.format)}${p.format === 'date' ? ' (AAAA-MM-DD)' : ''}`;
    case 'pattern':
      return `${rutaLegible(e.instancePath)}: no cumple el patrón ${String(p.pattern)}`;
    case 'propertyNames':
      return `${rutaLegible(e.instancePath, String(p.propertyName))}: nombre de clave no válido`;
    default:
      return `${rutaLegible(e.instancePath)}: ${e.message ?? 'no válido'}`;
  }
}
