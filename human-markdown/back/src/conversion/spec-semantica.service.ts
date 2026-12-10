/**
 * `SpecSemanticaService`: lo que el schema no puede ver de un `spec.md`. Trabaja
 * sobre el modelo intermedio de `parseSpec` (no sobre el JSON generado) para
 * poder dar la línea de `spec.md` de cada error. Comprueba:
 *
 * - **ids y nombres duplicados**: `R-nn`, `CU-nn`, `ESC-nn`, `P-nn` (en
 *   wireframes y en breadboards por separado), `S-nn`, `Q-nn`, las reglas (los
 *   ids son globales), entidades, actores, operaciones (`Entidad · Operación`),
 *   campos de una entidad y bloques `estados` de una misma entidad. Se señala la
 *   segunda aparición y el mensaje dice la línea de la primera.
 * - **referencias rotas**: `requisitos`, `puede` de un actor, `pantallas` y
 *   `actor` de un caso de uso, `caso` y `prueba` de un escenario, `-> P-nn`,
 *   `[VAL-nn]` y `[Entidad.Operación]` de los pasos, relaciones, entidad de una
 *   acción o de unos `estados`, items de los diagramas, destinos del breadboard
 *   y del wireframe, `datos:` y `sistema:` de un wireframe y el campo de un
 *   campo calculado (`CC`). El `campo:` de una `RES` tiene que ser un atributo de
 *   su entidad que no sea una relación (un campo `calculado` sí vale). El de una `VAL`
 *   no se comprueba: dice en qué campo del formulario sale el mensaje.
 * - **valores**: icono de actor, prioridad de requisito, tipo de escenario, tipo
 *   de campo (`texto(10`, `enum` sin valores…), cardinalidad de una relación,
 *   tipo de componente, formato de los ids, que el tipo de una regla case con su
 *   sitio (`VAL` bajo `valida:`, `RUI` bajo `ui:`…), que una `VAL` tenga mensaje
 *   y que los estados de un bloque `estados` coincidan con los valores de un
 *   campo `enum` de su entidad (sin contar mayúsculas ni tildes).
 * - **operaciones de pantalla**: que las operaciones que declara un wireframe
 *   (`lanza=` y `accion:`) existan y se permitan (sin `no:`), que un paso (de un
 *   caso de uso, una alternativa o un escenario) no dispare una operación con
 *   `no:` y que la pantalla en la que ocurre (`pantalla-del-paso.ts`) declare la
 *   operación que dispara. Esto último no se comprueba si la operación ya ha
 *   dado error, si no se sabe en qué pantalla ocurre (caso de uso sin
 *   pantallas) o si esa pantalla no tiene wireframe (solo breadboard).
 *
 * - **actores**: que toda operación que se permite tenga `actor` y que ese actor
 *   exista. Las que llevan `no:` con su motivo no se comprueban (un `no:` vacío
 *   cuenta como permitida). Ningún nombre es especial: lo que hace la aplicación
 *   sola lo hace un actor declarado.
 *
 * El `actor` de una operación o de un caso de uso vale si es un actor, sus
 * primeras palabras (`Cliente` para `Cliente particular`) o varios separados por
 * comas (`resolverActores`). En el de una operación, una coma de más no cuenta.
 *
 * Los parsers no validan nada de esto (solo lo estructural); `MarkdownToSpecService`
 * llama a `validar` cuando `parseSpec` no ha dado errores, porque sobre un
 * modelo parcial darían falsos positivos.
 */
import { Injectable } from '@nestjs/common';
import { normalizar, resolverActores } from './actores.js';
import type { AccionIntermedia } from './parser/bloques/accion.js';
import type { EntidadIntermedia } from './parser/bloques/entidad.js';
import { ErrorConversion, type ReglaIntermedia } from './parser/helpers.js';
import type { PasoIntermedio } from './parser/helpers.js';
import type { ModeloIntermedio } from './parser/parse-spec.js';
import {
  pantallasDeAlternativas,
  pantallasDeEscenario,
  pantallasDePasos,
} from './pantalla-del-paso.js';

