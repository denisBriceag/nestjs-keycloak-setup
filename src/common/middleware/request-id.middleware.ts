import { randomUUID } from 'node:crypto';

import { Injectable, NestMiddleware } from '@nestjs/common';

import type { NextFunction, Request, Response } from 'express';

import { REQUEST_ID_RULE } from '../constants/regex.const';

export const REQUEST_ID_HEADER = 'x-request-id';

/**
 * 8-64 word characters (a-z, A-Z, 0-9, _) or hyphens only.
 * Guards against header-injection garbage propagating into logs.
 * */
@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction): void {
    const incoming = req.headers[REQUEST_ID_HEADER];
    const requestId =
      typeof incoming === 'string' && REQUEST_ID_RULE.test(incoming)
        ? incoming
        : randomUUID();

    req.headers[REQUEST_ID_HEADER] = requestId;
    res.setHeader(REQUEST_ID_HEADER, requestId);

    next();
  }
}
