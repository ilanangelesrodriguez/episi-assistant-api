import { randomUUID } from 'node:crypto';
import { safeEqual } from '../services/session.js';
import { ApiError } from '../errors.js';
import { isReady } from '../config/env.js';
export function requestSecurity(config) {
  return (req, res, next) => {
    req.requestId = randomUUID();
    res.set({
      'X-Request-Id': req.requestId,
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store',
    });
    const origin = req.get('Origin');
    if (origin && config.origins.includes(origin)) {
      res.vary('Origin');
      res.set({
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        'Access-Control-Expose-Headers': 'X-Request-Id, Retry-After',
      });
    }
    if (req.method === 'OPTIONS') return res.status(204).end();
    next();
  };
}
export function requireAccess(config) {
  return (req, res, next) => {
    if (!isReady(config))
      return next(
        new ApiError(
          503,
          'NOT_CONFIGURED',
          'El backend aún no está configurado.',
        ),
      );
    const header = req.get('Authorization') || '';
    const match = /^Bearer (\S+)$/i.exec(header);
    if (!match || !safeEqual(match[1], config.accessKey)) {
      res.set('WWW-Authenticate', 'Bearer');
      return next(
        new ApiError(
          401,
          'UNAUTHORIZED',
          'Clave de acceso de la API inválida o ausente.',
        ),
      );
    }
    next();
  };
}
export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  let e = error;
  if (error.type === 'entity.parse.failed')
    e = new ApiError(400, 'INVALID_JSON', 'El JSON enviado no es válido.');
  else if (error.type === 'entity.too.large')
    e = new ApiError(
      413,
      'PAYLOAD_TOO_LARGE',
      'La solicitud supera el tamaño permitido.',
    );
  else if (error.status === 415)
    e = new ApiError(
      415,
      'UNSUPPORTED_MEDIA_TYPE',
      'Usa application/json con codificación UTF-8.',
    );
  else if (!(error instanceof ApiError))
    e = new ApiError(500, 'INTERNAL_ERROR', 'Ocurrió un error interno.');
  if (e.retryAfter) res.set('Retry-After', e.retryAfter);
  if (e.status >= 500 || e.status === 429)
    console.warn(
      JSON.stringify({
        requestId: req.requestId,
        status: e.status,
        code: e.code,
      }),
    );
  res
    .status(e.status)
    .json({
      success: false,
      error: { code: e.code, message: e.message },
      requestId: req.requestId,
    });
}
