import { minorUnitDigits } from '@/lib/money';
import { del, fail, failField, get, patch, post, put, registeredRoutes, textFile, type MockRequest } from '../core';
import { categoryById, customerById, imageUrls, matches, optionsOf, paginate, price, productById, shopById, upload, variantLabel, variantOf } from '../helpers';
import { demoToken } from '../role';
import { db, newId, nowIso, save } from '../store';
import { DEMO_SHOP_ID, NOW, type Order, type Product, type Shop, type SubOrder, type SubStatus, type Variant } from '../seed';
import type { DocType, VendorAttrValue, VendorConversation, VendorCouponRec, VendorDispute, VendorImage, VendorLedgerEntry, VendorPopupRec, VendorRate, VendorZone } from '../seed/vendor';

/**
 * معالجات لوحة التاجر الوهمية — صاحبة «بيت الفخار» (DEMO_SHOP_ID). كل ردّ بالشكل الذي تقرؤه
 * صفحات /vendor/* ومكوّناتها، وكل كتابة تغيّر الحالة المحفوظة في المتصفّح فيظهر أثرها. لا قواعد
 * تجارية: أرقام المحفظة والدفتر والتقارير بيانات ثابتة، والمجاميع للعرض وحده.
 *
 * Mock handlers for the vendor dashboard and vendor onboarding.
 */

type Lang = 'ar' | 'en';

// ------------------------------------------------------------------ أدوات

const shop = (): Shop => shopById(DEMO_SHOP_ID)!;
const cur = (): string => shop().currency;
const ownProducts = (): Product[] => db().products.filter((p) => p.vendorId === DEMO_SHOP_ID);
const ownProduct = (id: string): Product | undefined => {
  const p = productById(id);
  return p && p.vendorId === DEMO_SHOP_ID ? p : undefined;
};
const notFound = (lang: Lang) => fail(404, lang === 'en' ? 'Not found.' : 'غير موجود.', 'not_found');
const tr = (lang: Lang, ar: string, en: string): string => (lang === 'en' ? en : ar);
const str = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
const strOrNull = (v: unknown): string | null => {
  const s = str(v).trim();
  return s ? s : null;
};
const numOrNull = (v: unknown): number | null => (v === null || v === undefined || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null);

/** «12.5» ← أصغر وحدة بخانات العملة */
function toMinor(major: unknown, currency: string): number {
  const n = Number(str(major).replace(',', '.'));
  return Number.isFinite(n) ? Math.round(n * 10 ** minorUnitDigits(currency)) : 0;
}

const money = (minor: number, lang: Lang = 'ar') => price(minor, cur(), cur(), lang);

/** الحالة كما يراها التاجر: ما أوقفته الإدارة «موقوف» */
const statusOf = (p: Product): 'draft' | 'active' | 'rejected' | 'archived' => (p.blocked ? 'rejected' : p.status);

const vendorCategory = (p: Product) => {
  const c = categoryById(p.categoryId);
  return c ? { id: c.id, nameAr: c.nameAr, nameEn: c.nameEn } : null;
};

/** صورة أولى من البذرة لمنتج لم تُرتَّب صوره — معرّفها مشتقّ من معرّفه */
function imagesOf(p: Product): VendorImage[] {
  const own = db().vendorImages[p.id];
  if (own) return own;
  if (!p.imageKey || p.imageKey.startsWith('stores/')) return [];
  return [{ id: p.id.replace(/^0000000[0-9a-f]/, '0000000c'), variantId: null, optionValueId: null, url: upload(p.imageKey), sort: 0 }];
}

const thumbOf = (p: Product): string | null => imagesOf(p)[0]?.url ?? null;

const isLow = (v: Variant): boolean => v.stock - v.reserved <= v.lowStockThreshold;

function listItem(p: Product, lang: Lang = 'ar') {
  const prices = p.variants.map((v) => v.priceMinor);
  const onHand = p.variants.reduce((n, v) => n + v.stock, 0);
  const avail = p.variants.reduce((n, v) => n + Math.max(0, v.stock - v.reserved), 0);
  return {
    id: p.id,
    nameAr: p.nameAr,
    nameEn: p.nameEn || null,
    status: statusOf(p),
    vendorCategory: vendorCategory(p),
    variantCount: p.variants.length,
    priceFrom: prices.length ? money(Math.min(...prices), lang) : null,
    priceTo: prices.length ? money(Math.max(...prices), lang) : null,
    onHand,
    available: avail,
    isLow: p.variants.some(isLow),
    thumbnail: thumbOf(p),
    updatedAt: p.updatedAt,
  };
}

/** سمات المنتج: ما حفظه التاجر، وإلا الخامة و«صناعة يدوية» لمنتجات الفخار */
function attrsOf(p: Product): VendorAttrValue[] {
  return (
    db().vendorAttrs[p.id] ?? [
      { attributeId: '00000005-0000-4000-8000-000000000004', valueId: null, text: 'طين محلي مزجج', textEn: 'Glazed local clay', number: null, boolean: null },
      { attributeId: '00000005-0000-4000-8000-000000000005', valueId: null, text: null, textEn: null, number: null, boolean: true },
    ]
  );
}

