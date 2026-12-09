import { fold } from '@/lib/arabic-fold';
import { del, fail, get, patch, post, put, type MockRequest } from '../core';
import {
  available,
  categoryById,
  convert,
  CURRENCIES,
  customerById,
  displayCurrencyOf,
  imageUrls,
  isPublic,
  nameOf,
  optionsOf,
  paginate,
  price,
  productById,
  productBySlug,
  productCard,
  RATES,
  shopById,
  shopBySlug,
  upload,
  variantLabel,
  variantOf,
} from '../helpers';
import { DEMO_USER, type Order, type Product, type Shop, type SubOrder } from '../seed';
import type { StoreCart } from '../seed/store';
import { db, newId, nowIso, save } from '../store';

/**
 * واجهة المتجر للمشتري: القوائم والبحث وصفحات المنتج والمتجر، والرئيسية (لافتات وحملات
 * ونوافذ)، والسلة والدفع والتتبّع وصفحات المحتوى. أسعار صرف ثابتة للعرض وحده، ولا قواعد
 * تجارية حقيقية: الكوبون يُطرح كنسبة، والطلب «يُحجز بانتظار التحويل».
 *
 * Storefront mock handlers (catalog, home, cart, checkout, tracking, content pages).
 */

type Lang = 'ar' | 'en';
const tr = (lang: Lang, ar: string, en: string): string => (lang === 'en' ? en : ar);

// ——————————————————————————————————————————— البحث

/** كل كلمات البحث موجودة في أحد الحقول — بتوحيد الهمزات والتاء المربوطة */
export function textMatches(q: string | null | undefined, ...fields: (string | null | undefined)[]): boolean {
  const words = fold(q ?? '').split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = fields.map((f) => fold(f ?? '')).join(' ');
  return words.every((w) => hay.includes(w));
}

const productText = (p: Product): (string | null | undefined)[] => {
  const shop = shopById(p.vendorId);
  const cat = categoryById(p.categoryId);
  return [p.nameAr, p.nameEn, p.descriptionAr, p.descriptionEn, shop?.nameAr, shop?.nameEn, cat?.nameAr, cat?.nameEn];
};

const bigrams = (s: string): Set<string> => {
  const out = new Set<string>();
  const t = fold(s).replace(/\s+/g, ' ');
  for (let i = 0; i < t.length - 1; i++) out.add(t.slice(i, i + 2));
  return out;
};

function similarity(a: string, b: string): number {
  const x = bigrams(a);
  const y = bigrams(b);
  if (!x.size || !y.size) return 0;
  let common = 0;
  x.forEach((g) => {
    if (y.has(g)) common++;
  });
  return (2 * common) / (x.size + y.size);
}

/** أقرب كلمة في الاسم إلى البحث — «زين» قريبة من «زيت» في «زيت زيتون بكر» */
const nearness = (q: string, name: string): number =>
  Math.max(similarity(q, name), ...name.split(/\s+/).map((w) => similarity(q, w)));

const cheapestIn = (p: Product, currency: string): number => {
  const shop = shopById(p.vendorId)!;
  return convert(Math.min(...p.variants.map((v) => v.priceMinor)), shop.currency, currency);
};

/** مواصفات العرض لكل منتج حسب متجره — الخامة وصناعة يدوية */
const SPECS: Record<number, { ar: string; en: string; handmade: boolean }> = {
  1: { ar: 'فخار مزجّج', en: 'Glazed clay', handmade: true },
  2: { ar: 'طبيعي 100%', en: '100% natural', handmade: false },
  3: { ar: 'قطن وصوف', en: 'Cotton and wool', handmade: true },
  4: { ar: 'ورق مصقول', en: 'Coated paper', handmade: false },
  5: { ar: 'توابل مطحونة', en: 'Ground spices', handmade: false },
  6: { ar: 'ورق وجلد طبيعي', en: 'Paper and natural leather', handmade: true },
};

const shopNumber = (shopId: string): number => parseInt(shopId.slice(-12), 16);

function productPage(p: Product, cur: string, lang: Lang) {
  const shop = shopById(p.vendorId)!;
  const cat = categoryById(p.categoryId);
  const spec = SPECS[shopNumber(shop.id)];
  const attrs = db().attributes;
  const material = attrs.find((a) => a.code === 'material');
  const handmade = attrs.find((a) => a.code === 'handmade');
  const avail = available(p);
  const cheapest = p.variants.reduce((a, b) => (b.priceMinor < a.priceMinor ? b : a));
  return {
    id: p.id,
    slug: p.slug,
    nameAr: p.nameAr,
    nameEn: p.nameEn,
    descriptionAr: p.descriptionAr,
    descriptionEn: p.descriptionEn,
    currency: cur,
    storeCurrency: shop.currency,
    storeCategory: cat ? { id: cat.id, nameAr: cat.nameAr, nameEn: cat.nameEn } : null,
    brand: null,
    vendor: {
      id: shop.id,
      slug: shop.slug,
      nameAr: shop.nameAr,
      nameEn: shop.nameEn,
      shippingPolicyAr: shop.shippingPolicyAr,
      returnPolicyAr: shop.returnPolicyAr,
      shippingPolicyEn: shop.shippingPolicyEn,
      returnPolicyEn: shop.returnPolicyEn,
      ratingAvg: shop.ratingAvg,
      ratingCount: shop.ratingCount,
    },
    images: [{ id: `${p.id}-img`, variantId: null, optionValueId: null, altAr: p.nameAr, urls: imageUrls(p.imageKey) }],
    attributes: [
      ...(spec && material
        ? [{ attributeId: material.id, nameAr: material.nameAr, nameEn: material.nameEn, code: 'material', valueAr: spec.ar, valueEn: spec.en, hexColor: null, number: null, boolean: null }]
        : []),
      ...(spec?.handmade && handmade
        ? [{ attributeId: handmade.id, nameAr: handmade.nameAr, nameEn: handmade.nameEn, code: 'handmade', valueAr: null, valueEn: null, hexColor: null, number: null, boolean: true }]
        : []),
    ],
    variants: p.variants.map((v) => ({
      id: v.id,
      sku: v.sku,
      price: price(v.priceMinor, shop.currency, cur, lang),
      originalPrice: cur !== shop.currency ? price(v.priceMinor, shop.currency, shop.currency, lang) : null,
      compareAtPrice: v.compareAtMinor ? price(v.compareAtMinor, shop.currency, cur, lang) : null,
      available: Math.max(0, v.stock - v.reserved),
      options: optionsOf(v).map((o) => ({
        attributeId: o.attribute.id,
        nameAr: o.attribute.nameAr,
        nameEn: o.attribute.nameEn,
        code: o.attribute.code,
        valueId: o.value.id,
        valueAr: o.value.valueAr,
        valueEn: o.value.valueEn,
        hexColor: o.value.hexColor,
      })),
    })),
    available: avail,
    isSoldOut: avail === 0,
    priceFrom: price(cheapest.priceMinor, shop.currency, cur, lang),
  };
}

