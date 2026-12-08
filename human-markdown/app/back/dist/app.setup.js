import { RUTAS_FUERA_DEL_PREFIJO } from './front/front.controller.js';
export function configureApp(app) {
    app.setGlobalPrefix('api', { exclude: RUTAS_FUERA_DEL_PREFIJO });
}
//# sourceMappingURL=app.setup.js.map