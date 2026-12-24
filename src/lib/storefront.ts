/**
 * قراءة المتجر من الخادم — للمكوّنات التي تُصيَّر في الخادم.
 *
 * بوابة المرحلة 07 البند الرابع: **صفحة المنتج كاملة في مصدر HTML قبل
 * JavaScript.** لذلك تُجلب البيانات هنا لا في المتصفّح: محرّك البحث الذي
 * يقرأ الصفحة لا ينتظر سكربتاً، والمشتري على شبكة بطيئة يرى المنتج قبل أن
 * يصل ملف واحد.
 */

import { unstable_cache } from 'next/cache';
import { notFound } from 'next/navigation';
import { intlLocale, type Locale } from './i18n';
import { mediaUrl } from './api';
import { mockFetch } from '@/mock/fetch';

/** نسخة العرض: لا خادم — البيانات من الطبقة الوهمية (src/mock) والصور من /demo */
export const API_BASE = '/api/v1';

export const imageUrl = (path: string | null): string | null => mediaUrl(path);

export interface Price {
  minorUnits: string;
  currency: string;
  formatted: string;
}

export interface ProductCard {
  id: string;
  slug: string;
  nameAr: string;
  nameEn: string | null;
  price: Price;
  compareAtPrice: Price | null;
  vendor: { id: string; slug: string; nameAr: string; nameEn?: string | null };
  thumbnail: string | null;
  available: number;
  isSoldOut: boolean;
}

export interface FacetBucket {
  id: string;
  label: string;
  /** الاسم الإنجليزي إن كتبه صاحبه — labelIn يختار */
  labelEn?: string | null;
  count: number;
}

export interface Facets {
  brands: FacetBucket[];
  vendors: FacetBucket[];
  attributes: { attributeId: string; nameAr: string; nameEn?: string | null; values: FacetBucket[] }[];
  priceRange: { minMinor: string; maxMinor: string; currency: string } | null;
}

export interface ListResult {
  items: ProductCard[];
  page: number;
  pageSize: number;
  total: number;
  engine: 'meili' | 'db';
  tookMs: number;
  facets: Facets;
  /** «هل تقصد…؟»: بحث بلا نتيجة ولا تصفية — أقرب الأسماء بلغة الصفحة (29 نوفمبر 2026) */
  didYouMean?: string[];
}

export interface ProductPage {
  id: string;
  slug: string;
  nameAr: string;
  nameEn: string | null;
  descriptionAr: string | null;
  descriptionEn?: string | null;
  /** عملة الأسعار المعروضة — عملة المشتري، أو عملة المتجر إن تعذّر الصرف */
  currency: string;
  /** العملة التي سعّر بها المتجر */
  storeCurrency: string;
  /** فئة المنتج في متجره — null إن لم يضعه البائع في فئة */
  storeCategory: { id: string; nameAr: string; nameEn?: string | null } | null;
  brand: { id: string; nameAr: string; nameEn?: string | null } | null;
  vendor: {
    id: string;
    slug: string;
    nameAr: string;
    nameEn?: string | null;
    shippingPolicyAr: string | null;
    returnPolicyAr: string | null;
    shippingPolicyEn?: string | null;
    returnPolicyEn?: string | null;
    ratingAvg: number;
    ratingCount: number;
  };
  images: { id: string; variantId: string | null; optionValueId: string | null; altAr: string | null; altEn?: string | null; urls: Record<string, string> }[];
  attributes: {
    attributeId: string;
    nameAr: string;
    nameEn?: string | null;
    code: string;
    valueAr: string | null;
    valueEn?: string | null;
    hexColor: string | null;
    number: string | null;
    boolean: boolean | null;
  }[];
  variants: {
    id: string;
    sku: string;
    price: Price;
    /** سعر المتجر بعملته حين تختلف عن عملة العرض */
    originalPrice: Price | null;
    compareAtPrice: Price | null;
    available: number;
    options: {
      attributeId: string;
      nameAr: string;
      nameEn?: string | null;
      code: string;
      valueId: string;
      valueAr: string;
      valueEn?: string | null;
      hexColor: string | null;
    }[];
  }[];
  available: number;
  isSoldOut: boolean;
  priceFrom: Price;
}