function facetsOf(products: Product[], cur: string) {
  const vendors = new Map<string, { id: string; label: string; labelEn: string; count: number }>();
  const values = new Map<string, Map<string, { id: string; label: string; labelEn: string; count: number }>>();
  for (const p of products) {
    const shop = shopById(p.vendorId)!;
    const v = vendors.get(shop.id) ?? { id: shop.id, label: shop.nameAr, labelEn: shop.nameEn, count: 0 };
    v.count++;
    vendors.set(shop.id, v);
    const seen = new Set<string>();
    for (const variant of p.variants) {
      for (const o of optionsOf(variant)) {
        if (seen.has(o.value.id)) continue;
        seen.add(o.value.id);
        const bucket = values.get(o.attribute.id) ?? new Map();
        const b = bucket.get(o.value.id) ?? { id: o.value.id, label: o.value.valueAr, labelEn: o.value.valueEn, count: 0 };
        b.count++;
        bucket.set(o.value.id, b);
        values.set(o.attribute.id, bucket);
      }
    }
  }
  const prices = products.map((p) => cheapestIn(p, cur));
  return {
    brands: [],
    vendors: [...vendors.values()].sort((a, b) => b.count - a.count),
    attributes: [...values.entries()].map(([attributeId, bucket]) => {
      const attr = db().attributes.find((a) => a.id === attributeId)!;
      return { attributeId, nameAr: attr.nameAr, nameEn: attr.nameEn, values: [...bucket.values()] };
    }),
    priceRange: prices.length
      ? { minMinor: String(Math.min(...prices)), maxMinor: String(Math.max(...prices)), currency: cur }
      : null,
  };
}

get('/storefront/products', (req) => {
  const cur = displayCurrencyOf(req);
  const q = req.query.get('q')?.trim() ?? '';
  const vendorId = req.query.get('vendorId');
  const storeCategory = req.query.get('storeCategory');
  const attrs = (req.query.get('attrs') ?? '').split(',').filter(Boolean);
  const minPrice = req.query.get('minPrice');
  const maxPrice = req.query.get('maxPrice');
  const inStock = req.query.get('inStock') === 'true';
  const sort = req.query.get('sort') ?? 'relevance';

  const matched = db().products.filter((p) => isPublic(p) && textMatches(q, ...productText(p)));
  let items = matched.filter((p) => {
    if (vendorId && p.vendorId !== vendorId) return false;
    if (storeCategory && p.categoryId !== storeCategory) return false;
    if (attrs.length && !attrs.every((a) => p.variants.some((v) => v.optionValueIds.includes(a)))) return false;
    const c = cheapestIn(p, cur);
    if (minPrice && c < Number(minPrice)) return false;
    if (maxPrice && c > Number(maxPrice)) return false;
    if (inStock && available(p) === 0) return false;
    return true;
  });
  const nameHit = (p: Product) => (textMatches(q, p.nameAr, p.nameEn) ? 1 : 0);
  items = [...items].sort((a, b) => {
    switch (sort) {
      case 'price_asc':
        return cheapestIn(a, cur) - cheapestIn(b, cur);
      case 'price_desc':
        return cheapestIn(b, cur) - cheapestIn(a, cur);
      case 'newest':
        return b.createdAt.localeCompare(a.createdAt);
      default:
        return nameHit(b) - nameHit(a) || b.sold - a.sold;
    }
  });
  const pageSize = Math.min(48, Number(req.query.get('pageSize')) || 24);
  const page = Math.max(1, Number(req.query.get('page')) || 1);
  const filtered = Boolean(vendorId || storeCategory || attrs.length || minPrice || maxPrice || inStock);
  const didYouMean =
    q && items.length === 0 && !filtered
      ? db()
          .products.filter(isPublic)
          .map((p) => ({ name: nameOf(p, req.lang), score: nearness(q, nameOf(p, req.lang)) }))
          .filter((x) => x.score >= 0.4)
          .sort((a, b) => b.score - a.score)
          .slice(0, 3)
          .map((x) => x.name)
      : undefined;
  return {
    items: items.slice((page - 1) * pageSize, page * pageSize).map((p) => productCard(p, cur, req.lang)),
    page,
    pageSize,
    total: items.length,
    engine: 'db',
    tookMs: 4,
    facets: facetsOf(matched, cur),
    ...(didYouMean ? { didYouMean } : {}),
  };
});

