import { ApiError } from '../errors.js';
import { createSession, readSession, isUuid } from './session.js';
export function validateMessage(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body))
    throw new ApiError(400, 'INVALID_REQUEST', 'Envía un objeto JSON.');
  const allowed = ['query', 'conversationId', 'sessionToken'];
  if (Object.keys(body).some((k) => !allowed.includes(k)))
    throw new ApiError(400, 'INVALID_REQUEST', 'Hay campos no permitidos.');
  if (
    typeof body.query !== 'string' ||
    !body.query.trim() ||
    body.query.trim().length > 2000
  )
    throw new ApiError(
      400,
      'INVALID_QUERY',
      'La consulta debe contener entre 1 y 2000 caracteres.',
    );
  const conversationId = body.conversationId ?? '';
  if (conversationId !== '' && !isUuid(conversationId))
    throw new ApiError(
      400,
      'INVALID_CONVERSATION',
      'El identificador de conversación no es válido.',
    );
  if (
    body.sessionToken !== undefined &&
    (typeof body.sessionToken !== 'string' ||
      !body.sessionToken ||
      body.sessionToken.length > 512)
  )
    throw new ApiError(
      400,
      'INVALID_SESSION',
      'El token de sesión no es válido.',
    );
  if (conversationId && !body.sessionToken)
    throw new ApiError(
      400,
      'SESSION_REQUIRED',
      'Para continuar, envía conversationId y sessionToken.',
    );
  return {
    query: body.query.trim(),
    conversationId,
    sessionToken: body.sessionToken,
  };
}
export async function sendChat(body, config, dify) {
  const input = validateMessage(body);
  const session = input.sessionToken
    ? readSession(input.sessionToken, config.sessionSecret)
    : createSession(config.sessionSecret);
  const result = await dify.send({
    query: input.query,
    user: session.user,
    conversationId: input.conversationId,
  });
  return { ...result, sessionToken: session.token };
}
