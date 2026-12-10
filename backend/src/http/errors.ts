import type { ErrorRequestHandler, RequestHandler, Response } from 'express';
import { z } from 'zod';

export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

function sendError(res: Response, error: AppError): void {
  res.status(error.status).json({
    error: {
      code: error.code,
      message: error.message,
      ...(error.details === undefined ? {} : { details: error.details }),
      requestId: res.locals.requestId as string,
    },
  });
}

const DATABASE_OUTAGE = new Set([
  'MongoServerSelectionError',
  'MongooseServerSelectionError',
  'MongoNetworkError',
  'MongoNetworkTimeoutError',
  'MongoNotConnectedError',
]);

/** Errors raised by Express and its parsers carry an HTTP status and a type. */
const httpErrorSchema = z.object({
  status: z.number().int().min(400).max(499),
  type: z.string().optional(),
});

function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  if (err instanceof Error && err.name === 'CastError') {
    return new AppError(400, 'BAD_REQUEST', 'The requested identifier is not valid');
  }
  if (err instanceof Error && err.name === 'GatewayError') {
    return new AppError(503, 'PAYMENT_UNAVAILABLE', 'The payment provider could not be reached');
  }
  if (err instanceof Error && DATABASE_OUTAGE.has(err.name)) {
    return new AppError(503, 'SERVICE_UNAVAILABLE', 'The service is temporarily unavailable');
  }
  const http = httpErrorSchema.safeParse(err);
  if (http.success) {
    const { status, type } = http.data;
    if (type === 'entity.parse.failed') {
      return new AppError(400, 'INVALID_JSON', 'The request body is not valid JSON');
    }
    if (status === 413) return new AppError(413, 'PAYLOAD_TOO_LARGE', 'The request body is too large');
    if (status === 415) return new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Unsupported content type');
    if (status === 404) return new AppError(404, 'NOT_FOUND', 'The requested resource does not exist');
    return new AppError(status, 'BAD_REQUEST', 'The request could not be processed');
  }
  return new AppError(500, 'INTERNAL_ERROR', 'Something went wrong');
}

/** Parses client input. Only failures here become 400s; other schema errors are server faults. */
export function validate<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const details = result.error.issues.map((issue) => ({
    path: issue.path.join('.'),
    message: issue.message,
  }));
  throw new AppError(400, 'VALIDATION_FAILED', 'The request is not valid', details);
}

export const notFound: RequestHandler = (_req, _res, next) => {
  next(new AppError(404, 'NOT_FOUND', 'The requested resource does not exist'));
};

export const errorHandler: ErrorRequestHandler = (err: unknown, req, res, next) => {
  const error = toAppError(err);
  if (error.status >= 500 && !(err instanceof AppError)) req.log.error({ err }, 'unhandled error');
  if (res.headersSent) {
    next(err);
    return;
  }
  sendError(res, error);
};