get('/storefront/products/:slug', (req) => {
  const p = productBySlug(req.params['slug'] ?? '');
  if (!p || !isPublic(p)) return fail(404, tr(req.lang, 'المنتج غير موجود.', 'Product not found.'), 'NOT_FOUND');
  return productPage(p, displayCurrencyOf(req), req.lang);
});

get('/storefront/suggest', (req) => {
  const q = req.query.get('q') ?? '';
  if (q.trim().length < 2) return { items: [] };
  const products = db()
    .products.filter((p) => isPublic(p) && textMatches(q, p.nameAr, p.nameEn))
    .slice(0, 5)
    .map((p) => ({ kind: 'product', label: nameOf(p, req.lang) }));
  const stores = db()
    .shops.filter((s) => s.status === 'approved' && textMatches(q, s.nameAr, s.nameEn))
    .slice(0, 2)
    .map((s) => ({ kind: 'store', label: nameOf(s, req.lang), href: `/s/${s.slug}` }));
  const cats = db()
    .categories.filter((c) => shopById(c.vendorId)?.status === 'approved' && textMatches(q, c.nameAr, c.nameEn))
    .slice(0, 2)
    .map((c) => ({ kind: 'category', label: nameOf(c, req.lang) }));
  return { items: [...products, ...stores, ...cats] };
});

// ——————————————————————————————————————————— المتاجر

function shopCard(s: Shop) {
  const products = db().products.filter((p) => p.vendorId === s.id && isPublic(p));
  const cats = db()
    .categories.filter((c) => c.vendorId === s.id)
    .sort((a, b) => a.position - b.position);
  return {
    id: s.id,
    slug: s.slug,
    nameAr: s.nameAr,
    nameEn: s.nameEn,
    descriptionAr: s.descriptionAr,
    descriptionEn: s.descriptionEn,
    ratingAvg: s.ratingAvg,
    ratingCount: s.ratingCount,
    logoUrl: s.logoUrl,
    productCount: products.length,
    categories: cats.map((c) => c.nameAr),
    categoriesEn: cats.map((c) => c.nameEn || c.nameAr),
  };
}

get('/storefront/shops', (req) => {
  const q = req.query.get('q') ?? '';
  const approved = db()
    .shops.filter((s) => s.status === 'approved')
    .sort((a, b) => b.ratingCount - a.ratingCount);
  const hits = approved.filter((s) => textMatches(q, s.nameAr, s.nameEn, s.descriptionAr, s.descriptionEn));
  const out = paginate(hits, req, 24);
  const suggestions =
    q.trim() && hits.length === 0
      ? approved
          .map((s) => ({ s, score: Math.max(nearness(q, s.nameAr), nearness(q, s.nameEn)) }))
          .sort((a, b) => b.score - a.score)
          .slice(0, 3)
          .map((x) => shopCard(x.s))
      : [];
  return { ...out, items: out.items.map(shopCard), suggestions };
});

get('/storefront/shops/:slug', (req) => {
  const shop = shopBySlug(req.params['slug'] ?? '');
  if (!shop || (shop.status !== 'approved' && shop.status !== 'suspended')) {
    return fail(404, tr(req.lang, 'المتجر غير موجود.', 'Shop not found.'), 'NOT_FOUND');
  }
  const cur = displayCurrencyOf(req);
  const all = db()
    .products.filter((p) => p.vendorId === shop.id && isPublic(p))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const category = req.query.get('category');
  const shown = category ? all.filter((p) => p.categoryId === category) : all;
  const out = paginate(shown, req, 24);
  const categories = db()
    .categories.filter((c) => c.vendorId === shop.id)
    .sort((a, b) => a.position - b.position)
    .map((c) => ({ id: c.id, nameAr: c.nameAr, nameEn: c.nameEn, count: all.filter((p) => p.categoryId === c.id).length }))
    .filter((c) => c.count > 0);
  return {
    vendor: {
      id: shop.id,
      slug: shop.slug,
      nameAr: shop.nameAr,
      nameEn: shop.nameEn,
      descriptionAr: shop.descriptionAr,
      descriptionEn: shop.descriptionEn,
      shippingPolicyAr: shop.shippingPolicyAr,
      returnPolicyAr: shop.returnPolicyAr,
      shippingPolicyEn: shop.shippingPolicyEn,
      returnPolicyEn: shop.returnPolicyEn,
      ratingAvg: shop.ratingAvg,
      ratingCount: shop.ratingCount,
      logoUrl: shop.logoUrl,
      coverUrl: shop.coverUrl,
      since: shop.since,
      isSuspended: shop.status === 'suspended',
    },
    categories,
    products: out.items.map((p) => productCard(p, cur, req.lang)),
    page: out.page,
    pageSize: out.pageSize,
    total: out.total,
  };
});

// ——————————————————————————————————————————— الرئيسية

get('/storefront/currencies', () => ({ defaultCurrency: 'JOD', currencies: CURRENCIES }));

get('/storefront/banners', (req) => {
  const placement = req.query.get('placement') ?? 'home_hero';
  return db()
    .storeBanners.filter((b) => b.placement === placement)
    .map((b) => ({ id: b.id, titleAr: b.titleAr, titleEn: b.titleEn, linkUrl: b.linkUrl, imageUrl: upload(b.imageKey, 'full.webp') }));
});

get('/storefront/featured', (req) => {
  const cur = displayCurrencyOf(req);
  return db()
    .storeFeatured.map((id) => productById(id))
    .filter((p): p is Product => !!p && isPublic(p))
    .map((p) => productCard(p, cur, req.lang));
});

