import { dispatch, type Method } from './core';
import './handlers';

/**
 * بديل fetch للواجهة البرمجية في نسخة العرض: يأخذ العنوان والخيارات كما كانت تُرسل إلى
 * الخادم، ويعيد Response من الطبقة الوهمية — لا شبكة أبداً.
 *
 * Drop-in replacement for fetch() against the (now absent) API.
 */
const PREFIX = /^(?:https?:\/\/[^/]+)?(?:\/api\/v1)?/;

export async function mockFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const url = new URL(input.replace(PREFIX, '') || '/', 'http://demo.local');
  const headers: Record<string, string> = {};
  new Headers(init.headers).forEach((v, k) => {
    headers[k] = v;
  });

  let body: Record<string, unknown> | null = null;
  let file: File | null = null;
  if (typeof init.body === 'string') {
    try {
      body = JSON.parse(init.body) as Record<string, unknown>;
    } catch {
      body = null;
    }
  } else if (typeof FormData !== 'undefined' && init.body instanceof FormData) {
    body = {};
    init.body.forEach((v, k) => {
      if (typeof v === 'string') body![k] = v;
      else file = v;
    });
  }

  const langParam = url.searchParams.get('lang');
  const lang: 'ar' | 'en' = langParam === 'en' || (!langParam && (headers['accept-language'] ?? '').startsWith('en')) ? 'en' : 'ar';

  const out = dispatch({
    method: ((init.method ?? 'GET').toUpperCase() as Method),
    path: url.pathname.replace(/\/+$/, '') || '/',
    query: url.searchParams,
    body,
    file,
    headers,
    lang,
  });

  if (out.status === 204) return new Response(null, { status: 204 });
  const payload = typeof out.body === 'string' && out.contentType !== 'application/json' ? out.body : JSON.stringify(out.body);
  return new Response(payload, { status: out.status, headers: { 'content-type': out.contentType } });
}
