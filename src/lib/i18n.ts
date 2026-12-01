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

/** التاريخ بصيغته الموحّدة — `timeZone` لما يُقرأ يوماً بتوقيت ثابت (التقارير بـ UTC، الحملات بعمّان) */
export function formatDate(locale: Locale, value: string | number | Date, kind: DateKind = 'date', timeZone?: string): string {
  const key = `${locale}|${kind}|${timeZone ?? ''}`;
  let fmt = formatters.get(key);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(intlLocale(locale), { ...DATE_OPTIONS[kind], ...(timeZone ? { timeZone } : {}) });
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