const running = () => db().storeCampaigns.filter((c) => c.startsAt <= nowIso() && c.endsAt > nowIso());

const campaignProducts = (ids: string[], cur: string, lang: Lang) =>
  ids
    .map((id) => productById(id))
    .filter((p): p is Product => !!p && isPublic(p))
    .map((p) => productCard(p, cur, lang));

get('/storefront/campaigns', (req) => {
  const cur = displayCurrencyOf(req);
  return running().map((c) => ({
    id: c.id,
    nameAr: c.nameAr,
    nameEn: c.nameEn,
    placement: c.placement,
    endsAt: c.endsAt,
    couponCode: c.couponCode,
    products: campaignProducts(c.productIds, cur, req.lang),
  }));
});

get('/storefront/campaigns/:id', (req) => {
  const c = running().find((x) => x.id === req.params['id']);
  if (!c) return fail(404, tr(req.lang, 'الحملة غير موجودة أو انتهت.', 'Campaign not found or ended.'), 'NOT_FOUND');
  const cur = displayCurrencyOf(req);
  return {
    id: c.id,
    nameAr: c.nameAr,
    nameEn: c.nameEn,
    startsAt: c.startsAt,
    endsAt: c.endsAt,
    couponCode: c.couponCode,
    products: campaignProducts(c.productIds, cur, req.lang),
    coupons: c.coupons.map((k) => {
      const shop = shopById(k.shopId)!;
      return {
        code: k.code,
        type: k.type,
        valueBps: k.valueBps,
        valueMinorUnits: k.valueMinor === null ? null : String(k.valueMinor),
        maxDiscountMinorUnits: null,
        minOrderMinorUnits: k.minOrderMinor === null ? null : String(k.minOrderMinor),
        currency: shop.currency,
        endsAt: c.endsAt,
        shop: { slug: shop.slug, nameAr: shop.nameAr, nameEn: shop.nameEn },
      };
    }),
  };
});

get('/storefront/popup', (req) => {
  const context = req.query.get('context');
  const where = context === 'home' ? 'home' : context === 'store' ? `store:${req.query.get('shop') ?? ''}` : null;
  const p = where ? db().storePopups.find((x) => x.where === where) : undefined;
  if (!p) return { popup: null };
  const campaign = p.campaignId ? db().storeCampaigns.find((c) => c.id === p.campaignId) : undefined;
  return {
    popup: {
      id: p.id,
      kind: p.kind,
      title: tr(req.lang, p.titleAr, p.titleEn),
      body: p.bodyAr === null ? null : tr(req.lang, p.bodyAr, p.bodyEn ?? p.bodyAr),
      titleEn: p.titleEn,
      bodyEn: p.bodyEn ?? null,
      imageUrl: p.imageKey ? upload(p.imageKey, 'full.webp') : null,
      cta: p.cta
        ? { kind: p.cta.kind, label: p.cta.labelAr === null ? null : tr(req.lang, p.cta.labelAr, p.cta.labelEn ?? p.cta.labelAr), href: p.cta.href, code: p.cta.code }
        : null,
      campaign: campaign
        ? { id: campaign.id, nameAr: campaign.nameAr, nameEn: campaign.nameEn, startsAt: campaign.startsAt, endsAt: campaign.endsAt }
        : null,
      frequency: p.frequency,
    },
  };
});

const popupCount = (field: 'views' | 'clicks') => (req: MockRequest) => {
  const p = db().storePopups.find((x) => x.id === req.params['id']);
  if (p) {
    p[field]++;
    save();
  }
  return { ok: true };
};
post('/storefront/popups/:id/view', popupCount('views'));
post('/storefront/popups/:id/click', popupCount('clicks'));

get('/storefront/sitemap', () => ({
  products: db()
    .products.filter(isPublic)
    .map((p) => ({ slug: p.slug, updatedAt: p.updatedAt })),
  shops: db()
    .shops.filter((s) => s.status === 'approved')
    .map((s) => ({ slug: s.slug, updatedAt: s.since })),
  pages: db().storePages.map((p) => ({ slug: p.slug, updatedAt: p.updatedAt })),
}));

// ——————————————————————————————————————————— المراجعات وصفحات المحتوى

get('/products/:id/reviews', (req) => {
  const reviews = db()
    .reviews.filter((r) => r.productId === req.params['id'] && r.status === 'published')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const distribution = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 } as Record<'1' | '2' | '3' | '4' | '5', number>;
  for (const r of reviews) distribution[String(r.rating) as '1']++;
  const page = Math.max(1, Number(req.query.get('page')) || 1);
  const sum = reviews.reduce((n, r) => n + r.rating, 0);
  const product = productById(req.params['id'] ?? '');
  return {
    average: reviews.length ? Math.round((sum / reviews.length) * 10) / 10 : null,
    count: reviews.length,
    distribution,
    items: reviews.slice((page - 1) * 10, page * 10).map((r, i) => {
      const c = customerById(r.customerId);
      const name = c ? (req.lang === 'en' ? c.nameEn : c.nameAr) : tr(req.lang, 'مشترٍ', 'Buyer');
      const variant = product && product.variants.length > 1 ? product.variants[i % product.variants.length] : undefined;
      return {
        id: r.id,
        rating: r.rating,
        title: r.title,
        body: r.body,
        createdAt: r.createdAt,
        author: name.split(' ')[0] ?? name,
        variant: variant ? variantLabel(variant, req.lang) : null,
        verified: r.orderId !== null || i % 3 !== 2,
      };
    }),
  };
});

get('/pages', () => db().storePages.map((p) => ({ slug: p.slug, titleAr: p.titleAr, titleEn: p.titleEn, updatedAt: p.updatedAt })));

