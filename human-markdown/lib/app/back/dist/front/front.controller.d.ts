import { RequestMethod } from '@nestjs/common';
import type { Request, Response } from 'express';
import { FrontService } from './front.service.js';
export declare const RUTAS_FUERA_DEL_PREFIJO: {
    path: string;
    method: RequestMethod;
}[];
export declare class FrontController {
    private readonly front;
    constructor(front: FrontService);
    servir(req: Request, res: Response): Promise<void>;
}
