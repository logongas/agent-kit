import { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
export interface CuerpoError {
    mensajes: string[];
}
export declare class ErroresFilter implements ExceptionFilter {
    private readonly logger;
    catch(exception: unknown, host: ArgumentsHost): void;
}
