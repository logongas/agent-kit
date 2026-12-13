import { computed, inject, Injectable, Signal } from '@angular/core';

import { SpecService } from '../spec/spec.service';
import { PendienteService } from './pendiente.service';
import { GrupoProgreso, gruposProgreso, TipoProgreso } from './progreso-grupos';
import { Cuenta, RevisionService } from './revision.service';

export interface TipoContado extends TipoProgreso {
  cuenta: Cuenta;
}
export interface GrupoContado {
  nombre: string;
  tipos: TipoContado[];
  cuenta: Cuenta;
}

const VACIA: Cuenta = { ok: 0, cambio: 0, no: 0, total: 0, falta: 0 };

const sumar = (cuentas: Cuenta[]): Cuenta =>
  cuentas.reduce(
    (a, c) => ({ ok: a.ok + c.ok, cambio: a.cambio + c.cambio, no: a.no + c.no, total: a.total + c.total, falta: a.falta + c.falta }),
    VACIA,
  );

/** Recuento de lo revisado por tipos de artefacto y grupos, para la vista Progreso. */
@Injectable({ providedIn: 'root' })
export class ProgresoService {
  private readonly spec = inject(SpecService);
  private readonly revision = inject(RevisionService);
  private readonly pendiente = inject(PendienteService);

  readonly grupos: Signal<GrupoContado[]> = computed(() => {
    const m = this.spec.modelo();
    if (!m) return [];
    return gruposProgreso(m).map((g: GrupoProgreso) => {
      const tipos = g.tipos.map((t): TipoContado => ({ ...t, cuenta: this.contar(t) }));
      return { nombre: g.nombre, tipos, cuenta: sumar(tipos.map((t) => t.cuenta)) };
    });
  });

  readonly total: Signal<Cuenta> = computed(() => sumar(this.grupos().flatMap((g) => g.tipos.map((t) => t.cuenta))));

  private contar(t: TipoProgreso): Cuenta {
    if (!t.pendiente) return this.revision.cuenta(t.claves);
    const items = new Map(this.pendiente.items().map((x) => [x.id, x]));
    const c = { ok: 0, cambio: 0, no: 0, total: t.claves.length, falta: 0 };
    for (const id of t.claves) {
      const x = items.get(id);
      c[x && this.pendiente.enviado(x) ? 'ok' : 'no']++;
    }
    c.falta = c.cambio + c.no;
    return c;
  }
}
