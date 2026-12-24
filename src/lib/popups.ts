/**
 * النوافذ الإعلانية — ما يردّه الخادم وقواعد التكرار في المتصفّح (21 نوفمبر 2026).
 *
 * نافذة المتجر مرة في الأسبوع لكل زائر، وإعلان الحملة مرة واحدة للحملة كلها — يُحفظ ذلك في
 * localStorage عبر localStore (try/catch، وذاكرة الصفحة حين يُحجب التخزين: تبقى النافذة لا
 * تتكرّر في هذا التبويب). ونوافذ لوحة المتجر يحفظها الخادم (مرة لكل متجر).
 */
import { formatDate, nameIn, textIn, type Locale, type Translate } from './i18n';
import { daysAr } from './orders';
import { localStore } from './storage';

export interface PopupView {
  id: string;
  kind: 'admin_vendor' | 'store_visitor' | 'campaign_visitor' | 'campaign_invite';
  title: string;
  body: string | null;
  /** العنوان والنصّ بالإنجليزية إن كُتبا — بلاهما العربي (3 ديسمبر 2026) */
  titleEn?: string | null;
  bodyEn?: string | null;
  imageUrl: string | null;
  /** labelEn: نصّ الزرّ بالإنجليزية (19 ديسمبر 2026) — label كتبه صاحب النافذة بالعربية */
  cta: { kind: string; label: string | null; labelEn?: string | null; href: string | null; code: string | null } | null;
  campaign: { id: string; nameAr: string; nameEn?: string | null; startsAt: string; endsAt: string } | null;
  frequency: 'weekly' | 'once' | 'vendor';
  /** إعلان رمز خصم العمولة بنصّه الأصلي — يُكتب بلغة الصفحة (27 نوفمبر 2026) */
  commissionCode?: { code: string; pointsBps: number; durationDays: number; endsAt: string | null } | null;
}

/** بعد تحميل الصفحة بثانيتين — لا تقاطع أول ما يقرؤه الزائر */
export const POPUP_DELAY_MS = 2000;

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const keyOf = (id: string) => `basta.popup.${id}`;

/** رآها هذا الزائر في مدّتها؟ weekly: خلال سبعة أيام، once: مرة قط */
export function seenRecently(p: Pick<PopupView, 'id' | 'frequency'>, now = Date.now()): boolean {
  const at = Number(localStore.get(keyOf(p.id)));
  if (!at) return false;
  return p.frequency === 'once' ? true : now - at < WEEK_MS;
}

export function markSeen(id: string, now = Date.now()): void {
  localStore.set(keyOf(id), String(now));
}

const day = (iso: string, locale: Locale) => formatDate(locale, iso, 'dayMonth');

/** العنوان والنصّ بلغة الصفحة — نوعا الحملة يُكتبان من اسمها وموعدها */
export function popupText(p: PopupView, t: Translate, locale: Locale): { title: string; body: string | null } {
  if (p.kind === 'campaign_invite' && p.campaign) {
    const from = day(p.campaign.startsAt, locale);
    const to = day(p.campaign.endsAt, locale);
    const name = nameIn(locale, p.campaign);
    return {
      title: t(`${name} من ${from} إلى ${to}`, `${name} from ${from} to ${to}`),
      body: t('شارك بكوبون لمتجرك', 'Take part with a coupon for your shop'),
    };
  }
  if (p.kind === 'campaign_visitor' && p.campaign) {
    return { title: nameIn(locale, p.campaign), body: t(`العروض حتى ${day(p.campaign.endsAt, locale)}`, `Offers until ${day(p.campaign.endsAt, locale)}`) };
  }
  if (p.commissionCode) {
    const c = p.commissionCode;
    const points = (c.pointsBps / 100).toLocaleString('en', { maximumFractionDigits: 2, useGrouping: false });
    const by = c.endsAt ? formatDate(locale, c.endsAt, 'date', 'Asia/Amman') : null;
    return {
      title: t(`رمز خصم على العمولة: ${c.code}`, `Commission discount code: ${c.code}`),
      body: t(
        `عمولتك تنزل ${points}% لمدة ${daysAr(c.durationDays)} من تفعيله. ${by ? `فعّله قبل ${by}.` : 'فعّله من «المحفظة».'}`,
        `Your commission drops ${points}% for ${daysAr(c.durationDays, 'en')} from activation. ${by ? `Activate it before ${by}.` : 'Activate it from your wallet.'}`,
      ),
    };
  }
  return { title: textIn(locale, p.title, p.titleEn), body: textIn(locale, p.body, p.bodyEn) };
}

/** نصّ الزرّ: ما كتبه صاحب النافذة بلغة الصفحة، وإلا الافتراضي لنوعه */
export function ctaLabel(cta: NonNullable<PopupView['cta']>, t: Translate, locale: Locale): string {
  if (cta.label) return textIn(locale, cta.label, cta.labelEn);
  switch (cta.kind) {
    case 'campaign':
      return t('شوف العروض', 'See the offers');
    case 'campaign_coupon':
      return t('شارك', 'Take part');
    case 'commission_code':
      return t('فعّل الآن', 'Activate now');
    case 'product':
      return t('شوف المنتج', 'View the product');
    case 'category':
      return t('تصفّح الفئة', 'Browse the category');
    case 'coupon':
      return t('انسخ الرمز', 'Copy the code');
    default:
      return t('افتح', 'Open');
  }
}

/** صفحات لا تُفتح فيها نافذة أبداً: الدفع ونتيجته */
export function popupBlocked(pathname: string): boolean {
  return /^\/(checkout|orders)(\/|$)/.test(pathname);
}

/** سياق الصفحة العامة كما يفهمه الخادم */
export function popupContext(pathname: string): { context: 'home' | 'store' | 'page'; shop?: string } {
  if (pathname === '/') return { context: 'home' };
  const m = /^\/s\/([^/]+)\/?$/.exec(pathname);
  if (m) return { context: 'store', shop: decodeURIComponent(m[1]!) };
  return { context: 'page' };
}