get('/pages/:slug', (req) => {
  const p = db().storePages.find((x) => x.slug === req.params['slug']);
  if (!p) return fail(404, tr(req.lang, 'الصفحة غير موجودة.', 'Page not found.'), 'NOT_FOUND');
  return p;
});

// ——————————————————————————————————————————— السلة

interface CouponRule {
  code: string;
  type: 'percent' | 'fixed' | 'free_shipping';
  bps: number;
  /** بعملة المتجر */
  fixedMinor: number;
  minMinor: number;
  shopId: string | null;
}

function couponRule(code: string): CouponRule | null {
  const upper = code.trim().toUpperCase();
  for (const c of running()) {
    if (c.couponCode && c.couponCode.toUpperCase() === upper) {
      return { code: c.couponCode, type: 'percent', bps: 1500, fixedMinor: 0, minMinor: 0, shopId: null };
    }
    const k = c.coupons.find((x) => x.code.toUpperCase() === upper);
    if (k) return { code: k.code, type: k.type, bps: k.valueBps ?? 0, fixedMinor: k.valueMinor ?? 0, minMinor: k.minOrderMinor ?? 0, shopId: k.shopId };
  }
  return null;
}

const SHIPPING: Record<string, number> = { USD: 400, JOD: 2500 };
export const shippingFor = (shop: Shop): number => SHIPPING[shop.currency] ?? 2500;

function cartOf(req: MockRequest): StoreCart | null {
  const token = req.headers['x-cart-token'];
  return token ? (db().storeCarts[token] ?? null) : null;
}

const noCart = (lang: Lang) => fail(404, tr(lang, 'السلة غير موجودة.', 'Cart not found.'), 'NOT_FOUND', { resource: 'cart' });

const TAX_RATE = 0.16;

export function cartView(cart: StoreCart, lang: Lang) {
  const cur = cart.currency;
  const rule = cart.couponCode ? couponRule(cart.couponCode) : null;
  const groups = new Map<string, { shop: Shop; lines: ReturnType<typeof lineOf>[] }>();
  const blockers: string[] = [];

  function lineOf(variantId: string, qty: number) {
    const found = variantOf(variantId)!;
    const { product: p, variant: v } = found;
    const shop = shopById(p.vendorId)!;
    const avail = Math.max(0, v.stock - v.reserved);
    const unit = convert(v.priceMinor, shop.currency, cur);
    const unavailable = !isPublic(p);
    return {
      variantId,
      productId: p.id,
      nameAr: p.nameAr,
      nameEn: p.nameEn,
      variantLabel: variantLabel(v, lang),
      imageKey: p.imageKey,
      qty,
      available: avail,
      unitPrice: price(unit, cur, cur, lang),
      lineTotal: price(unit * qty, cur, cur, lang),
      originalUnitPrice: shop.currency !== cur ? price(v.priceMinor, shop.currency, shop.currency, lang) : null,
      originalLineTotal: shop.currency !== cur ? price(v.priceMinor * qty, shop.currency, shop.currency, lang) : null,
      priceChanged: false,
      ...(unavailable ? { unavailable: true } : {}),
      _minor: unavailable ? 0 : unit * qty,
      _shopMinor: unavailable ? 0 : v.priceMinor * qty,
    };
  }

  for (const l of cart.lines) {
    const found = variantOf(l.variantId);
    if (!found) continue;
    const shop = shopById(found.product.vendorId)!;
    const g = groups.get(shop.id) ?? { shop, lines: [] };
    const line = lineOf(l.variantId, l.qty);
    g.lines.push(line);
    groups.set(shop.id, g);
    if (line.unavailable) {
      blockers.push(tr(lang, `«${line.nameAr}» لم يعد متاحاً — أزله من السلة.`, `“${line.nameEn || line.nameAr}” is no longer available — remove it from the cart.`));
    } else if (line.qty > line.available) {
      blockers.push(
        line.available === 0
          ? tr(lang, `نفدت كمية «${line.nameAr}».`, `“${line.nameEn || line.nameAr}” is sold out.`)
          : tr(lang, `المتوفّر من «${line.nameAr}» ${line.available} فقط.`, `Only ${line.available} of “${line.nameEn || line.nameAr}” available.`),
      );
    }
  }

  let couponProblem: string | null = null;
  let discount = 0;
  let freeShipShop: string | null = null;
  let items = 0;
  for (const g of groups.values()) items += g.lines.reduce((n, l) => n + l._minor, 0);
  if (rule) {
    const scope = rule.shopId ? groups.get(rule.shopId) : null;
    const scopeShopMinor = scope ? scope.lines.reduce((n, l) => n + l._shopMinor, 0) : 0;
    const scopeMinor = rule.shopId ? (scope ? scope.lines.reduce((n, l) => n + l._minor, 0) : 0) : items;
    const shopName = rule.shopId ? nameOf(shopById(rule.shopId)!, lang) : '';
    if (rule.shopId && !scope) {
      couponProblem = tr(lang, `الرمز لمنتجات «${shopName}» وحدها، ولا منتج منه في سلّتك.`, `This code is for ${shopName} products only, and none are in your cart.`);
    } else if (rule.minMinor && scope && scopeShopMinor < rule.minMinor) {
      const min = price(rule.minMinor, scope.shop.currency, scope.shop.currency, lang).formatted;
      couponProblem = tr(lang, `الرمز يحتاج طلباً من ${min} فأكثر من «${shopName}».`, `This code needs an order of ${min} or more from ${shopName}.`);
    } else if (rule.type === 'percent') {
      discount = Math.round((scopeMinor * rule.bps) / 10_000);
    } else if (rule.type === 'fixed' && scope) {
      discount = Math.min(scopeMinor, convert(rule.fixedMinor, scope.shop.currency, cur));
    } else if (rule.type === 'free_shipping') {
      freeShipShop = rule.shopId;
    }
  }

  let shipping = 0;
  const outGroups = [...groups.values()].map((g) => {
    const subtotal = g.lines.reduce((n, l) => n + l._minor, 0);
    const ship = cart.quoted ? (freeShipShop === g.shop.id ? 0 : convert(shippingFor(g.shop), g.shop.currency, cur)) : null;
    if (ship !== null && subtotal > 0) shipping += ship;
    return {
      vendorId: g.shop.id,
      vendorNameAr: g.shop.nameAr,
      vendorNameEn: g.shop.nameEn,
      storeCurrency: g.shop.currency,
      lines: g.lines.map(({ _minor: _m, _shopMinor: _s, ...l }) => l),
      subtotal: price(subtotal, cur, cur, lang),
      shipping: ship === null ? null : price(ship, cur, cur, lang),
    };
  });
  const net = Math.max(0, items - discount);
  const total = net + shipping;
  const tax = Math.round((net * TAX_RATE) / (1 + TAX_RATE));
  return {
    token: cart.token,
    currency: cur,
    itemCount: cart.lines.reduce((n, l) => n + l.qty, 0),
    groups: outGroups,
    totals: {
      items: price(items, cur, cur, lang),
      discount: price(discount, cur, cur, lang),
      shipping: price(shipping, cur, cur, lang),
      tax: price(tax, cur, cur, lang),
      total: price(total, cur, cur, lang),
    },
    shippingKnown: cart.quoted,
    taxInclusive: true,
    couponCode: cart.couponCode,
    couponProblem,
    blockers,
  };
}