function detail(p: Product, lang: Lang) {
  const currency = cur();
  const attributes = attrsOf(p).flatMap((a) => {
    const attr = db().attributes.find((x) => x.id === a.attributeId);
    if (!attr) return [];
    const value = a.valueId ? attr.values.find((v) => v.id === a.valueId) : undefined;
    return [
      {
        attributeId: attr.id,
        code: attr.code,
        nameAr: attr.nameAr,
        nameEn: attr.nameEn,
        valueId: a.valueId,
        valueAr: value ? value.valueAr : a.text,
        valueEn: value ? value.valueEn : a.textEn,
        number: a.number,
        boolean: a.boolean,
      },
    ];
  });
  return {
    id: p.id,
    slug: p.slug,
    status: statusOf(p),
    rejectReason: p.blocked ? tr(lang, 'الصور لا تطابق المنتج الموصوف.', 'The images do not match the described product.') : null,
    nameAr: p.nameAr,
    nameEn: p.nameEn || null,
    descriptionAr: p.descriptionAr || null,
    descriptionEn: p.descriptionEn || null,
    vendorCategory: vendorCategory(p),
    brandId: null,
    hasVariants: p.variants.some((v) => v.optionValueIds.length > 0),
    currency,
    attributes,
    variants: p.variants.map((v) => {
      const extra = db().vendorVariantExtras[v.id];
      return {
        id: v.id,
        sku: v.sku,
        options: optionsOf(v).map((o) => ({
          attributeId: o.attribute.id,
          attributeCode: o.attribute.code,
          nameAr: o.attribute.nameAr,
          valueId: o.value.id,
          valueAr: o.value.valueAr,
          hexColor: o.value.hexColor,
        })),
        price: price(v.priceMinor, currency, currency, lang),
        compareAtPrice: v.compareAtMinor ? price(v.compareAtMinor, currency, currency, lang) : null,
        barcode: extra?.barcode ?? null,
        weightGrams: extra?.weightGrams ?? 650,
        isActive: extra?.isActive ?? true,
        stock: {
          onHand: v.stock,
          reserved: v.reserved,
          available: Math.max(0, v.stock - v.reserved),
          lowStockThreshold: v.lowStockThreshold,
          isLow: isLow(v),
        },
      };
    }),
    images: imagesOf(p).map((img, i) => ({
      id: img.id,
      variantId: img.variantId,
      optionValueId: img.optionValueId,
      altAr: p.nameAr,
      width: 1200,
      height: 1200,
      sort: i,
      urls: img.url.startsWith('/uploads/')
        ? imageUrls(img.url.replace(/^\/uploads\//, '').replace(/\/[^/]+$/, ''))
        : { thumb: img.url, full: img.url, medium: img.url, 'thumb.webp': img.url, 'medium.webp': img.url, 'full.webp': img.url },
    })),
    publishedAt: p.status === 'active' ? p.createdAt : null,
    updatedAt: p.updatedAt,
  };
}

const slugify = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || `product-${Date.now().toString(36)}`;

// ------------------------------------------------------------------ التأهيل

const DOC_LABELS: Record<DocType, string> = {
  commercial_register: 'السجل التجاري',
  national_id: 'الهوية الشخصية',
  tax_card: 'الشهادة الضريبية',
  bank_proof: 'إثبات الحساب البنكي',
};

function onboarding(lang: Lang) {
  const s = shop();
  const o = db().vendorOnboarding;
  const blockers =
    s.status === 'pending' || s.status === 'rejected'
      ? o.documents
          .filter((d) => d.status === 'missing' || d.status === 'rejected')
          .map((d) => ({
            code: 'document_missing',
            message: tr(lang, `${DOC_LABELS[d.type]}: لم تُرفع بعد.`, `${d.type.replace('_', ' ')}: not uploaded yet.`),
            field: `documents.${d.type}`,
          }))
      : [];
  return {
    id: s.id,
    slug: s.slug,
    nameAr: s.nameAr,
    nameEn: s.nameEn,
    country: s.country,
    businessType: s.businessType,
    status: s.status,
    rejectionReason: s.status === 'rejected' ? tr(lang, 'صورة السجل التجاري غير واضحة.', 'The commercial register scan is unclear.') : null,
    submittedAt: o.submittedAt,
    approvedAt: s.status === 'approved' || s.status === 'suspended' ? o.approvedAt : null,
    settlementCurrency: o.settlementCurrency,
    settlementCurrencyLocked: s.status !== 'pending' && s.status !== 'rejected',
    settlementCurrencyChosen: true,
    descriptionAr: s.descriptionAr || null,
    descriptionEn: s.descriptionEn || null,
    shippingPolicyAr: s.shippingPolicyAr || null,
    returnPolicyAr: s.returnPolicyAr || null,
    shippingPolicyEn: s.shippingPolicyEn || null,
    returnPolicyEn: s.returnPolicyEn || null,
    logoUrl: o.logoUrl === undefined ? s.logoUrl : o.logoUrl,
    coverUrl: o.coverUrl === undefined ? s.coverUrl : o.coverUrl,
    documents: o.documents.map((d) => ({
      type: d.type,
      label: DOC_LABELS[d.type],
      uploaded: d.status !== 'missing',
      status: d.status,
      rejectReason: d.status === 'rejected' ? tr(lang, 'الصورة غير واضحة — ارفعها من جديد.', 'The image is unclear — upload it again.') : null,
      originalName: d.originalName,
      sizeBytes: d.sizeBytes,
      uploadedAt: d.uploadedAt,
      downloadPath: d.status !== 'missing' ? `/demo/stores/${s.slug}/logo.svg` : null,
    })),
    bank: o.bank,
    blockers,
    canSubmit: blockers.length === 0 && (s.status === 'pending' || s.status === 'rejected'),
  };
}

const blobUrl = (file: File | null): string | null =>
  file && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : null;

get('/vendor/onboarding', (req) => onboarding(req.lang));

post('/vendor/onboarding/apply', (req) => {
  const s = shop();
  const b = req.body ?? {};
  if (str(b['nameAr']).trim()) s.nameAr = str(b['nameAr']).trim();
  if (str(b['nameEn']).trim()) s.nameEn = str(b['nameEn']).trim();
  save();
  return { vendor: onboarding(req.lang), tokens: { accessToken: demoToken('vendor') } };
});

patch('/vendor/onboarding/shop', (req) => {
  const s = shop();
  const b = req.body ?? {};
  if (str(b['nameAr']).trim()) s.nameAr = str(b['nameAr']).trim();
  if (str(b['nameEn']).trim()) s.nameEn = str(b['nameEn']).trim();
  if (str(b['country'])) s.country = str(b['country']);
  if (str(b['businessType'])) s.businessType = str(b['businessType']);
  save();
  return onboarding(req.lang);
});

patch('/vendor/onboarding/profile', (req) => {
  const s = shop();
  const b = req.body ?? {};
  const keys = ['descriptionAr', 'descriptionEn', 'shippingPolicyAr', 'returnPolicyAr', 'shippingPolicyEn', 'returnPolicyEn'] as const;
  for (const k of keys) if (k in b) s[k] = str(b[k]);
  save();
  return onboarding(req.lang);
});

put('/vendor/onboarding/images/:kind', (req) => {
  const url = blobUrl(req.file) ?? `/uploads/stores/${shop().slug}/${req.params['kind'] === 'cover' ? 'cover' : 'logo'}/full.webp`;
  if (req.params['kind'] === 'cover') db().vendorOnboarding.coverUrl = url;
  else db().vendorOnboarding.logoUrl = url;
  save();
  return onboarding(req.lang);
});

del('/vendor/onboarding/images/:kind', (req) => {
  if (req.params['kind'] === 'cover') db().vendorOnboarding.coverUrl = null;
  else db().vendorOnboarding.logoUrl = null;
  save();
  return onboarding(req.lang);
});

put('/vendor/onboarding/bank', (req) => {
  const b = req.body ?? {};
  db().vendorOnboarding.bank = {
    holderName: str(b['holderName']),
    iban: str(b['iban']),
    bankName: str(b['bankName']),
    swift: strOrNull(b['swift']),
  };
  save();
  return onboarding(req.lang);
});

const setCurrency = (req: MockRequest) => {
  const c = str(req.body?.['currency']);
  if (c) db().vendorOnboarding.settlementCurrency = c;
  save();
  return onboarding(req.lang);
};
put('/vendor/onboarding/settlement-currency', setCurrency);
put('/vendor/onboarding/currency', setCurrency);

post('/vendor/onboarding/documents/:type', (req) => {
  const doc = db().vendorOnboarding.documents.find((d) => d.type === req.params['type']);
  if (!doc) return notFound(req.lang);
  doc.status = 'pending';
  doc.originalName = req.file?.name ?? 'document.pdf';
  doc.sizeBytes = req.file?.size ?? 120_000;
  doc.uploadedAt = nowIso();
  save();
  return onboarding(req.lang);
});

del('/vendor/onboarding/documents/:type', (req) => {
  const doc = db().vendorOnboarding.documents.find((d) => d.type === req.params['type']);
  if (!doc) return notFound(req.lang);
  doc.status = 'missing';
  doc.originalName = null;
  doc.sizeBytes = null;
  doc.uploadedAt = null;
  save();
  return onboarding(req.lang);
});

get('/vendor/onboarding/slug-available', (req) => {
  const value = slugify(req.query.get('value') ?? '');
  const taken = db().shops.some((s) => s.slug === value && s.id !== DEMO_SHOP_ID);
  return { slug: value, available: !taken, suggestion: taken ? `${value}-2` : value };
});

post('/vendor/onboarding/submit', (req) => {
  const s = shop();
  if (s.status === 'pending' || s.status === 'rejected') s.status = 'in_review';
  db().vendorOnboarding.submittedAt = nowIso();
  save();
  return onboarding(req.lang);
});

get('/vendor/onboarding/status', (req) => onboarding(req.lang));

// ------------------------------------------------------------------ الفئات

const categoryView = (c: { id: string; nameAr: string; nameEn: string; position: number }) => ({
  id: c.id,
  nameAr: c.nameAr,
  nameEn: c.nameEn || null,
  sort: c.position,
  productCount: ownProducts().filter((p) => p.categoryId === c.id && p.status !== 'archived').length,
});

const ownCategories = () =>
  db()
    .categories.filter((c) => c.vendorId === DEMO_SHOP_ID)
    .sort((a, b) => a.position - b.position);

get('/vendor/categories', () => ownCategories().map(categoryView));

post('/vendor/categories', (req) => {
  const nameAr = str(req.body?.['nameAr']).trim();
  if (!nameAr) return failField(400, tr(req.lang, 'اكتب اسم الفئة.', 'Enter the category name.'), 'nameAr');
  const list = ownCategories();
  const c = { id: newId(), vendorId: DEMO_SHOP_ID, nameAr, nameEn: str(req.body?.['nameEn']).trim(), position: list.length };
  db().categories.push(c);
  save();
  return categoryView(c);
});

put('/vendor/categories/order', (req) => {
  const ids = Array.isArray(req.body?.['ids']) ? (req.body['ids'] as unknown[]).map(str) : [];
  ids.forEach((cid, i) => {
    const c = db().categories.find((x) => x.id === cid && x.vendorId === DEMO_SHOP_ID);
    if (c) c.position = i;
  });
  save();
  return ownCategories().map(categoryView);
});

patch('/vendor/categories/:id', (req) => {
  const c = db().categories.find((x) => x.id === req.params['id'] && x.vendorId === DEMO_SHOP_ID);
  if (!c) return notFound(req.lang);
  if (str(req.body?.['nameAr']).trim()) c.nameAr = str(req.body?.['nameAr']).trim();
  if (req.body && 'nameEn' in req.body) c.nameEn = str(req.body['nameEn']).trim();
  save();
  return categoryView(c);
});

del('/vendor/categories/:id', (req) => {
  const all = db().categories;
  const at = all.findIndex((x) => x.id === req.params['id'] && x.vendorId === DEMO_SHOP_ID);
  if (at < 0) return notFound(req.lang);
  all.splice(at, 1);
  save();
  return undefined;
});

// ------------------------------------------------------------------ المنتجات

get('/vendor/products', (req) => {
  const status = req.query.get('status');
  const category = req.query.get('category');
  const search = req.query.get('search') ?? req.query.get('q');
  const sort = req.query.get('sort') ?? 'newest';
  const rows = ownProducts()
    .filter((p) => (status ? statusOf(p) === status : statusOf(p) !== 'archived'))
    .filter((p) => (category === 'none' ? !p.categoryId || !categoryById(p.categoryId) : category ? p.categoryId === category : true))
    .filter((p) => matches(search, p.nameAr, p.nameEn, ...p.variants.map((v) => v.sku)))
    .sort((a, b) => (sort === 'oldest' ? a.updatedAt.localeCompare(b.updatedAt) : b.updatedAt.localeCompare(a.updatedAt)));
  const page = paginate(rows, req, 20);
  return { ...page, items: page.items.map((p) => listItem(p, req.lang)) };
});

get('/vendor/products/:id', (req) => {
  const p = ownProduct(req.params['id'] ?? '');
  return p ? detail(p, req.lang) : notFound(req.lang);
});

/** يكتب حقول النموذج على المنتج: الاسمان والوصف والفئة والسمات والمتغيّرات */
function applyProduct(p: Product, b: Record<string, unknown>): void {
  const currency = cur();
  if (str(b['nameAr']).trim()) p.nameAr = str(b['nameAr']).trim();
  if ('nameEn' in b) p.nameEn = str(b['nameEn']).trim();
  if ('descriptionAr' in b) p.descriptionAr = str(b['descriptionAr']);
  if ('descriptionEn' in b) p.descriptionEn = str(b['descriptionEn']);
  if (str(b['vendorCategoryId'])) p.categoryId = str(b['vendorCategoryId']);
  if (Array.isArray(b['attributes'])) {
    db().vendorAttrs[p.id] = (b['attributes'] as Record<string, unknown>[]).map((a) => ({
      attributeId: str(a['attributeId']),
      valueId: strOrNull(a['valueId']),
      text: strOrNull(a['text']),
      textEn: strOrNull(a['textEn']),
      number: a['number'] === undefined || a['number'] === null ? null : str(a['number']),
      boolean: typeof a['boolean'] === 'boolean' ? a['boolean'] : null,
    }));
  }
  if (Array.isArray(b['variants'])) {
    const next: Variant[] = (b['variants'] as Record<string, unknown>[]).map((v, i) => {
      const old = p.variants.find((x) => x.id === str(v['id']));
      const variant: Variant = {
        id: old?.id ?? newId(),
        sku: str(v['sku']).trim() || old?.sku || `${shop().slug.slice(0, 3).toUpperCase()}-${Date.now().toString(36).toUpperCase()}-${i + 1}`,
        priceMinor: str(v['price']).trim() ? toMinor(v['price'], currency) : (old?.priceMinor ?? 0),
        compareAtMinor: strOrNull(v['compareAtPrice']) ? toMinor(v['compareAtPrice'], currency) : null,
        stock: v['stock'] !== undefined ? Math.max(0, Number(v['stock']) || 0) : (old?.stock ?? 0),
        reserved: old?.reserved ?? 0,
        lowStockThreshold: numOrNull(v['lowStockThreshold']) ?? old?.lowStockThreshold ?? 3,
        optionValueIds: Array.isArray(v['options'])
          ? (v['options'] as Record<string, unknown>[]).map((o) => str(o['valueId'])).filter(Boolean)
          : (old?.optionValueIds ?? []),
      };
      db().vendorVariantExtras[variant.id] = {
        barcode: strOrNull(v['barcode']),
        weightGrams: numOrNull(v['weightGrams']),
        isActive: v['isActive'] !== false,
      };
      return variant;
    });
    if (next.length) p.variants = next;
  }
  p.updatedAt = nowIso();
}

post('/vendor/products', (req) => {
  const b = req.body ?? {};
  const nameAr = str(b['nameAr']).trim();
  if (!nameAr) return fail(400, tr(req.lang, 'اكتب اسم المنتج.', 'Enter the product name.'), 'validation', { fields: { nameAr: tr(req.lang, 'اكتب اسم المنتج.', 'Enter the product name.') } });
  const s = shop();
  const base = slugify(str(b['nameEn']) || nameAr);
  const slug = db().products.some((x) => x.slug === base) ? `${base}-${Date.now().toString(36)}` : base;
  const p: Product = {
    id: newId(),
    slug,
    vendorId: DEMO_SHOP_ID,
    categoryId: strOrNull(b['vendorCategoryId']),
    nameAr,
    nameEn: '',
    descriptionAr: '',
    descriptionEn: '',
    // لا صورة بعد: المتجر يعرض شعار المتجر مكانها حتى يرفع التاجر صوره
    imageKey: `stores/${s.slug}/logo`,
    status: 'draft',
    blocked: false,
    createdAt: nowIso(),
    updatedAt: nowIso(),
    variants: [],
    ratingAvg: 0,
    ratingCount: 0,
    sold: 0,
  };
  applyProduct(p, b);
  if (!p.variants.length) {
    p.variants = [{ id: newId(), sku: `${s.slug.slice(0, 3).toUpperCase()}-${Date.now().toString(36).toUpperCase()}`, priceMinor: 0, compareAtMinor: null, stock: 0, reserved: 0, lowStockThreshold: 3, optionValueIds: [] }];
  }
  db().vendorImages[p.id] = [];
  db().products.push(p);
  save();
  return detail(p, req.lang);
});

patch('/vendor/products/:id', (req) => {
  const p = ownProduct(req.params['id'] ?? '');
  if (!p) return notFound(req.lang);
  applyProduct(p, req.body ?? {});
  save();
  return detail(p, req.lang);
});

post('/vendor/products/:id/publish', (req) => {
  const p = ownProduct(req.params['id'] ?? '');
  if (!p) return notFound(req.lang);
  const reasons: string[] = [];
  if (!p.categoryId) reasons.push(tr(req.lang, 'اختر فئة للمنتج.', 'Choose a category for the product.'));
  if (p.variants.every((v) => v.priceMinor <= 0)) reasons.push(tr(req.lang, 'اكتب سعراً للمتغيّر.', 'Enter a price for the variant.'));
  if (reasons.length) return fail(422, tr(req.lang, 'لا يمكن نشر المنتج بعد.', "The product can't be published yet."), 'publish_blocked', { reasons });
  p.status = 'active';
  p.blocked = false;
  p.updatedAt = nowIso();
  save();
  return detail(p, req.lang);
});

post('/vendor/products/:id/unpublish', (req) => {
  const p = ownProduct(req.params['id'] ?? '');
  if (!p) return notFound(req.lang);
  p.status = 'draft';
  p.updatedAt = nowIso();
  save();
  return detail(p, req.lang);
});

del('/vendor/products/:id', (req) => {
  const p = ownProduct(req.params['id'] ?? '');
  if (!p) return notFound(req.lang);
  p.status = 'archived';
  p.updatedAt = nowIso();
  save();
  return undefined;
});

// صور المنتج
const imagesFor = (p: Product): VendorImage[] => (db().vendorImages[p.id] ??= imagesOf(p).map((i) => ({ ...i })));

post('/vendor/products/:id/images', (req) => {
  const p = ownProduct(req.params['id'] ?? '');
  if (!p) return notFound(req.lang);
  const list = imagesFor(p);
  const img: VendorImage = { id: newId(), variantId: null, optionValueId: null, url: blobUrl(req.file) ?? upload(`stores/${shop().slug}/logo`), sort: list.length };
  list.push(img);
  p.updatedAt = nowIso();
  save();
  return detail(p, req.lang).images.find((i) => i.id === img.id);
});

put('/vendor/products/:id/images/order', (req) => {
  const p = ownProduct(req.params['id'] ?? '');
  if (!p) return notFound(req.lang);
  const ids = Array.isArray(req.body?.['imageIds']) ? (req.body['imageIds'] as unknown[]).map(str) : [];
  const list = imagesFor(p);
  db().vendorImages[p.id] = [...list].sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)).map((img, i) => ({ ...img, sort: i }));
  save();
  return detail(p, req.lang);
});

