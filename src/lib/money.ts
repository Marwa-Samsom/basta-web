/**
 * تنسيق المال في الواجهة.
 * يعكس apps/api/src/common/money/money.ts — والخانات تُقرأ من العملة لا تُفترض.
 */
import { toLatinDigits } from './digits';

const MINOR_UNIT_DIGITS: Readonly<Record<string, number>> = {
  USD: 2, EUR: 2, GBP: 2, SAR: 2, AED: 2, EGP: 2, QAR: 2,
  JOD: 3, KWD: 3, BHD: 3, OMR: 3, TND: 3,
  JPY: 0, KRW: 0,
};

export function minorUnitDigits(currency: string): number {
  const digits = MINOR_UNIT_DIGITS[currency.toUpperCase()];
  if (digits === undefined) throw new Error(`عملة غير معروفة: ${currency}`);
  return digits;
}

/**
 * الأرقام اللاتينية افتراضياً ولو كانت اللغة عربية — القرار نفسه في
 * apps/api/src/common/money/money.ts. لغة `ar` تعطي الأرقام الهندية تلقائياً،
 * وهي تكسر محاذاة `tabular-nums` في كل جدول، وتختلط بأرقام الطلبات اللاتينية.
 */
export type NumberingSystem = 'latn' | 'arab';

export function formatMoney(
  minorUnits: bigint,
  currency: string,
  locale = 'ar',
  numberingSystem: NumberingSystem = 'latn',
): string {
  const digits = minorUnitDigits(currency);
  const value = Number(minorUnits) / 10 ** digits;
  return new Intl.NumberFormat(`${locale}-u-nu-${numberingSystem}`, {
    style: 'currency',
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

/** أقصى ما يُكتب: 9,999,999 وحدة وكسرها — MAX_PARSED_WHOLE_DIGITS في الخادم */
export const MAX_AMOUNT_WHOLE_DIGITS = 7;

/** لماذا رُفض المبلغ: ليس مبلغاً، فاصلة في غير الآلاف، خانات عشرية أكثر من العملة، فوق الحدّ */
export type AmountError = 'invalid' | 'comma' | 'decimals' | 'max';

/**
 * قراءة مبلغ كتبه إنسان بقاعدة الخادم نفسها (parse في apps/api/src/common/money/money.ts) — 10 ديسمبر 2026.
 * كانت كل شاشة تقرأ المبلغ بطريقتها: الكوبونات تقبل «12,50» كسراً، والمحرّر يرفضها، والخادم يرفضها.
 *   - الأرقام العربية-الهندية تُوحَّد، والفاصلة العشرية العربية «٫» نقطة: «١٢٫٥» = 12.5
 *   - الفاصلة (, أو ٬) تفصل الآلاف وحدها في مجموعات من ثلاث: «1,250.50» تُقبل و«12,50» تُرفض
 *   - سبع خانات صحيحة على الأكثر
 * بلا عملة: لا فحص للخانات العشرية — لما تُعرف العملة استعمل parseAmount أو toMinor.
 */
export function readAmount(
  raw: string,
): { ok: true; negative: boolean; whole: string; frac: string } | { ok: false; error: Exclude<AmountError, 'decimals'> } {
  const spaced = toLatinDigits(raw).replace(/\s/g, '').replace(/٫/g, '.');
  if (/[,٬]/.test(spaced) && !/^-?\d{1,3}([,٬]\d{3})+(\.\d+)?$/.test(spaced)) return { ok: false, error: 'comma' };
  const cleaned = spaced.replace(/[,٬]/g, '');
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return { ok: false, error: 'invalid' };
  const negative = cleaned.startsWith('-');
  const [whole = '0', frac = ''] = cleaned.replace('-', '').split('.');
  if (whole.replace(/^0+/, '').length > MAX_AMOUNT_WHOLE_DIGITS) return { ok: false, error: 'max' };
  return { ok: true, negative, whole, frac };
}

/** المبلغ بالوحدات الصغرى للعملة — أو سبب الرفض. «12.500» بالدينار = 12500 لا 1250 */
export function parseAmount(raw: string, currency: string): { ok: true; minor: bigint } | { ok: false; error: AmountError } {
  const read = readAmount(raw);
  if (!read.ok) return read;
  const digits = minorUnitDigits(currency);
  if (read.frac.length > digits) return { ok: false, error: 'decimals' };
  const minor = BigInt(read.whole + read.frac.padEnd(digits, '0'));
  return { ok: true, minor: read.negative ? -minor : minor };
}

/** المبلغ بالوحدات الصغرى أو null إن لم يكن مبلغاً تقبله العملة — بلا عدد عشري في الطريق (ADR-001) */
export function toMinor(raw: string, currency: string): bigint | null {
  const parsed = parseAmount(raw, currency);
  return parsed.ok ? parsed.minor : null;
}