export interface ShopPage {
  vendor: {
    id: string;
    slug: string;
    nameAr: string;
    nameEn: string | null;
    descriptionAr: string | null;
    descriptionEn?: string | null;
    shippingPolicyAr: string | null;
    returnPolicyAr: string | null;
    shippingPolicyEn?: string | null;
    returnPolicyEn?: string | null;
    ratingAvg: number;
    ratingCount: number;
    /** الشعار والغلاف (VD-05) — null: أيقونة المتجر والغلاف الفارغ */
    logoUrl?: string | null;
    coverUrl?: string | null;
    since: string;
    isSuspended: boolean;
  };
  /** فئات المتجر التي فيها معروض — أزرار التصفية بترتيب البائع */
  categories: { id: string; nameAr: string; nameEn?: string | null; count: number }[];
  products: ProductCard[];
  page: number;
  pageSize: number;
  total: number;
}

/** بطاقة متجر في دليل المتاجر */
export interface ShopCard {
  id: string;
  slug: string;
  nameAr: string;
  nameEn?: string | null;
  descriptionAr: string | null;
  descriptionEn?: string | null;
  ratingAvg: number;
  ratingCount: number;
  /** مصغّرة الشعار — null: أيقونة المتجر */
  logoUrl?: string | null;
  productCount: number;
  categories: string[];
  /** الفئات نفسها بأسمائها الإنجليزية (والعربي لفئة بلا اسم إنجليزي) */
  categoriesEn?: string[];
}

/**
 * جلب من الخادم مع إعادة توليد دورية (ISR): الصفحة تُبنى مرة وتُخدم مخزّنة
 * دقيقةً، فلا يضرب كل زائر قاعدة البيانات. والسعر والمخزون أحدث من دقيقة
 * في السلة والدفع لا هنا — صفحة المنتج تعرض، لا تحجز.
 */
async function get<T>(path: string, revalidate = 60, currency?: string, lang?: Locale): Promise<T> {
  // عملة العرض واللغة في العنوان: التخزين مفتاحه العنوان، فلكل عملة ولغة نسختها. والعربية
  // بلا معامل — عنوانها كما كان قبل زرّ اللغة
  const query = [currency ? `currency=${currency}` : '', lang === 'en' ? 'lang=en' : ''].filter(Boolean).join('&');
  const url = query ? `${path}${path.includes('?') ? '&' : '?'}${query}` : path;
  const res = await cachedFetch(revalidate)(url);
  if (res.status === 404) notFound();
  return res.body as T;
}

/**
 * التخزين يحفظ الردّ ونوعه معاً، فالـ 404 يُخزَّن كما يُخزَّن الـ 200 (DISC-062، 30 نوفمبر 2026). كان
 * `fetch` بـ `next.revalidate` لا يكتب في مخزنه إلا ردّاً ناجحاً: منتج أوقفته الإدارة يردّ 404 عند إعادة
 * التوليد فلا يُكتب شيء، وتبقى صفحته القديمة بسعرها تُخدم بلا نهاية. الآن يصير «غير موجود» خلال الدقيقة.
 * خطأ الخادم (5xx) يُرمى ولا يُخزَّن، فتبقى آخر نسخة سليمة إلى أن يعود.
 */
