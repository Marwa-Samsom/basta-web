/**
 * نواة الطبقة الوهمية — نسخة العرض بلا خادم.
 *
 * كل طلب كانت الواجهة ترسله إلى الخادم يصل هنا بدلاً منه: طريقة + مسار + استعلام + جسم،
 * ويعود ردّاً بالشكل نفسه الذي كانت الصفحات تقرؤه. لا منطق تجاري ولا حسابات حقيقية:
 * بيانات ثابتة، وما يغيّره الزائر يُحفظ في متصفّحه وحده (store.ts).
 *
 * Mock core for the UI demo: every request the UI used to send to the API is routed
 * here by method + path pattern and answered with fixture JSON of the same shape.
 */

export type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD';

export interface MockRequest {
  method: Method;
  /** المسار بلا /api/v1 وبلا الاستعلام — مثل /vendor/products/123 */
  path: string;
  params: Record<string, string>;
  query: URLSearchParams;
  /** الجسم مفكوكاً من JSON، أو null */
  body: Record<string, unknown> | null;
  /** ملف مرفوع (multipart) إن وُجد */
  file: File | null;
  headers: Record<string, string>;
  /** لغة الطلب من accept-language أو lang= */
  lang: 'ar' | 'en';
}

/** ردّ بحالة غير 200 — `fail(404, 'غير موجود')` */
export class MockReply {
  constructor(
    readonly status: number,
    readonly body: unknown,
    readonly contentType = 'application/json',
  ) {}
}

export const fail = (status: number, message: string, code: string | null = null, details: Record<string, unknown> | null = null): MockReply =>
  new MockReply(status, { statusCode: status, message, code, details });

export const noContent = (): MockReply => new MockReply(204, null);

/** ملف نصّي (CSV) للتنزيل */
export const textFile = (text: string, contentType = 'text/csv;charset=utf-8'): MockReply => new MockReply(200, text, contentType);

type Handler = (req: MockRequest) => unknown;

interface Route {
  method: Method;
  pattern: string;
  regex: RegExp;
  keys: string[];
  handler: Handler;
}

const routes: Route[] = [];

function compile(pattern: string): { regex: RegExp; keys: string[] } {
  const keys: string[] = [];
  const source = pattern
    .split('/')
    .map((part) => {
      if (part.startsWith(':')) {
        keys.push(part.slice(1).replace(/\*$/, ''));
        return part.endsWith('*') ? '(.+)' : '([^/]+)';
      }
      return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('/');
  return { regex: new RegExp(`^${source}/?$`), keys };
}

/** تسجيل مسار: `on('GET', '/vendor/products/:id', (req) => …)` */
export function on(method: Method, pattern: string, handler: Handler): void {
  const { regex, keys } = compile(pattern);
  routes.push({ method, pattern, regex, keys, handler });
}

export const get = (pattern: string, handler: Handler) => on('GET', pattern, handler);
export const post = (pattern: string, handler: Handler) => on('POST', pattern, handler);
export const put = (pattern: string, handler: Handler) => on('PUT', pattern, handler);
export const patch = (pattern: string, handler: Handler) => on('PATCH', pattern, handler);
export const del = (pattern: string, handler: Handler) => on('DELETE', pattern, handler);

/**
 * ردّ احتياطي لمسار لم يُسجَّل: قائمة فارغة للقراءة، ونجاح يعيد الجسم للكتابة —
 * لا خطأ يُسقط الصفحة. Fallback for unknown endpoints: empty list / echo success.
 */
function fallback(req: MockRequest): unknown {
  if (req.method === 'GET' || req.method === 'HEAD') {
    return { items: [], data: [], total: 0, page: 1, pageSize: 20, nextCursor: null, hasMore: false };
  }
  if (req.method === 'DELETE') return new MockReply(204, null);
  return { ok: true, id: `demo-${Date.now().toString(36)}`, ...(req.body ?? {}) };
}

export interface Dispatched {
  status: number;
  body: unknown;
  contentType: string;
}

export function dispatch(req: Omit<MockRequest, 'params'>): Dispatched {
  // المسارات المسجّلة لاحقاً تغلب الأقدم: الأدقّ يُسجَّل بعد العامّ إن تداخلا
  for (let i = routes.length - 1; i >= 0; i--) {
    const route = routes[i]!;
    if (route.method !== req.method && !(req.method === 'HEAD' && route.method === 'GET')) continue;
    const match = route.regex.exec(req.path);
    if (!match) continue;
    const params: Record<string, string> = {};
    route.keys.forEach((k, idx) => {
      const raw = match[idx + 1] ?? '';
      try {
        params[k] = decodeURIComponent(raw);
      } catch {
        params[k] = raw;
      }
    });
    try {
      const out = route.handler({ ...req, params });
      if (out instanceof MockReply) return { status: out.status, body: out.body, contentType: out.contentType };
      return { status: out === undefined ? 204 : 200, body: out ?? null, contentType: 'application/json' };
    } catch (err) {
      if (typeof console !== 'undefined') console.warn(`[demo] ${req.method} ${req.path} handler threw`, err);
      return { status: 200, body: fallback({ ...req, params }), contentType: 'application/json' };
    }
  }
  const out = fallback({ ...req, params: {} });
  if (out instanceof MockReply) return { status: out.status, body: out.body, contentType: out.contentType };
  return { status: 200, body: out, contentType: 'application/json' };
}

/** للتشخيص: كل الأنماط المسجّلة */
export const registeredRoutes = (): string[] => routes.map((r) => `${r.method} ${r.pattern}`);

/** خطأ يخصّ خانة بعينها — `details.fields` ليظهر سببه تحت الخانة كما يرسله الخادم */
export const failField = (status: number, message: string, field: string, code = 'VALIDATION'): MockReply =>
  fail(status, message, code, { fields: { [field]: message } });
