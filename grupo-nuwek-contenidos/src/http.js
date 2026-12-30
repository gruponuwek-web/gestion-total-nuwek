// fetch con reintentos, timeout y clasificación de errores de cada plataforma.
export class ApiError extends Error {
  constructor(message, { status = 0, code = null, provider = '', needsReauth = false, rateLimited = false, body = null } = {}) {
    super(message);
    Object.assign(this, { status, code, provider, needsReauth, rateLimited, body });
  }
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function classify(provider, status, body) {
  // Meta Graph API
  const fbErr = body && body.error && typeof body.error === 'object' ? body.error : null;
  if (fbErr && (fbErr.code !== undefined || fbErr.type)) {
    const code = fbErr.code;
    const needsReauth = code === 190 || code === 102 || code === 10 || (code === 200 && /permission/i.test(fbErr.message || ''));
    const rateLimited = [4, 17, 32, 613, 80001, 80004].includes(code);
    return { message: fbErr.error_user_msg || fbErr.message, code, needsReauth, rateLimited };
  }
  // TikTok (open api v2)
  if (body && body.error && typeof body.error === 'object' && body.error.code && body.error.code !== 'ok') {
    const c = body.error.code;
    return { message: body.error.message || c, code: c, needsReauth: /access_token|scope/.test(c), rateLimited: c === 'rate_limit_exceeded' };
  }
  // TikTok Business API: {code, message}
  if (body && typeof body.code === 'number' && body.code !== 0 && 'request_id' in body) {
    return { message: body.message, code: body.code, needsReauth: [40001, 40100, 40102, 40104, 40105].includes(body.code), rateLimited: body.code === 40100 && /limit/i.test(body.message) };
  }
  // OAuth estándar (Google, LinkedIn, X)
  if (body && typeof body.error === 'string') {
    return { message: body.error_description || body.error, code: body.error, needsReauth: ['invalid_grant', 'invalid_token', 'unauthorized_client'].includes(body.error) || status === 401, rateLimited: status === 429 };
  }
  // Google APIs {error:{code,message,status}}
  if (body && body.error && body.error.status) {
    return { message: body.error.message, code: body.error.status, needsReauth: status === 401 || body.error.status === 'UNAUTHENTICATED', rateLimited: status === 429 || body.error.status === 'RESOURCE_EXHAUSTED' };
  }
  const msg = (body && (body.message || body.detail || body.title || body.debug_info?.message || (typeof body.error === 'string' ? body.error : null))) || (typeof body === 'string' && body.trim() ? `HTTP ${status}: ${body.trim().slice(0, 200)}` : `HTTP ${status}`);
  return { message: msg, code: status, needsReauth: status === 401, rateLimited: status === 429 };
}

/**
 * request(provider, url, { method, headers, query, form, json, retries })
 * Devuelve el JSON parseado. Lanza ApiError en fallos.
 */
export async function request(provider, url, opts = {}) {
  const { method = 'GET', headers = {}, query, form, json, retries = 2, timeout = 25000 } = opts;
  const u = new URL(url);
  if (query) for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') u.searchParams.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  const init = { method, headers: { Accept: 'application/json', ...headers } };
  if (form) { init.body = new URLSearchParams(Object.entries(form).filter(([, v]) => v !== undefined && v !== null)).toString(); init.headers['Content-Type'] = 'application/x-www-form-urlencoded'; }
  if (json) { init.body = JSON.stringify(json); init.headers['Content-Type'] = 'application/json'; }
  if (opts.body !== undefined) init.body = opts.body; // archivo o FormData (subida directa)

  let attempt = 0;
  for (;;) {
    let res, text, body;
    try {
      res = await fetch(u, { ...init, signal: AbortSignal.timeout(timeout) });
      text = await res.text();
      try { body = text ? JSON.parse(text) : {}; } catch { body = { raw: text.slice(0, 500) }; }
    } catch (e) {
      if (attempt < retries) { attempt++; await sleep(800 * 2 ** attempt); continue; }
      throw new ApiError(`Sin respuesta de ${provider}: ${e.message}`, { provider });
    }
    const isErrorBody = body && (body.error && (typeof body.error === 'string' || body.error.message || (body.error.code && body.error.code !== 'ok')))
      || (typeof body?.code === 'number' && body.code !== 0 && 'request_id' in body);
    if (res.ok && !isErrorBody) return body;

    const info = classify(provider, res.status, body);
    const transient = info.rateLimited || res.status >= 500;
    if (transient && attempt < retries) {
      attempt++;
      const wait = Number(res.headers.get('retry-after')) * 1000 || 1500 * 2 ** attempt;
      await sleep(Math.min(wait, 20000));
      continue;
    }
    throw new ApiError(info.message || 'Error desconocido', { status: res.status, code: info.code, provider, needsReauth: info.needsReauth, rateLimited: info.rateLimited, body });
  }
}

export { sleep };
