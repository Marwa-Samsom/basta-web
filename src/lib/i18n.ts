/**
 * لغة الموقع — قرار صاحبة المشروع 2 نوفمبر 2026: زرّ في الرأس يقلب الموقع كله بين
 * العربية والإنجليزية، والعرض الأصلي وعد باللغتين.
 *
 * الاختيار كوكي لا تخزين محلي، كعملة العرض: الصفحة تُصيَّر في الخادم بلغتها واتجاهها
 * (`<html lang dir>`)، فلا ترمش عربيةً ثم تنقلب. بلا كوكي: العربية.
 *
 * النصّ يُكتب باللغتين حيث يُستعمل — `t('السلة', 'Cart')` — فالعربي يبقى مقروءاً في
 * مكانه، وما لم يُترجم بعد يبقى عربياً لا مفتاحاً فارغاً. الترجمة تمشي قسماً قسماً.
 */
export type Locale = 'ar' | 'en';

export const LOCALE_COOKIE = 'basta.lang';
export const DEFAULT_LOCALE: Locale = 'ar';

/**
 * معامل اللغة في الرابط (19 ديسمبر 2026) — تقرير تدقيق اللغتين: الكوكي وحده لا ينتقل مع رابط يُشارَك، فرابط
 * صفحة إنجليزية كان يفتح عربياً لمن ليس عنده كوكي. «?lang=en» لمن لم يختر لغة بعد (proxy.ts)، والصفحة الإنجليزية
 * تحمله في شريط العنوان (LocaleInUrl) فيُنسخ معها. العربية الافتراضية بلا معامل.
 */
export const LOCALE_PARAM = 'lang';

/** الرابط نفسه بلغة معيّنة: العربية بلا معامل، والإنجليزية بـ ?lang=en — لروابط hreflang */
export function hrefIn(locale: Locale, path: string): string {
  const [base, query = ''] = path.split('?') as [string, string?];
  const params = new URLSearchParams(query);
  params.delete(LOCALE_PARAM);
  if (locale !== DEFAULT_LOCALE) params.set(LOCALE_PARAM, locale);
  const q = params.toString();
  return q ? `${base}?${q}` : base;
}

export const isLocale = (value: unknown): value is Locale => value === 'ar' || value === 'en';

export const dirOf = (locale: Locale): 'rtl' | 'ltr' => (locale === 'ar' ? 'rtl' : 'ltr');

/** نصّ باللغتين — لقوائم ثابتة (أقسام اللوحة، روابط التذييل) تُعرَّف خارج المكوّن */
export interface Bilingual {
  ar: string;
  en: string;
}

export type Translate = (ar: string, en: string) => string;

export const translator =
  (locale: Locale): Translate =>
  (ar, en) =>
    locale === 'en' ? en : ar;

export const pick = (locale: Locale, text: Bilingual): string => text[locale];

/**
 * اسم كتبه البائع (متجر، فئة، منتج): الإنجليزي حين يكون الموقع بالإنجليزية وكتبه، وإلا العربي
 * كما كتبه — الاسم لا يُترجم آلياً.
 */
export const nameIn = (locale: Locale, x: { nameAr: string; nameEn?: string | null | undefined }): string =>
  textIn(locale, x.nameAr, x.nameEn);

/**
 * نصّ كتبه إنسان بلغتين (قيمة خاصية، سياسة متجر، عنوان صفحة، اسم منتج في طلب): الإنجليزي حين يكون
 * الموقع بالإنجليزية وكُتب، وإلا العربي — كـ nameIn لأي زوج حقول (27 نوفمبر 2026).
 */
export function textIn(locale: Locale, ar: string, en: string | null | undefined): string;
export function textIn(locale: Locale, ar: string | null, en: string | null | undefined): string | null;
export function textIn(locale: Locale, ar: string | null, en: string | null | undefined): string | null {
  return locale === 'en' && en?.trim() ? en : ar;
}

/** قيمة خاصية أو محور (أحمر/Red) */
export const valueIn = (locale: Locale, x: { valueAr: string; valueEn?: string | null | undefined }): string =>
  textIn(locale, x.valueAr, x.valueEn);

/** وجه تصفية من الخادم: label عربي، و labelEn إن كتبه صاحبه */
export const labelIn = (locale: Locale, x: { label: string; labelEn?: string | null | undefined }): string =>
  textIn(locale, x.label, x.labelEn);

/** نسخة اللغة من قيمتين بالشكل نفسه — `localized(locale, STATUS_LABEL, STATUS_LABEL_EN)[s]` */
export const localized = <T>(locale: Locale, ar: T, en: T): T => (locale === 'en' ? en : ar);

