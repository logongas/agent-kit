import { BadGatewayException, ConflictException } from '@nestjs/common';
import type { EjecutarProceso } from './ejecutar-proceso.js';
import { HerdrService } from './herdr.service.js';

/** Un error como el de `execFile` cuando el proceso sale con código distinto de 0. */
function falloDeProceso(stderr: string, stdout = ''): Error {
  return Object.assign(
    new Error(`Command failed: herdr agent ...\n${stderr}`),
    {
      code: 1,
      stdout,
      stderr,
    },
  );
}

const respuestaGet = (agent: unknown) =>
  JSON.stringify({
    id: 'cli:agent:get',
    result: { agent, type: 'agent_info' },
  });

describe('HerdrService', () => {
  let ejecutar: ReturnType<typeof vi.fn<EjecutarProceso>>;
  let servicio: HerdrService;

  beforeEach(() => {
    ejecutar = vi.fn<EjecutarProceso>();
    servicio = new HerdrService(ejecutar);
  });

  describe('enviar', () => {
    it('ejecuta herdr agent prompt con los argumentos separados, sin shell', async () => {
      ejecutar.mockResolvedValue({ stdout: '', stderr: '' });

      await servicio.enviar('w11:p2', 'Cambia "esto"; $(rm -rf /) y `aquello`');

      expect(ejecutar).toHaveBeenCalledTimes(1);
      expect(ejecutar).toHaveBeenCalledWith('herdr', [
        'agent',
        'prompt',
        'w11:p2',
        'Cambia "esto"; $(rm -rf /) y `aquello`',
      ]);
    });

    it('no pasa --wait', async () => {
      ejecutar.mockResolvedValue({ stdout: '', stderr: '' });

      await servicio.enviar('w1:p1', 'hola');

      expect(ejecutar.mock.calls[0][1]).not.toContain('--wait');
    });

    it('con stdout devuelve el aviso sin espacios de los extremos', async () => {
      ejecutar.mockResolvedValue({
        stdout: '  \n{"ok":true} enviado\n\n',
        stderr: '',
      });

      await expect(servicio.enviar('w1:p1', 'hola')).resolves.toEqual({
        aviso: '{"ok":true} enviado',
      });
    });

    it('sin stdout devuelve un objeto sin aviso', async () => {
      ejecutar.mockResolvedValue({ stdout: '', stderr: '' });

      const resultado = await servicio.enviar('w1:p1', 'hola');

      expect(resultado).toEqual({});
      expect('aviso' in resultado).toBe(false);
    });

    it('con un stdout que solo tiene espacios y saltos de línea no hay aviso', async () => {
      ejecutar.mockResolvedValue({ stdout: ' \n\t\n', stderr: '' });

      await expect(servicio.enviar('w1:p1', 'hola')).resolves.toEqual({});
    });

    it('si stderr dice agent_blocked lanza un 409 con el texto de la decisión 19', async () => {
      ejecutar.mockRejectedValue(
        falloDeProceso(
          '{"error":{"code":"agent_blocked","message":"agent w1:p1 is blocked"},"id":"cli:agent:prompt"}',
        ),
      );

      const error = await servicio.enviar('w1:p1', 'hola').catch((e) => e);

      expect(error).toBeInstanceOf(ConflictException);
      expect(error.getStatus()).toBe(409);
      expect(error.message).toBe(
        'El agente está esperando un permiso; respóndele en herdr y vuelve a enviar.',
      );
    });

    it('un fallo cualquiera de herdr lanza un 502 con su stderr', async () => {
      ejecutar.mockRejectedValue(
        falloDeProceso(
          '{"error":{"code":"agent_not_found","message":"agent target w9:p9 not found"},"id":"cli:agent:prompt"}\n',
        ),
      );

      const error = await servicio.enviar('w9:p9', 'hola').catch((e) => e);

      expect(error).toBeInstanceOf(BadGatewayException);
      expect(error.getStatus()).toBe(502);
      expect(error.message).toBe(
        '{"error":{"code":"agent_not_found","message":"agent target w9:p9 not found"},"id":"cli:agent:prompt"}',
      );
    });

    it('si herdr no está instalado (ENOENT) lanza un 502 con el mensaje del error', async () => {
      ejecutar.mockRejectedValue(
        Object.assign(new Error('spawn herdr ENOENT'), {
          code: 'ENOENT',
          errno: -2,
          syscall: 'spawn herdr',
          path: 'herdr',
        }),
      );

      const error = await servicio.enviar('w1:p1', 'hola').catch((e) => e);

      expect(error).toBeInstanceOf(BadGatewayException);
      expect(error.message).toBe('spawn herdr ENOENT');
    });

    it('con stderr vacío usa el mensaje del error en el 502', async () => {
      ejecutar.mockRejectedValue(falloDeProceso(''));

      const error = await servicio.enviar('w1:p1', 'hola').catch((e) => e);

      expect(error).toBeInstanceOf(BadGatewayException);
      expect(error.message).toContain('Command failed');
    });

    it('un rechazo que no es un Error también es un 502', async () => {
      ejecutar.mockRejectedValue('roto');

      const error = await servicio.enviar('w1:p1', 'hola').catch((e) => e);

      expect(error).toBeInstanceOf(BadGatewayException);
      expect(error.message).toBe('roto');
    });

    it('agent_blocked solo en stdout no cuenta como bloqueado', async () => {
      ejecutar.mockRejectedValue(falloDeProceso('fallo raro', 'agent_blocked'));

      const error = await servicio.enviar('w1:p1', 'hola').catch((e) => e);

      expect(error).toBeInstanceOf(BadGatewayException);
      expect(error.message).toBe('fallo raro');
    });
  });

  describe('agente', () => {
    it('ejecuta herdr agent get con el panel', async () => {
      ejecutar.mockResolvedValue({
        stdout: respuestaGet({ agent: 'claude', agent_status: 'idle' }),
        stderr: '',
      });

      await servicio.agente('w11:p2');

      expect(ejecutar).toHaveBeenCalledTimes(1);
      expect(ejecutar).toHaveBeenCalledWith('herdr', [
        'agent',
        'get',
        'w11:p2',
      ]);
    });

    it('con un agente claude devuelve su nombre y su estado', async () => {
      ejecutar.mockResolvedValue({
        stdout: respuestaGet({
          agent: 'claude',
          agent_status: 'working',
          pane_id: 'w11:p2',
        }),
        stderr: '',
      });

      await expect(servicio.agente('w11:p2')).resolves.toEqual({
        agente: 'claude',
        estado: 'working',
      });
    });

    it('sin agent_status devuelve solo el agente', async () => {
      ejecutar.mockResolvedValue({
        stdout: respuestaGet({ agent: 'claude' }),
        stderr: '',
      });

      await expect(servicio.agente('w11:p2')).resolves.toEqual({
        agente: 'claude',
      });
    });

    it('sin agente en el resultado devuelve null', async () => {
      ejecutar.mockResolvedValue({
        stdout: JSON.stringify({ id: 'cli:agent:get', result: {} }),
        stderr: '',
      });

      await expect(servicio.agente('w11:p3')).resolves.toBeNull();
    });

    it('con un agente sin nombre devuelve null', async () => {
      ejecutar.mockResolvedValue({
        stdout: respuestaGet({ agent_status: 'unknown', pane_id: 'w1:p3' }),
        stderr: '',
      });

      await expect(servicio.agente('w1:p3')).resolves.toBeNull();
    });

    it('con un panel inexistente (agent_not_found) devuelve null', async () => {
      ejecutar.mockRejectedValue(
        falloDeProceso(
          '{"error":{"code":"agent_not_found","message":"agent target w99:p9 not found"},"id":"cli:agent:get"}',
        ),
      );

      await expect(servicio.agente('w99:p9')).resolves.toBeNull();
    });

    it('otro fallo de herdr es un 502 con su stderr', async () => {
      ejecutar.mockRejectedValue(
        falloDeProceso('el servidor de herdr no responde'),
      );

      const error = await servicio.agente('w1:p1').catch((e) => e);

      expect(error).toBeInstanceOf(BadGatewayException);
      expect(error.message).toBe('el servidor de herdr no responde');
    });

    it('si herdr no está instalado (ENOENT) es un 502', async () => {
      ejecutar.mockRejectedValue(
        Object.assign(new Error('spawn herdr ENOENT'), { code: 'ENOENT' }),
      );

      const error = await servicio.agente('w1:p1').catch((e) => e);

      expect(error).toBeInstanceOf(BadGatewayException);
      expect(error.message).toBe('spawn herdr ENOENT');
    });

    it.each([
      ['no es JSON', 'esto no es json'],
      ['está vacía', ''],
      ['no trae result', '{"id":"cli:agent:get"}'],
      ['es un array', '[]'],
    ])('si la salida %s es un 502', async (_caso, stdout) => {
      ejecutar.mockResolvedValue({ stdout, stderr: '' });

      const error = await servicio.agente('w1:p1').catch((e) => e);

      expect(error).toBeInstanceOf(BadGatewayException);
      expect(error.message).toContain('Respuesta inesperada de herdr');
    });
  });
});