type Cached = { status: 200 | 404; body: unknown };
const cachedFetchers = new Map<number, (url: string) => Promise<Cached>>();
async function fetchFresh(url: string): Promise<Cached> {
  const res = await mockFetch(`${API_BASE}${url}`);
  if (res.status === 404) return { status: 404, body: null };
  if (!res.ok) throw new Error(`تعذّر تحميل ${url}: ${res.status}`);
  return { status: 200, body: await res.json() };
}
function cachedFetch(revalidate: number): (url: string) => Promise<Cached> {
  // صفر = بلا تخزين (البحث، الدليل): من الخادم مباشرة كل مرة — unstable_cache لا يقبل الصفر
  if (revalidate <= 0) return fetchFresh;
  let fetcher = cachedFetchers.get(revalidate);
  if (!fetcher) {
    fetcher = unstable_cache(fetchFresh, ['storefront-get', String(revalidate)], { revalidate });
    cachedFetchers.set(revalidate, fetcher);
  }
  return fetcher;
}

/**
 * معامل المسار كما يعطيه Next يصل **مشفَّراً** (`%D8%B9…`) للروابط العربية.
 * تشفيره ثانيةً يُنتج `%25D8…` فيردّ الخادم 404 — أو 414 حين يطول الرابط
 * إلى ثلاثة أضعافه. يُفكّ أولاً ثم يُشفَّر مرة واحدة: صحيح أيّاً كان ما وصل.
 */
export function decodeParam(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value; // % مكسورة في الرابط: تُمرَّر كما هي فيردّ الخادم 404 لا 500
  }
}

const slugPath = (slug: string): string => encodeURIComponent(decodeParam(slug));

export const getProduct = (slug: string, currency?: string, lang?: Locale): Promise<ProductPage> =>
  get(`/storefront/products/${slugPath(slug)}`, 60, currency, lang);

/** مراجعة موثّقة كما تُعرض — الاسم الأول وحده، والمتغيّر الذي اشتُري */
export interface ProductReview {
  id: string;
  rating: number;
  title: string | null;
  body: string | null;
  createdAt: string;
  author: string;
  variant: string | null;
  variantEn: string | null;
  verified: boolean;
}

export interface ProductReviews {
  /** بمنزلة عشرية واحدة، و null بلا مراجعات */
  average: number | null;
  count: number;
  distribution: Record<'1' | '2' | '3' | '4' | '5', number>;
  /** الأحدث أولاً، عشر في الصفحة */
  items: ProductReview[];
}

/**
 * مراجعات المنتج طازجة في كل زيارة كصفحة المتجر: من كتب مراجعته وفتح الصفحة يراها فوراً،
 * لا بعد دقيقة من التخزين. الصفحة الأولى هنا في HTML؛ ما بعدها يطلبه المتصفّح.
 */
export const getProductReviews = (productId: string): Promise<ProductReviews> => get(`/products/${productId}/reviews`, 0);

/**
 * صفحة المتجر تُقرأ طازجة في كل زيارة لا من التخزين: حالته (معلَّق أو معتمد) تتغيّر بقرار
 * إداري، والتخزين يخدم النسخة القديمة لأول زائر بعد انقضائه مهما قدمت — بعد إعادة «غزة»
 * ظهر «لا يستقبل طلبات حالياً» لأول زائرة بعد يوم كامل (J-18، 21 أكتوبر 2026). الطلب
 * الواحد للخادم أرخص من متجر يبدو مغلقاً وهو مفتوح، أو مفتوحاً وهو معلَّق.
 */
export function getShop(
  slug: string,
  opts: { category?: string | undefined; page?: number | undefined; currency?: string | undefined; lang?: Locale | undefined } = {},
): Promise<ShopPage> {
  const query = new URLSearchParams();
  if (opts.category) query.set('category', opts.category);
  if (opts.page && opts.page > 1) query.set('page', String(opts.page));
  const qs = query.toString();
  return get(`/storefront/shops/${slugPath(slug)}${qs ? `?${qs}` : ''}`, 0, opts.currency, opts.lang);
}

export interface CurrencyOption {
  code: string;
  nameAr: string;
  nameEn: string;
  symbol: string;
}

/** العملات التي يختار منها المشتري وعملة الزائر الجديد — الخطأ لا يُسقط الرأس */
/**
 * العملات المتاحة وافتراضية الإدارة. نسخة 15 ثانية لا خمس دقائق: تغيير «عملة العرض
 * الافتراضية» من الإعدادات كان لا يبلغ الزائر الجديد إلا بعدها (ACFG-107).
 */