const validCurrency = (c: unknown): string => (typeof c === 'string' && RATES[c] && CURRENCIES.some((x) => x.code === c) ? c : 'JOD');

post('/cart', (req) => {
  const token = newId();
  const cart: StoreCart = { token, currency: validCurrency(req.body?.['currency']), lines: [], couponCode: null, quoted: false };
  db().storeCarts[token] = cart;
  save();
  return cartView(cart, req.lang);
});

get('/cart', (req) => {
  const cart = cartOf(req);
  return cart ? cartView(cart, req.lang) : noCart(req.lang);
});

put('/cart/currency', (req) => {
  const cart = cartOf(req);
  if (!cart) return noCart(req.lang);
  cart.currency = validCurrency(req.body?.['currency']);
  save();
  return cartView(cart, req.lang);
});

post('/cart/items', (req) => {
  const cart = cartOf(req);
  if (!cart) return noCart(req.lang);
  const variantId = String(req.body?.['variantId'] ?? '');
  const qty = Math.max(1, Number(req.body?.['qty']) || 1);
  const found = variantOf(variantId);
  if (!found || !isPublic(found.product)) return fail(404, tr(req.lang, 'المنتج غير متاح.', 'Product not available.'), 'NOT_FOUND', { variantIds: [variantId] });
  const avail = Math.max(0, found.variant.stock - found.variant.reserved);
  const line = cart.lines.find((l) => l.variantId === variantId);
  const next = (line?.qty ?? 0) + qty;
  if (avail === 0) return fail(409, tr(req.lang, 'نفدت الكمية.', 'Sold out.'), 'OUT_OF_STOCK');
  if (next > avail) {
    return fail(409, tr(req.lang, `المتوفّر ${avail} فقط.`, `Only ${avail} available.`), 'INSUFFICIENT_STOCK', { available: avail });
  }
  if (line) line.qty = next;
  else cart.lines.push({ variantId, qty });
  cart.quoted = false;
  save();
  return cartView(cart, req.lang);
});

function setQty(req: MockRequest, qty: number) {
  const cart = cartOf(req);
  if (!cart) return noCart(req.lang);
  const id = req.params['variantId'] ?? '';
  if (qty <= 0) cart.lines = cart.lines.filter((l) => l.variantId !== id);
  else {
    const line = cart.lines.find((l) => l.variantId === id);
    if (line) line.qty = qty;
    else cart.lines.push({ variantId: id, qty });
  }
  cart.quoted = false;
  save();
  return cartView(cart, req.lang);
}

patch('/cart/items/:variantId', (req) => setQty(req, Math.floor(Number(req.body?.['qty']) || 0)));
del('/cart/items/:variantId', (req) => setQty(req, 0));

put('/cart/coupon', (req) => {
  const cart = cartOf(req);
  if (!cart) return noCart(req.lang);
  const code = String(req.body?.['code'] ?? '').trim();
  if (!code) {
    cart.couponCode = null;
  } else {
    const rule = couponRule(code);
    if (!rule) return fail(400, tr(req.lang, 'هذا الرمز غير صالح أو انتهى.', 'This code is invalid or has expired.'), 'COUPON_INVALID');
    cart.couponCode = rule.code;
  }
  save();
  return cartView(cart, req.lang);
});

// ——————————————————————————————————————————— الدفع والطلبات

post('/checkout/quote', (req) => {
  const cart = cartOf(req);
  if (!cart) return noCart(req.lang);
  cart.quoted = cart.lines.length > 0;
  save();
  return cartView(cart, req.lang);
});

get('/checkout/payment-method', () => ({ method: 'bank_transfer', windowHours: 48, ready: true, cliq: true }));

export const TRANSFER_WINDOW_HOURS = 48;

