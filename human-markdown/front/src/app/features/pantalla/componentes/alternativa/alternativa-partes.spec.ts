import { partesDeAlternativa } from './alternativa-partes';

describe('partesDeAlternativa', () => {
  it('sin «->» todo es la condición', () => {
    expect(partesDeAlternativa('Cancela la operación', 'P-01')).toEqual({ cond: 'Cancela la operación', res: '', mensajes: [], a: null });
  });

  it('separa la condición del resultado', () => {
    expect(partesDeAlternativa('IBAN incorrecto -> marca el campo', 'P-01')).toEqual({
      cond: 'IBAN incorrecto',
      res: 'marca el campo',
      mensajes: [],
      a: null,
    });
  });

  it('un destino distinto de la pantalla actual va en `a` y sale del resultado', () => {
    expect(partesDeAlternativa('Saldo insuficiente -> P-04 muestra un error', 'P-02')).toEqual({
      cond: 'Saldo insuficiente',
      res: 'muestra un error',
      mensajes: [],
      a: 'P-04',
    });
  });

  it('si el destino es la pantalla actual, a es null pero igualmente se quita del resultado', () => {
    expect(partesDeAlternativa('IBAN incorrecto -> P-04 marca el campo', 'P-04')).toEqual({
      cond: 'IBAN incorrecto',
      res: 'marca el campo',
      mensajes: [],
      a: null,
    });
  });

  it('los textos entre comillas son mensajes y se quitan del resultado junto con los dos puntos', () => {
    const p = partesDeAlternativa('IBAN incorrecto -> P-04 marca el campo: "El IBAN no es válido"', 'P-01');
    expect(p).toEqual({ cond: 'IBAN incorrecto', res: 'marca el campo', mensajes: ['El IBAN no es válido'], a: 'P-04' });
  });

  it('varios mensajes', () => {
    const p = partesDeAlternativa('Falla -> avisa "Uno" y luego "Dos"', 'P-01');
    expect(p.mensajes).toEqual(['Uno', 'Dos']);
    expect(p.res).toBe('avisa y luego');
  });

  it('solo mensaje, sin texto de resultado', () => {
    const p = partesDeAlternativa('Falla -> "Error grave"', 'P-01');
    expect(p).toEqual({ cond: 'Falla', res: '', mensajes: ['Error grave'], a: null });
  });

  it('solo un destino, sin resultado', () => {
    expect(partesDeAlternativa('Pulsa Cancelar -> P-01', 'P-03')).toEqual({ cond: 'Pulsa Cancelar', res: '', mensajes: [], a: 'P-01' });
  });

  it('solo reconoce el destino cuando está al principio del resultado', () => {
    const p = partesDeAlternativa('Falla -> vuelve a P-01 y avisa', 'P-03');
    expect(p.a).toBeNull();
    expect(p.res).toBe('vuelve a P-01 y avisa');
  });

  it('un segundo «->» se queda dentro del resultado', () => {
    const p = partesDeAlternativa('Falla -> P-02 muestra A -> B', 'P-01');
    expect(p.cond).toBe('Falla');
    expect(p.a).toBe('P-02');
    expect(p.res).toBe('muestra A -> B');
  });

  it('recorta los espacios de la condición', () => {
    expect(partesDeAlternativa('  Falla   ->  algo ', 'P-01')).toMatchObject({ cond: 'Falla', res: 'algo' });
  });

  it('texto vacío', () => {
    expect(partesDeAlternativa('', 'P-01')).toEqual({ cond: '', res: '', mensajes: [], a: null });
  });
});
