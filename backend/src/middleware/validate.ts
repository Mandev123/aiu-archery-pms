import type { NextFunction, Request, Response } from 'express';
import type { ZodSchema } from 'zod';
import { BadRequestError } from '../utils/errors.js';

export function validateBody<T>(schema: ZodSchema<T>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      next(
        new BadRequestError(
          parsed.error.errors[0]?.message ?? 'Invalid request payload',
          'VALIDATION_ERROR',
          parsed.error.flatten()
        )
      );
      return;
    }
    req.body = parsed.data;
    next();
  };
}
