const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const json = (schema) => ({ 'application/json': { schema } });
const err = (description) => ({
  description,
  content: json(ref('ErrorResponse')),
});
export const openapi = {
  openapi: '3.0.3',
  info: {
    title: 'EPISI Assistant API',
    version: '1.0.0',
    description:
      'API REST de orientación administrativa y académica EPISI - UNS. Usa Dify y Gemini mediante un backend seguro. No envíes datos personales. Para probar el chat, pulsa Authorize e introduce la API_ACCESS_KEY propia del backend, no la clave de Dify.',
  },
  servers: [{ url: '/', description: 'Servidor actual' }],
  tags: [{ name: 'Sistema' }, { name: 'Chat' }],
  paths: {
    '/api/v1/health': {
      get: {
        tags: ['Sistema'],
        summary: 'Estado del backend',
        description:
          'Comprueba configuración local; no consulta Dify ni Gemini.',
        responses: {
          200: {
            description: 'Backend configurado',
            content: json(ref('Health')),
          },
          503: {
            description: 'Configuración incompleta',
            content: json(ref('Health')),
          },
        },
      },
    },
    '/api/v1/chat/messages': {
      post: {
        tags: ['Chat'],
        summary: 'Enviar una consulta a EPISI Assistant',
        description:
          'Primera consulta: solo query. Para continuar, reutiliza conversationId y sessionToken de la respuesta anterior. El token vence a los 7 días. No lo compartas.',
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: ref('ChatRequest'),
              examples: {
                nueva: {
                  summary: 'Nueva conversación',
                  value: {
                    query: '¿Cómo justifico una inasistencia por salud?',
                  },
                },
                continuacion: {
                  summary: 'Seguimiento (reemplaza los valores)',
                  value: {
                    query: '¿Y cuál es el plazo?',
                    conversationId: '123e4567-e89b-12d3-a456-426614174000',
                    sessionToken: 'TOKEN_DEVUELTO_POR_LA_API',
                  },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Respuesta generada',
            content: json(ref('ChatResponse')),
          },
          400: err('Entrada inválida o sesión vencida'),
          401: err('Clave de API inválida'),
          404: err('Conversación no disponible'),
          413: err('Solicitud demasiado grande'),
          415: err('Formato no admitido'),
          429: {
            ...err('Cuota del proveedor excedida'),
            headers: {
              'Retry-After': {
                schema: { type: 'string' },
                description: 'Segundos sugeridos para reintentar',
              },
            },
          },
          500: err('Error interno'),
          502: err('Error de Dify o respuesta inválida'),
          503: err('Configuración incompleta o proveedor no disponible'),
          504: err('Tiempo de espera excedido'),
        },
      },
    },
  },
  components: {
    securitySchemes: {
      BearerAuth: {
        type: 'http',
        scheme: 'bearer',
        description: 'API_ACCESS_KEY de Express (no DIFY_API_KEY).',
      },
    },
    schemas: {
      Health: {
        type: 'object',
        required: ['success', 'status', 'configured', 'requestId'],
        properties: {
          success: { type: 'boolean' },
          status: { type: 'string', enum: ['ok', 'not_configured'] },
          configured: { type: 'boolean' },
          requestId: { type: 'string' },
        },
      },
      ChatRequest: {
        type: 'object',
        additionalProperties: false,
        required: ['query'],
        properties: {
          query: {
            type: 'string',
            minLength: 1,
            maxLength: 2000,
            example: '¿Cómo reservo mi matrícula?',
          },
          conversationId: {
            type: 'string',
            nullable: true,
            description: 'Omitir para iniciar una conversación.',
          },
          sessionToken: {
            type: 'string',
            maxLength: 512,
            description:
              'Token firmado devuelto por el backend; requerido al continuar.',
          },
        },
      },
      Source: {
        type: 'object',
        required: ['document'],
        properties: {
          document: { type: 'string', example: 'reserva_matricula.md' },
          segmentId: { type: 'string' },
          score: { type: 'number' },
          position: { type: 'integer' },
        },
      },
      ChatResponse: {
        type: 'object',
        required: ['success', 'data', 'requestId'],
        properties: {
          success: { type: 'boolean', example: true },
          requestId: { type: 'string' },
          data: {
            type: 'object',
            required: [
              'messageId',
              'conversationId',
              'sessionToken',
              'answer',
              'sources',
              'createdAt',
            ],
            properties: {
              messageId: { type: 'string' },
              conversationId: { type: 'string', format: 'uuid' },
              sessionToken: { type: 'string' },
              answer: {
                type: 'string',
                description: 'Respuesta Markdown generada por el chatbot.',
              },
              sources: {
                type: 'array',
                items: ref('Source'),
                description:
                  'Fragmentos recuperados; no necesariamente respaldan cada afirmación.',
              },
              createdAt: {
                type: 'string',
                format: 'date-time',
                nullable: true,
              },
            },
          },
        },
      },
      ErrorResponse: {
        type: 'object',
        required: ['success', 'error', 'requestId'],
        properties: {
          success: { type: 'boolean', example: false },
          error: {
            type: 'object',
            required: ['code', 'message'],
            properties: {
              code: { type: 'string' },
              message: { type: 'string' },
            },
          },
          requestId: { type: 'string' },
        },
      },
    },
  },
};
