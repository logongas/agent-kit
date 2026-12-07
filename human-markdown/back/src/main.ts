import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import {
  ArranqueConfig,
  ArranqueConfigError,
  cargarArranqueConfig,
} from './config/arranque.config.js';

/** El back solo escucha en la máquina local (decisión 10 de back.md). */
const HOST = '127.0.0.1';

/** Valida la configuración antes de crear la app; si no valida, sale con código 1. */
function validarConfiguracion(): ArranqueConfig {
  try {
    return cargarArranqueConfig();
  } catch (error) {
    if (error instanceof ArranqueConfigError) {
      process.stderr.write(`${error.message}\n`);
      process.exit(1);
    }
    throw error;
  }
}

async function bootstrap() {
  const validada = validarConfiguracion();
  // `ArranqueConfigModule` vuelve a leer el entorno al crear la app: se fija
  // el token (que puede ser el generado) para que sea el mismo.
  process.env.HM_TOKEN = validada.token;

  const app = await NestFactory.create(AppModule);
  configureApp(app);
  // SIGTERM/SIGINT cierran la app antes de salir (sin dejar locks a medias).
  app.enableShutdownHooks();
  const config = app.get(ArranqueConfig);
  await app.listen(config.port, HOST);
  new Logger('main').log(`Escuchando en http://${HOST}:${config.port}`);
}
await bootstrap();