const ICONOS = ['persona', 'empresa', 'sistema'];
const PRIORIDADES = ['imprescindible', 'deseable', 'fuera de alcance'];
/** Modificadores de un campo que ya no se interpretan (sin tildes) y qué escribir en su lugar. */
const MODIFICADORES_QUE_YA_NO_EXISTEN: Record<string, string> = {
  obligatorio: '`obligatorio` ya no es un modificador: escribe `requerido`',
  unico:
    '`único` es una restricción de entidad: escribe una `RES` sin `campo:`',
  autogenerado:
    '`autogenerado` ya no es un modificador: escribe `calculado` y una `CC` con `calculo: número consecutivo`',
};
const TIPOS_ESCENARIO = ['feliz', 'error', 'alternativa', 'pantalla'];
const TIPOS_CAMPO = [
  'entero',
  'decimal',
  'texto',
  'fecha',
  'fecha-hora',
  'booleano',
  'enum',
];
const TIPOS_COMPONENTE = [
  'titulo',
  'texto',
  'nota',
  'boton',
  'enlace',
  'campo',
  'area',
  'editor',
  'selector',
  'check',
  'dato',
  'tabla',
  'lista',
  'tarjeta',
  'imagen',
  'menu',
  'pestanas',
  'dialogo',
  'cola',
];
const TIPOS_REGLA = ['RES', 'CC', 'VAL', 'RN', 'RUI'];

const RE_ID_REQUISITO = /^R-\d{2}$/;
const RE_ID_PANTALLA = /^P-\d{2}$/;
const RE_ID_REGLA = /^(?:RES|CC|VAL|RN|RUI)-\d{2}$/;
const RE_CARDINALIDAD = /^(\d+|N)(\.\.(\d+|N))?$/;
const RE_NOMBRE_ENTIDAD = /^[A-ZÁÉÍÓÚÑ][A-Za-zÁÉÍÓÚÑáéíóúñ0-9]*$/;
const RE_NOMBRE_CAMPO = /^[a-zA-Z][a-zA-Z0-9]*$/;
const RE_VALOR_ENUM = /^[A-Z][A-Z0-9_]*$/;
const RE_TIPO_CAMPO = /^([\w-]+)(?:\((.*)\))?$/;

/** Valores de un tipo `enum(A, B)` tal cual están escritos; `null` si el tipo no es un enum con paréntesis. */
const valoresEnum = (tipo: string): string[] | null => {
  const m = tipo.match(/^enum\((.*)\)$/);
  return m ? m[1].split(',').map((v) => v.trim()) : null;
};

/** Texto de una lista de valores permitidos: `«a», «b» o «c»`. */
const o = (valores: string[]): string =>
  valores.length < 2
    ? valores.map((v) => `«${v}»`).join('')
    : `${valores
        .slice(0, -1)
        .map((v) => `«${v}»`)
        .join(', ')} o «${valores[valores.length - 1]}»`;

/** Dónde vive cada tipo de regla en `spec.md`, para los mensajes. */
const SITIO_REGLA: Record<string, string> = {
  RES: 'restricciones:',
  CC: 'calculados:',
  VAL: 'valida:',
  RN: 'hace:',
  RUI: 'ui:',
};

/** Una regla con el sitio donde está escrita. */
interface ReglaEnSitio {
  regla: ReglaIntermedia;
  /** Tipo de regla que admite ese sitio. */
  esperado: string;
  /** Dónde está, para el mensaje (`la entidad Cuenta`). */
  donde: string;
}

