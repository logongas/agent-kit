import { type ExecutionContext, ForbiddenException } from '@nestjs/common';
import { ArranqueConfig } from '../config/arranque.config.js';
import { OriginGuard } from './origin.guard.js';

const guard = new OriginGuard(
  new ArranqueConfig('/tmp/spec.json', 'w1:p1', 3000, 't', '/f'),
);

function contexto(cabeceras: Record<string, string>): ExecutionContext {
  const req = { header: (n: string) => cabeceras[n.toLowerCase()] };
  return {
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}

const pasa = (cabeceras: Record<string, string>) =>
  guard.canActivate(contexto(cabeceras));

describe('OriginGuard', () => {
  it.each(['127.0.0.1:3000', 'localhost:3000', 'LocalHost:3000'])(
    'deja pasar el Host %s sin Origin',
    (host) => {
      expect(pasa({ host })).toBe(true);
    },
  );

  it.each([
    ['sin Host', undefined],
    ['Host vacío', ''],
    ['un dominio ajeno', 'evil.com:3000'],
    ['un dominio ajeno que empieza como el propio', 'localhost.evil.com:3000'],
    ['un subdominio de localhost', 'a.localhost:3000'],
    ['127.0.0.1 sin puerto', '127.0.0.1'],
    ['localhost sin puerto', 'localhost'],
    ['127.0.0.1 con otro puerto', '127.0.0.1:3001'],
    ['localhost con otro puerto', 'localhost:80'],
    ['otra IP con el puerto propio', '127.0.0.2:3000'],
    ['IPv6 de loopback', '[::1]:3000'],
    ['el propio con algo detrás', '127.0.0.1:3000.evil.com'],
    ['el propio con espacios', ' 127.0.0.1:3000 '],
  ])('responde 403 con %s', (_nombre, host) => {
    const ejecutar = () => pasa(host === undefined ? {} : { host });

    expect(ejecutar).toThrow(ForbiddenException);
    expect(ejecutar).toThrow('El Host no es el del servidor');
  });

  it.each(['http://127.0.0.1:3000', 'http://localhost:3000'])(
    'deja pasar el Origin %s',
    (origin) => {
      expect(pasa({ host: '127.0.0.1:3000', origin })).toBe(true);
    },
  );

  it.each([
    'http://evil.com',
    'http://evil.com:3000',
    'http://127.0.0.1',
    'http://127.0.0.1:3001',
    'http://localhost:3000.evil.com',
    'https://127.0.0.1:3000',
    'http://127.0.0.1:3000/',
    'http://127.0.0.1:3000, http://evil.com',
    'null',
    '',
  ])(
    'responde 403 con el Origin «%s» aunque el Host sea el propio',
    (origin) => {
      const ejecutar = () => pasa({ host: 'localhost:3000', origin });

      expect(ejecutar).toThrow(ForbiddenException);
      expect(ejecutar).toThrow('El Origin no es el del servidor');
    },
  );

  it('responde 403 con un Origin propio si el Host es ajeno', () => {
    expect(() =>
      pasa({ host: 'evil.com:3000', origin: 'http://127.0.0.1:3000' }),
    ).toThrow('El Host no es el del servidor');
  });

  it('usa el puerto de ArranqueConfig', () => {
    const otro = new OriginGuard(
      new ArranqueConfig('/tmp/spec.json', 'w1:p1', 4567, 't', '/f'),
    );

    expect(
      otro.canActivate(
        contexto({ host: 'localhost:4567', origin: 'http://localhost:4567' }),
      ),
    ).toBe(true);
    expect(() =>
      otro.canActivate(contexto({ host: 'localhost:3000' })),
    ).toThrow(ForbiddenException);
  });
});