put('/vendor/products/:id/images/:imageId/link', (req) => {
  const p = ownProduct(req.params['id'] ?? '');
  if (!p) return notFound(req.lang);
  const img = imagesFor(p).find((i) => i.id === req.params['imageId']);
  if (!img) return notFound(req.lang);
  img.variantId = strOrNull(req.body?.['variantId']);
  img.optionValueId = strOrNull(req.body?.['optionValueId']);
  save();
  return detail(p, req.lang);
});

del('/vendor/products/:id/images/:imageId', (req) => {
  const p = ownProduct(req.params['id'] ?? '');
  if (!p) return notFound(req.lang);
  db().vendorImages[p.id] = imagesFor(p).filter((i) => i.id !== req.params['imageId']);
  save();
  return undefined;
});

// متغيّرات (للمسارات الفرعية إن استُدعيت مباشرة)
post('/vendor/products/:id/variants', (req) => {
  const p = ownProduct(req.params['id'] ?? '');
  if (!p) return notFound(req.lang);
  applyProduct(p, { variants: [...detail(p, req.lang).variants.map((v) => ({ id: v.id })), req.body ?? {}] });
  save();
  return detail(p, req.lang);
});

/** مكتبة السمات العامة — يقرؤها محرّر المنتج؛ تُسجَّل هنا فقط إن لم يسجّلها قسم المتجر */
if (!registeredRoutes().includes('GET /attributes')) {
  get('/attributes', () =>
    db().attributes.map((a) => ({
      attributeId: a.id,
      code: a.code,
      nameAr: a.nameAr,
      nameEn: a.nameEn,
      inputType: a.type === 'color' ? 'select' : a.type,
      isVariantAxis: a.isVariantAxis,
      archived: false,
      values: a.values.map((v) => ({ id: v.id, valueAr: v.valueAr, valueEn: v.valueEn, hexColor: v.hexColor })),
    })),
  );
}

// ------------------------------------------------------------------ الاستيراد

get('/vendor/catalog/import/template', () =>
  textFile(
    '﻿رمز_المنتج,SKU,الاسم_عربي,الاسم_إنجليزي,الوصف_عربي,الوصف_إنجليزي,الفئة,السعر,السعر_قبل_الخصم,الكمية,حد_التنبيه,الخيار_1,قيمة_الخيار_1,الخيار_2,قيمة_الخيار_2,الباركود,الوزن_غرام\n' +
      'P-100,POT-100-1,صحن تقديم,Serving dish,صحن مرسوم باليد,Hand-painted dish,أطباق,14.500,,10,3,اللون,أزرق,,,,700\n',
  ),
);

post('/vendor/catalog/import', (req) => {
  const s = shop();
  const plate = ownCategories()[0];
  // نسخة العرض لا تقرأ الملف: سطران صالحان يُنشآن مسوّدتين، وسطر واحد يُرفض بسببه
  const names: [string, string, number, number][] = [
    ['صحن تقديم مرسوم', 'Painted Serving Dish', 14500, 10],
    ['إبريق ماء فخاري', 'Clay Water Jug', 21000, 6],
  ];
  for (const [nameAr, nameEn, minor, stock] of names) {
    const pid = newId();
    db().products.push({
      id: pid,
      slug: `${slugify(nameEn)}-${Date.now().toString(36)}`,
      vendorId: DEMO_SHOP_ID,
      categoryId: plate?.id ?? null,
      nameAr,
      nameEn,
      descriptionAr: '',
      descriptionEn: '',
      imageKey: `stores/${s.slug}/logo`,
      status: 'draft',
      blocked: false,
      createdAt: nowIso(),
      updatedAt: nowIso(),
      variants: [{ id: newId(), sku: `POT-IMP-${Math.floor(Math.random() * 9000 + 1000)}`, priceMinor: minor, compareAtMinor: null, stock, reserved: 0, lowStockThreshold: 3, optionValueIds: [] }],
      ratingAvg: 0,
      ratingCount: 0,
      sold: 0,
    });
    db().vendorImages[pid] = [];
  }
  save();
  const name = req.file?.name ?? 'products.csv';
  return {
    importId: newId(),
    format: name.toLowerCase().endsWith('.xlsx') ? 'xlsx' : 'csv',
    totalRows: 4,
    imported: 3,
    productsCreated: 2,
    variantsCreated: 2,
    variantsUpdated: 1,
    rejectedCount: 1,
    rejected: [
      {
        line: 4,
        sku: 'POT-104-1',
        reasons: [
          { column: 'الاسم_إنجليزي', message: tr(req.lang, 'الاسم بالإنجليزية إلزامي.', 'The English name is required.') },
          { column: 'الفئة', message: tr(req.lang, '«أباريق» ليست من فئات متجرك.', '“Jugs” is not one of your shop categories.') },
        ],
      },
    ],
  };
});

// ------------------------------------------------------------------ المخزون

function inventoryRows(lang: Lang) {
  return ownProducts()
    .filter((p) => p.status !== 'archived')
    .flatMap((p) =>
      p.variants.map((v) => ({
        productId: p.id,
        productNameAr: lang === 'en' && p.nameEn ? p.nameEn : p.nameAr,
        thumbnail: thumbOf(p),
        variantId: v.id,
        variant: variantLabel(v, lang)?.replace(' / ', ' · ') ?? '',
        sku: v.sku,
        onHand: v.stock,
        reserved: v.reserved,
        available: Math.max(0, v.stock - v.reserved),
        lowStockThreshold: v.lowStockThreshold,
        isLow: isLow(v),
      })),
    );
}

get('/vendor/inventory', (req) => {
  const all = inventoryRows(req.lang);
  const filter = req.query.get('filter');
  const search = req.query.get('search');
  const rows = all
    .filter((r) => (filter === 'low' ? r.isLow : filter === 'out' ? r.available <= 0 : true))
    .filter((r) => matches(search, r.productNameAr, r.sku, ...(search ? [productById(r.productId)?.nameAr, productById(r.productId)?.nameEn] : [])));
  const counts = {
    all: all.length,
    low: all.filter((r) => r.isLow).length,
    lowOut: all.filter((r) => r.isLow && r.available <= 0).length,
    out: all.filter((r) => r.available <= 0).length,
    attention: all.filter((r) => r.isLow || r.available <= 0).length,
  };
  return { ...paginate(rows, req, 50), counts };
});