@Injectable()
export class SpecSemanticaService {
  /**
   * Valida el contenido de un modelo intermedio.
   *
   * @param m Salida de `parseSpec` sin errores.
   * @returns Los errores con su línea de `spec.md`, ordenados por línea (los de
   *   una misma línea, en el orden en que se encuentran); `[]` si todo está bien.
   */
  validar(m: ModeloIntermedio): ErrorConversion[] {
    const errores: ErrorConversion[] = [];
    const error = (linea: number, mensaje: string) =>
      errores.push(new ErrorConversion(linea, mensaje));

    /**
     * Marca como error cada elemento cuya clave ya ha salido antes.
     * @param primeras Líneas de las primeras apariciones; se comparte entre llamadas para ids globales.
     */
    const duplicados = <T>(
      items: T[],
      clave: (x: T) => string,
      linea: (x: T) => number,
      mensaje: (x: T, lineaPrimera: number) => string,
      primeras = new Map<string, number>(),
    ) => {
      for (const x of items) {
        const k = clave(x);
        const primera = primeras.get(k);
        if (primera === undefined) primeras.set(k, linea(x));
        else error(linea(x), mensaje(x, primera));
      }
    };

    // Lo que existe, para las referencias
    const requisitos = new Set(m.requisitos.map((r) => r.id));
    const casos = new Set(m.casos.map((c) => c.id));
    const pantallas = new Set([
      ...m.pantallas.map((p) => p.id),
      ...m.breadboard.map((p) => p.id),
    ]);
    const entidades = new Map(m.entidades.map((e) => [e.nombre, e]));
    const acciones = new Set(m.acciones.map((a) => a.key));
    const noPermitidas = new Set(
      m.acciones.filter((a) => a.no !== undefined).map((a) => a.key),
    );
    /** Operaciones (`E.Op`) que declara cada pantalla con wireframe. */
    const declaradasEn = new Map<string, Set<string>>();
    for (const p of m.pantallas) {
      const ops = declaradasEn.get(p.id) ?? new Set<string>();
      for (const a of p.acciones) ops.add(`${a.entidad}.${a.nombre}`);
      declaradasEn.set(p.id, ops);
    }
    const actoresDeclarados = m.actores.map((a) => a.nombre);
    const nombresActor = actoresDeclarados.map(normalizar);

    const reglasEnSitio: ReglaEnSitio[] = [
      ...m.entidades.flatMap((e) => [
        ...e.restricciones.map((regla) =>
          enSitio(regla, 'RES', `la entidad ${e.nombre}`),
        ),
        ...e.calculados.map((regla) =>
          enSitio(regla, 'CC', `la entidad ${e.nombre}`),
        ),
      ]),
      ...m.acciones.flatMap((a) => [
        ...a.valida.map((regla) =>
          enSitio(regla, 'VAL', `la operación ${a.entidad} · ${a.nombre}`),
        ),
        ...a.hace.map((regla) =>
          enSitio(regla, 'RN', `la operación ${a.entidad} · ${a.nombre}`),
        ),
      ]),
      ...m.pantallas.flatMap((p) =>
        p.ui.map((regla) => enSitio(regla, 'RUI', `la pantalla ${p.id}`)),
      ),
    ];
    const reglas = new Set(reglasEnSitio.map((r) => r.regla.id));

    /** Referencias a requisitos de `donde` (`el caso de uso CU-01`). */
    const refRequisitos = (ids: string[], linea: number, donde: string) => {
      for (const id of ids)
        if (!requisitos.has(id))
          error(linea, `${donde} cita el requisito ${id}, que no existe`);
    };

    /** Un id de regla citado desde `donde` (`prueba:` de un escenario, `[VAL-nn]` de un paso). */
    const refRegla = (id: string, linea: number, donde: string) => {
      if (!RE_ID_REGLA.test(id))
        error(
          linea,
          `${donde} cita «${id}», que no es una regla (se espera ${TIPOS_REGLA.map((t) => `${t}-nn`).join(', ')})`,
        );
      else if (!reglas.has(id))
        error(linea, `${donde} cita la regla ${id}, que no existe`);
    };

    const refPantalla = (id: string, linea: number, donde: string) => {
      if (!pantallas.has(id))
        error(
          linea,
          `${donde} apunta a la pantalla ${id}, que no existe (no hay ningún wireframe ni breadboard con ese id)`,
        );
    };

    const refEntidad = (nombre: string, linea: number, donde: string) => {
      if (!entidades.has(nombre))
        error(linea, `${donde} cita la entidad ${nombre}, que no existe`);
    };

    /**
     * Que exista la operación `E.Op` que cita `quien` (con `que`: `dispara
     * [E.Op]`, `declara E.Op`) y que se permita (sin `no:`). Da el primer error
     * que encuentra; `true` si no hay ninguno.
     */
    const refOperacion = (
      entidad: string,
      nombre: string,
      linea: number,
      quien: string,
      que: string,
    ): boolean => {
      if (!entidades.has(entidad))
        error(linea, `${quien} ${que}, pero la entidad ${entidad} no existe`);
      else if (!acciones.has(`${entidad}.${nombre}`))
        error(
          linea,
          `${quien} ${que}, pero la entidad ${entidad} no tiene la operación «${nombre}» (falta su bloque accion «${entidad} · ${nombre}»)`,
        );
      else if (noPermitidas.has(`${entidad}.${nombre}`))
        error(linea, `${quien} ${que}, pero esa operación no se permite`);
      else return true;
      return false;
    };

    /**
     * Paso de un caso de uso o de un escenario. Si su operación existe y se
     * permite, comprueba que la declare la pantalla en la que ocurre
     * (`ocurreEn`), salvo que no se sepa o que esa pantalla no tenga wireframe.
     */
    const validarPaso = (
      p: PasoIntermedio,
      sujeto: string,
      donde: string,
      ocurreEn: string | null,
    ) => {
      const quien = `${sujeto} ${donde}`;
      if (p.screen) refPantalla(p.screen, p.linea, quien);
      for (const id of p.rules) refRegla(id, p.linea, quien);
      if (p.accion) {
        const { entidad, nombre } = p.accion;
        const op = `${entidad}.${nombre}`;
        const declaradas = ocurreEn ? declaradasEn.get(ocurreEn) : undefined;
        if (
          refOperacion(entidad, nombre, p.linea, quien, `dispara [${op}]`) &&
          declaradas &&
          !declaradas.has(op)
        )
          error(
            p.linea,
            `${quien} dispara [${op}] en ${ocurreEn}, pero ${ocurreEn} no la declara (añade lanza=${op} a un componente o una línea «accion: ${op} · cuándo» en su wireframe)`,
          );
      }
    };

    // ---- Duplicados globales -------------------------------------------------
    duplicados(
      m.requisitos,
      (r) => r.id,
      (r) => r.linea,
      (r, l) => `El requisito ${r.id} está repetido (ya sale en la línea ${l})`,
    );
    duplicados(
      m.casos,
      (c) => c.id,
      (c) => c.linea,
      (c, l) =>
        `El caso de uso ${c.id} está repetido (ya sale en la línea ${l})`,
    );
    duplicados(
      m.escenarios,
      (e) => e.id,
      (e) => e.linea,
      (e, l) => `El escenario ${e.id} está repetido (ya sale en la línea ${l})`,
    );
    duplicados(
      m.pantallas,
      (p) => p.id,
      (p) => p.linea,
      (p, l) =>
        `La pantalla ${p.id} está repetida en los wireframes (ya sale en la línea ${l})`,
    );
    duplicados(
      m.breadboard,
      (p) => p.id,
      (p) => p.linea,
      (p, l) =>
        `La pantalla ${p.id} está repetida en el breadboard (ya sale en la línea ${l})`,
    );
    duplicados(
      m.supuestos,
      (x) => x.id,
      (x) => x.linea,
      (x, l) => `El supuesto ${x.id} está repetido (ya sale en la línea ${l})`,
    );
    duplicados(
      m.preguntas,
      (x) => x.id,
      (x) => x.linea,
      (x, l) => `La pregunta ${x.id} está repetida (ya sale en la línea ${l})`,
    );
    duplicados(
      reglasEnSitio,
      (r) => r.regla.id,
      (r) => r.regla.linea,
      (r, l) =>
        `La regla ${r.regla.id} está repetida (ya sale en la línea ${l}): los ids de regla son únicos en toda la spec`,
    );
    duplicados(
      m.entidades,
      (e) => e.nombre,
      (e) => e.linea,
      (e, l) =>
        `La entidad ${e.nombre} está repetida (ya sale en la línea ${l})`,
    );
    duplicados(
      m.actores,
      (a) => normalizar(a.nombre),
      (a) => a.linea,
      (a, l) => `El actor ${a.nombre} está repetido (ya sale en la línea ${l})`,
    );
    duplicados(
      m.acciones,
      (a) => a.key,
      (a) => a.linea,
      (a, l) =>
        `La operación ${a.entidad} · ${a.nombre} está repetida (ya sale en la línea ${l})`,
    );
    duplicados(
      m.estados,
      (s) => s.entidad,
      (s) => s.linea,
      (s, l) =>
        `La entidad ${s.entidad} tiene dos bloques estados (el primero está en la línea ${l})`,
    );

    // ---- Actores ---------------------------------------------------------------
    for (const a of m.actores) {
      if (!ICONOS.includes(a.icono))
        error(
          a.lineaIcono ?? a.linea,
          `El icono «${a.icono}» del actor ${a.nombre} no es válido (usa ${o(ICONOS)})`,
        );
      for (const id of a.puede)
        if (!casos.has(id))
          error(
            a.lineaPuede ?? a.linea,
            `El actor ${a.nombre} puede hacer el caso de uso ${id}, que no existe`,
          );
    }

    // ---- Requisitos, supuestos y preguntas ---------------------------------------
    for (const r of m.requisitos) {
      if (!RE_ID_REQUISITO.test(r.id))
        error(
          r.linea,
          `El id «${r.id}» del requisito no es válido: se espera R-nn con dos dígitos`,
        );
      if (!PRIORIDADES.includes(r.prioridad))
        error(
          r.linea,
          `La prioridad «${r.prioridad}» del requisito ${r.id} no es válida (usa ${o(PRIORIDADES)})`,
        );
    }
    for (const x of m.supuestos)
      if (!/^S-\d{2}$/.test(x.id))
        error(
          x.linea,
          `El id «${x.id}» del supuesto no es válido: se espera S-nn con dos dígitos`,
        );
    for (const x of m.preguntas)
      if (!/^Q-\d{2}$/.test(x.id))
        error(
          x.linea,
          `El id «${x.id}» de la pregunta no es válido: se espera Q-nn con dos dígitos`,
        );

    // ---- Entidades ---------------------------------------------------------------
    for (const e of m.entidades) {
      if (!RE_NOMBRE_ENTIDAD.test(e.nombre))
        error(
          e.linea,
          `El nombre de entidad «${e.nombre}» no es válido: empieza por mayúscula y solo lleva letras y dígitos (sin espacios)`,
        );
      duplicados(
        e.campos,
        (c) => c.nombre,
        (c) => c.linea,
        (c, l) =>
          `El campo «${c.nombre}» de la entidad ${e.nombre} está repetido (ya sale en la línea ${l})`,
      );
      for (const c of e.campos) validarCampo(c, e);
      for (const r of e.relaciones) {
        refEntidad(
          r.destino,
          r.linea,
          `La relación «${r.verbo} ${r.card} ${r.destino}» de la entidad ${e.nombre}`,
        );
        if (!RE_CARDINALIDAD.test(r.card))
          error(
            r.linea,
            `La cardinalidad «${r.card}» de la relación «${r.verbo} ${r.card} ${r.destino}» de la entidad ${e.nombre} no es válida (p. ej. 1, 0..1, 0..N, 1..2)`,
          );
      }
    }

    /** Un campo de entidad: nombre, tipo, argumento del tipo y modificadores que ya no existen. */
    function validarCampo(
      c: EntidadIntermedia['campos'][number],
      e: EntidadIntermedia,
    ) {
      const campo = `El campo «${c.nombre}» de la entidad ${e.nombre}`;
      for (const m of c.mods) {
        const sinTildes = m.normalize('NFD').replace(/[̀-ͯ]/g, '');
        const mensaje = MODIFICADORES_QUE_YA_NO_EXISTEN[sinTildes];
        if (mensaje) error(c.linea, `${campo}: ${mensaje}`);
      }
      if (!RE_NOMBRE_CAMPO.test(c.nombre))
        error(
          c.linea,
          `${campo} no tiene un nombre válido: empieza por letra y solo lleva letras y dígitos`,
        );
      const t = c.tipo.match(RE_TIPO_CAMPO);
      if (!t)
        error(
          c.linea,
          `${campo} tiene el tipo «${c.tipo}» mal formado (se espera «tipo» o «tipo(argumento)», p. ej. «texto(24)»)`,
        );
      else if (!TIPOS_CAMPO.includes(t[1]))
        error(
          c.linea,
          `${campo} tiene el tipo «${t[1]}», que no existe (usa ${o(TIPOS_CAMPO)})`,
        );
      else if (t[1] === 'enum') {
        const valores = valoresEnum(c.tipo);
        if (!valores || valores.every((v) => !v))
          error(
            c.linea,
            `${campo} es un enum sin valores (se espera «enum(A, B)»)`,
          );
        else {
          for (const v of valores)
            if (!RE_VALOR_ENUM.test(v))
              error(
                c.linea,
                `${campo} tiene el valor de enum «${v}», que no es válido: va en mayúsculas, con dígitos o guiones bajos (p. ej. «PENDIENTE»)`,
              );
          duplicados(
            valores,
            (v) => v,
            () => c.linea,
            (v) => `${campo} repite el valor de enum «${v}»`,
          );
        }
      } else if (t[2] !== undefined && !/^[1-9]\d*$/.test(t[2].trim()))
        error(
          c.linea,
          `${campo} tiene el tipo «${c.tipo}» con un argumento que no es un número entero mayor que 0`,
        );
    }

    // ---- Reglas ------------------------------------------------------------------
    for (const { regla: r, esperado, donde } of reglasEnSitio) {
      if (r.tipo !== esperado)
        error(
          r.linea,
          `La regla ${r.id} está en «${SITIO_REGLA[esperado]}» de ${donde}, que solo admite reglas ${esperado} (${esperado}-nn)`,
        );
      else if (!RE_ID_REGLA.test(r.id))
        error(
          r.linea,
          `El id «${r.id}» de la regla de ${donde} no es válido: se espera ${esperado}-nn con dos dígitos`,
        );
      if (!r.texto)
        error(
          r.linea,
          `La regla ${r.id} de ${donde} no tiene texto (se escribe «${r.id} · texto»)`,
        );
      if (esperado === 'VAL' && r.tipo === 'VAL' && !r.mensaje)
        error(
          r.linea,
          `La validación ${r.id} de ${donde} no tiene «mensaje:», que es obligatorio`,
        );
      refRequisitos(
        r.requisitos,
        r.lineaRequisitos ?? r.linea,
        `La regla ${r.id}`,
      );
      const entidad = r.entidad ? entidades.get(r.entidad) : undefined;
      if (
        entidad &&
        r.tipo === 'CC' &&
        r.texto &&
        !entidad.campos.some((c) => c.nombre === r.texto)
      )
        error(
          r.linea,
          `La regla ${r.id} cita el campo «${r.texto}», que la entidad ${entidad.nombre} no tiene`,
        );
      // El `campo:` de una RES es un atributo de su entidad; el de una VAL no se comprueba
      if (entidad && esperado === 'RES' && r.tipo === 'RES' && r.campo) {
        const nombre = r.campo;
        const atributo = entidad.campos.find((c) => c.nombre === nombre);
        if (!atributo) {
          const esRelacion = entidad.relaciones.some(
            (rel) => rel.verbo === nombre || rel.destino === nombre,
          );
          error(
            r.linea,
            esRelacion
              ? `La restricción ${r.id} tiene el campo «${nombre}», que es una relación de la entidad ${entidad.nombre}, no un atributo: una regla sobre una relación es de entidad, quita el \`campo:\``
              : `La restricción ${r.id} tiene el campo «${nombre}», que la entidad ${entidad.nombre} no tiene`,
          );
        }
      }
    }

    // ---- Acciones ----------------------------------------------------------------
    for (const a of m.acciones) {
      const donde = `La operación ${a.entidad} · ${a.nombre}`;
      refEntidad(a.entidad, a.linea, donde);
      refRequisitos(a.requisitos, a.lineaRequisitos ?? a.linea, donde);
      // Un `no:` sin motivo no cuenta, como al armar el JSON
      if (!a.no) validarActor(a, donde);
    }

    /** El actor de una operación que se permite: tiene que haberlo y existir. */
    function validarActor(a: AccionIntermedia, donde: string) {
      // Sin los trozos vacíos que deja una coma de más
      const trozos = a.actor.split(',').filter((t) => t.trim());
      if (!trozos.length) {
        error(
          a.linea,
          `${donde} no tiene actor (toda operación que se permite lo lleva)`,
        );
        return;
      }
      const { noExisten } = resolverActores(trozos.join(), actoresDeclarados);
      if (noExisten.length)
        error(
          a.lineaActor ?? a.linea,
          `${donde} tiene como actor «${noExisten.join(', ')}», que no existe (no hay ningún bloque actor con ese nombre)`,
        );
    }

    // ---- Estados -----------------------------------------------------------------
    for (const s of m.estados) {
      const entidad = entidades.get(s.entidad);
      if (!entidad) {
        refEntidad(s.entidad, s.linea, 'El bloque estados');
        continue;
      }
      const estados = [
        ...new Map(
          s.trans
            .flatMap((t) => [t.from, t.to])
            .filter((x) => x !== '[*]')
            .map((x) => [normalizar(x), x]),
        ).values(),
      ];
      const clave = (vs: string[]) =>
        [...new Set(vs.map(normalizar))].sort().join();
      const coincide = entidad.campos.some((c) => {
        const v = valoresEnum(c.tipo);
        return v !== null && clave(v) === clave(estados);
      });
      if (!coincide)
        error(
          s.linea,
          `Los estados de ${s.entidad} (${estados.join(', ')}) no coinciden con los valores de ningún campo enum de la entidad: tiene que haber uno con esos mismos valores (sin contar mayúsculas ni tildes)`,
        );
    }

    // ---- Casos de uso y escenarios -------------------------------------------------
    for (const c of m.casos) {
      const donde = `El caso de uso ${c.id}`;
      refRequisitos(c.requisitos, c.lineaRequisitos ?? c.linea, donde);
      for (const id of c.pantallas)
        if (!pantallas.has(id))
          error(
            c.lineaPantallas ?? c.linea,
            `${donde} cita la pantalla ${id}, que no existe (no hay ningún wireframe ni breadboard con ese id)`,
          );
      if (
        c.actor &&
        resolverActores(c.actor, actoresDeclarados).noExisten.length
      )
        error(
          c.lineaActor ?? c.linea,
          `${donde} tiene como actor «${c.actor}», que no existe (no hay ningún bloque actor con ese nombre)`,
        );
      const enPasos = pantallasDePasos(c);
      c.pasos.forEach((p, i) =>
        validarPaso(
          p,
          `El paso ${p.n.replace(/a$/, '')}`,
          `del caso de uso ${c.id}`,
          enPasos[i],
        ),
      );
      const enAlternativas = pantallasDeAlternativas(c);
      c.alternativas.forEach((p, i) =>
        validarPaso(
          p,
          `La alternativa ${p.n}`,
          `del caso de uso ${c.id}`,
          enAlternativas[i],
        ),
      );
    }

    for (const e of m.escenarios) {
      const donde = `El escenario ${e.id}`;
      if (!casos.has(e.caso))
        error(
          e.lineaCaso,
          `${donde} es del caso de uso ${e.caso}, que no existe`,
        );
      if (!TIPOS_ESCENARIO.includes(e.tipo))
        error(
          e.lineaTipo ?? e.linea,
          `El tipo «${e.tipo}» del escenario ${e.id} no es válido (usa ${o(TIPOS_ESCENARIO)})`,
        );
      for (const id of e.prueba)
        refRegla(id, e.lineaPrueba ?? e.linea, `${donde} (prueba)`);
      const enPasos = pantallasDeEscenario(
        m.casos.find((c) => c.id === e.caso),
        e,
      );
      e.pasos.forEach((p, i) =>
        validarPaso(p, `El paso ${p.n}`, `del escenario ${e.id}`, enPasos[i]),
      );
      for (const p of e.espera)
        validarPaso(p, 'Una línea de «espera»', `del escenario ${e.id}`, null);
    }

    // ---- Diagramas -----------------------------------------------------------------
    for (const d of m.diagramas.entidades) {
      const donde = `El diagrama «${d.nombre}»`;
      d.items.forEach((nombre, i) =>
        refEntidad(nombre, d.lineasItems[i], donde),
      );
      duplicados(
        d.items.map((nombre, i) => ({ nombre, linea: d.lineasItems[i] })),
        (x) => x.nombre,
        (x) => x.linea,
        (x, l) =>
          `${donde} repite la entidad ${x.nombre} (ya sale en la línea ${l})`,
      );
    }
    for (const d of m.diagramas.pantallas) {
      const donde = `El diagrama «${d.nombre}»`;
      d.items.forEach((id, i) => {
        if (!RE_ID_PANTALLA.test(id))
          error(
            d.lineasItems[i],
            `${donde} tiene «${id}», que no es una pantalla (se espera «P-nn» o «P-nn Nombre»)`,
          );
        else refPantalla(id, d.lineasItems[i], donde);
      });
      duplicados(
        d.items.map((id, i) => ({ id, linea: d.lineasItems[i] })),
        (x) => x.id,
        (x) => x.linea,
        (x, l) =>
          `${donde} repite la pantalla ${x.id} (ya sale en la línea ${l})`,
      );
    }

    // ---- Breadboard y wireframes -----------------------------------------------------
    for (const p of m.breadboard)
      for (const aff of p.affs)
        if (aff.destino)
          refPantalla(
            aff.destino,
            aff.linea,
            `La affordance [${aff.nombre}] de la pantalla ${p.id} del breadboard`,
          );

    for (const p of m.pantallas) {
      const donde = `La pantalla ${p.id}`;
      for (const nombre of p.datos)
        refEntidad(nombre, p.lineaDatos ?? p.linea, `${donde} (datos:)`);
      if (p.sistema !== null && !nombresActor.includes(normalizar(p.sistema)))
        error(
          p.lineaSistema ?? p.linea,
          `${donde} es la cola del actor «${p.sistema}» (sistema:), que no existe`,
        );
      // Con pestañas `filas` trae las comunes y las de la primera: no se repiten
      const filas = [
        ...(p.filasComunes ?? p.filas),
        ...p.pestanas.flatMap((t) => t.filas),
      ];
      for (const fila of filas)
        for (const col of fila)
          for (const comp of col) {
            if (!TIPOS_COMPONENTE.includes(comp.tipo))
              error(
                comp.linea,
                `${donde} tiene un componente «${comp.tipo}», que no existe (usa ${TIPOS_COMPONENTE.map((t) => `«${t}»`).join(', ')})`,
              );
            if (comp.destino)
              refPantalla(
                comp.destino,
                comp.linea,
                `El componente [${comp.tipo}] de la pantalla ${p.id}`,
              );
          }
      for (const a of p.acciones)
        refOperacion(
          a.entidad,
          a.nombre,
          a.linea,
          donde,
          `declara ${a.entidad}.${a.nombre}`,
        );
    }

    return errores
      .map((e, i) => ({ e, i }))
      .sort((a, b) => a.e.linea - b.e.linea || a.i - b.i)
      .map((x) => x.e);
  }
}

const enSitio = (
  regla: ReglaIntermedia,
  esperado: string,
  donde: string,
): ReglaEnSitio => ({ regla, esperado, donde });
