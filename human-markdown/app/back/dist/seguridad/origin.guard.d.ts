import { type CanActivate, type ExecutionContext } from '@nestjs/common';
import { ArranqueConfig } from '../config/arranque.config.js';
export declare class OriginGuard implements CanActivate {
    private readonly hostsPermitidos;
    private readonly originsPermitidos;
    constructor(config: ArranqueConfig);
    canActivate(context: ExecutionContext): boolean;
}
