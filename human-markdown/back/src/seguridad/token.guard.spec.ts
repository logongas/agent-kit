import { type ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ArranqueConfig } from '../config/arranque.config.js';
import { Publico } from './publico.decorator.js';
import { TokenGuard } from './token.guard.js';

const TOKEN = 'a'.repeat(64);

const guard = new TokenGuard(
  new ArranqueConfig('/tmp/spec.json', 'w1:p1', 3000, TOKEN, '/f'),
  new Reflector(),
);

class RutasPrueba {
  protegida() {}

  @Publico()
  publica() {}
}

@Publico()
class ControllerPublico {
  cualquiera() {}
}

function contexto(
  cabecera: string | undefined,
  clase: new () => object,
  metodo: string,
): ExecutionContext {
  const req = {
    header: (n: string) => (n === 'x-hm-token' ? cabecera : undefined),
  };
  return {
    switchToHttp: () => ({ getRequest: () => req }),
    getHandler: () => (clase.prototype as Record<string, () => void>)[metodo],
    getClass: () => clase,
  } as unknown as ExecutionContext;
}

describe('TokenGuard', () => {
  it('deja pasar con el token del arranque', () => {
    expect(guard.canActivate(contexto(TOKEN, RutasPrueba, 'protegida'))).toBe(
      true,
    );
  });

  it.each([
    ['sin cabecera', undefined],
    ['cabecera vacía', ''],
    ['token distinto de la misma longitud', 'b'.repeat(64)],
    ['token que solo difiere en el último carácter', `${'a'.repeat(63)}b`],
    ['token más corto (prefijo del bueno)', TOKEN.slice(0, 63)],
    ['token más largo (el bueno y algo más)', `${TOKEN}a`],
    ['el bueno con espacios', ` ${TOKEN} `],
  ])('responde 401 con %s', (_nombre, cabecera) => {
    const ejecutar = () =>
      guard.canActivate(contexto(cabecera, RutasPrueba, 'protegida'));

    expect(ejecutar).toThrow(UnauthorizedException);
    expect(ejecutar).toThrow('Falta el token o no es válido');
  });

  it('no exige el token a una ruta marcada con @Publico()', () => {
    expect(guard.canActivate(contexto(undefined, RutasPrueba, 'publica'))).toBe(
      true,
    );
  });

  it('no exige el token a un controller marcado con @Publico()', () => {
    expect(
      guard.canActivate(contexto(undefined, ControllerPublico, 'cualquiera')),
    ).toBe(true);
  });

  it('lo que no está marcado como público exige el token', () => {
    expect(() =>
      guard.canActivate(contexto(undefined, RutasPrueba, 'protegida')),
    ).toThrow(UnauthorizedException);
  });
});