export const getCurrencies = (): Promise<{ defaultCurrency: string; currencies: CurrencyOption[] }> =>
  get<{ defaultCurrency: string; currencies: CurrencyOption[] }>('/storefront/currencies', 15).catch(() => ({
    defaultCurrency: 'JOD',
    currencies: [],
  }));

/** دليل المتاجر — حلّ محلّ «كل الأقسام» حين صارت الفئات لكل متجر (14 أكتوبر 2026) */
/** أطول اسم متجر يبحث فيه الخادم (ShopsQueryDto.q) — فوقه 400، ولا متجر باسم أطول منه */
export const SHOP_NAME_MAX = 80;

export function getShops(opts: { q?: string | undefined; page?: number | undefined } = {}): Promise<{
  items: ShopCard[];
  page: number;
  pageSize: number;
  total: number;
  /** «متاجر قريبة من بحثك» حين لا يطابق اسمٌ البحث كاملاً (DISC-075) */
  suggestions?: ShopCard[];
  /** «هل تقصد…؟» — أقرب أسماء متاجر حين لا نتيجة (1 ديسمبر 2026) */
  didYouMean?: string[];
}> {
  const query = new URLSearchParams();
  if (opts.q?.trim()) query.set('q', opts.q.trim());
  if (opts.page && opts.page > 1) query.set('page', String(opts.page));
  const qs = query.toString();
  return get(`/storefront/shops${qs ? `?${qs}` : ''}`, opts.q ? 0 : 120);
}

export interface Banner {
  id: string;
  titleAr: string | null;
  /** نسخ إنجليزية اختيارية لما تكتبه الإدارة (27 نوفمبر 2026) — بلاها يُعرض العربي */
  titleEn?: string | null;
  linkUrl: string | null;
  imageUrl: string;
}

export interface ContentPage {
  slug: string;
  titleAr: string;
  bodyAr: string;
  titleEn?: string | null;
  bodyEn?: string | null;
  updatedAt: string;
}

/** ما تديره الإدارة (AD-18 و AD-19) — دقيقة تخزين تكفي، والخطأ لا يُسقط الرئيسية */
export const getBanners = (placement: string): Promise<Banner[]> =>
  get<Banner[]>(`/storefront/banners?placement=${placement}`, 60).catch(() => []);

export const getFeatured = (currency?: string, lang?: Locale): Promise<ProductCard[]> =>
  get<ProductCard[]>('/storefront/featured', 60, currency, lang).catch(() => []);

/** حملة جارية في الرئيسية (AD-17) — بطاقاتها بمخطّط المميّز نفسه */
export interface Campaign {
  id: string;
  nameAr: string;
  nameEn?: string | null;
  placement: 'home_top' | 'home_middle';
  endsAt: string;
  couponCode: string | null;
  products: ProductCard[];
}

/** الخطأ يعني «لا حملات» لا صفحة ساقطة — والبناء لا يحتاج خادماً حيّاً */
export const getCampaigns = (currency?: string, lang?: Locale): Promise<Campaign[]> =>
  get<Campaign[]>('/storefront/campaigns', 60, currency, lang).catch(() => []);

/** كوبون متجر مشارك في حملة — على حساب متجره (21 نوفمبر 2026) */
export interface CampaignCoupon {
  code: string;
  type: 'percent' | 'fixed' | 'free_shipping';
  valueBps: number | null;
  valueMinorUnits: string | null;
  maxDiscountMinorUnits: string | null;
  minOrderMinorUnits: string | null;
  currency: string | null;
  endsAt: string | null;
  shop: { slug: string; nameAr: string; nameEn: string | null };
}

/** صفحة الحملة الجارية: منتجاتها وكوبونات المتاجر المشاركة */
export interface CampaignPage {
  id: string;
  nameAr: string;
  nameEn?: string | null;
  startsAt: string;
  endsAt: string;
  couponCode: string | null;
  products: ProductCard[];
  coupons: CampaignCoupon[];
}

