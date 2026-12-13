import {
  rutaDeActor,
  rutaDeCaso,
  rutaDeDiagrama,
  rutaDeEntidad,
  rutaDeEstados,
  rutaDePantalla,
  rutaDeReferencia,
  parametrosDeDetalle,
  rutaDeVista,
  parametrosDeReferencia,
} from './enlaces';

describe('rutaDeReferencia', () => {
  it.each([
    ['R-01', ['/requisitos', 'R-01']],
    ['VAL-04', ['/reglas', 'VAL-04']],
    ['RN-02', ['/reglas', 'RN-02']],
    ['RES-03', ['/reglas', 'RES-03']],
    ['CC-01', ['/reglas', 'CC-01']],
    ['RUI-07', ['/reglas', 'RUI-07']],
    ['CU-02', ['/casos', 'CU-02']],
    ['ESC-05', ['/casos', 'ESC-05']],
    ['P-03', ['/pantallas', 'P-03']],
    ['S-01', ['/pendiente', 'S-01']],
    ['Q-09', ['/pendiente', 'Q-09']],
  ])('%s lleva a %j', (id, ruta) => {
    expect(rutaDeReferencia(id)).toEqual(ruta);
  });

  it.each(['', 'X-01', 'ZZ-99', 'R01', 'R-1', 'R-001', 'r-01', 'R-01 ', ' R-01', 'Cuenta', 'R-', '-01'])('«%s» no es una referencia conocida', (id) => {
    expect(rutaDeReferencia(id)).toBeNull();
  });
});

describe('rutaDeReferencia y parametrosDeReferencia con la regla', () => {
  const resDeCampo = { tipo: 'RES' as const, entidad: 'Cliente', campo: 'dni' };
  const resDeEntidad = { tipo: 'RES' as const, entidad: 'Cliente' };

  it('una RES de campo lleva a su entidad y destaca su campo', () => {
    expect(rutaDeReferencia('RES-02', resDeCampo)).toEqual(['/entidades', 'Cliente']);
    expect(parametrosDeReferencia(resDeCampo)).toEqual({ campo: 'dni' });
  });

  it('una RES de entidad sigue yendo a /reglas/<id>, sin parámetros', () => {
    expect(rutaDeReferencia('RES-01', resDeEntidad)).toEqual(['/reglas', 'RES-01']);
    expect(parametrosDeReferencia(resDeEntidad)).toBeUndefined();
  });

  it('sin la regla (no se sabe cuál es) va a /reglas/<id>', () => {
    expect(rutaDeReferencia('RES-02')).toEqual(['/reglas', 'RES-02']);
    expect(parametrosDeReferencia(undefined)).toBeUndefined();
  });

  it('una regla de otro tipo con campo no cambia de destino', () => {
    const cc = { tipo: 'CC' as const, entidad: 'Cliente', campo: 'saldo' };
    expect(rutaDeReferencia('CC-01', cc)).toEqual(['/reglas', 'CC-01']);
    expect(parametrosDeReferencia(cc)).toBeUndefined();
  });

  it('un id que no es una referencia sigue sin ruta', () => {
    expect(rutaDeReferencia('X-01', resDeCampo)).toBeNull();
  });
});

describe('rutas de un artefacto', () => {
  it('rutaDeEntidad, rutaDeEstados, rutaDeActor y rutaDePantalla', () => {
    expect(rutaDeEntidad('Cuenta')).toEqual(['/entidades', 'Cuenta']);
    expect(rutaDeEstados('Cuenta')).toEqual(['/estados', 'Cuenta']);
    expect(rutaDeActor('Cliente')).toEqual(['/actores', 'Cliente']);
    expect(rutaDePantalla('P-04')).toEqual(['/pantallas', 'P-04']);
  });
});

describe('rutaDeCaso', () => {
  it('sin pestaña va al caso', () => {
    expect(rutaDeCaso('CU-04')).toEqual(['/casos', 'CU-04']);
  });

  it('con la pestaña «flujo» (la de por defecto) también', () => {
    expect(rutaDeCaso('CU-04', 'flujo')).toEqual(['/casos', 'CU-04']);
  });

  it('con la pestaña «escenarios» añade el segmento', () => {
    expect(rutaDeCaso('CU-04', 'escenarios')).toEqual(['/casos', 'CU-04', 'escenarios']);
  });
});

describe('rutaDeDiagrama', () => {
  it('sin segmento va a la lista de diagramas del tipo', () => {
    expect(rutaDeDiagrama('entidades')).toEqual(['/diagramas-entidades']);
    expect(rutaDeDiagrama('pantallas')).toEqual(['/diagramas-pantallas']);
  });

  it('con segmento añade el nombre o el id', () => {
    expect(rutaDeDiagrama('entidades', 'Cuenta')).toEqual(['/diagramas-entidades', 'Cuenta']);
    expect(rutaDeDiagrama('pantallas', 'P-01')).toEqual(['/diagramas-pantallas', 'P-01']);
  });

  it('un segmento vacío se trata como si no hubiera', () => {
    expect(rutaDeDiagrama('entidades', '')).toEqual(['/diagramas-entidades']);
  });
});

describe('parametrosDeDetalle', () => {
  it('en un diagrama de entidades el parámetro es «entidad»', () => {
    expect(parametrosDeDetalle('entidades', 'Cuenta')).toEqual({ entidad: 'Cuenta' });
  });

  it('en un diagrama de pantallas el parámetro es «pantalla»', () => {
    expect(parametrosDeDetalle('pantallas', 'P-03')).toEqual({ pantalla: 'P-03' });
  });
});

describe('rutaDeVista', () => {
  it('es la raíz seguida del id de la vista', () => {
    expect(rutaDeVista('progreso')).toEqual(['/', 'progreso']);
    expect(rutaDeVista('diagramas-pantallas')).toEqual(['/', 'diagramas-pantallas']);
  });
});
