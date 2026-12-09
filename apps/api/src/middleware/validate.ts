import type { NextFunction, Request, Response } from 'express';
import type { ZodType } from 'zod';

/** Validates and replaces req.body. For query/params, call schema.parse() in the handler. */
export function validateBody(schema: ZodType) {
  return (req: Request, _res: Response, next: NextFunction) => {
    req.body = schema.parse(req.body ?? {});
    next();
  };
}
