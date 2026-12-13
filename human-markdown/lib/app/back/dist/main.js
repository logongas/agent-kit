import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { ArranqueConfig, ArranqueConfigError, arranqueConfigDelProceso, } from './config/arranque.config.js';
import { comprobarAgente } from './peticion/comprobar-agente.js';
const HOST = '127.0.0.1';
function validarConfiguracion() {
    try {
        return arranqueConfigDelProceso();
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
    const configValidada = validarConfiguracion();
    if (configValidada.panel !== null) {
        const problema = await comprobarAgente(configValidada.panel);
        if (problema !== null) {
            process.stderr.write(`${problema}\n`);
            process.exit(1);
        }
    }
    const app = await NestFactory.create(AppModule);
    configureApp(app);
    app.enableShutdownHooks();
    const config = app.get(ArranqueConfig);
    await app.listen(config.port, HOST);
    new Logger('main').log(`Escuchando en http://${HOST}:${config.port}`);
}
await bootstrap();
//# sourceMappingURL=main.js.map