export function readConfig(env = process.env) {
  const baseUrl = (env.DIFY_BASE_URL || 'https://api.dify.ai/v1').replace(
    /\/+$/,
    '',
  );
  const url = new URL(baseUrl);
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw new Error(
      'DIFY_BASE_URL debe ser una URL HTTPS sin credenciales ni parámetros',
    );
  const timeoutMs = Number(env.DIFY_TIMEOUT_MS || 50000);
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 55000)
    throw new Error('DIFY_TIMEOUT_MS debe estar entre 1000 y 55000');
  const origins = (env.CORS_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (
    origins.some((s) => {
      try {
        const u = new URL(s);
        return !['http:', 'https:'].includes(u.protocol) || u.origin !== s;
      } catch {
        return true;
      }
    })
  )
    throw new Error(
      'CORS_ORIGINS debe contener orígenes exactos, sin barra final',
    );
  return {
    baseUrl,
    timeoutMs,
    origins,
    difyKey: env.DIFY_API_KEY?.trim() || '',
    accessKey: env.API_ACCESS_KEY?.trim() || '',
    sessionSecret: env.SESSION_SECRET?.trim() || '',
  };
}
export function isReady(config) {
  return Boolean(
    config.difyKey &&
    config.accessKey.length >= 32 &&
    config.sessionSecret.length >= 32 &&
    config.accessKey !== config.sessionSecret &&
    config.difyKey !== config.accessKey &&
    config.difyKey !== config.sessionSecret,
  );
}