get('/vendor/inventory/low-stock', (req) =>
  inventoryRows(req.lang)
    .filter((r) => r.isLow)
    .map((r) => ({
      variantId: r.variantId,
      onHand: r.onHand,
      reserved: r.reserved,
      available: r.available,
      lowStockThreshold: r.lowStockThreshold,
      sku: r.sku,
      productId: r.productId,
      productNameAr: r.productNameAr,
    })),
);

patch('/vendor/products/:id/variants/:variantId/stock', (req) => {
  const p = ownProduct(req.params['id'] ?? '');
  const v = p?.variants.find((x) => x.id === req.params['variantId']);
  if (!p || !v) return notFound(req.lang);
  const b = req.body ?? {};
  const before = v.stock;
  const target = b['setTo'] !== undefined ? Number(b['setTo']) : before + Number(b['delta'] ?? 0);
  if (!Number.isFinite(target) || target < v.reserved) {
    return fail(400, tr(req.lang, `لا تقلّ الكمية عن المحجوز (${v.reserved}).`, `The quantity can't go below the reserved amount (${v.reserved}).`));
  }
  v.stock = Math.round(target);
  if (numOrNull(b['lowStockThreshold']) !== null) v.lowStockThreshold = Number(b['lowStockThreshold']);
  db().vendorMovements.push({
    id: newId(),
    variantId: v.id,
    delta: v.stock - before,
    reason: str(b['reason']) || 'manual_adjust',
    note: strOrNull(b['note']),
    createdAt: nowIso(),
    balance: v.stock,
  });
  p.updatedAt = nowIso();
  save();
  return { variantId: v.id, onHand: v.stock, reserved: v.reserved, available: Math.max(0, v.stock - v.reserved), lowStockThreshold: v.lowStockThreshold };
});

