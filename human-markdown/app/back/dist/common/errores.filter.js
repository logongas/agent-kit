var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var ErroresFilter_1;
import { Catch, HttpException, HttpStatus, Logger, } from '@nestjs/common';
const MENSAJE_ERROR_INTERNO = 'Error interno del servidor';
let ErroresFilter = ErroresFilter_1 = class ErroresFilter {
    logger = new Logger(ErroresFilter_1.name);
    catch(exception, host) {
        const res = host.switchToHttp().getResponse();
        if (exception instanceof HttpException) {
            const cuerpo = { mensajes: mensajesDe(exception) };
            res.status(exception.getStatus()).json(cuerpo);
            return;
        }
        this.logger.error(exception);
        const cuerpo = { mensajes: [MENSAJE_ERROR_INTERNO] };
        res.status(HttpStatus.INTERNAL_SERVER_ERROR).json(cuerpo);
    }
};
ErroresFilter = ErroresFilter_1 = __decorate([
    Catch()
], ErroresFilter);
export { ErroresFilter };
function mensajesDe(exception) {
    const respuesta = exception.getResponse();
    const mensaje = typeof respuesta === 'string'
        ? respuesta
        : respuesta.message;
    if (Array.isArray(mensaje)) {
        return mensaje.map(String);
    }
    if (typeof mensaje === 'string') {
        return [mensaje];
    }
    return [exception.message];
}
//# sourceMappingURL=errores.filter.js.map