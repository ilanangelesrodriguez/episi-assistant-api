export function config(env = process.env) {
  const positive = (k, d, min, max) => {
    const v = Number(env[k] || d);
    if (!Number.isInteger(v) || v < min || v > max)
      throw Error(`Configuración inválida: ${k}`);
    return v;
  };
  const baseUrl = (env.DIFY_BASE_URL || 'https://api.dify.ai/v1').replace(
    /\/+$/,
    '',
  );
  const u = new URL(baseUrl);
  if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash)
    throw Error('DIFY_BASE_URL debe ser HTTPS');
  const accessKey = env.API_ACCESS_KEY || '',
    difyKey = env.DIFY_API_KEY || '';
  if (
    accessKey.length < 32 ||
    !difyKey ||
    accessKey === difyKey ||
    !env.DATABASE_URL
  )
    throw Error('Configura DATABASE_URL, API_ACCESS_KEY (32+) y DIFY_API_KEY');
  return {
    baseUrl,
    accessKey,
    difyKey,
    timeout: positive('DIFY_TIMEOUT_MS', 50000, 1000, 55000),
    guestLimit: positive('GUEST_DAILY_LIMIT', 10, 1, 10000),
    userLimit: positive('USER_DAILY_LIMIT', 100, 1, 10000),
    globalLimit: positive('GLOBAL_DAILY_LIMIT', 500, 1, 1000000),
    guestHours: positive('GUEST_HOURS', 24, 1, 168),
    sessionDays: positive('SESSION_DAYS', 7, 1, 90),
    port: positive('PORT', 3000, 1, 65535),
  };
}
