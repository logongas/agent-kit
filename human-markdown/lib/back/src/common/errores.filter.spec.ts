import {
  BadRequestException,
  ConflictException,
  HttpException,
  Logger,
  type ArgumentsHost,
} from '@nestjs/common';
import { ErroresFilter } from './errores.filter.js';

function crearHost() {
  const json = vi.fn();
  const status = vi.fn().mockReturnValue({ json });
  const host = {
    switchToHttp: () => ({ getResponse: () => ({ status }) }),
  } as unknown as ArgumentsHost;
  return { host, status, json };
}

describe('ErroresFilter', () => {
  let filtro: ErroresFilter;
  let logError: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    filtro = new ErroresFilter();
    logError = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('HttpException con message texto: mismo status y un mensaje', () => {
    const { host, status, json } = crearHost();

    filtro.catch(new ConflictException('x'), host);

    expect(status).toHaveBeenCalledExactlyOnceWith(409);
    expect(json).toHaveBeenCalledExactlyOnceWith({ mensajes: ['x'] });
    expect(logError).not.toHaveBeenCalled();
  });

  it('HttpException con message array: un mensaje por elemento', () => {
    const { host, status, json } = crearHost();

    filtro.catch(new BadRequestException(['a: mal', 'b: mal']), host);

    expect(status).toHaveBeenCalledExactlyOnceWith(400);
    expect(json).toHaveBeenCalledExactlyOnceWith({
      mensajes: ['a: mal', 'b: mal'],
    });
  });

  it('HttpException con respuesta en texto plano: un mensaje', () => {
    const { host, status, json } = crearHost();

    filtro.catch(new HttpException('texto plano', 418), host);

    expect(status).toHaveBeenCalledExactlyOnceWith(418);
    expect(json).toHaveBeenCalledExactlyOnceWith({ mensajes: ['texto plano'] });
  });

  it('error genérico: 500 genérico, se loguea y no filtra el detalle', () => {
    const { host, status, json } = crearHost();
    const error = new Error('detalle secreto');

    filtro.catch(error, host);

    expect(status).toHaveBeenCalledExactlyOnceWith(500);
    expect(json).toHaveBeenCalledExactlyOnceWith({
      mensajes: ['Error interno del servidor'],
    });
    expect(JSON.stringify(json.mock.calls)).not.toContain('secreto');
    expect(logError).toHaveBeenCalledExactlyOnceWith(error);
  });

  it('valor lanzado que no es un Error: también 500 genérico', () => {
    const { host, status, json } = crearHost();

    filtro.catch('cadena', host);

    expect(status).toHaveBeenCalledExactlyOnceWith(500);
    expect(json).toHaveBeenCalledExactlyOnceWith({
      mensajes: ['Error interno del servidor'],
    });
    expect(logError).toHaveBeenCalledOnce();
  });
});
