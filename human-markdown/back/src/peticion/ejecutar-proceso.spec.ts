import { ejecutarProceso } from './ejecutar-proceso.js';

// Se prueba con node, nunca con herdr.
describe('ejecutarProceso', () => {
  it('devuelve stdout y stderr como texto', async () => {
    const salida = await ejecutarProceso(process.execPath, [
      '-e',
      'process.stdout.write("fuera\\n"); process.stderr.write("error\\n")',
    ]);

    expect(salida).toEqual({ stdout: 'fuera\n', stderr: 'error\n' });
  });

  it('pasa los argumentos tal cual, sin shell', async () => {
    const raros = 'a b; echo "x" $(whoami) `id` *';

    const { stdout } = await ejecutarProceso(process.execPath, [
      '-e',
      'process.stdout.write(process.argv[1])',
      raros,
    ]);

    expect(stdout).toBe(raros);
  });

  it('si el proceso sale con error rechaza con su stderr y su código', async () => {
    const error = await ejecutarProceso(process.execPath, [
      '-e',
      'process.stderr.write("roto"); process.exit(3)',
    ]).catch((e) => e);

    expect(error).toBeInstanceOf(Error);
    expect(error.code).toBe(3);
    expect(error.stderr).toBe('roto');
  });

  it('si el programa no existe rechaza con ENOENT', async () => {
    const error = await ejecutarProceso('hm-programa-que-no-existe', []).catch(
      (e) => e,
    );

    expect(error).toBeInstanceOf(Error);
    expect(error.code).toBe('ENOENT');
  });
});
