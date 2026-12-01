import { seed, type DemoState } from './seed';

/**
 * حالة العرض: البيانات الوهمية وما يغيّره الزائر. في المتصفّح تُحفظ في localStorage
 * فتبقى بعد إعادة التحميل؛ وفي الخادم (صفحات المتجر المُصيَّرة هناك) نسخة البذرة كما هي.
 *
 * Demo state: fixtures + whatever the visitor changed, persisted in the browser only.
 */
const KEY = 'basta.demo.state';
/** يُرفع عند تغيير شكل البذرة — الحالة المحفوظة القديمة تُرمى */
const VERSION = 8;

let state: DemoState | null = null;

function load(): DemoState {
  const fresh = seed();
  if (typeof window === 'undefined') return fresh;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return fresh;
    const saved = JSON.parse(raw) as { v: number; s: DemoState };
    return saved.v === VERSION ? { ...fresh, ...saved.s } : fresh;
  } catch {
    return fresh;
  }
}

export function db(): DemoState {
  state ??= load();
  return state;
}

/** يُستدعى بعد كل تعديل */
export function save(): void {
  if (typeof window === 'undefined' || !state) return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ v: VERSION, s: state }));
  } catch {
    // التخزين ممتلئ أو محجوب: يبقى التغيير في ذاكرة الصفحة حتى إعادة التحميل
  }
}

/** يرجع العرض إلى بياناته الأولى */
export function resetDemo(): void {
  state = seed();
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* محجوب */
  }
}

/** معرّف جديد لسجلّ أنشأه الزائر — بشكل UUID v4 كي تقبله التحقّقات في الواجهة */
export function newId(): string {
  const hex = (n: number) =>
    Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  return `${hex(8)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(12)}`;
}

export const nowIso = (): string => new Date().toISOString();