/** دقيقة تخزين — المنتهية أو الموقوفة 404 من الخادم فصفحة «غير موجود» */
export const getCampaign = (id: string, currency?: string, lang?: Locale): Promise<CampaignPage> =>
  get<CampaignPage>(`/storefront/campaigns/${encodeURIComponent(decodeParam(id))}`, 60, currency, lang);

/**
 * بلا تخزين: النسخة المخزّنة 5 دقائق كانت تبقى بعد إلغاء النشر أكثر من 6 دقائق — إعادة التوليد في الخلفية
 * تلقى 404 فيُبقي Next القديمة (DISC-085). الصفحات قليلة الزيارة، والقراءة طلب واحد صغير.
 */
export const getPage = (slug: string): Promise<ContentPage> => get(`/pages/${slugPath(slug)}`, 0);

/** أطول كلمة بحث يقبلها الخادم (StorefrontQueryDto.q) — وحدّ خانة البحث */
export const SEARCH_MAX = 120;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid = (v: string) => (UUID.test(v) ? v : null);
/** فئة المتجر يشترط الخادم فيها الإصدار 4 (IsUUID('4')) — غيره 400 يُسقط الصفحة (DISC-045) */
const uuid4 = (v: string) => (/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v) ? v : null);
const count = (max: number) => (v: string) => (/^[1-9]\d{0,6}$/.test(v) && Number(v) <= max ? v : null);
const minor = (v: string) => (/^\d{1,12}$/.test(v) ? v : null);

/**
 * معاملات القائمة كما يقبلها /storefront/products وحده، بقيمها الصالحة — DISC-033، 26 أكتوبر 2026.
 * كانت تُمرَّر كلها، والخادم يرفض الحقل غير المعروف والقيمة المعطوبة بـ400 فتسقط الصفحة: رابط
 * إعلان فيه utm_source، أو page=abc، أو sort=popular، أو كلمة فوق 120 حرفاً يفتح «حدث خلل غير
 * متوقّع» بدل النتائج. غير المعروف والمعطوب يُسقطان (الصفحة الأولى والترتيب الافتراضي)، والكلمة
 * الطويلة تُقصّ. والعملة من الكوكي لا من العنوان: رابط منسوخ يفتح بعملة من يفتحه.
 */
const LIST_PARAMS: Record<string, (v: string) => string | null> = {
  q: (v) => v.slice(0, SEARCH_MAX).trim() || null,
  vendorId: uuid,
  storeCategory: uuid4,
  brandId: uuid,
  attrs: (v) => (v.length <= 500 && /^[0-9a-f-]{36}(,[0-9a-f-]{36})*,?$/i.test(v) ? v : null),
  minPrice: minor,
  maxPrice: minor,
  inStock: (v) => (v === 'true' ? v : null),
  sort: (v) => (['relevance', 'price_asc', 'price_desc', 'newest'].includes(v) ? v : null),
  page: count(1_000_000),
  pageSize: count(48),
};

export function listParams(raw: Record<string, string | string[] | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, clean] of Object.entries(LIST_PARAMS)) {
    const value = raw[key];
    const v = (Array.isArray(value) ? value[0] : value)?.trim();
    const kept = v ? clean(v) : null;
    if (kept) out[key] = kept;
  }
  return out;
}

export function listProducts(params: Record<string, string | undefined>, currency?: string, lang?: Locale): Promise<ListResult> {
  const query = new URLSearchParams(listParams(params));
  // البحث لا يُخزَّن: كل كلمة استعلام جديد، والتخزين يملأ الذاكرة بلا فائدة
  return get(`/storefront/products?${query.toString()}`, params['q'] ? 0 : 60, currency, lang);
}

export const num = (value: number, locale: Locale = 'ar'): string =>
  new Intl.NumberFormat(locale === 'en' ? intlLocale(locale) : 'ar-JO-u-nu-latn').format(value);
