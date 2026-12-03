import { ZodError } from 'zod';

export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function notFound(req, _res, next) {
  next(new AppError(404, 'not_found', `No route for ${req.method} ${req.path}`));
}

function toAppError(err) {
  if (err instanceof AppError) return err;
  if (err instanceof ZodError) {
    const details = err.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    return new AppError(400, 'validation_error', 'Request validation failed', details);
  }
  if (err.type === 'entity.parse.failed') {
    return new AppError(400, 'invalid_json', 'Request body is not valid JSON');
  }
  if (err.type === 'entity.too.large') {
    return new AppError(413, 'payload_too_large', 'Request body is too large');
  }
  if (err.name === 'MulterError') {
    const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    return new AppError(status, 'upload_error', err.message);
  }
  if (err.name === 'CastError') {
    return new AppError(400, 'validation_error', `Invalid value for ${err.path}`);
  }
  return null;
}

// Express identifies error handlers by their four arguments.
export function errorHandler(err, _req, res, _next) {
  const known = toAppError(err);
  if (!known) console.error(err);
  const { status, code, message, details } =
    known ?? new AppError(500, 'internal_error', 'Something went wrong');
  if (res.headersSent) return res.end();
  res.status(status).json({ error: { code, message, ...(details && { details }) } });
}
