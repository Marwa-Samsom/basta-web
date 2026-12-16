import { documentLocale } from './i18n';
import { mockFetch } from '@/mock/fetch';
import { currentRole, demoToken, isSignedOut, markSignedOut } from '@/mock/role';

/**
 * عميل الواجهة البرمجية — نسخة العرض.
 *
 * لا خادم هنا: كل طلب يذهب إلى الطبقة الوهمية (src/mock) ويعود ردّاً بالشكل نفسه الذي
 * كانت الصفحات تقرؤه، وما يغيّره الزائر يُحفظ في متصفّحه وحده. لا رموز حقيقية ولا تجديد
 * جلسة: «الدخول» دور يختاره الشريط العلوي.
 *
 * Demo API client: every call is answered in-browser by the mock layer (src/mock).
 */

/** بادئة شكلية — لا يُتّصل بها أبداً */
export const API_BASE = '/api/v1';

export function apiBase(): string {
  return API_BASE;
}

/**
 * عنوان صورة: مسارات خادم الرفع (`/uploads/<key>/<file>`) تصير صور العرض المولّدة
 * (`/demo/<key>.svg`)، وما سواها (blob: و data: و /demo/…) يبقى كما هو.
 */
export function mediaUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  const m = /^\/uploads\/(.+)\/[^/]+$/.exec(path.split('?')[0] ?? '');
  return m ? `/demo/${m[1]}.svg` : path;
}

/** حدث «تغيّرت الجلسة» في التبويب نفسه */
const SESSION_CHANGED_EVENT = 'basta:session-changed';

export function subscribeSession(cb: () => void): () => void {
  window.addEventListener('storage', cb);
  window.addEventListener(SESSION_CHANGED_EVENT, cb);
  return () => {
    window.removeEventListener('storage', cb);
    window.removeEventListener(SESSION_CHANGED_EVENT, cb);
  };
}

export interface Tokens {
  accessToken: string;
}

/** الجلسة الوهمية: داخل دائماً بدور الشريط العلوي ما لم يضغط الزائر «خروج» */
export const session = {
  read(): Tokens | null {
    if (typeof window === 'undefined' || isSignedOut()) return null;
    return { accessToken: demoToken(currentRole()) };
  },
  write(_tokens: Tokens): void {
    if (typeof window === 'undefined') return;
    markSignedOut(false);
    window.dispatchEvent(new Event(SESSION_CHANGED_EVENT));
  },
  clear(): void {
    if (typeof window === 'undefined') return;
    markSignedOut(true);
    window.dispatchEvent(new Event(SESSION_CHANGED_EVENT));
  },
  roles(): string[] {
    const roles = claims()?.['roles'];
    return Array.isArray(roles) ? roles.filter((r): r is string => typeof r === 'string') : [];
  },
  userId(): string | null {
    const sub = claims()?.['sub'];
    return typeof sub === 'string' ? sub : null;
  },
};

function claims(): Record<string, unknown> | null {
  const access = session.read()?.accessToken;
  if (!access) return null;
  try {
    const payload = access.split('.')[1] ?? '';
    return JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** رأس لغة الصفحة لطلب يمرّ خارج api() */
export const pageLanguageHeaders = (): Record<string, string> =>
  typeof document === 'undefined' ? {} : { 'accept-language': document.documentElement.lang || 'ar' };

/** خطأ يحمل ما قاله «الخادم»: الرسالة والرمز والتفاصيل */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code: string | null = null,
    readonly details: Record<string, unknown> | null = null,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  static async from(res: Response): Promise<ApiError> {
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      return new ApiError(res.status, failed());
    }
    const data = body as { message?: string | string[]; code?: string; details?: Record<string, unknown> };
    const message = Array.isArray(data.message) ? data.message.join(' · ') : (data.message ?? failed());
    return new ApiError(res.status, message, data.code ?? null, data.details ?? null);
  }
}

const failed = (): string => (documentLocale() === 'en' ? "Couldn't complete the request." : 'تعذّر إتمام الطلب.');

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  file?: File;
  auth?: boolean;
  headers?: Record<string, string>;
}

function raw(path: string, options: RequestOptions): Promise<Response> {
  const headers: Record<string, string> = { ...(options.headers ?? {}) };
  let body: BodyInit | undefined;
  if (options.file) {
    const form = new FormData();
    form.append('file', options.file);
    body = form;
  } else if (options.body !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(options.body);
  }
  if (typeof document !== 'undefined') headers['accept-language'] ??= document.documentElement.lang || 'ar';
  return mockFetch(`${API_BASE}${path}`, { method: options.method ?? 'GET', headers, ...(body !== undefined ? { body } : {}) });
}

/** يُبقى للتوافق مع المستمع في الجذر — لا جلسة تنتهي في العرض */
export const SESSION_EXPIRED_EVENT = 'basta:session-expired';

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const res = await raw(path, options);
  if (!res.ok) throw await ApiError.from(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** «الخروج»: يُنسى الدور حتى «دخول» جديد */
export async function logout(): Promise<void> {
  session.clear();
  // «شوهد مؤخراً» والمقارنة لا يبقيان لمن يستعمل الجهاز بعده (10 ديسمبر 2026)
  // «شوهد مؤخراً» والمقارنة تُمحى عند الخروج — هنا مباشرةً: api.ts تقرؤه صفحات الخادم أيضاً، و recent.ts للمتصفّح وحده
  for (const key of ['basta.recent', 'basta.compare']) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      /* محجوب */
    }
    window.dispatchEvent(new Event(`${key}:change`));
  }
}

/** ملف (CSV/PDF) من الطبقة الوهمية — التنزيل يبقى في المتصفّح */
export async function apiBlob(path: string): Promise<Blob> {
  const res = await raw(path, {});
  if (!res.ok) throw await ApiError.from(res);
  return res.blob();
}