/** لغة Intl للتواريخ والأعداد: الأرقام لاتينية في اللغتين — DESIGN-SYSTEM §7 */
export const intlLocale = (locale: Locale): string => (locale === 'ar' ? 'ar-u-nu-latn' : 'en-GB');

/**
 * لغة الصفحة من `<html lang>` — لما يعمل خارج React (رسائل عميل الواجهة البرمجية).
 * في الخادم لا مستند: العربية.
 */
export function documentLocale(): Locale {
  if (typeof document === 'undefined') return DEFAULT_LOCALE;
  return document.documentElement.lang.toLowerCase().startsWith('en') ? 'en' : 'ar';
}

/**
 * صيغ التاريخ والوقت — مكان واحد للغتين (PARITY-S2، 27 نوفمبر 2026). كانت كل صفحة تختار صيغتها:
 * العربية بـ 12 ساعة («6:05 م») والإنجليزية بـ 24 («18:05»)، و `dateStyle: 'medium'` يكتب العربية
 * أرقاماً («07/09/2026») والإنجليزية «7 Sept 2026». الآن البنية نفسها في اللغتين: اليوم ثم اسم الشهر
 * كاملاً ثم السنة، والوقت بـ 12 ساعة — «م/ص» بالعربية و «AM/PM» بالإنجليزية.
 *
 *   date          7 سبتمبر 2026            7 September 2026
 *   dateTime      7 سبتمبر 2026 في 6:05 م   7 September 2026 at 6:05 PM
 *   time          6:05 م                   6:05 PM
 *   dayMonth      7 سبتمبر                 7 September
 *   dayMonthTime  7 سبتمبر، 6:05 م          7 September, 6:05 PM
 *   monthYear     سبتمبر 2026              September 2026
 *   fullDateTime  الاثنين، 7 سبتمبر 2026 في 6:05 م   Monday, 7 September 2026 at 6:05 PM
 */
export type DateKind = 'date' | 'dateTime' | 'time' | 'dayMonth' | 'dayMonthTime' | 'monthYear' | 'fullDateTime';

const CLOCK: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit', hourCycle: 'h12' };
const DATE_OPTIONS: Readonly<Record<DateKind, Intl.DateTimeFormatOptions>> = {
  date: { day: 'numeric', month: 'long', year: 'numeric' },
  dateTime: { day: 'numeric', month: 'long', year: 'numeric', ...CLOCK },
  time: CLOCK,
  dayMonth: { day: 'numeric', month: 'long' },
  dayMonthTime: { day: 'numeric', month: 'long', ...CLOCK },
  monthYear: { month: 'long', year: 'numeric' },
  fullDateTime: { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', ...CLOCK },
};

const formatters = new Map<string, Intl.DateTimeFormat>();

/**
 * توقيت المنصّة — نفسه في الخادم (apps/api: checkout.service و promotions/domain/popup.ts) — 10 ديسمبر 2026.
 * الواجهة تُصيَّر في الخادم بـ TZ=UTC (Dockerfile): تاريخ بلا توقيت كان يُكتب بتوقيت UTC في الخادم
 * ثم بتوقيت جهاز الزائر في المتصفّح — يوم مختلف قرب منتصف الليل وتحذير عدم تطابق الترطيب
 * (تاريخ التقييم، «حتى» الحملة، «منذ» المتجر). الآن توقيت واحد للطرفين.
 */
export const PLATFORM_TIME_ZONE = 'Asia/Amman';

/** التاريخ بصيغته الموحّدة — بتوقيت المنصّة افتراضياً؛ `timeZone` لما يُقرأ يوماً بتوقيت آخر (التقارير بـ UTC) */
export function formatDate(
  locale: Locale,
  value: string | number | Date,
  kind: DateKind = 'date',
  timeZone: string = PLATFORM_TIME_ZONE,
): string {
  const key = `${locale}|${kind}|${timeZone}`;
  let fmt = formatters.get(key);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(intlLocale(locale), { ...DATE_OPTIONS[kind], timeZone });
    formatters.set(key, fmt);
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  // en-GB يكتب «pm» صغيرة — AM/PM كما يقرؤها الزائر الإنجليزي. والمسافة الضيّقة التي لا تنكسر قبلها
  // (U+202F) مسافة عادية: النصّ نفسه في كل متصفّح، ويُنسخ ويُبحث كما يُرى
  return fmt
    .formatToParts(date)
    .map((p) =>
      p.type === 'dayPeriod' && locale === 'en'
        ? p.value.toUpperCase()
        : p.type === 'literal'
          ? p.value.replace(/[  ]/g, ' ')
          : p.value,
    )
    .join('');
}

/**
 * خانات التاريخ والوقت بتوقيت المنصّة — 10 ديسمبر 2026. العرض صار بتوقيت المنصّة (formatDate)، والخانات
 * كانت تقرأ وتكتب بتوقيت جهاز المستخدم (`new Date('2026-12-10T18:00')`، `getHours()`): في غزة شتاءً
 * (UTC+2) وعمّان (UTC+3) كان ما يُكتب «6:00 م» يُعرض «7:00 م». الآن الخانة والعرض توقيت واحد.
 *
 * قيمة الخانة كما في `<input type="datetime-local">` و DateField: `YYYY-MM-DDTHH:mm`، أو `YYYY-MM-DD`.
 */
const zonedParts = new Map<string, Intl.DateTimeFormat>();

/** أجزاء اللحظة بساعة الحائط في `timeZone` */
function wallClock(at: Date, timeZone: string): { y: number; m: number; d: number; h: number; min: number } {
  let fmt = zonedParts.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    zonedParts.set(timeZone, fmt);
  }
  const p = Object.fromEntries(fmt.formatToParts(at).map((x) => [x.type, x.value]));
  return { y: Number(p['year']), m: Number(p['month']), d: Number(p['day']), h: Number(p['hour']) % 24, min: Number(p['minute']) };
}