export function transferView(order: Order) {
  const t = db().storeTransfers[order.number];
  return {
    reference: order.number,
    expiresAt: t?.expiresAt ?? new Date(new Date(order.createdAt).getTime() + TRANSFER_WINDOW_HOURS * 3_600_000).toISOString(),
    windowHours: TRANSFER_WINDOW_HOURS,
    beneficiary: 'بسطة للتجارة الإلكترونية',
    bank: 'البنك العربي',
    iban: 'JO71ARAB1180000000118000012345',
    cliqAlias: 'BASTA',
  };
}

/** بانتظار التحويل ولم يُلغَ — لم يُقسَّم بعد على المتاجر */
export const awaitingTransfer = (o: Order): boolean => o.paymentStatus === 'awaiting_transfer' && !db().storeTransfers[o.number]?.canceled;
export const transferCanceled = (o: Order): boolean => o.paymentStatus === 'awaiting_transfer' && !!db().storeTransfers[o.number]?.canceled;

/** مجاميع الطلب بعملته — البنود والشحن بعملة متاجرها في البذرة */
export function subMoney(o: Order, s: SubOrder) {
  const shop = shopById(s.vendorId)!;
  const items = s.items.reduce((n, i) => n + convert(i.unitMinor * i.qty, shop.currency, o.currency), 0);
  const shipping = convert(s.shippingMinor, shop.currency, o.currency);
  return { items, shipping, total: items + shipping };
}

export function orderMoney(o: Order) {
  let items = 0;
  let shipping = 0;
  for (const s of o.subOrders) {
    const m = subMoney(o, s);
    items += m.items;
    shipping += m.shipping;
  }
  return { items, shipping, discount: o.discountMinor, grand: Math.max(0, items + shipping - o.discountMinor) };
}

export const orderByNumber = (n: string): Order | undefined => db().orders.find((o) => o.number === n.trim());

function orderResult(o: Order, lang: Lang) {
  const m = orderMoney(o);
  const canceled = transferCanceled(o);
  return {
    orderId: o.id,
    orderNumber: o.number,
    outcome: canceled ? 'failed' : awaitingTransfer(o) ? 'awaiting_transfer' : 'paid',
    total: { minorUnits: String(m.grand), currency: o.currency },
    subOrderCount: o.subOrders.length,
    ...(canceled
      ? { failure: { code: 'canceled_by_customer', message: tr(lang, 'ألغيت الطلب قبل التحويل.', 'You canceled the order before transferring.') } }
      : {}),
    ...(awaitingTransfer(o) ? { transfer: transferView(o) } : {}),
    ...(o.couponCode && o.discountMinor ? { coupon: { code: o.couponCode, discount: { minorUnits: String(o.discountMinor), currency: o.currency } } } : {}),
  };
}

export function pushNotification(code: string, bodyAr: string, bodyEn: string, link: string | null, audience: 'buyer' | 'vendor' | 'admin' = 'buyer'): void {
  db().storeNotifications.unshift({ id: newId(), audience, code, bodyAr, bodyEn, link, readAt: null, createdAt: nowIso() });
}

post('/checkout', (req) => {
  const cart = cartOf(req);
  if (!cart) return noCart(req.lang);
  const view = cartView(cart, req.lang);
  if (view.itemCount === 0) return fail(400, tr(req.lang, 'السلة فارغة.', 'The cart is empty.'), 'CART_EMPTY');
  if (view.blockers.length) return fail(409, view.blockers[0]!, 'CART_BLOCKED', { blockers: view.blockers });
  const address = (req.body?.['address'] ?? {}) as Record<string, unknown>;
  const s = (k: string): string => (typeof address[k] === 'string' ? (address[k] as string).trim() : '');
  const freeShip = cart.couponCode ? couponRule(cart.couponCode) : null;

  const numbers = db().orders.map((o) => Number(o.number.slice(-6)) || 0);
  const num = Math.max(1048, ...numbers) + 1;
  const number = `BST-2026-${String(num).padStart(6, '0')}`;
  const at = nowIso();
  const byShop = new Map<string, { variantId: string; qty: number }[]>();
  for (const l of cart.lines) {
    const found = variantOf(l.variantId);
    if (!found || !isPublic(found.product)) continue;
    const list = byShop.get(found.product.vendorId) ?? [];
    list.push(l);
    byShop.set(found.product.vendorId, list);
  }
  const subOrders: SubOrder[] = [...byShop.entries()].map(([shopId, lines]) => {
    const shop = shopById(shopId)!;
    return {
      id: newId(),
      vendorId: shopId,
      status: 'awaiting_vendor',
      items: lines.map((l) => {
        const { product, variant } = variantOf(l.variantId)!;
        variant.reserved += l.qty;
        return { id: newId(), productId: product.id, variantId: variant.id, qty: l.qty, unitMinor: variant.priceMinor };
      }),
      shippingMinor: freeShip?.type === 'free_shipping' && freeShip.shopId === shopId ? 0 : shippingFor(shop),
      carrier: null,
      trackingNumber: null,
      history: [{ status: 'awaiting_vendor', at, actor: 'customer' }],
    };
  });
  const order: Order = {
    id: newId(),
    number,
    customerId: DEMO_USER.id,
    createdAt: at,
    currency: cart.currency,
    paymentMethod: 'bank_transfer',
    paymentStatus: 'awaiting_transfer',
    couponCode: view.totals.discount.minorUnits !== '0' ? cart.couponCode : null,
    discountMinor: Number(view.totals.discount.minorUnits),
    address: {
      fullName: s('recipientName') || DEMO_USER.nameAr,
      phone: s('phone') || DEMO_USER.phone,
      country: s('country') || 'JO',
      region: s('region'),
      city: s('city'),
      line1: s('street'),
      line2: s('building') || null,
    },
    subOrders,
  };
  db().orders.unshift(order);
  db().storeTransfers[number] = {
    reference: number,
    expiresAt: new Date(Date.now() + TRANSFER_WINDOW_HOURS * 3_600_000).toISOString(),
    canceled: false,
  };
  delete db().storeCarts[cart.token];
  // سلة جديدة فارغة بالرمز نفسه — الرأس يقرأ صفراً لا «السلة غير موجودة»
  db().storeCarts[cart.token] = { token: cart.token, currency: cart.currency, lines: [], couponCode: null, quoted: false };
  pushNotification(
    'order_awaiting_transfer',
    `طلبك ${number} محجوز لك 48 ساعة — حوّل المبلغ واكتب رقم الطلب في الملاحظة.`,
    `Your order ${number} is reserved for 48 hours — transfer the amount and write the order number in the note.`,
    `/account/orders/${number}`,
  );
  pushNotification('admin_transfer_awaiting', `تحويل مشترٍ للطلب ${number} ينتظر التأكيد.`, `A buyer transfer for order ${number} is awaiting confirmation.`, '/admin/transfers', 'admin');
  save();
  return { orderId: order.id, orderNumber: number, outcome: 'awaiting_transfer' };
});

