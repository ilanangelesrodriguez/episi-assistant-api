import { ApiError } from '../errors.js';
import { isUuid } from './session.js';
const limitedCodes = new Set([
  'provider_quota_exceeded',
  'provider_quota_exceeded_error',
  'quota_exceeded',
  'rate_limit_error',
  'rate_limit_exceeded',
  'resource_exhausted',
]);
export function mapProviderError(status, data, retryHeader) {
  const code = String(data?.code || data?.error?.status || '').toLowerCase();
  const retry = /^\d{1,5}$/.test(retryHeader || '') ? retryHeader : '60';
  const diagnostic = String(
    data?.message || data?.error?.message || '',
  ).toLowerCase();
  if (
    status === 429 ||
    limitedCodes.has(code) ||
    /resource_exhausted|quota exceeded|rate limit exceeded/.test(diagnostic)
  )
    return new ApiError(
      429,
      'UPSTREAM_RATE_LIMIT',
      'El servicio de IA alcanzó su cuota. Intenta más tarde.',
      retry,
    );
  if (
    code === 'conversation_not_exists' ||
    code === 'conversation_completed' ||
    (status === 404 && diagnostic.includes('conversation'))
  )
    return new ApiError(
      404,
      'CONVERSATION_NOT_FOUND',
      'La conversación no está disponible para esta sesión. Inicia otra.',
    );
  if (status === 401 || status === 403)
    return new ApiError(
      503,
      'UPSTREAM_UNAVAILABLE',
      'El asistente no está disponible por un problema de configuración.',
    );
  if (status === 408 || status === 504)
    return new ApiError(
      504,
      'UPSTREAM_TIMEOUT',
      'El asistente tardó demasiado en responder.',
    );
  return new ApiError(
    502,
    'UPSTREAM_ERROR',
    'No fue posible obtener una respuesta del asistente.',
  );
}
export function normalizeResponse(data) {
  if (
    !data ||
    typeof data.answer !== 'string' ||
    !data.answer.trim() ||
    !isUuid(data.conversation_id) ||
    typeof data.message_id !== 'string' ||
    !data.message_id
  )
    throw new ApiError(
      502,
      'INVALID_UPSTREAM_RESPONSE',
      'El asistente devolvió una respuesta incompleta.',
    );
  const resources = Array.isArray(data.metadata?.retriever_resources)
    ? data.metadata.retriever_resources
    : [];
  return {
    messageId: data.message_id,
    conversationId: data.conversation_id,
    answer: data.answer,
    sources: resources
      .filter((r) => r && typeof r.document_name === 'string')
      .map((r) => ({
        document: r.document_name,
        ...(typeof r.segment_id === 'string'
          ? { segmentId: r.segment_id }
          : {}),
        ...(Number.isFinite(r.score) ? { score: r.score } : {}),
        ...(Number.isInteger(r.position) ? { position: r.position } : {}),
      })),
    createdAt: Number.isFinite(data.created_at)
      ? new Date(data.created_at * 1000).toISOString()
      : null,
  };
}
export function createDifyClient(config, fetchImpl = globalThis.fetch) {
  return {
    async send({ query, user, conversationId }) {
      const signal = AbortSignal.timeout(config.timeoutMs);
      try {
        const response = await fetchImpl(`${config.baseUrl}/chat-messages`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${config.difyKey}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            inputs: {},
            query,
            user,
            conversation_id: conversationId || '',
            response_mode: 'blocking',
          }),
          signal,
          redirect: 'error',
        });
        const data = await response.json().catch((error) => {
          if (signal.aborted) throw error;
          return null;
        });
        if (!response.ok || data?.event === 'error')
          throw mapProviderError(
            response.status,
            data,
            response.headers.get('retry-after'),
          );
        return normalizeResponse(data);
      } catch (error) {
        if (error instanceof ApiError) throw error;
        if (
          signal.aborted ||
          ['TimeoutError', 'AbortError'].includes(error.name)
        )
          throw new ApiError(
            504,
            'UPSTREAM_TIMEOUT',
            'El asistente tardó demasiado en responder.',
          );
        throw new ApiError(
          502,
          'UPSTREAM_UNAVAILABLE',
          'No se pudo conectar con el asistente.',
        );
      }
    },
  };
}