const pad2 = (n: number) => String(n).padStart(2, '0');
const inputOf = (w: { y: number; m: number; d: number; h: number; min: number }, withTime: boolean) =>
  `${w.y}-${pad2(w.m)}-${pad2(w.d)}${withTime ? `T${pad2(w.h)}:${pad2(w.min)}` : ''}`;
const INPUT = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/;

/** لحظة ISO ← قيمة خانة بتوقيت المنصّة («2026-12-10T18:00») — فارغة لقيمة فارغة أو غير صالحة */
export function isoToZonedInput(iso: string | Date | null | undefined, withTime = true, timeZone: string = PLATFORM_TIME_ZONE): string {
  if (!iso) return '';
  const at = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  return inputOf(wallClock(at, timeZone), withTime);
}

/**
 * قيمة خانة بتوقيت المنصّة ← لحظة ISO. فرق التوقيت يُقرأ عند اللحظة نفسها لا الآن، فيصحّ في الصيف
 * والشتاء. `null` لقيمة غير صالحة.
 */
export function zonedInputToIso(value: string | null | undefined, timeZone: string = PLATFORM_TIME_ZONE): string | null {
  const m = INPUT.exec(value ?? '');
  if (!m) return null;
  const wall = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] ?? 0), Number(m[5] ?? 0));
  if (Number.isNaN(wall)) return null;
  const offsetAt = (t: number) => {
    const w = wallClock(new Date(t), timeZone);
    return Date.UTC(w.y, w.m - 1, w.d, w.h, w.min) - Math.floor(t / 60_000) * 60_000;
  };
  // الفرق قبل يوم وبعد يوم يحيطان بأي تغيير توقيت: ما يعيد ساعة الحائط نفسها هو الصحيح؛ ساعة تتكرّر
  // (رجوع التوقيت) تُقرأ بأولاهما، وساعة غير موجودة (القفزة) بفرق ما قبلها فتتقدّم بقدر القفزة
  const DAY = 86_400_000;
  const candidates = [wall - offsetAt(wall - DAY), wall - offsetAt(wall + DAY)];
  const exact = candidates.filter((t) => offsetAt(t) === wall - t).sort((a, b) => a - b);
  return new Date(exact[0] ?? candidates[0]!).toISOString();
}

/** الآن قيمةَ خانة بتوقيت المنصّة — `roundHour` يُسقط الدقائق («من الساعة الحالية») */
export function nowZonedInput(opts: { withTime?: boolean; roundHour?: boolean; timeZone?: string } = {}): string {
  const w = wallClock(new Date(), opts.timeZone ?? PLATFORM_TIME_ZONE);
  return inputOf(opts.roundHour ? { ...w, min: 0 } : w, opts.withTime ?? true);
}

/** قيمة خانة بعد `days` يوماً بساعة الحائط نفسها — «حتى» بعد أسبوع من «من» */
export function shiftZonedInput(value: string, days: number): string {
  const m = INPUT.exec(value);
  if (!m) return '';
  const t = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days, Number(m[4] ?? 0), Number(m[5] ?? 0)));
  return inputOf({ y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), h: t.getUTCHours(), min: t.getUTCMinutes() }, m[4] !== undefined);
}
