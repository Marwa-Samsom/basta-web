'use client';

import { useCallback, useMemo, useState } from 'react';
import { ApiError } from './api';

/**
 * خطأ كل خانة تحتها (1 ديسمبر 2026، بطلب صاحبة المشروع: «يصير حولين الخانة مربع احمر مع سبب
 * الخطا»). الخطأ الذي يخصّ خانة بعينها يظهر عليها — إطار أحمر وسببه تحتها مباشرةً — والشريط
 * الأحمر أعلى النموذج لما لا يخصّ خانة وحدها: انقطاع الاتصال، صلاحية، قاعدة على النموذج كله.
 *
 * الخادم يرسل مع كل 400 `details.fields: { [مسار الحقل]: الرسالة }` — من التحقق الشكلي
 * (`address.city`، `variants.0.price`) ومن `InvalidInputError(…, { field })` — بلغة الصفحة.
 * فحص الواجهة قبل الإرسال يكتب في الخريطة نفسها: خطأ الواجهة وخطأ الخادم شكل واحد.
 */

export type FieldErrors<K extends string = string> = { [P in K]?: string | undefined };

/** رسائل الحقول من ردّ الخادم، أو خريطة فارغة لخطأ لا يسمّي حقلاً */
export function apiFieldErrors(err: unknown): Record<string, string> {
  if (!(err instanceof ApiError)) return {};
  const fields = err.details?.['fields'];
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) return {};
  const out: Record<string, string> = {};
  for (const [path, message] of Object.entries(fields as Record<string, unknown>)) {
    if (typeof message === 'string' && message) out[path] = message;
  }
  return out;
}

/**
 * ما يخصّ الخانات من الخطأ، وما يبقى للشريط.
 *
 * `known` يربط مسار الخادم بمفتاح خانة في النموذج: مصفوفة إن كانت الأسماء نفسها، أو دالّة
 * تُرجع المفتاح أو null (مثلاً `variants.3.price` ← `variant-3-price`). الحقل الذي لا خانة له
 * يبقى في الشريط برسالته. والرسالة العامة تُقسَّم على « · » (كما يجمعها ApiError) وتُحذف منها
 * رسائل الخانات — فلا يتكرّر السبب تحت الخانة وفي الشريط.
 */
export function splitApiError<K extends string>(
  err: unknown,
  known: readonly K[] | ((path: string) => K | null),
  fallback: string,
): { fields: FieldErrors<K>; banner: string | null } {
  const message = err instanceof Error && err.message ? err.message : fallback;
  const server = apiFieldErrors(err);
  const map = typeof known === 'function' ? known : (path: string) => ((known as readonly string[]).includes(path) ? (path as K) : null);
  const fields: FieldErrors<K> = {};
  const placed = new Set<string>();
  for (const [path, text] of Object.entries(server)) {
    const key = map(path);
    if (key === null) continue;
    fields[key] ??= text;
    placed.add(text);
  }
  if (placed.size === 0) return { fields, banner: message };
  const rest = message.split(' · ').filter((part) => part && !placed.has(part));
  return { fields, banner: rest.length ? rest.join(' · ') : null };
}

/**
 * أول خانة عليها خطأ داخل `root` (أو الصفحة): تُمرَّر إلى وسط الشاشة ويُوضع المؤشّر فيها.
 * الغلاف الذي يحمل aria-invalid (خانة بوحدتها، مجموعة أزرار) يُركَّز أول عنصر قابل للتركيز فيه.
 * يُستدعى بعد أن يرسم React الخطأ — لذلك الإطار التالي لا الآن.
 */
export function focusFirstInvalid(root?: ParentNode | null): void {
  if (typeof window === 'undefined') return;
  window.requestAnimationFrame(() => {
    const scope: ParentNode = root ?? document;
    const first = scope.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (!first) return;
    const target = first.matches('input, select, textarea, button, [tabindex]')
      ? first
      : (first.querySelector<HTMLElement>('input:not([type="hidden"]), select, textarea, button, [tabindex]') ?? first);
    target.scrollIntoView({ block: 'center' });
    target.focus({ preventScroll: true });
  });
}

export interface FieldErrorsApi<K extends string> {
  /** رسالة كل خانة عليها خطأ */
  readonly errors: FieldErrors<K>;
  /** رسالة الخانة أو undefined — تُمرَّر إلى `error` في Field/TextInput */
  readonly of: (field: K) => string | undefined;
  readonly has: (field?: K) => boolean;
  /** يضع خريطة جديدة كاملة (فحص الواجهة) — ويُرجع هل فيها خطأ */
  readonly replace: (next: FieldErrors<K>) => boolean;
  readonly set: (field: K, message: string | null | undefined) => void;
  /** يمحو خطأ الخانة — عند أول تعديل فيها */
  readonly clear: (field: K) => void;
  readonly reset: () => void;
  /**
   * أخطاء الخادم على خاناتها، ويُرجع ما يبقى للشريط (أو null إن وُضع كل شيء على خانته).
   * الخانات التي لم يذكرها الخطأ تُمحى أخطاؤها السابقة.
   */
  readonly fromApi: (err: unknown, known: readonly K[] | ((path: string) => K | null), fallback: string) => string | null;
  /** يمرّر إلى أول خانة عليها خطأ ويركّز فيها */
  readonly focusFirst: (root?: ParentNode | null) => void;
}

/**
 * أخطاء خانات النموذج في مكان واحد. مثال:
 *
 *   const fe = useFieldErrors<'email' | 'password'>();
 *   if (fe.replace({ email: form.email ? undefined : t('البريد مطلوب.', 'Email is required.') })) return fe.focusFirst();
 *   try { … } catch (err) { setError(fe.fromApi(err, ['email', 'password'], t('تعذّر…', "Couldn't…"))); fe.focusFirst(); }
 *   <TextInput error={fe.of('email')} onChange={(e) => { fe.clear('email'); … }} />
 */
export function useFieldErrors<K extends string = string>(): FieldErrorsApi<K> {
  const [errors, setErrors] = useState<FieldErrors<K>>({});

  const replace = useCallback((next: FieldErrors<K>) => {
    const clean: FieldErrors<K> = {};
    for (const [k, v] of Object.entries(next) as [K, string | undefined][]) if (v) clean[k] = v;
    setErrors(clean);
    return Object.keys(clean).length > 0;
  }, []);
  const set = useCallback((field: K, message: string | null | undefined) => {
    setErrors((e) => {
      const next = { ...e };
      if (message) next[field] = message;
      else delete next[field];
      return next;
    });
  }, []);
  const clear = useCallback((field: K) => {
    // بلا خطأ على الخانة: الحالة نفسها فلا رسم جديد مع كل حرف
    setErrors((e) => {
      if (e[field] === undefined) return e;
      const next = { ...e };
      delete next[field];
      return next;
    });
  }, []);
  const reset = useCallback(() => setErrors((e) => (Object.keys(e).length ? {} : e)), []);
  const fromApi = useCallback(
    (err: unknown, known: readonly K[] | ((path: string) => K | null), fallback: string) => {
      const { fields, banner } = splitApiError(err, known, fallback);
      setErrors(fields);
      return banner;
    },
    [],
  );

  return useMemo(
    () => ({
      errors,
      of: (field: K) => errors[field],
      has: (field?: K) => (field === undefined ? Object.keys(errors).length > 0 : errors[field] !== undefined),
      replace,
      set,
      clear,
      reset,
      fromApi,
      focusFirst: focusFirstInvalid,
    }),
    [errors, replace, set, clear, reset, fromApi],
  );
}
