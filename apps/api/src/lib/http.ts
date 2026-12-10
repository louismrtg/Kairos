const DEFAULT_ALLOWED_ORIGINS = [
  'tauri://localhost',
  'http://tauri.localhost',
  'https://tauri.localhost',
  'https://appassets.androidplatform.net',
  'https://kairos.lmrtg.eu.org',
  'http://localhost:1420',
  'http://localhost:3000',
  'http://localhost:3001',
  'http://localhost:5173',
  'http://127.0.0.1:1420',
  'http://127.0.0.1:5173',
];

function resolveAllowedOrigin(requestOrigin: string | null): string | null {
  if (!requestOrigin) return null;
  const extra = (process.env.KAIROS_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const allowed = new Set([...DEFAULT_ALLOWED_ORIGINS, ...extra]);
  if (allowed.has(requestOrigin)) {
    return requestOrigin;
  }
  return null;
}

export function buildCorsHeaders(request: Request): Headers {
  const headers = new Headers();
  const origin = resolveAllowedOrigin(request.headers.get('origin'));
  if (origin) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Vary', 'Origin');
  }
  headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Kairos-Setup-Secret');
  headers.set('Access-Control-Max-Age', '86400');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Referrer-Policy', 'no-referrer');
  headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
  headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  return headers;
}

export function corsPreflight(request: Request): Response {
  return new Response(null, {
    status: 204,
    headers: buildCorsHeaders(request),
  });
}

export function jsonResponse(request: Request, body: unknown, status = 200): Response {
  const headers = buildCorsHeaders(request);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  return new Response(JSON.stringify(body), { status, headers });
}

export function errorResponse(
  request: Request,
  status: number,
  code: string,
  message: string,
  details?: unknown
): Response {
  return jsonResponse(
    request,
    {
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
      },
    },
    status
  );
}
