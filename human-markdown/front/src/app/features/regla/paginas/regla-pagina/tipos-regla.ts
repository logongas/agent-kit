import { Especificacion, Regla } from '../../../../core/spec/modelo';
import { REGLA_TIPOS, TipoRegla } from '../../../../core/spec/referencias';

/** Un tipo de regla con su nombre y las reglas que tiene. */
export interface GrupoRegla {
  tipo: TipoRegla;
  nombre: string;
  reglas: Regla[];
}

const TIPOS: Record<TipoRegla, { nombre: string }> = {
  VAL: { nombre: 'Validaciones' },
  RN: { nombre: 'Reglas de negocio' },
  RES: { nombre: 'Restricciones' },
  CC: { nombre: 'Campos calculados' },
  RUI: { nombre: 'Reglas de pantalla' },
};

/** Los cinco tipos de regla, en orden, cada uno con sus reglas. */
export function gruposDeReglas(m: Especificacion): GrupoRegla[] {
  return REGLA_TIPOS.map((tipo) => ({ tipo, ...TIPOS[tipo], reglas: m.reglasDeTipo(tipo) }));
}

/** `id` es un tipo o un id de regla; devuelve el grupo activo (el primero si no se reconoce) y el id a destacar (el de la regla, o `null`). */
export function resolverGrupoRegla(m: Especificacion, id: string | null | undefined): { grupo: GrupoRegla; destacar: string | null } {
  const grupos = gruposDeReglas(m);
  const primero = { grupo: grupos[0], destacar: null };
  if (!id) return primero;

  const porTipo = grupos.find((g) => g.tipo === id);
  if (porTipo) return { grupo: porTipo, destacar: null };

  const grupo = grupos.find((g) => g.reglas.some((r) => r.id === id));
  return grupo ? { grupo, destacar: id } : primero;
}
