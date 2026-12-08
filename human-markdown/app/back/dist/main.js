import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { ArranqueConfig, ArranqueConfigError, cargarArranqueConfig, } from './config/arranque.config.js';
const HOST = '127.0.0.1';
function validarConfiguracion() {
    try {
        return cargarArranqueConfig();
    }
    catch (error) {
        if (error instanceof ArranqueConfigError) {
            process.stderr.write(`${error.message}\n`);
            process.exit(1);
        }
        throw error;
    }
}
async function bootstrap() {
    const validada = validarConfiguracion();
    process.env.HM_TOKEN = validada.token;
    const app = await NestFactory.create(AppModule);
    configureApp(app);
    app.enableShutdownHooks();
    const config = app.get(ArranqueConfig);
    await app.listen(config.port, HOST);
    new Logger('main').log(`Escuchando en http://${HOST}:${config.port}`);
}
await bootstrap();
//# sourceMappingURL=main.js.map