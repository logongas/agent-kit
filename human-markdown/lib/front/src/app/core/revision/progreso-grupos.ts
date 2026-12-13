import { Especificacion } from '../spec/modelo';
import { claveDiagrama, IdVista } from './claves-vista';

/** Un tipo de artefacto de la vista Progreso: las claves que se cuentan y la vista a la que lleva. */
export interface TipoProgreso {
  nombre: string;
  vista: IdVista;
  claves: string[];
  /** Son supuestos y preguntas: se cuentan por si se han enviado, no por su check. */
  pendiente?: boolean;
}

export interface GrupoProgreso {
  nombre: string;
  tipos: TipoProgreso[];
}

/** Los grupos de la vista Progreso. Se descartan los tipos sin claves y los grupos sin tipos. */
export function gruposProgreso(m: Especificacion): GrupoProgreso[] {
  // Solo las reglas con clave de revisión: las RES de campo se revisan con su entidad.
  const reglas = (tipo: string) => m.reglas.filter((r) => r.tipo === tipo && m.revisables.has(r.id)).map((r) => r.id);
  const grupos: GrupoProgreso[] = [
    {
      nombre: 'Contexto',
      tipos: [
        {
          nombre: 'Contexto',
          vista: 'contexto',
          claves: ['seccion:Resumen', 'seccion:Problema'].filter((k) => m.revisables.has(k)),
        },
        { nombre: 'Actores', vista: 'actores', claves: m.actores.map((a) => `actor:${a.nombre}`) },
        { nombre: 'Requisitos', vista: 'requisitos', claves: m.requisitos.map((r) => r.id) },
      ],
    },
    {
      nombre: 'Entidades',
      tipos: [
        { nombre: 'Entidades', vista: 'entidades', claves: m.entidades.map((e) => `entidad:${e.nombre}`) },
        { nombre: 'Restricciones (RES)', vista: 'reglas', claves: reglas('RES') },
        { nombre: 'Campos calculados (CC)', vista: 'reglas', claves: reglas('CC') },
        {
          nombre: 'Operaciones',
          vista: 'entidades',
          claves: m.entidades.flatMap((e) => m.operacionesDe(e.nombre).map((a) => `accion:${a.key}`)),
        },
        { nombre: 'Validaciones (VAL)', vista: 'reglas', claves: reglas('VAL') },
        { nombre: 'Reglas de negocio (RN)', vista: 'reglas', claves: reglas('RN') },
        { nombre: 'Estados', vista: 'estados', claves: m.estados.map((st) => `estados:${st.entidad}`) },
        {
          nombre: 'Diagramas de entidades',
          vista: 'diagramas-entidades',
          claves: m.diagramasDe('entidades').map((d) => claveDiagrama('entidades', d)),
        },
      ],
    },
    {
      nombre: 'Pantallas',
      tipos: [
        { nombre: 'Pantallas', vista: 'pantallas', claves: m.pantallas.map((p) => p.id) },
        { nombre: 'Comportamiento de la vista (RUI)', vista: 'reglas', claves: reglas('RUI') },
        {
          nombre: 'Diagramas de pantallas',
          vista: 'diagramas-pantallas',
          claves: m.diagramasDe('pantallas').map((d) => claveDiagrama('pantallas', d)),
        },
      ],
    },
    {
      nombre: 'Casos de uso',
      tipos: [
        { nombre: 'Casos de uso', vista: 'casos', claves: m.casos.map((c) => c.id) },
        { nombre: 'Dibujos de flujo', vista: 'casos', claves: m.casos.map((c) => `flujo:${c.id}`) },
        { nombre: 'Escenarios', vista: 'casos', claves: m.escenarios.map((x) => x.id) },
      ],
    },
    {
      nombre: 'Pendiente',
      tipos: [
        {
          nombre: 'Supuestos y preguntas',
          vista: 'pendiente',
          claves: [...m.supuestos, ...m.preguntas].map((x) => x.id),
          pendiente: true,
        },
      ],
    },
  ];
  return grupos
    .map((g) => ({ ...g, tipos: g.tipos.filter((t) => t.claves.length) }))
    .filter((g) => g.tipos.length);
}
