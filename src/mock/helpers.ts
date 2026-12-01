import { formatMoney, minorUnitDigits } from '@/lib/money';
import type { MockRequest } from './core';
import { db } from './store';
import type { Attribute, Category, Customer, Product, Shop, Variant } from './seed';

/**
 * أدوات مشتركة لمعالجات الأقسام: المال المنسّق، وإسقاط المنتج والمتجر على شكل الردود،
 * والترقيم. لا قواعد تجارية — أسعار صرف ثابتة للعرض وحده.
 *
 * Shared helpers for section handlers (formatting/projection only — no business rules).
 */

/** كم وحدة من العملة تساوي ديناراً واحداً — أرقام ثابتة للعرض */
export const RATES: Record<string, number> = { JOD: 1, USD: 1.41, SAR: 5.29, EGP: 69, AED: 5.18, EUR: 1.3 };

export const CURRENCIES = [
  { code: 'JOD', nameAr: 'دينار أردني', nameEn: 'Jordanian Dinar', symbol: 'د.أ' },
  { code: 'USD', nameAr: 'دولار أمريكي', nameEn: 'US Dollar', symbol: '$' },
  { code: 'SAR', nameAr: 'ريال سعودي', nameEn: 'Saudi Riyal', symbol: 'ر.س' },
  { code: 'EGP', nameAr: 'جنيه مصري', nameEn: 'Egyptian Pound', symbol: 'ج.م' },
];

/** يحوّل مبلغاً بأصغر وحدة من عملة إلى أخرى بسعر العرض الثابت */
export function convert(minor: number, from: string, to: string): number {
  if (from === to) return minor;
  const major = minor / 10 ** minorUnitDigits(from);
  const target = (major / (RATES[from] ?? 1)) * (RATES[to] ?? 1);
  return Math.round(target * 10 ** minorUnitDigits(to));
}

export const fmt = (minor: number, currency: string, lang: 'ar' | 'en' = 'ar'): string =>
  formatMoney(BigInt(Math.round(minor)), currency, lang);

export interface Price {
  minorUnits: string;
  currency: string;
  formatted: string;
}

/** سعر بشكل الخادم `{ minorUnits, currency, formatted }` — محوَّلاً إلى عملة العرض إن طُلبت */
export function price(minor: number, from: string, to: string = from, lang: 'ar' | 'en' = 'ar'): Price {
  const value = convert(minor, from, to);
  return { minorUnits: String(value), currency: to, formatted: fmt(value, to, lang) };
}

/** عملة العرض من الطلب (?currency=) وإلا الدينار */
export const displayCurrencyOf = (req: MockRequest): string => {
  const c = req.query.get('currency');
  return c && RATES[c] ? c : 'JOD';
};

/** مسار صورة بأسلوب خادم الرفع — `lib/api.mediaUrl` يحوّله إلى /demo/<key>.svg */
export const upload = (key: string, file = 'thumb.webp'): string => `/uploads/${key}/${file}`;

export const imageUrls = (key: string): Record<string, string> => ({
  thumb: upload(key, 'thumb.webp'),
  full: upload(key, 'full.webp'),
  medium: upload(key, 'medium.webp'),
  'thumb.webp': upload(key, 'thumb.webp'),
  'medium.webp': upload(key, 'medium.webp'),
  'full.webp': upload(key, 'full.webp'),
});

// ——— البحث في المجموعات ———
export const shopById = (id: string): Shop | undefined => db().shops.find((s) => s.id === id);
export const shopBySlug = (slug: string): Shop | undefined => db().shops.find((s) => s.slug === slug);
export const productById = (id: string): Product | undefined => db().products.find((p) => p.id === id);
export const productBySlug = (slug: string): Product | undefined => db().products.find((p) => p.slug === slug);
export const categoryById = (id: string | null): Category | undefined => (id ? db().categories.find((c) => c.id === id) : undefined);
export const customerById = (id: string): Customer | undefined => db().customers.find((c) => c.id === id);

export function variantOf(variantId: string): { product: Product; variant: Variant } | undefined {
  for (const product of db().products) {
    const variant = product.variants.find((v) => v.id === variantId);
    if (variant) return { product, variant };
  }
  return undefined;
}

/** قيم الخيارات لمتغيّر مع خاصيّتها */
export function optionsOf(variant: Variant): { attribute: Attribute; value: Attribute['values'][number] }[] {
  const out: { attribute: Attribute; value: Attribute['values'][number] }[] = [];
  for (const id of variant.optionValueIds) {
    for (const attribute of db().attributes) {
      const value = attribute.values.find((v) => v.id === id);
      if (value) out.push({ attribute, value });
    }
  }
  return out;
}

/** «أزرق / وسط» — تسمية المتغيّر، أو null لمنتج بلا متغيّرات */
export function variantLabel(variant: Variant, lang: 'ar' | 'en' = 'ar'): string | null {
  const opts = optionsOf(variant);
  if (!opts.length) return null;
  return opts.map((o) => (lang === 'en' ? o.value.valueEn : o.value.valueAr)).join(' / ');
}

export const available = (p: Product): number => p.variants.reduce((n, v) => n + Math.max(0, v.stock - v.reserved), 0);
export const minPrice = (p: Product): number => Math.min(...p.variants.map((v) => v.priceMinor));

/** منتج ظاهر للمشترين: منشور، غير موقوف، ومتجره معتمد */
export const isPublic = (p: Product): boolean => p.status === 'active' && !p.blocked && shopById(p.vendorId)?.status === 'approved';

/** بطاقة المنتج كما في /storefront/products */
export function productCard(p: Product, currency = 'JOD', lang: 'ar' | 'en' = 'ar') {
  const shop = shopById(p.vendorId)!;
  const cheapest = p.variants.reduce((a, b) => (b.priceMinor < a.priceMinor ? b : a));
  const avail = available(p);
  return {
    id: p.id,
    slug: p.slug,
    nameAr: p.nameAr,
    nameEn: p.nameEn,
    price: price(cheapest.priceMinor, shop.currency, currency, lang),
    compareAtPrice: cheapest.compareAtMinor ? price(cheapest.compareAtMinor, shop.currency, currency, lang) : null,
    vendor: { id: shop.id, slug: shop.slug, nameAr: shop.nameAr, nameEn: shop.nameEn },
    thumbnail: upload(p.imageKey),
    available: avail,
    isSoldOut: avail === 0,
  };
}

/** ترقيم بسيط: ?page=&pageSize= */
export function paginate<T>(items: T[], req: MockRequest, defaultSize = 20) {
  const page = Math.max(1, Number(req.query.get('page')) || 1);
  const pageSize = Math.max(1, Math.min(100, Number(req.query.get('pageSize') ?? req.query.get('limit')) || defaultSize));
  return { items: items.slice((page - 1) * pageSize, page * pageSize), page, pageSize, total: items.length };
}

/** مطابقة نصّ بحث بلا فرق حالة الأحرف */
export const matches = (q: string | null, ...fields: (string | null | undefined)[]): boolean => {
  if (!q?.trim()) return true;
  const needle = q.trim().toLowerCase();
  return fields.some((f) => f?.toLowerCase().includes(needle));
};

export const nameOf = (x: { nameAr: string; nameEn?: string | null }, lang: 'ar' | 'en'): string =>
  lang === 'en' && x.nameEn ? x.nameEn : x.nameAr;
