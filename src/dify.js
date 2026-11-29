import { ApiError, uuid } from './security.js';
export function createDifyClient(c, fetchImpl = fetch) {
  async function request(path, method, body) {
    let r, d;
    try {
      r = await fetchImpl(c.baseUrl + path, {
        method,
        headers: {
          Authorization: `Bearer ${c.difyKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(c.timeout),
        redirect: 'error',
      });
      if (method === 'DELETE' && r.ok) return null;
      d = await r.json().catch(() => null);
    } catch {
      throw new ApiError(
        504,
        'DIFY_UNCERTAIN',
        'No se pudo confirmar la respuesta de Dify.',
      );
    }
    if (!r.ok || d?.event === 'error') {
      const code = String(d?.code || '');
      if (
        method === 'DELETE' &&
        r.status === 404 &&
        code === 'conversation_not_exists'
      )
        return null;
      if (r.status === 429 || /quota|rate_limit|resource_exhausted/i.test(code))
        throw new ApiError(429, 'DIFY_LIMIT', 'La IA alcanzó su cuota.');
      if (r.status === 401 || r.status === 403)
        throw new ApiError(
          503,
          'DIFY_CONFIG',
          'La IA no está configurada correctamente.',
        );
      if (
        code === 'conversation_not_exists' ||
        code === 'conversation_completed'
      )
        throw new ApiError(
          409,
          'DIFY_CONTEXT_LOST',
          'El contexto original ya no está disponible.',
        );
      throw new ApiError(
        502,
        'DIFY_UNCERTAIN',
        'No se pudo confirmar la respuesta de Dify.',
      );
    }
    return d;
  }
  return {
    async send({ query, user, conversationId }) {
      const d = await request('/chat-messages', 'POST', {
        inputs: {},
        query,
        user,
        conversation_id: conversationId || '',
        response_mode: 'blocking',
      });
      if (
        !uuid(d?.conversation_id) ||
        typeof d?.answer !== 'string' ||
        !d.answer.trim() ||
        typeof d?.message_id !== 'string' ||
        (conversationId && d.conversation_id !== conversationId)
      )
        throw new ApiError(
          502,
          'DIFY_UNCERTAIN',
          'Respuesta de IA incompleta.',
        );
      const sources = (
        Array.isArray(d.metadata?.retriever_resources)
          ? d.metadata.retriever_resources
          : []
      )
        .filter((x) => typeof x?.document_name === 'string')
        .slice(0, 100)
        .map((x) => ({
          document: x.document_name,
          segmentId: x.segment_id,
          score: x.score,
          position: x.position,
        }));
      return {
        conversationId: d.conversation_id,
        messageId: d.message_id,
        answer: d.answer,
        sources,
      };
    },
    async remove(id, user) {
      if (id) await request(`/conversations/${id}`, 'DELETE', { user });
    },
  };
}