get('/checkout/orders/:number', (req) => {
  const o = orderByNumber(req.params['number'] ?? '');
  if (!o) return fail(404, tr(req.lang, 'الطلب غير موجود.', 'Order not found.'), 'NOT_FOUND');
  return orderResult(o, req.lang);
});

/** إلغاء طلب لم يُحوَّل مبلغه: تعود القطع للمتاجر */
export function cancelTransfer(o: Order): void {
  const t = db().storeTransfers[o.number] ?? { reference: o.number, expiresAt: nowIso(), canceled: false };
  if (t.canceled) return;
  t.canceled = true;
  db().storeTransfers[o.number] = t;
  for (const s of o.subOrders) {
    for (const i of s.items) {
      const v = variantOf(i.variantId)?.variant;
      if (v) v.reserved = Math.max(0, v.reserved - i.qty);
    }
  }
  save();
}

post('/checkout/orders/:number/cancel', (req) => {
  const o = orderByNumber(req.params['number'] ?? '');
  if (!o) return fail(404, tr(req.lang, 'الطلب غير موجود.', 'Order not found.'), 'NOT_FOUND');
  if (!awaitingTransfer(o)) return fail(409, tr(req.lang, 'لا يمكن إلغاء هذا الطلب الآن.', "This order can't be canceled now."), 'INVALID_STATE');
  cancelTransfer(o);
  return orderResult(o, req.lang);
});

// ——————————————————————————————————————————— التتبّع

export function shipmentOf(s: SubOrder, lang: Lang) {
  if (!s.trackingNumber) return null;
  const shippedAt = s.history.find((h) => h.status === 'shipped')?.at ?? null;
  const deliveredAt = s.history.find((h) => h.status === 'delivered')?.at ?? null;
  const base = shippedAt ? new Date(shippedAt).getTime() : Date.now();
  // الأحداث بين الشحن والتسليم (أو الآن) — لا حدث بعد التسليم ولا في المستقبل
  const end = deliveredAt ? new Date(deliveredAt).getTime() : Math.max(base, Date.now());
  const span = Math.max(1, Math.min(end - base, 40 * 3_600_000));
  const at = (h: number) => new Date(base + (span * h) / 40).toISOString();
  const events: { code: string; descriptionAr: string; descriptionEn: string; location: string | null; occurredAt: string }[] = [];
  if (shippedAt) {
    events.push({ code: 'picked_up', descriptionAr: 'استلمت شركة الشحن الطرد من المتجر', descriptionEn: 'The carrier picked up the parcel from the shop', location: 'عمّان', occurredAt: at(2) });
    events.push({ code: 'in_transit', descriptionAr: 'الطرد في مركز الفرز', descriptionEn: 'The parcel is at the sorting hub', location: 'مركز عمّان', occurredAt: at(10) });
  }
  if (s.status === 'delivery_failed') {
    events.push({ code: 'failed', descriptionAr: 'تعذّر التوصيل — لم يُجب المستلم', descriptionEn: 'Delivery failed — the recipient did not answer', location: null, occurredAt: at(30) });
  }
  if (deliveredAt) {
    events.push({ code: 'out_for_delivery', descriptionAr: 'خرج الطرد للتوصيل', descriptionEn: 'The parcel is out for delivery', location: null, occurredAt: at(20) });
    events.push({ code: 'delivered', descriptionAr: 'سُلّم الطرد للمستلم', descriptionEn: 'The parcel was delivered to the recipient', location: null, occurredAt: deliveredAt });
  }
  const status =
    s.status === 'delivery_failed'
      ? 'failed'
      : deliveredAt
        ? 'delivered'
        : events.length
          ? 'in_transit'
          : 'created';
  return {
    carrierCode: tr(lang, 'أرامكس', 'Aramex'),
    carrierName: tr(lang, 'أرامكس', 'Aramex'),
    trackingNumber: s.trackingNumber,
    status,
    shippedAt,
    deliveredAt,
    events: events.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)),
  };
}

get('/track/:number', (req) => {
  const wanted = (req.params['number'] ?? '').trim().toUpperCase();
  for (const o of db().orders) {
    for (const s of o.subOrders) {
      if (s.trackingNumber && s.trackingNumber.toUpperCase() === wanted) {
        return shipmentOf(s, req.lang);
      }
    }
  }
  return fail(404, tr(req.lang, 'لا شحنة بهذا الرقم. تأكّد منه في رسالة الشحن.', 'No shipment with this number. Check it in your shipping message.'), 'NOT_FOUND');
});
