import { SpecJson } from '../../../../api/spec/spec.model';
import { Especificacion } from '../../../../core/spec/modelo';
import { gruposDePrioridad, resolverPrioridad } from './prioridades';

const json: SpecJson = {
  formato: 'human-spec/spec@1',
  meta: { proyecto: 'Banco', modulo: 'Cuentas' },
  titulo: 'Banco',
  resumen: '',
  problema: '',
  actores: [],
  requisitos: [
    { id: 'R-01', texto: 'Abrir cuentas', prioridad: 'imprescindible' },
    { id: 'R-02', texto: 'Cerrar cuentas', prioridad: 'imprescindible' },
    { id: 'R-03', texto: 'Notificar', prioridad: 'deseable' },
    { id: 'R-04', texto: 'Pagar con móvil', prioridad: 'fuera de alcance' },
  ],
  datos: { entidades: [] },
  casosUso: [],
  pantallas: { lista: [] },
};

const sinDeseables: SpecJson = { ...json, requisitos: json.requisitos.filter((r) => r.prioridad !== 'deseable') };

describe('gruposDePrioridad', () => {
  const m = new Especificacion(json);

  it('devuelve siempre los tres grupos, en el orden imprescindible, deseable, fuera de alcance', () => {
    expect(gruposDePrioridad(m).map((g) => g.clave)).toEqual(['imprescindible', 'deseable', 'fuera-de-alcance']);
  });

  it('los nombres y las descripciones son los de la lista', () => {
    const grupos = gruposDePrioridad(m);
    expect(grupos.map((g) => g.nombre)).toEqual(['Imprescindibles', 'Deseables', 'Fuera de alcance']);
    expect(grupos.map((g) => g.que)).toEqual(['tienen que estar cubiertos', 'se hacen si da tiempo', 'no se hacen en esta versión']);
  });

  it('la prioridad de «fuera-de-alcance» es «fuera de alcance» (la del requisito)', () => {
    expect(gruposDePrioridad(m)[2].prioridad).toBe('fuera de alcance');
  });

  it('reparte cada requisito en el grupo de su prioridad, conservando el orden', () => {
    const grupos = gruposDePrioridad(m);
    expect(grupos[0].requisitos.map((r) => r.id)).toEqual(['R-01', 'R-02']);
    expect(grupos[1].requisitos.map((r) => r.id)).toEqual(['R-03']);
    expect(grupos[2].requisitos.map((r) => r.id)).toEqual(['R-04']);
  });

  it('un grupo sin requisitos sigue existiendo, vacío', () => {
    const grupos = gruposDePrioridad(new Especificacion(sinDeseables));
    expect(grupos.length).toBe(3);
    expect(grupos[1].requisitos).toEqual([]);
  });
});

describe('resolverPrioridad', () => {
  const m = new Especificacion(json);

  it('una clave de grupo elige ese grupo y no destaca nada', () => {
    const r = resolverPrioridad(m, 'deseable');
    expect(r.grupo.clave).toBe('deseable');
    expect(r.destacar).toBeNull();
  });

  it('la clave «fuera-de-alcance» elige el grupo de fuera de alcance', () => {
    expect(resolverPrioridad(m, 'fuera-de-alcance').grupo.clave).toBe('fuera-de-alcance');
  });

  it('un R-nn elige el grupo de su prioridad y lo destaca', () => {
    const r = resolverPrioridad(m, 'R-04');
    expect(r.grupo.clave).toBe('fuera-de-alcance');
    expect(r.destacar).toBe('R-04');
  });

  it('un R-nn de imprescindible elige imprescindible y lo destaca', () => {
    const r = resolverPrioridad(m, 'R-02');
    expect(r.grupo.clave).toBe('imprescindible');
    expect(r.destacar).toBe('R-02');
  });

  it('un id desconocido elige el primer grupo y no destaca nada', () => {
    const r = resolverPrioridad(m, 'R-99');
    expect(r.grupo.clave).toBe('imprescindible');
    expect(r.destacar).toBeNull();
  });

  it('undefined elige el primer grupo y no destaca nada', () => {
    const r = resolverPrioridad(m, undefined);
    expect(r.grupo.clave).toBe('imprescindible');
    expect(r.destacar).toBeNull();
  });

  it('null y la cadena vacía eligen el primer grupo', () => {
    expect(resolverPrioridad(m, null).grupo.clave).toBe('imprescindible');
    expect(resolverPrioridad(m, '').grupo.clave).toBe('imprescindible');
    expect(resolverPrioridad(m, '').destacar).toBeNull();
  });

  it('el grupo devuelto trae sus requisitos', () => {
    expect(resolverPrioridad(m, 'imprescindible').grupo.requisitos.map((r) => r.id)).toEqual(['R-01', 'R-02']);
  });
});