get('/vendor/products/:id/variants/:variantId/movements', (req) => {
  const p = ownProduct(req.params['id'] ?? '');
  const v = p?.variants.find((x) => x.id === req.params['variantId']);
  if (!p || !v) return notFound(req.lang);
  const recorded = db().vendorMovements.filter((m) => m.variantId === v.id);
  // سطر الافتتاح: الكمية الأولى كما دخلت عند إنشاء المنتج
  const opening = recorded.length ? (recorded[0]!.balance - recorded[0]!.delta) : v.stock;
  const rows = [
    { id: `${v.id}-open`, delta: opening, reason: 'import', note: tr(req.lang, 'الكمية الأولى', 'Opening quantity'), createdAt: p.createdAt, balance: opening },
    ...recorded,
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return paginate(rows, req, 50);
});

// ------------------------------------------------------------------ الطلبات

/** مهلة القبول كما ضبطتها إدارة العرض — أطول من 48 ساعة كي لا تنتهي مهلة طلبات البذرة القديمة */
const ACCEPT_HOURS = 120;

/** انتقالات التاجر من كل حالة — آلة الحالات في الخادم الحقيقي، جدولاً للعرض */
const VENDOR_ACTIONS: Partial<Record<SubStatus, SubStatus[]>> = {
  awaiting_vendor: ['accepted', 'rejected_by_vendor'],
  accepted: ['preparing'],
  preparing: ['ready_to_ship'],
  ready_to_ship: ['shipped'],
  shipped: ['delivered', 'delivery_failed'],
  delivery_failed: ['shipped', 'returned'],
  return_requested: ['returned', 'delivered'],
};

const STATUS_AR: Record<SubStatus, string> = {
  awaiting_vendor: 'بانتظار قبول البائع',
  accepted: 'مقبول',
  preparing: 'قيد التجهيز',
  ready_to_ship: 'جاهز للشحن',
  shipped: 'تم الشحن',
  delivery_failed: 'تعذّر التوصيل',
  delivered: 'تم التسليم',
  return_requested: 'طلب إرجاع',
  returned: 'مُرجَع',
  completed: 'مكتمل',
  rejected_by_vendor: 'رفضه البائع',
  canceled_by_customer: 'ألغاه المشتري',
  canceled_by_admin: 'ألغته الإدارة',
  refunded: 'مُسترَد',
};

interface OwnSub {
  order: Order;
  sub: SubOrder;
  index: number;
}

function ownSubs(): OwnSub[] {
  return db().orders.filter((o) => o.paymentStatus !== 'failed').flatMap((order) =>
    order.subOrders.map((sub, index) => ({ order, sub, index })).filter((x) => x.sub.vendorId === DEMO_SHOP_ID),
  );
}

const subNumber = (x: OwnSub): string => `${x.order.number}-${x.index + 1}`;
const itemsMinor = (sub: SubOrder): number => sub.items.reduce((n, i) => n + i.unitMinor * i.qty, 0);
const commissionOf = (sub: SubOrder): number => Math.round((itemsMinor(sub) * shop().commissionBps) / 10_000);
const vendorDiscount = (x: OwnSub): number => (x.order.couponCode && x.index === 0 && x.order.subOrders.length === 1 ? x.order.discountMinor : 0);
const platformDiscount = (x: OwnSub): number => (x.order.couponCode && x.order.subOrders.length > 1 ? Math.round(x.order.discountMinor / x.order.subOrders.length) : 0);
const totalOf = (x: OwnSub): number => itemsMinor(x.sub) + x.sub.shippingMinor - vendorDiscount(x);
const netOf = (x: OwnSub): number => totalOf(x) - commissionOf(x.sub);
const refundedOf = (x: OwnSub): number =>
  x.sub.status === 'refunded' || x.sub.status === 'rejected_by_vendor' || x.sub.status === 'canceled_by_customer' || x.sub.status === 'canceled_by_admin'
    ? 0
    : x.order.paymentStatus === 'partially_refunded'
      ? 4000
      : 0;

const ACTOR_ROLE: Record<string, string | null> = { customer: 'customer', vendor: 'vendor_owner', admin: 'admin', system: null };

function orderRow(x: OwnSub) {
  const customer = customerById(x.order.customerId);
  return {
    id: x.sub.id,
    number: subNumber(x),
    status: x.sub.status,
    currency: cur(),
    totalMinorUnits: String(totalOf(x)),
    netMinorUnits: String(netOf(x)),
    placedAt: x.order.createdAt,
    itemCount: x.sub.items.reduce((n, i) => n + i.qty, 0),
    buyer: customer ? customer.nameAr : null,
  };
}

function orderDetail(x: OwnSub, lang: Lang) {
  const s = shop();
  const { sub, order } = x;
  const history = sub.history.map((h, i) => ({
    fromStatus: i === 0 ? null : (sub.history[i - 1]?.status ?? null),
    toStatus: h.status,
    toLabel: STATUS_AR[h.status],
    actorRole: ACTOR_ROLE[h.actor] ?? null,
    reason: h.reason ?? null,
    createdAt: h.at,
  }));
  const shippedAt = sub.history.find((h) => h.status === 'shipped')?.at ?? null;
  const deliveredAt = sub.history.find((h) => h.status === 'delivered')?.at ?? null;
  const returns = db()
    .vendorReturns.filter((r) => r.subOrderId === sub.id)
    .map((r) => ({
      id: r.id,
      itemsJson: r.items,
      reasonCode: r.reasonCode,
      description: r.description,
      status: r.status,
      requestedAt: r.requestedAt,
      resolvedAt: r.resolvedAt,
      resolutionNote: r.resolutionNote,
    }));
  const refunded = refundedOf(x);
  const net = netOf(x);
  const rejected = sub.history.find((h) => h.status === 'rejected_by_vendor' || h.status === 'canceled_by_customer' || h.status === 'canceled_by_admin');
  return {
    id: sub.id,
    number: subNumber(x),
    orderNumber: order.number,
    status: sub.status,
    statusLabel: lang === 'en' ? sub.status : STATUS_AR[sub.status],
    actions: VENDOR_ACTIONS[sub.status] ?? [],
    currency: s.currency,
    totalMinorUnits: String(totalOf(x)),
    shippingMinorUnits: String(sub.shippingMinor),
    placedAt: order.createdAt,
    deliveredAt,
    cancelReason: rejected?.reason ?? null,
    vendor: { id: s.id, slug: s.slug, nameAr: s.nameAr, nameEn: s.nameEn },
    items: sub.items.map((i) => {
      const found = variantOf(i.variantId);
      const p = found?.product ?? productById(i.productId);
      const line = i.unitMinor * i.qty;
      const returnedQty = sub.status === 'returned' || sub.status === 'refunded' ? i.qty : 0;
      return {
        id: i.id,
        productId: i.productId,
        productNameSnapshotAr: p?.nameAr ?? '—',
        productNameSnapshotEn: p?.nameEn ?? null,
        variantLabelSnapshot: found ? variantLabel(found.variant, 'ar') : null,
        variantLabelSnapshotEn: found ? variantLabel(found.variant, 'en') : null,
        skuSnapshot: found?.variant.sku ?? '—',
        unitPriceMinorUnits: String(i.unitMinor),
        qty: i.qty,
        refundedQty: returnedQty,
        returnedQty,
        lineSubtotalMinorUnits: String(line),
        lineTotalMinorUnits: String(line),
        review: null,
      };
    }),
    history,
    shipment:
      sub.trackingNumber && shippedAt
        ? {
            carrierCode: sub.carrier && sub.carrier !== 'أرامكس' ? sub.carrier : sub.carrier === 'أرامكس' ? 'basta-express' : 'self',
            trackingNumber: sub.trackingNumber,
            status: sub.status === 'delivered' || sub.status === 'completed' ? 'delivered' : sub.status === 'delivery_failed' ? 'failed' : 'in_transit',
            shippedAt,
            deliveredAt,
            events: [
              { code: 'picked_up', descriptionAr: 'استُلمت الشحنة من المتجر', descriptionEn: 'Picked up from the shop', location: 'عمّان', occurredAt: shippedAt },
              ...(deliveredAt ? [{ code: 'delivered', descriptionAr: 'سُلّمت للمستلم', descriptionEn: 'Delivered to the recipient', location: order.address.city, occurredAt: deliveredAt }] : []),
            ],
          }
        : null,
    returns,
    refunds: refunded
      ? [{ id: `${sub.id}-refund`, amountMinorUnits: String(refunded), reason: tr(lang, 'ردّ جزئي — حافة مكسورة', 'Partial refund — chipped rim'), status: 'completed', transferReference: 'RF-5521', createdAt: order.createdAt }]
      : [],
    disputes: db()
      .vendorDisputes.filter((d) => d.subOrderId === sub.id)
      .map((d) => ({ id: d.id, reasonCode: d.reasonCode, status: d.status, createdAt: d.createdAt })),
    acceptanceHours: ACCEPT_HOURS,
    acceptBy: sub.status === 'awaiting_vendor' ? new Date(new Date(order.createdAt).getTime() + ACCEPT_HOURS * 3_600_000).toISOString() : null,
    shippingAddress: {
      recipientName: order.address.fullName,
      phone: order.address.phone,
      country: order.address.country,
      region: order.address.region,
      city: order.address.city,
      street: order.address.line1,
      building: order.address.line2 ?? '',
    },
    customerNote: order.number.endsWith('1048') ? tr(lang, 'الرجاء التغليف كهدية إن أمكن.', 'Please gift-wrap if possible.') : null,
    financials: {
      itemsSubtotalMinorUnits: String(itemsMinor(sub)),
      shippingMinorUnits: String(sub.shippingMinor),
      discountMinorUnits: String(vendorDiscount(x) + platformDiscount(x)),
      vendorDiscountMinorUnits: String(vendorDiscount(x)),
      platformDiscountMinorUnits: String(platformDiscount(x)),
      commissionMinorUnits: String(commissionOf(sub)),
      commissionRateBps: s.commissionBps,
      netMinorUnits: String(net),
      refundedMinorUnits: String(refunded),
      netAfterRefundsMinorUnits: String(net - refunded),
    },
  };
}

const findSub = (id: string): OwnSub | undefined => ownSubs().find((x) => x.sub.id === id);

get('/vendor/orders', (req) => {
  const all = ownSubs();
  const statuses = (req.query.get('status') ?? '').split(',').filter(Boolean);
  const search = req.query.get('search');
  const sort = req.query.get('sort') ?? 'newest';
  const rows = all
    .filter((x) => !statuses.length || statuses.includes(x.sub.status))
    .filter((x) => {
      if (!search?.trim()) return true;
      const c = customerById(x.order.customerId);
      const names = x.sub.items.flatMap((i) => {
        const p = productById(i.productId);
        return [p?.nameAr, p?.nameEn];
      });
      return matches(search, subNumber(x), x.order.number, c?.nameAr, c?.nameEn, x.order.address.fullName, ...names);
    })
    .sort((a, b) => (sort === 'oldest' ? a.order.createdAt.localeCompare(b.order.createdAt) : b.order.createdAt.localeCompare(a.order.createdAt)));
  const counts: Record<string, number> = {};
  for (const x of all) counts[x.sub.status] = (counts[x.sub.status] ?? 0) + 1;
  const page = paginate(rows, req, 20);
  return { ...page, items: page.items.map(orderRow), counts, acceptanceHours: ACCEPT_HOURS };
});

get('/vendor/orders/:id', (req) => {
  const x = findSub(req.params['id'] ?? '');
  return x ? orderDetail(x, req.lang) : notFound(req.lang);
});

post('/vendor/orders/:id/transition', (req) => {
  const x = findSub(req.params['id'] ?? '');
  if (!x) return notFound(req.lang);
  const to = str(req.body?.['to']) as SubStatus;
  const allowed = VENDOR_ACTIONS[x.sub.status] ?? [];
  if (!allowed.includes(to)) {
    return fail(409, tr(req.lang, `لا يمكن نقل الطلب من «${STATUS_AR[x.sub.status]}» إلى «${STATUS_AR[to] ?? to}».`, `This order can't move from ${x.sub.status} to ${to}.`), 'transition_rejected');
  }
  const reason = strOrNull(req.body?.['reason']);
  if (to === 'rejected_by_vendor' && !reason) return fail(400, tr(req.lang, 'اكتب سبب الرفض.', 'Enter the reason for rejection.'));
  if (to === 'shipped') {
    x.sub.trackingNumber = strOrNull(req.body?.['tracking']) ?? `AWB${Date.now().toString().slice(-8)}`;
    x.sub.carrier = strOrNull(req.body?.['carrierCode']) ?? 'self';
  }
  if (to === 'returned') {
    const r = db().vendorReturns.find((y) => y.subOrderId === x.sub.id && y.status === 'requested');
    if (r) {
      r.status = 'approved';
      r.resolvedAt = nowIso();
    }
  }
  x.sub.status = to;
  x.sub.history.push({ status: to, at: nowIso(), actor: 'vendor', ...(reason ? { reason } : {}) });
  save();
  return orderDetail(x, req.lang);
});

post('/vendor/orders/:id/return/deny', (req) => {
  const x = findSub(req.params['id'] ?? '');
  if (!x) return notFound(req.lang);
  const reason = str(req.body?.['reason']).trim();
  const r = db().vendorReturns.find((y) => y.subOrderId === x.sub.id && y.status === 'requested');
  if (r) {
    r.status = 'rejected';
    r.resolvedAt = nowIso();
    r.resolutionNote = reason || null;
  }
  if (x.sub.status === 'return_requested') {
    x.sub.status = 'delivered';
    x.sub.history.push({ status: 'delivered', at: nowIso(), actor: 'vendor', ...(reason ? { reason } : {}) });
  }
  save();
  return orderDetail(x, req.lang);
});

// ------------------------------------------------------------------ الشحن

const CARRIERS = [
  { code: 'self', nameAr: 'توصيل ذاتي', nameEn: 'Self-delivery' },
  { code: 'basta-express', nameAr: 'بسطة إكسبرس', nameEn: 'Basta Express' },
];

get('/vendor/shipping/carriers', () => CARRIERS);

post('/vendor/shipping/waybill/:id', (req) => {
  const x = findSub(req.params['id'] ?? '');
  if (!x) return notFound(req.lang);
  const tracking = `BX${Date.now().toString().slice(-9)}`;
  const a = x.order.address;
  return {
    carrierCode: 'basta-express',
    trackingNumber: tracking,
    labelText: [
      'BASTA EXPRESS — بوليصة شحن (نسخة عرض)',
      `رقم التتبّع: ${tracking}`,
      `الطلب: ${subNumber(x)}`,
      `المرسل: ${shop().nameAr} — ${shop().city}`,
      `المستلم: ${a.fullName} — ${a.phone}`,
      `العنوان: ${a.line1}، ${a.city}`,
      `القطع: ${x.sub.items.reduce((n, i) => n + i.qty, 0)}`,
    ].join('\n'),
  };
});

const zonesView = () => ({ currency: cur(), zones: db().vendorZones });

const regionsOf = (v: unknown): VendorZone['regions'] =>
  Array.isArray(v)
    ? (v as Record<string, unknown>[]).map((r) => ({ country: str(r['country']) || 'JO', region: strOrNull(r['region']), city: strOrNull(r['city']) }))
    : [];

const rateOf = (b: Record<string, unknown>, old?: VendorRate): VendorRate => ({
  id: old?.id ?? newId(),
  method: (str(b['method']) || old?.method || 'flat') as VendorRate['method'],
  priceMinorUnits: b['priceMinorUnits'] !== undefined ? str(b['priceMinorUnits']) || '0' : (old?.priceMinorUnits ?? '0'),
  perKgMinorUnits: b['perKgMinorUnits'] !== undefined ? strOrNull(b['perKgMinorUnits']) : (old?.perKgMinorUnits ?? null),
  freeOverMinorUnits: b['freeOverMinorUnits'] !== undefined ? strOrNull(b['freeOverMinorUnits']) : (old?.freeOverMinorUnits ?? null),
  minDays: numOrNull(b['minDays']) ?? old?.minDays ?? 1,
  maxDays: numOrNull(b['maxDays']) ?? old?.maxDays ?? 3,
  isActive: typeof b['isActive'] === 'boolean' ? b['isActive'] : (old?.isActive ?? true),
});

get('/vendor/shipping/zones', () => zonesView());

post('/vendor/shipping/zones', (req) => {
  const b = req.body ?? {};
  const zone: VendorZone = {
    id: newId(),
    nameAr: str(b['nameAr']).trim() || tr(req.lang, 'منطقة جديدة', 'New zone'),
    nameEn: strOrNull(b['nameEn']),
    isActive: true,
    regions: regionsOf(b['regions']),
    rates: Array.isArray(b['rates']) ? (b['rates'] as Record<string, unknown>[]).map((r) => rateOf(r)) : [],
  };
  db().vendorZones.push(zone);
  save();
  return zone;
});

patch('/vendor/shipping/zones/:id', (req) => {
  const zone = db().vendorZones.find((z) => z.id === req.params['id']);
  if (!zone) return notFound(req.lang);
  const b = req.body ?? {};
  if (str(b['nameAr']).trim()) zone.nameAr = str(b['nameAr']).trim();
  if ('nameEn' in b) zone.nameEn = strOrNull(b['nameEn']);
  if (Array.isArray(b['regions'])) zone.regions = regionsOf(b['regions']);
  if (typeof b['isActive'] === 'boolean') zone.isActive = b['isActive'];
  save();
  return zone;
});

del('/vendor/shipping/zones/:id', (req) => {
  db().vendorZones = db().vendorZones.filter((z) => z.id !== req.params['id']);
  save();
  return undefined;
});

post('/vendor/shipping/zones/:id/rates', (req) => {
  const zone = db().vendorZones.find((z) => z.id === req.params['id']);
  if (!zone) return notFound(req.lang);
  zone.rates.push(rateOf(req.body ?? {}));
  save();
  return zone;
});

patch('/vendor/shipping/rates/:id', (req) => {
  const zone = db().vendorZones.find((z) => z.rates.some((r) => r.id === req.params['id']));
  if (!zone) return notFound(req.lang);
  const b = req.body ?? {};
  if (b['isActive'] === false && zone.rates.filter((r) => r.isActive).length <= 1) {
    return fail(400, tr(req.lang, 'لا تُوقف آخر تسعيرة مفعّلة في المنطقة — أوقف المنطقة نفسها بدلاً منها.', "You can't deactivate the zone's last active rate — deactivate the zone instead."));
  }
  zone.rates = zone.rates.map((r) => (r.id === req.params['id'] ? rateOf(b, r) : r));
  save();
  return zone;
});

del('/vendor/shipping/rates/:id', (req) => {
  const zone = db().vendorZones.find((z) => z.rates.some((r) => r.id === req.params['id']));
  if (!zone) return notFound(req.lang);
  zone.rates = zone.rates.filter((r) => r.id !== req.params['id']);
  save();
  return zone;
});

// ------------------------------------------------------------------ الكوبونات

type CouponState = 'active' | 'scheduled' | 'ending' | 'expired' | 'off';

function couponState(c: VendorCouponRec): CouponState {
  const now = Date.now();
  if (!c.isActive) return 'off';
  if (c.endsAt && new Date(c.endsAt).getTime() < now) return 'expired';
  if (c.usageLimitTotal !== null && c.usedCount >= c.usageLimitTotal) return 'expired';
  if (c.startsAt && new Date(c.startsAt).getTime() > now) return 'scheduled';
  if (c.usageLimitTotal !== null && c.usedCount >= c.usageLimitTotal * 0.85) return 'ending';
  if (c.endsAt && new Date(c.endsAt).getTime() - now < 7 * 86_400_000) return 'ending';
  return 'active';
}

function couponView(c: VendorCouponRec) {
  const camp = c.campaignId ? db().vendorCampaigns.find((x) => x.id === c.campaignId) : undefined;
  return {
    id: c.id,
    code: c.code,
    type: c.type,
    valueBps: c.valueBps,
    valueMinorUnits: c.valueMinorUnits,
    maxDiscountMinorUnits: c.maxDiscountMinorUnits,
    minOrderMinorUnits: c.minOrderMinorUnits,
    currency: cur(),
    usageLimitTotal: c.usageLimitTotal,
    usageLimitPerUser: c.usageLimitPerUser,
    usedCount: c.usedCount,
    startsAt: c.startsAt,
    endsAt: c.endsAt,
    isActive: c.isActive,
    editable: c.usedCount === 0 && c.isActive,
    state: couponState(c),
    campaign: camp ? { id: camp.id, nameAr: camp.nameAr, nameEn: camp.nameEn ?? null, startsAt: camp.startsAt, endsAt: camp.endsAt } : null,
  };
}

get('/vendor/coupons/campaigns', () => ({
  items: db().vendorCampaigns.map((c) => ({ ...c, joined: db().vendorCoupons.some((x) => x.campaignId === c.id) })),
}));

get('/vendor/coupons', (req) => {
  const state = req.query.get('state');
  const all = [...db().vendorCoupons].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const counts: Record<string, number> = { all: all.length, active: 0, scheduled: 0, ending: 0, expired: 0, off: 0 };
  for (const c of all) counts[couponState(c)] = (counts[couponState(c)] ?? 0) + 1;
  const page = paginate(
    all.filter((c) => !state || couponState(c) === state),
    req,
    20,
  );
  return { ...page, items: page.items.map(couponView), counts };
});

function writeCoupon(c: VendorCouponRec, b: Record<string, unknown>): void {
  if (str(b['code']).trim()) c.code = str(b['code']).trim().toUpperCase();
  if (str(b['type'])) c.type = str(b['type']) as VendorCouponRec['type'];
  c.valueBps = c.type === 'percent' ? (numOrNull(b['valueBps']) ?? c.valueBps ?? 1000) : null;
  c.valueMinorUnits = c.type === 'fixed' ? (strOrNull(b['valueMinorUnits']) ?? c.valueMinorUnits) : null;
  c.maxDiscountMinorUnits = c.type === 'percent' ? strOrNull(b['maxDiscountMinorUnits']) : null;
  c.minOrderMinorUnits = strOrNull(b['minOrderMinorUnits']);
  c.usageLimitTotal = numOrNull(b['usageLimitTotal']);
  c.usageLimitPerUser = numOrNull(b['usageLimitPerUser']);
  c.startsAt = strOrNull(b['startsAt']);
  c.endsAt = strOrNull(b['endsAt']);
}

post('/vendor/coupons', (req) => {
  const b = req.body ?? {};
  const code = str(b['code']).trim().toUpperCase();
  if (!code) return fail(400, tr(req.lang, 'اكتب رمز الكوبون.', 'Enter the coupon code.'), 'validation', { fields: { code: tr(req.lang, 'اكتب رمز الكوبون.', 'Enter the coupon code.') } });
  if (db().vendorCoupons.some((c) => c.code === code)) {
    return fail(409, tr(req.lang, `الرمز ${code} مستعمل في كوبون آخر.`, `The code ${code} is already used by another coupon.`), 'validation', { fields: { code: tr(req.lang, 'الرمز مستعمل.', 'Code already used.') } });
  }
  const campaignId = strOrNull(b['campaignId']);
  const camp = campaignId ? db().vendorCampaigns.find((x) => x.id === campaignId) : undefined;
  const c: VendorCouponRec = {
    id: newId(),
    code,
    type: 'percent',
    valueBps: null,
    valueMinorUnits: null,
    maxDiscountMinorUnits: null,
    minOrderMinorUnits: null,
    usageLimitTotal: null,
    usageLimitPerUser: null,
    usedCount: 0,
    startsAt: null,
    endsAt: null,
    isActive: true,
    campaignId: camp?.id ?? null,
    createdAt: nowIso(),
  };
  writeCoupon(c, b);
  if (camp) {
    c.startsAt ??= camp.startsAt;
    c.endsAt ??= camp.endsAt;
  }
  db().vendorCoupons.push(c);
  save();
  return couponView(c);
});

put('/vendor/coupons/:id', (req) => {
  const c = db().vendorCoupons.find((x) => x.id === req.params['id']);
  if (!c) return notFound(req.lang);
  writeCoupon(c, req.body ?? {});
  save();
  return couponView(c);
});

post('/vendor/coupons/:id/deactivate', (req) => {
  const c = db().vendorCoupons.find((x) => x.id === req.params['id']);
  if (!c) return notFound(req.lang);
  c.isActive = false;
  save();
  return couponView(c);
});

// ------------------------------------------------------------------ النافذة الإعلانية

type PopupStatus = 'live' | 'scheduled' | 'ended' | 'paused' | 'stopped';

function popupStatus(p: VendorPopupRec): PopupStatus {
  if (p.stoppedByAdmin) return 'stopped';
  const now = Date.now();
  if (p.endsAt && new Date(p.endsAt).getTime() < now) return 'ended';
  if (!p.isActive) return 'paused';
  if (p.startsAt && new Date(p.startsAt).getTime() > now) return 'scheduled';
  return 'live';
}

const popupView = (p: VendorPopupRec) => ({
  id: p.id,
  titleAr: p.titleAr,
  bodyAr: p.bodyAr,
  titleEn: p.titleEn ?? null,
  bodyEn: p.bodyEn ?? null,
  imageKey: p.imageKey,
  imageUrl: p.imageUrl,
  thumbUrl: p.imageUrl,
  ctaKind: p.ctaKind,
  ctaLabel: p.ctaLabel,
  productId: p.productId,
  vendorCategoryId: p.vendorCategoryId,
  couponId: p.couponId,
  startsAt: p.startsAt,
  endsAt: p.endsAt,
  isActive: p.isActive,
  status: popupStatus(p),
  stoppedByAdmin: p.stoppedByAdmin,
  views: p.views,
  clicks: p.clicks,
});

function writePopup(p: VendorPopupRec, b: Record<string, unknown>): void {
  if (str(b['titleAr']).trim()) p.titleAr = str(b['titleAr']).trim();
  p.bodyAr = strOrNull(b['bodyAr']);
  p.titleEn = strOrNull(b['titleEn']);
  p.bodyEn = strOrNull(b['bodyEn']);
  const key = strOrNull(b['imageKey']);
  if (key !== p.imageKey) {
    p.imageKey = key;
    p.imageUrl = key ? (uploadedPopupImages.get(key) ?? upload(key, 'full.webp')) : null;
  }
  p.ctaKind = (strOrNull(b['ctaKind']) as VendorPopupRec['ctaKind']) ?? null;
  p.ctaLabel = strOrNull(b['ctaLabel']);
  p.productId = strOrNull(b['productId']);
  p.vendorCategoryId = strOrNull(b['vendorCategoryId']);
  p.couponId = strOrNull(b['couponId']);
  p.startsAt = strOrNull(b['startsAt']) ?? p.startsAt;
  p.endsAt = strOrNull(b['endsAt']) ?? p.endsAt;
  if (typeof b['isActive'] === 'boolean') p.isActive = b['isActive'];
}

/** صور رفعها الزائر في هذه الجلسة: المفتاح ← عنوان blob */
const uploadedPopupImages = new Map<string, string>();

/** نافذة فعّالة واحدة: تفعيل نافذة يوقف غيرها */
const onlyActive = (keep: VendorPopupRec) => {
  for (const p of db().vendorPopups) if (p.id !== keep.id && p.isActive && keep.isActive) p.isActive = false;
};

get('/vendor/popups', (req) => {
  const all = [...db().vendorPopups].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const page = paginate(all, req, 20);
  return { ...page, items: page.items.map(popupView) };
});

get('/vendor/popups/options', (req) => {
  const q = req.query.get('q');
  return {
    products: ownProducts()
      .filter((p) => p.status === 'active' && matches(q, p.nameAr, p.nameEn))
      .map((p) => ({ id: p.id, nameAr: p.nameAr, nameEn: p.nameEn || null, slug: p.slug })),
    categories: ownCategories().map((c) => ({ id: c.id, nameAr: c.nameAr, nameEn: c.nameEn || null })),
    coupons: db()
      .vendorCoupons.filter((c) => ['active', 'scheduled', 'ending'].includes(couponState(c)))
      .map((c) => ({ id: c.id, code: c.code, endsAt: c.endsAt })),
  };
});

post('/vendor/popups/image', (req) => {
  const key = `popups/upload-${Date.now().toString(36)}`;
  const url = blobUrl(req.file) ?? upload('popups/winter', 'full.webp');
  uploadedPopupImages.set(key, url);
  return { imageKey: key, imageUrl: url };
});

/** إعلان الإدارة في اللوحة — مرة واحدة، ثم لا يعود */
get('/vendor/popups/current', (req) =>
  db().vendorAnnouncementSeen
    ? { popup: null }
    : {
        popup: {
          id: 'vendor-announcement-winter',
          kind: 'campaign_invite',
          title: tr(req.lang, 'شارك في «تخفيضات الشتاء»', 'Join the “Winter sale”'),
          body: tr(
            req.lang,
            'حملة على مستوى بسطة لمدة ثلاثة أسابيع. أنشئ كوبوناً لمتجرك داخل الحملة ليظهر في صفحتها.',
            'A Basta-wide campaign running for three weeks. Create a coupon for your shop inside the campaign to appear on its page.',
          ),
          imageUrl: upload('popups/winter', 'full.webp'),
          cta: { kind: 'link', label: tr(req.lang, 'شارك الآن', 'Join now'), href: `/vendor/coupons?campaign=${db().vendorCampaigns[0]?.id ?? ''}`, code: null },
          campaign: db().vendorCampaigns[0] ?? null,
          frequency: 'vendor',
          commissionCode: null,
        },
      },
);

const markSeen = () => {
  db().vendorAnnouncementSeen = true;
  save();
  return { ok: true };
};
post('/vendor/popups/:id/seen', markSeen);
post('/vendor/popups/:id/close', markSeen);

post('/vendor/popups', (req) => {
  const p: VendorPopupRec = {
    id: newId(),
    titleAr: '',
    bodyAr: null,
    imageKey: null,
    imageUrl: null,
    ctaKind: null,
    ctaLabel: null,
    productId: null,
    vendorCategoryId: null,
    couponId: null,
    startsAt: nowIso(),
    endsAt: new Date(Date.now() + 14 * 86_400_000).toISOString(),
    isActive: true,
    stoppedByAdmin: false,
    views: 0,
    clicks: 0,
    createdAt: nowIso(),
  };
  writePopup(p, req.body ?? {});
  if (!p.titleAr) return failField(400, tr(req.lang, 'اكتب عنوان النافذة.', 'Enter the popup title.'), 'titleAr');
  onlyActive(p);
  db().vendorPopups.push(p);
  save();
  return popupView(p);
});

put('/vendor/popups/:id', (req) => {
  const p = db().vendorPopups.find((x) => x.id === req.params['id']);
  if (!p) return notFound(req.lang);
  writePopup(p, req.body ?? {});
  onlyActive(p);
  save();
  return popupView(p);
});

post('/vendor/popups/:id/stop', (req) => {
  const p = db().vendorPopups.find((x) => x.id === req.params['id']);
  if (!p) return notFound(req.lang);
  p.isActive = false;
  save();
  return popupView(p);
});

del('/vendor/popups/:id', (req) => {
  db().vendorPopups = db().vendorPopups.filter((x) => x.id !== req.params['id']);
  save();
  return undefined;
});

// ------------------------------------------------------------------ المحفظة

const ENTRY_LABELS: Record<string, string> = {
  sale_credit: 'مبيعات',
  shipping_credit: 'شحن',
  commission_debit: 'عمولة المنصة',
  hold_release_out: 'تحرير من المعلّق',
  hold_release_in: 'تحرير إلى المتاح',
  refund_debit: 'ردّ مبلغ للمشتري',
  payout_debit: 'سحب',
  adjustment_credit: 'تسوية دائنة',
  adjustment_debit: 'تسوية مدينة',
  fx_rounding: 'فرق صرف',
};

const signed = (e: VendorLedgerEntry): number => (e.direction === 'credit' ? e.amountMinor : -e.amountMinor);

function balances() {
  let pending = 0;
  let available = 0;
  for (const e of db().vendorLedger) {
    if (e.bucket === 'pending') pending += signed(e);
    else available += signed(e);
  }
  const held = db()
    .vendorPayouts.filter((p) => p.status === 'requested' || p.status === 'approved' || p.status === 'processing')
    .reduce((n, p) => n + p.amountMinor, 0);
  const withdrawn = db()
    .vendorPayouts.filter((p) => p.status === 'paid')
    .reduce((n, p) => n + p.amountMinor, 0);
  return { pending, available: Math.max(0, available - held), withdrawn, held };
}

const bankStatus = (): 'ready' | 'missing' | 'pending_verification' | 'needs_default' => {
  const banks = db().vendorBanks.filter((x) => !x.archived);
  if (banks.length === 0) return 'missing';
  if (!banks.some((x) => x.verified)) return 'pending_verification';
  return banks.some((x) => x.verified && x.isDefault) ? 'ready' : 'needs_default';
};

get('/vendor/finance/wallets', () => {
  const b = balances();
  return [
    {
      currency: cur(),
      pendingMinorUnits: String(b.pending),
      availableMinorUnits: String(b.available),
      withdrawnMinorUnits: String(b.withdrawn),
      reservedPayoutMinorUnits: String(b.held),
      bankStatus: bankStatus(),
      nextReleaseAt: new Date(NOW + 3 * 86_400_000).toISOString(),
      canWithdraw: b.available >= 10_000,
      minPayoutMinorUnits: '10000',
    },
  ];
});

const bankRef = (bankId: string) => {
  const bank = db().vendorBanks.find((b) => b.id === bankId) ?? db().vendorBanks[0];
  return { bankName: bank?.bankName ?? '—', ibanLast4: (bank?.iban ?? '0000').slice(-4) };
};

get('/vendor/finance/payouts', (req) => {
  const all = [...db().vendorPayouts].sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
  const page = paginate(all, req, 20);
  return {
    ...page,
    items: page.items.map((p) => ({
      id: p.id,
      currency: cur(),
      amountMinorUnits: String(p.amountMinor),
      status: p.status,
      requestedAt: p.requestedAt,
      paidAt: p.paidAt,
      transferReference: p.transferReference,
      rejectReason: p.rejectReason,
      bank: bankRef(p.bankId),
    })),
  };
});

post('/vendor/finance/payouts', (req) => {
  const amount = Number(str(req.body?.['amountMinorUnits']));
  const { available } = balances();
  if (!Number.isFinite(amount) || amount <= 0) return failField(400, tr(req.lang, 'اكتب مبلغاً صحيحاً.', 'Enter a valid amount.'), 'amountMinorUnits');
  if (amount < 10_000) return failField(400, tr(req.lang, `الحدّ الأدنى للسحب ${money(10_000).formatted}.`, `The minimum payout is ${money(10_000, 'en').formatted}.`), 'amountMinorUnits');
  if (amount > available) return failField(400, tr(req.lang, `المبلغ أكبر من المتاح (${money(available).formatted}).`, `The amount exceeds your available balance (${money(available, 'en').formatted}).`), 'amountMinorUnits');
  const bank = db().vendorBanks.find((b) => b.isDefault && !b.archived) ?? db().vendorBanks[0];
  const p = { id: newId(), amountMinor: amount, status: 'requested' as const, requestedAt: nowIso(), paidAt: null, transferReference: null, rejectReason: null, bankId: bank?.id ?? '' };
  db().vendorPayouts.push(p);
  save();
  return { id: p.id, status: p.status };
});

get('/vendor/finance/commission', () => {
  const c = db().vendorCommission;
  return { baseBps: c.baseBps, effectiveBps: c.baseBps - (c.discount?.pointsBps ?? 0), discount: c.discount };
});

post('/vendor/finance/commission-code', (req) => {
  const code = str(req.body?.['code']).trim().toUpperCase();
  if (!code) return failField(400, tr(req.lang, 'اكتب الرمز.', 'Enter the code.'), 'code');
  if (code !== 'BASTA2' && code !== 'WELCOME3') {
    return failField(400, tr(req.lang, 'الرمز غير صحيح أو انتهت مدّته. جرّب BASTA2 في نسخة العرض.', 'The code is invalid or has expired. Try BASTA2 in the demo.'), 'code');
  }
  const c = db().vendorCommission;
  c.discount = { code, pointsBps: code === 'BASTA2' ? 200 : 300, expiresAt: new Date(Date.now() + 30 * 86_400_000).toISOString() };
  save();
  return { baseBps: c.baseBps, effectiveBps: c.baseBps - c.discount.pointsBps, discount: c.discount };
});

/** الكشف للمدّة — الأقدم أولاً، والرصيد بعد كل قيد */
function statement(req: MockRequest) {
  const from = req.query.get('from');
  const to = req.query.get('to');
  const all = [...db().vendorLedger].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  let pending = 0;
  let available = 0;
  let opening = { pending: 0, available: 0 };
  const rows: (VendorLedgerEntry & { pendingAfter: number; availableAfter: number })[] = [];
  for (const e of all) {
    const day = e.createdAt.slice(0, 10);
    if (to && day > to) break;
    if (e.bucket === 'pending') pending += signed(e);
    else available += signed(e);
    if (from && day < from) {
      opening = { pending, available };
      continue;
    }
    rows.push({ ...e, pendingAfter: pending, availableAfter: available });
  }
  return { opening, closing: { pending, available }, rows };
}

const PAGE = 20;

get('/vendor/finance/statement', (req) => {
  const s = statement(req);
  const start = Math.max(0, Number(req.query.get('cursor')) || 0);
  const slice = s.rows.slice(start, start + PAGE);
  return {
    currency: cur(),
    opening: { pendingMinorUnits: String(s.opening.pending), availableMinorUnits: String(s.opening.available) },
    closing: { pendingMinorUnits: String(s.closing.pending), availableMinorUnits: String(s.closing.available) },
    rows: slice.map((e) => ({
      id: e.id,
      createdAt: e.createdAt,
      entryType: e.entryType,
      label: ENTRY_LABELS[e.entryType] ?? e.entryType,
      direction: e.direction,
      bucket: e.bucket,
      amountMinorUnits: String(e.amountMinor),
      subOrderNumber: e.subOrderNumber,
      memo: e.memo,
      reversesEntryId: null,
      pendingAfter: String(e.pendingAfter),
      availableAfter: String(e.availableAfter),
    })),
    nextCursor: start + PAGE < s.rows.length ? String(start + PAGE) : null,
    total: s.rows.length,
  };
});

const major = (minor: number): string => (minor / 10 ** minorUnitDigits(cur())).toFixed(minorUnitDigits(cur()));

get('/vendor/finance/statement.csv', (req) => {
  const s = statement(req);
  const lines = ['date,type,direction,bucket,amount,currency,sub_order,memo,pending_after,available_after'];
  for (const e of s.rows) {
    lines.push(
      [e.createdAt.slice(0, 10), e.entryType, e.direction, e.bucket, major(e.amountMinor), cur(), e.subOrderNumber ?? '', (e.memo ?? '').replace(/,/g, ' '), major(e.pendingAfter), major(e.availableAfter)].join(','),
    );
  }
  return textFile(`﻿${lines.join('\n')}\n`);
});

// ------------------------------------------------------------------ الحسابات البنكية

const maskIban = (iban: string): string => `${iban.slice(0, 4)} •••• •••• ${iban.slice(-4)}`;
const banksView = () => ({
  items: db()
    .vendorBanks.filter((b) => !b.archived)
    .map((b) => ({ id: b.id, bankName: b.bankName, holderName: b.holderName, ibanMasked: maskIban(b.iban), isDefault: b.isDefault, verified: b.verified })),
});

get('/vendor/bank-accounts', () => banksView());

post('/vendor/bank-accounts', (req) => {
  const b = req.body ?? {};
  const iban = str(b['iban']).replace(/\s/g, '').toUpperCase();
  if (!str(b['holderName']).trim() || iban.length < 15 || !str(b['bankName']).trim()) {
    return fail(400, tr(req.lang, 'أكمل اسم صاحب الحساب والآيبان واسم البنك.', 'Fill in the holder name, IBAN and bank name.'));
  }
  const bank = { id: newId(), bankName: str(b['bankName']).trim(), holderName: str(b['holderName']).trim(), iban, swift: strOrNull(b['swift']), isDefault: false, verified: false, archived: false };
  db().vendorBanks.push(bank);
  save();
  return { id: bank.id, bankName: bank.bankName, holderName: bank.holderName, ibanMasked: maskIban(iban), isDefault: false, verified: false };
});

post('/vendor/bank-accounts/:id/default', (req) => {
  const bank = db().vendorBanks.find((b) => b.id === req.params['id'] && !b.archived);
  if (!bank) return notFound(req.lang);
  for (const b of db().vendorBanks) b.isDefault = b.id === bank.id;
  save();
  return banksView();
});

del('/vendor/bank-accounts/:id', (req) => {
  const bank = db().vendorBanks.find((b) => b.id === req.params['id']);
  if (!bank) return notFound(req.lang);
  if (bank.isDefault) return fail(400, tr(req.lang, 'لا يُؤرشف الحساب الافتراضي.', "The default account can't be archived."));
  bank.archived = true;
  save();
  return banksView();
});

// ------------------------------------------------------------------ التقارير

/** نقاط ثابتة لكل يوم — بيانات عرض مشتقّة من التاريخ وحده، لا من الدفتر */
function dayPoint(iso: string): { sales: number; orders: number } {
  const d = new Date(`${iso}T00:00:00Z`);
  const seed = d.getUTCFullYear() * 400 + d.getUTCMonth() * 31 + d.getUTCDate();
  const orders = (seed * 7) % 5 === 0 ? 0 : 1 + ((seed * 13) % 4);
  const weekend = d.getUTCDay() === 5 ? 1.6 : 1;
  return { orders, sales: Math.round(orders * (11_000 + ((seed * 37) % 15) * 1500) * weekend) };
}

function report(req: MockRequest, lang: Lang) {
  const today = new Date().toISOString().slice(0, 10);
  const to = req.query.get('to') ?? today;
  const from = req.query.get('from') ?? new Date(Date.now() - 29 * 86_400_000).toISOString().slice(0, 10);
  const series: { day: string; salesMinorUnits: string; orders: number }[] = [];
  let sales = 0;
  let orders = 0;
  for (let t = new Date(`${from}T00:00:00Z`).getTime(); t <= new Date(`${to}T00:00:00Z`).getTime() && series.length < 400; t += 86_400_000) {
    const day = new Date(t).toISOString().slice(0, 10);
    const pt = dayPoint(day);
    sales += pt.sales;
    orders += pt.orders;
    series.push({ day, salesMinorUnits: String(pt.sales), orders: pt.orders });
  }
  const shipping = orders * 2500;
  const commission = Math.round(sales * 0.1);
  const refunds = series.length >= 14 ? 4000 : 0;
  const adjustments = series.length >= 10 ? 1500 : 0;
  const counts: Record<string, number> = {};
  for (const x of ownSubs()) counts[x.sub.status] = (counts[x.sub.status] ?? 0) + 1;
  const share = [0.34, 0.24, 0.18, 0.14, 0.1];
  const top = ownProducts()
    .filter((p) => p.status === 'active')
    .sort((a, b) => b.sold - a.sold)
    .slice(0, 5)
    .map((p, i) => {
      const unit = p.variants[0]?.priceMinor || 1;
      const units = Math.max(1, Math.round((sales * (share[i] ?? 0.05)) / unit));
      return { productId: p.id, nameAr: p.nameAr, nameEn: p.nameEn, units, revenueMinorUnits: String(units * unit) };
    });
  const delivered = (counts['delivered'] ?? 0) + (counts['completed'] ?? 0) + (counts['return_requested'] ?? 0) + (counts['returned'] ?? 0);
  const withReturn = (counts['return_requested'] ?? 0) + (counts['returned'] ?? 0);
  void lang;
  return {
    range: { from, to, days: series.length },
    currencies: [
      {
        currency: cur(),
        salesMinorUnits: String(sales),
        shippingMinorUnits: String(shipping),
        commissionMinorUnits: String(commission),
        refundsMinorUnits: String(refunds),
        adjustmentsMinorUnits: String(adjustments),
        netMinorUnits: String(sales + shipping - commission - refunds + adjustments),
        paidOrders: orders,
        averageOrderMinorUnits: String(orders ? Math.round(sales / orders) : 0),
        series,
        topProducts: top,
      },
    ],
    orders: {
      total: Object.values(counts).reduce((a, n) => a + n, 0),
      byStatus: counts,
      rejectedByVendor: counts['rejected_by_vendor'] ?? 0,
      delivered,
      withReturn,
      returnRatePct: delivered ? Math.round((withReturn / delivered) * 1000) / 10 : null,
    },
  };
}

get('/vendor/reports', (req) => report(req, req.lang));

const reportCsv = (req: MockRequest) => {
  const r = report(req, req.lang);
  const c = r.currencies[0]!;
  const lines = ['day,orders,sales,currency', ...c.series.map((p) => `${p.day},${p.orders},${major(Number(p.salesMinorUnits))},${c.currency}`)];
  lines.push('', `total,${c.paidOrders},${major(Number(c.salesMinorUnits))},${c.currency}`);
  return textFile(`﻿${lines.join('\n')}\n`);
};
get('/vendor/reports/export.csv', reportCsv);
get('/vendor/reports/export.xlsx', reportCsv);
get('/vendor/reports/export.pdf', reportCsv);

// ------------------------------------------------------------------ الرسائل

function convoContext(c: VendorConversation, lang: Lang) {
  if (c.kind === 'product' && c.productId) {
    const p = productById(c.productId);
    return { kind: 'product' as const, label: p ? (lang === 'en' && p.nameEn ? p.nameEn : p.nameAr) : '—', productSlug: p?.slug ?? '' };
  }
  if (c.kind === 'order' && c.subOrderId) {
    const x = findSub(c.subOrderId);
    if (x) {
      const n = subNumber(x);
      return { kind: 'order' as const, label: tr(lang, `الطلب ${n}`, `order ${n}`), orderNumber: x.order.number, subOrderNumber: n, subOrderId: x.sub.id };
    }
  }
  return { kind: 'general' as const, label: tr(lang, 'سؤال عام', 'a general question') };
}

const shopRef = () => ({ nameAr: shop().nameAr, nameEn: shop().nameEn, slug: shop().slug });

get('/vendor/conversations', (req) => {
  const search = req.query.get('search');
  const all = db().vendorConversations;
  const rows = all
    .map((c) => {
      const last = c.messages[c.messages.length - 1]!;
      const customer = customerById(c.customerId);
      return {
        id: c.id,
        shop: shopRef(),
        customer: { fullName: customer ? (req.lang === 'en' ? customer.nameEn : customer.nameAr) : '—' },
        context: convoContext(c, req.lang),
        lastPreview: last.body.slice(0, 140),
        lastMessageAt: last.createdAt,
        lastSenderSide: last.side,
        unread: c.unread,
      };
    })
    .filter((r) => matches(search, r.customer.fullName, r.context.label, r.lastPreview))
    .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
  return { ...paginate(rows, req, 20), unread: all.filter((c) => c.unread).length, all: all.length };
});

get('/vendor/conversations/:id', (req) => {
  const c = db().vendorConversations.find((x) => x.id === req.params['id']);
  if (!c) return notFound(req.lang);
  if (c.unread) {
    c.unread = false;
    save();
  }
  const customer = customerById(c.customerId);
  return {
    id: c.id,
    shop: shopRef(),
    customer: { fullName: customer ? (req.lang === 'en' ? customer.nameEn : customer.nameAr) : '—' },
    context: convoContext(c, req.lang),
    messages: c.messages.map((m) => ({ id: m.id, side: m.side, mine: m.side === 'vendor', body: m.body, createdAt: m.createdAt })),
  };
});

post('/vendor/conversations/:id/messages', (req) => {
  const c = db().vendorConversations.find((x) => x.id === req.params['id']);
  if (!c) return notFound(req.lang);
  const body = str(req.body?.['body']).trim();
  if (!body) return fail(400, tr(req.lang, 'اكتب رسالة أولاً.', 'Write a message first.'));
  const m = { id: newId(), side: 'vendor' as const, body, createdAt: nowIso() };
  c.messages.push(m);
  c.unread = false;
  save();
  return { ...m, mine: true };
});

// ------------------------------------------------------------------ النزاعات

function disputeView(d: VendorDispute) {
  const x = findSub(d.subOrderId);
  const s = shop();
  return {
    id: d.id,
    reasonCode: d.reasonCode,
    status: d.status,
    createdAt: d.createdAt,
    resolution: d.resolution,
    messages: d.messages,
    subOrder: {
      id: d.subOrderId,
      subOrderNumber: x ? subNumber(x) : '—',
      status: x?.sub.status ?? 'delivered',
      vendor: { nameAr: s.nameAr, nameEn: s.nameEn },
      order: { orderNumber: x?.order.number ?? '—' },
    },
  };
}

get('/vendor/disputes', (req) => {
  const search = req.query.get('search');
  const rows = [...db().vendorDisputes]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((d) => {
      const v = disputeView(d);
      return { id: v.id, reasonCode: v.reasonCode, status: v.status, createdAt: v.createdAt, subOrder: { subOrderNumber: v.subOrder.subOrderNumber, vendor: v.subOrder.vendor }, _count: { messages: d.messages.length } };
    })
    .filter((r) => matches(search, r.subOrder.subOrderNumber, r.reasonCode));
  return paginate(rows, req, 20);
});

get('/vendor/disputes/:id', (req) => {
  const d = db().vendorDisputes.find((x) => x.id === req.params['id']);
  return d ? disputeView(d) : notFound(req.lang);
});

post('/vendor/disputes/:id/messages', (req) => {
  const d = db().vendorDisputes.find((x) => x.id === req.params['id']);
  if (!d) return notFound(req.lang);
  const body = str(req.body?.['body']).trim();
  if (!body) return fail(400, tr(req.lang, 'اكتب ردّك أولاً.', 'Write your reply first.'));
  d.messages.push({ id: newId(), senderRole: 'vendor_owner', body, createdAt: nowIso() });
  save();
  return disputeView(d);
});

post('/vendor/disputes/:id/escalate', (req) => {
  const d = db().vendorDisputes.find((x) => x.id === req.params['id']);
  if (!d) return notFound(req.lang);
  if (d.status === 'open') d.status = 'escalated';
  save();
  return disputeView(d);
});
