import { type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ArranqueConfig } from '../config/arranque.config.js';
export declare const CABECERA_TOKEN = "x-hm-token";
export declare class TokenGuard implements CanActivate {
    private readonly config;
    private readonly reflector;
    constructor(config: ArranqueConfig, reflector: Reflector);
    canActivate(context: ExecutionContext): boolean;
    private coincide;
}
