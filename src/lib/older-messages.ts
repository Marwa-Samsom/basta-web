/**
 * خيط رسائل بالصفحات (10 ديسمبر 2026): الخادم يعيد آخر 50 رسالة و`olderCursor`، و«رسائل أقدم» تجلب ما
 * قبلها بـ `?before=`. كانت المحادثة وخيط النزاع يُحمَّلان كاملين في كل فتح وكل رجوع للصفحة.
 */
export interface PagedThread<M extends { id: string }> {
  messages: M[];
  /** معرّف أقدم رسالة معروضة إن بقي قبلها شيء — null: هذه أول المحادثة */
  olderCursor: string | null;
}

/** عنوان «رسائل أقدم» لخيط مفتوح */
export const olderPath = (path: string, cursor: string): string => `${path}?before=${encodeURIComponent(cursor)}`;

/**
 * الصفحة الأحدث (تحديث الرجوع للصفحة) فوق ما جُلب قبلها من «رسائل أقدم»: ما قبل أول رسالة فيها يبقى،
 * ومؤشّره معه — كان التحديث سيرمي ما فتحه القارئ بنفسه. إن لم تلتقِ بما عندنا (وصل أكثر من صفحة
 * جديدة وهو بعيد) تُعرض وحدها بمؤشّرها، فلا تبقى فجوة بين القديم والجديد.
 */
export function mergeLatest<M extends { id: string }, T extends PagedThread<M>>(prev: T | null, next: T): T {
  const first = next.messages[0];
  if (!prev || !first || next.olderCursor === null) return next;
  const at = prev.messages.findIndex((m) => m.id === first.id);
  if (at <= 0) return next;
  return { ...next, messages: [...prev.messages.slice(0, at), ...next.messages], olderCursor: prev.olderCursor };
}

/** صفحة «رسائل أقدم» أمام ما هو معروض — بلا تكرار لو تداخلتا */
export function prependOlder<M extends { id: string }, T extends PagedThread<M>>(cur: T, older: PagedThread<M>): T {
  const shown = new Set(cur.messages.map((m) => m.id));
  return { ...cur, messages: [...older.messages.filter((m) => !shown.has(m.id)), ...cur.messages], olderCursor: older.olderCursor };
}
