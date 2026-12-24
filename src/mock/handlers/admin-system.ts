import { del, fail, failField, get, MockReply, patch, post, put, textFile, type MockRequest } from '../core';
import { isPublic, matches, paginate, shopById, upload } from '../helpers';
import { daysAgo, DEMO_USER, NOW, type Attribute } from '../seed';
import {
  ADMIN_PERMISSIONS,
  type AdminAttrMeta,
  type AdminBanner,
  type AdminCampaign,
  type AdminCommissionCode,
  type AdminCommissionRule,
  type AdminCoupon,
  type AdminPopup,
  type AdminUser,
} from '../seed/admin-system';
import { db, newId, nowIso, save } from '../store';

/**
 * معالجات «admin-system» الوهمية: نصف لوحة الإدارة الخاص بالكتالوج والمحتوى والمال والنظام —
 * الخصائص والكوبونات والحملات والإعلانات واللافتات والصفحات وقوالب الإشعارات والعمولة والصرف
 * والإعدادات والمديرون وسجل التدقيق والتقارير. كل تعديل يُحفظ في المتصفّح ويُكتب سطراً في السجل،
 * بلا قواعد تجارية ولا حساب مالي حقيقي.
 *
 * Mock handlers for the admin catalog/content/money/system half.
 */

// ——— أدوات صغيرة ———

const en = (req: MockRequest) => req.lang === 'en';
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const strOrNull = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null);
const ms = (iso: string | null) => (iso ? Date.parse(iso) : NaN);
const now = () => Date.now();

const OWNER = { email: DEMO_USER.email, fullName: DEMO_USER.nameAr };

/** سطر في سجل التدقيق باسم المدير الحالي */
function audit(action: string, entityType: string, entityId: string | null, beforeJson: unknown, afterJson: unknown): void {
  db().adminAudit.unshift({
    id: newId(),
    action,
    entityType,
    entityId,
    actorRole: 'admin',
    beforeJson: beforeJson ?? null,
    afterJson: afterJson ?? null,
    ip: '82.212.70.1',
    createdAt: nowIso(),
    actor: OWNER,
  });
}

/** صورة رفعها الزائر: رابط blob يعيش في الصفحة، وإلا صورة عرض جاهزة */
function uploaded(req: MockRequest, fallbackKey: string): { imageKey: string; imageUrl: string } {
  if (req.file && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const url = URL.createObjectURL(req.file);
    return { imageKey: url, imageUrl: url };
  }
  return { imageKey: fallbackKey, imageUrl: upload(fallbackKey, 'full.webp') };
}

const shopLite = (id: string | null) => {
  const s = id ? shopById(id) : undefined;
  return s ? { id: s.id, nameAr: s.nameAr, nameEn: s.nameEn, slug: s.slug, status: s.status } : null;
};

const notFound = (req: MockRequest) => fail(404, en(req) ? 'Not found.' : 'غير موجود.');

// ═════════════════════════ الخصائص ═════════════════════════

function metaOf(a: Attribute): AdminAttrMeta {
  const m = db().adminAttrMeta[a.id];
  if (m) return m;
  const fresh: AdminAttrMeta = {
    inputType: a.type === 'color' ? 'select' : a.type,
    unit: null,
    isFilterable: true,
    archivedAt: null,
    productValues: 0,
  };
  db().adminAttrMeta[a.id] = fresh;
  return fresh;
}

function attrRow(a: Attribute) {
  const meta = metaOf(a);
  const variants = db().products.flatMap((p) => p.variants.map((v) => ({ p, v })));
  const values = a.values.map((val) => {
    const using = variants.filter(({ v }) => v.optionValueIds.includes(val.id));
    return {
      id: val.id,
      valueAr: val.valueAr,
      valueEn: val.valueEn,
      hexColor: val.hexColor,
      _count: { productValues: new Set(using.map((u) => u.p.id)).size, variantOptions: using.length, productImages: 0 },
    };
  });
  const ids = new Set(a.values.map((v) => v.id));
  const usingAttr = variants.filter(({ v }) => v.optionValueIds.some((id) => ids.has(id)));
  return {
    id: a.id,
    code: a.code,
    nameAr: a.nameAr,
    nameEn: a.nameEn,
    inputType: meta.inputType,
    unit: meta.unit,
    isFilterable: meta.isFilterable,
    isVariantAxis: a.isVariantAxis,
    archivedAt: meta.archivedAt,
    values,
    _count: { productValues: a.isVariantAxis ? new Set(usingAttr.map((u) => u.p.id)).size : meta.productValues, variantOptions: usingAttr.length },
  };
}

const attrById = (id: string) => db().attributes.find((a) => a.id === id);

get('/admin/attributes', (req) => {
  const all = db().attributes;
  const filter = req.query.get('filter');
  const q = req.query.get('search');
  const searched = all.filter((a) => matches(q, a.nameAr, a.nameEn, a.code));
  const counts = {
    all: searched.length,
    axis: searched.filter((a) => a.isVariantAxis).length,
    filter: searched.filter((a) => metaOf(a).isFilterable).length,
  };
  const rows = searched.filter((a) => (filter === 'axis' ? a.isVariantAxis : filter === 'filter' ? metaOf(a).isFilterable : true));
  const page = paginate(rows, req);
  return { ...page, items: page.items.map(attrRow), counts };
});

post('/admin/attributes', (req) => {
  const b = req.body ?? {};
  const code = str(b['code']).trim();
  const nameAr = str(b['nameAr']).trim();
  if (!code || !nameAr) return fail(400, en(req) ? 'Code and name are required.' : 'الرمز والاسم مطلوبان.');
  if (db().attributes.some((a) => a.code === code)) return fail(409, en(req) ? 'That code is already used.' : 'الرمز مستعمل لخصيصة أخرى.');
  const inputType = (['select', 'multiselect', 'number', 'text', 'boolean'].includes(str(b['inputType'])) ? str(b['inputType']) : 'select') as AdminAttrMeta['inputType'];
  const values = Array.isArray(b['values']) ? (b['values'] as { valueAr?: unknown }[]) : [];
  const attr: Attribute = {
    id: newId(),
    code,
    nameAr,
    nameEn: nameAr,
    type: inputType === 'multiselect' ? 'select' : inputType,
    isVariantAxis: b['isVariantAxis'] === true,
    values: values.map((v) => ({ id: newId(), valueAr: str(v.valueAr), valueEn: str(v.valueAr), hexColor: null })).filter((v) => v.valueAr),
  };
  db().attributes.push(attr);
  db().adminAttrMeta[attr.id] = { inputType, unit: strOrNull(b['unit']), isFilterable: b['isFilterable'] !== false, archivedAt: null, productValues: 0 };
  audit('attribute.create', 'Attribute', attr.id, null, { code, nameAr });
  save();
  return attrRow(attr);
});

patch('/admin/attributes/:id', (req) => {
  const a = attrById(req.params['id'] ?? '');
  if (!a) return notFound(req);
  const nameAr = str(req.body?.['nameAr']).trim();
  if (nameAr) {
    audit('attribute.update', 'Attribute', a.id, { nameAr: a.nameAr }, { nameAr });
    a.nameAr = nameAr;
  }
  save();
  return attrRow(a);
});

del('/admin/attributes/:id', (req) => {
  const list = db().attributes;
  const i = list.findIndex((a) => a.id === req.params['id']);
  if (i < 0) return notFound(req);
  const [gone] = list.splice(i, 1);
  audit('attribute.delete', 'Attribute', gone!.id, { code: gone!.code, nameAr: gone!.nameAr }, null);
  save();
  return undefined;
});

post('/admin/attributes/:id/archive', (req) => {
  const a = attrById(req.params['id'] ?? '');
  if (!a) return notFound(req);
  metaOf(a).archivedAt = nowIso();
  audit('attribute.archive', 'Attribute', a.id, { archivedAt: null }, { archivedAt: metaOf(a).archivedAt });
  save();
  return attrRow(a);
});

post('/admin/attributes/:id/restore', (req) => {
  const a = attrById(req.params['id'] ?? '');
  if (!a) return notFound(req);
  audit('attribute.restore', 'Attribute', a.id, { archivedAt: metaOf(a).archivedAt }, { archivedAt: null });
  metaOf(a).archivedAt = null;
  save();
  return attrRow(a);
});

post('/admin/attributes/:id/values', (req) => {
  const a = attrById(req.params['id'] ?? '');
  if (!a) return notFound(req);
  const valueAr = str(req.body?.['valueAr']).trim();
  if (!valueAr) return fail(400, en(req) ? 'Write the value.' : 'اكتب القيمة.');
  const value = { id: newId(), valueAr, valueEn: str(req.body?.['valueEn']).trim() || valueAr, hexColor: strOrNull(req.body?.['hexColor']) };
  a.values.push(value);
  audit('attribute.value_add', 'Attribute', a.id, null, { valueAr });
  save();
  return attrRow(a);
});

patch('/admin/attributes/:id/values/:valueId', (req) => {
  const a = attrById(req.params['id'] ?? '');
  const v = a?.values.find((x) => x.id === req.params['valueId']);
  if (!a || !v) return notFound(req);
  const valueAr = str(req.body?.['valueAr']).trim();
  if (valueAr) {
    audit('attribute.value_update', 'Attribute', a.id, { valueAr: v.valueAr }, { valueAr });
    v.valueAr = valueAr;
  }
  save();
  return attrRow(a);
});

del('/admin/attributes/:id/values/:valueId', (req) => {
  const a = attrById(req.params['id'] ?? '');
  if (!a) return notFound(req);
  const v = a.values.find((x) => x.id === req.params['valueId']);
  a.values = a.values.filter((x) => x.id !== req.params['valueId']);
  audit('attribute.value_delete', 'Attribute', a.id, { valueAr: v?.valueAr ?? null }, null);
  save();
  return undefined;
});

// ═════════════════════════ الكوبونات ═════════════════════════

type CouponState = 'active' | 'scheduled' | 'ending' | 'expired' | 'off';

function couponState(c: AdminCoupon): CouponState {
  if (!c.isActive) return 'off';
  if (c.endsAt && ms(c.endsAt) < now()) return 'expired';
  if (c.startsAt && ms(c.startsAt) > now()) return 'scheduled';
  if (c.usageLimitTotal && c.usedCount / c.usageLimitTotal >= 0.9) return 'ending';
  return 'active';
}

const couponRow = (c: AdminCoupon) => {
  const s = c.vendorId ? shopById(c.vendorId) : undefined;
  return { ...c, vendor: s ? { nameAr: s.nameAr, nameEn: s.nameEn } : null, state: couponState(c) };
};

get('/admin/coupons', (req) => {
  const q = req.query.get('search');
  const state = req.query.get('state');
  const searched = db().adminCoupons.filter((c) => {
    const s = c.vendorId ? shopById(c.vendorId) : undefined;
    return matches(q, c.code, s?.nameAr, s?.nameEn);
  });
  const counts: Record<'all' | CouponState, number> = { all: searched.length, active: 0, scheduled: 0, ending: 0, expired: 0, off: 0 };
  for (const c of searched) counts[couponState(c)]++;
  const rows = searched.filter((c) => !state || couponState(c) === state);
  const page = paginate(rows, req);
  return { ...page, items: page.items.map(couponRow), counts };
});

post('/admin/coupons', (req) => {
  const b = req.body ?? {};
  const code = str(b['code']).trim().toUpperCase();
  if (!code) return fail(400, en(req) ? 'Write the coupon code.' : 'اكتب رمز الكوبون.');
  const type = (['percent', 'fixed', 'free_shipping'].includes(str(b['type'])) ? str(b['type']) : 'percent') as AdminCoupon['type'];
  const c: AdminCoupon = {
    id: newId(),
    code,
    scope: b['vendorId'] ? 'vendor' : 'platform',
    vendorId: strOrNull(b['vendorId']),
    type,
    valueBps: typeof b['valueBps'] === 'number' ? b['valueBps'] : null,
    valueMinorUnits: strOrNull(b['valueMinorUnits']),
    maxDiscountMinorUnits: null,
    minOrderMinorUnits: strOrNull(b['minOrderMinorUnits']),
    currency: strOrNull(b['currency']),
    usageLimitTotal: typeof b['usageLimitTotal'] === 'number' ? b['usageLimitTotal'] : null,
    usageLimitPerUser: typeof b['usageLimitPerUser'] === 'number' ? b['usageLimitPerUser'] : null,
    usedCount: 0,
    fundedBy: b['vendorId'] ? 'vendor' : 'platform',
    startsAt: strOrNull(b['startsAt']),
    endsAt: strOrNull(b['endsAt']),
    isActive: true,
  };
  db().adminCoupons.unshift(c);
  audit('coupon.create', 'Coupon', c.id, null, { code });
  save();
  return couponRow(c);
});

patch('/admin/coupons/:id', (req) => {
  const c = db().adminCoupons.find((x) => x.id === req.params['id']);
  if (!c) return notFound(req);
  Object.assign(c, req.body ?? {}, { id: c.id });
  audit('coupon.update', 'Coupon', c.id, null, req.body);
  save();
  return couponRow(c);
});

post('/admin/coupons/:id/deactivate', (req) => {
  const c = db().adminCoupons.find((x) => x.id === req.params['id']);
  if (!c) return notFound(req);
  c.isActive = false;
  audit('coupon.deactivate', 'Coupon', c.id, { isActive: true }, { isActive: false });
  save();
  return couponRow(c);
});

// ═════════════════════════ الحملات ═════════════════════════

type CampaignStatus = 'live' | 'scheduled' | 'ended' | 'paused';

function campaignStatus(c: AdminCampaign): CampaignStatus {
  if (ms(c.endsAt) < now()) return 'ended';
  if (!c.isActive) return 'paused';
  if (ms(c.startsAt) > now()) return 'scheduled';
  return 'live';
}

function campaignBase(c: AdminCampaign) {
  const coupon = c.couponId ? db().adminCoupons.find((x) => x.id === c.couponId) : undefined;
  const st = coupon ? couponState(coupon) : null;
  return {
    id: c.id,
    nameAr: c.nameAr,
    nameEn: c.nameEn,
    placement: c.placement,
    startsAt: c.startsAt,
    endsAt: c.endsAt,
    isActive: c.isActive,
    status: campaignStatus(c),
    couponId: c.couponId,
    couponCode: coupon?.code ?? null,
    couponUsable: coupon ? st === 'active' || st === 'ending' || st === 'scheduled' : null,
    visitorPopup: c.visitorPopup,
    inviteVendors: c.inviteVendors,
  };
}

function campaignRow(c: AdminCampaign) {
  const shops = new Set(c.productIds.map((id) => db().products.find((p) => p.id === id)?.vendorId).filter(Boolean));
  return { ...campaignBase(c), productCount: c.productIds.length, scope: { shops: shops.size }, participants: c.participants.length };
}

const campaignById = (id: string) => db().adminCampaigns.find((c) => c.id === id);

get('/admin/campaigns', (req) => {
  const q = req.query.get('search');
  const status = req.query.get('status');
  const searched = db().adminCampaigns.filter((c) => matches(q, c.nameAr, c.nameEn));
  const counts: Record<'all' | CampaignStatus, number> = { all: searched.length, live: 0, scheduled: 0, ended: 0, paused: 0 };
  for (const c of searched) counts[campaignStatus(c)]++;
  const order: Record<CampaignStatus, number> = { live: 0, scheduled: 1, paused: 2, ended: 3 };
  const rows = searched
    .filter((c) => !status || campaignStatus(c) === status)
    .sort((a, b) => order[campaignStatus(a)] - order[campaignStatus(b)] || b.startsAt.localeCompare(a.startsAt));
  const page = paginate(rows, req);
  return { ...page, items: page.items.map(campaignRow), counts };
});

get('/admin/campaigns/:id', (req) => {
  const c = campaignById(req.params['id'] ?? '');
  if (!c) return notFound(req);
  const products = c.productIds
    .map((id) => db().products.find((p) => p.id === id))
    .filter((p) => p !== undefined)
    .map((p) => {
      const s = shopById(p.vendorId);
      return {
        id: p.id,
        nameAr: p.nameAr,
        slug: p.slug,
        status: p.status,
        isDeleted: false,
        shop: { nameAr: s?.nameAr ?? '', status: s?.status ?? 'approved' },
        visible: isPublic(p),
        thumbnail: upload(p.imageKey),
      };
    });
  return { ...campaignBase(c), products };
});

// بعد /admin/campaigns/:id عمداً: المسجَّل لاحقاً يغلب
/** كوبونات صالحة تُعلن بحملة — بحث برمزه وأوّل عشرين */
get('/admin/campaigns/coupon-options', (req) => {
  const q = req.query.get('q');
  const rows = db()
    .adminCoupons.filter((c) => ['active', 'ending', 'scheduled'].includes(couponState(c)))
    .filter((c) => matches(q, c.code));
  return { items: rows.slice(0, 20).map((c) => ({ id: c.id, code: c.code, endsAt: c.endsAt })), total: rows.length };
});

/** بحث المنتجات المنشورة لإضافتها إلى حملة — مصفوفة */
get('/admin/campaigns/product-search', (req) => {
  const q = req.query.get('q');
  return db()
    .products.filter(isPublic)
    .filter((p) => {
      const s = shopById(p.vendorId);
      return matches(q, p.nameAr, p.nameEn, s?.nameAr, s?.nameEn);
    })
    .slice(0, 12)
    .map((p) => ({ id: p.id, nameAr: p.nameAr, slug: p.slug, shop: { nameAr: shopById(p.vendorId)?.nameAr ?? '' }, thumbnail: upload(p.imageKey) }));
});

get('/admin/campaigns/:id/participants', (req) => {
  const c = campaignById(req.params['id'] ?? '');
  if (!c) return notFound(req);
  const rows = c.participants.flatMap((p) => {
    const coupon = db().adminCoupons.find((x) => x.id === p.couponId);
    const shop = shopLite(p.shopId);
    if (!coupon || !shop) return [];
    return [
      {
        joinedAt: p.joinedAt,
        shop: { id: shop.id, nameAr: shop.nameAr, slug: shop.slug, status: shop.status },
        coupon: {
          id: coupon.id,
          code: coupon.code,
          type: coupon.type,
          valueBps: coupon.valueBps,
          valueMinorUnits: coupon.valueMinorUnits,
          currency: coupon.currency,
          usedCount: coupon.usedCount,
          isActive: coupon.isActive,
          startsAt: coupon.startsAt,
          endsAt: coupon.endsAt,
        },
      },
    ];
  });
  return paginate(rows, req);
});

function campaignFields(c: AdminCampaign, b: Record<string, unknown>): void {
  if (typeof b['nameAr'] === 'string') c.nameAr = b['nameAr'].trim();
  if (typeof b['nameEn'] === 'string') c.nameEn = b['nameEn'].trim() || null;
  if (b['placement'] === 'home_top' || b['placement'] === 'home_middle') c.placement = b['placement'];
  if (typeof b['startsAt'] === 'string') c.startsAt = b['startsAt'];
  if (typeof b['endsAt'] === 'string') c.endsAt = b['endsAt'];
  if ('couponId' in b) c.couponId = strOrNull(b['couponId']);
  if ('inviteVendors' in b) c.inviteVendors = b['inviteVendors'] === true;
  if ('visitorPopup' in b) {
    const v = b['visitorPopup'] as { placement?: unknown; imageKey?: unknown } | null;
    if (!v) c.visitorPopup = null;
    else {
      const key = strOrNull(v.imageKey);
      c.visitorPopup = {
        placement: v.placement === 'storefront' ? 'storefront' : 'home',
        imageKey: key,
        imageUrl: key ? (key.startsWith('blob:') ? key : upload(key, 'full.webp')) : null,
      };
    }
  }
  if (typeof b['isActive'] === 'boolean') c.isActive = b['isActive'];
}

post('/admin/campaigns', (req) => {
  const b = req.body ?? {};
  if (!str(b['nameAr']).trim()) return failField(400, en(req) ? 'Write the campaign name.' : 'اكتب اسم الحملة.', 'nameAr');
  const c: AdminCampaign = {
    id: newId(),
    nameAr: '',
    nameEn: null,
    placement: 'home_top',
    startsAt: nowIso(),
    endsAt: daysAgo(-14),
    isActive: true,
    couponId: null,
    visitorPopup: null,
    inviteVendors: false,
    productIds: [],
    participants: [],
  };
  campaignFields(c, b);
  db().adminCampaigns.unshift(c);
  audit('campaign.create', 'Campaign', c.id, null, { nameAr: c.nameAr, placement: c.placement });
  save();
  return campaignRow(c);
});

patch('/admin/campaigns/:id', (req) => {
  const c = campaignById(req.params['id'] ?? '');
  if (!c) return notFound(req);
  const b = req.body ?? {};
  const keys = Object.keys(b);
  const wasActive = c.isActive;
  campaignFields(c, b);
  if (keys.length === 1 && keys[0] === 'isActive') {
    audit(c.isActive ? 'campaign.resume' : 'campaign.pause', 'Campaign', c.id, { isActive: wasActive }, { isActive: c.isActive });
  } else {
    audit('campaign.update', 'Campaign', c.id, null, b);
  }
  save();
  return campaignRow(c);
});

put('/admin/campaigns/:id/products', (req) => {
  const c = campaignById(req.params['id'] ?? '');
  if (!c) return notFound(req);
  const ids = Array.isArray(req.body?.['productIds']) ? (req.body['productIds'] as unknown[]).filter((x): x is string => typeof x === 'string') : [];
  audit('campaign.products', 'Campaign', c.id, { count: c.productIds.length }, { count: ids.length });
  c.productIds = ids.slice(0, 24);
  save();
  return campaignRow(c);
});

// ═════════════════════════ الإعلانات (النوافذ) ═════════════════════════

type PopupStatus = 'live' | 'scheduled' | 'ended' | 'paused' | 'stopped';

function popupStatus(p: AdminPopup): PopupStatus {
  if (p.stopped) return 'stopped';
  if (p.endsAt && ms(p.endsAt) < now()) return 'ended';
  if (!p.isActive) return 'paused';
  if (p.startsAt && ms(p.startsAt) > now()) return 'scheduled';
  return 'live';
}

const popupRow = (p: AdminPopup) => {
  const s = shopLite(p.shopId);
  return {
    id: p.id,
    kind: p.kind,
    titleAr: p.titleAr,
    bodyAr: p.bodyAr,
    titleEn: p.titleEn ?? null,
    bodyEn: p.bodyEn ?? null,
    imageKey: p.imageKey,
    imageUrl: p.imageUrl,
    thumbUrl: p.imageUrl,
    ctaLabel: p.ctaLabel,
    ctaPath: p.ctaPath,
    ctaKind: p.ctaKind,
    audience: p.audience,
    startsAt: p.startsAt,
    endsAt: p.endsAt,
    isActive: p.isActive,
    status: popupStatus(p),
    views: p.views,
    clicks: p.clicks,
    createdAt: p.createdAt,
    shop: s ? { id: s.id, nameAr: s.nameAr, slug: s.slug, status: s.status } : null,
    commissionCode: p.commissionCode,
  };
};

get('/admin/popups', (req) => {
  const kind = req.query.get('kind') ?? 'admin_vendor';
  const q = req.query.get('search');
  const rows = db()
    .adminPopups.filter((p) => p.kind === kind)
    .filter((p) => matches(q, p.titleAr, p.bodyAr, shopById(p.shopId ?? '')?.nameAr))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const page = paginate(rows, req);
  return { ...page, items: page.items.map(popupRow) };
});

post('/admin/popups/image', (req) => uploaded(req, 'popups/winter'));

function popupFields(p: AdminPopup, b: Record<string, unknown>): void {
  if (typeof b['titleAr'] === 'string') p.titleAr = b['titleAr'].trim();
  if ('bodyAr' in b) p.bodyAr = strOrNull(b['bodyAr']);
  if ('titleEn' in b) p.titleEn = strOrNull(b['titleEn']);
  if ('bodyEn' in b) p.bodyEn = strOrNull(b['bodyEn']);
  if ('imageKey' in b) {
    const key = strOrNull(b['imageKey']);
    p.imageKey = key;
    p.imageUrl = key ? (key.startsWith('blob:') ? key : upload(key, 'full.webp')) : null;
  }
  if ('ctaLabel' in b) p.ctaLabel = strOrNull(b['ctaLabel']);
  if ('ctaPath' in b) {
    p.ctaPath = strOrNull(b['ctaPath']);
    p.ctaKind = p.ctaPath ? (p.ctaPath.startsWith('/') ? 'internal' : 'external') : null;
  }
  if (b['audience'] === 'approved' || b['audience'] === 'approved_review') p.audience = b['audience'];
  if (typeof b['startsAt'] === 'string') p.startsAt = b['startsAt'];
  if (typeof b['endsAt'] === 'string') p.endsAt = b['endsAt'];
  if (typeof b['isActive'] === 'boolean') p.isActive = b['isActive'];
}

post('/admin/popups', (req) => {
  const b = req.body ?? {};
  if (str(b['titleAr']).trim().length < 3) return failField(400, en(req) ? 'Write a title.' : 'اكتب عنواناً.', 'titleAr');
  const p: AdminPopup = {
    id: newId(),
    kind: 'admin_vendor',
    titleAr: '',
    bodyAr: null,
    imageKey: null,
    imageUrl: null,
    ctaLabel: null,
    ctaPath: null,
    ctaKind: null,
    audience: 'approved',
    startsAt: nowIso(),
    endsAt: daysAgo(-7),
    isActive: true,
    stopped: false,
    views: 0,
    clicks: 0,
    createdAt: nowIso(),
    shopId: null,
    commissionCode: null,
  };
  popupFields(p, b);
  db().adminPopups.unshift(p);
  audit('popup.create', 'Popup', p.id, null, { titleAr: p.titleAr });
  save();
  return popupRow(p);
});

patch('/admin/popups/:id', (req) => {
  const p = db().adminPopups.find((x) => x.id === req.params['id']);
  if (!p) return notFound(req);
  const b = req.body ?? {};
  popupFields(p, b);
  audit(Object.keys(b).length === 1 && b['isActive'] === true ? 'popup.resume' : 'popup.update', 'Popup', p.id, null, b);
  save();
  return popupRow(p);
});

post('/admin/popups/:id/stop', (req) => {
  const p = db().adminPopups.find((x) => x.id === req.params['id']);
  if (!p) return notFound(req);
  p.isActive = false;
  if (p.kind === 'store_visitor') p.stopped = true;
  audit('popup.stop', 'Popup', p.id, { status: 'live' }, { status: popupStatus(p) });
  save();
  return popupRow(p);
});

// ═════════════════════════ اللافتات والمميّز ═════════════════════════

const bannerSort = (a: AdminBanner, b: AdminBanner) => a.placement.localeCompare(b.placement) || Number(b.isActive) - Number(a.isActive) || a.sort - b.sort;

get('/admin/banners', (req) => {
  const filter = req.query.get('filter');
  const q = req.query.get('search');
  const all = db().adminBanners;
  const searched = all.filter((b) => matches(q, b.titleAr, b.titleEn));
  const placements: Record<string, number> = {};
  for (const b of all) placements[b.placement] = (placements[b.placement] ?? 0) + 1;
  const counts = { all: searched.length, home: searched.filter((b) => b.placement.startsWith('home_')).length };
  const rows = searched.filter((b) => filter !== 'home' || b.placement.startsWith('home_')).sort(bannerSort);
  return { ...paginate(rows, req), counts, placements };
});

post('/admin/banners/image', (req) => uploaded(req, 'banners/hero-2'));

function bannerFields(b: AdminBanner, body: Record<string, unknown>): void {
  if (typeof body['placement'] === 'string') b.placement = body['placement'];
  if (typeof body['imageKey'] === 'string' && body['imageKey']) {
    b.imageKey = body['imageKey'];
    b.imageUrl = b.imageKey.startsWith('blob:') ? b.imageKey : upload(b.imageKey, 'full.webp');
  }
  if ('linkUrl' in body) b.linkUrl = strOrNull(body['linkUrl']);
  if ('titleAr' in body) b.titleAr = strOrNull(body['titleAr']);
  if ('titleEn' in body) b.titleEn = strOrNull(body['titleEn']);
  if (typeof body['sort'] === 'number') b.sort = body['sort'];
  if ('startsAt' in body) b.startsAt = strOrNull(body['startsAt']);
  if ('endsAt' in body) b.endsAt = strOrNull(body['endsAt']);
  if (typeof body['isActive'] === 'boolean') b.isActive = body['isActive'];
}

post('/admin/banners', (req) => {
  const body = req.body ?? {};
  if (!str(body['imageKey'])) return fail(400, en(req) ? 'Upload an image first.' : 'ارفع صورة أولاً.');
  const b: AdminBanner = { id: newId(), placement: 'home_hero', imageKey: '', imageUrl: '', linkUrl: null, titleAr: null, titleEn: null, sort: 0, startsAt: null, endsAt: null, isActive: true };
  bannerFields(b, body);
  db().adminBanners.push(b);
  audit('banner.save', 'Banner', b.id, null, { placement: b.placement, titleAr: b.titleAr });
  save();
  return b;
});

patch('/admin/banners/:id', (req) => {
  const b = db().adminBanners.find((x) => x.id === req.params['id']);
  if (!b) return notFound(req);
  bannerFields(b, req.body ?? {});
  audit('banner.save', 'Banner', b.id, null, req.body);
  save();
  return b;
});

del('/admin/banners/:id', (req) => {
  db().adminBanners = db().adminBanners.filter((b) => b.id !== req.params['id']);
  audit('banner.save', 'Banner', req.params['id'] ?? null, null, { deleted: true });
  save();
  return undefined;
});

/** درجة لأعلى أو لأسفل بين لافتات الموضع الظاهرة — يُعاد ترقيمها كلها */
post('/admin/banners/:id/move', (req) => {
  const b = db().adminBanners.find((x) => x.id === req.params['id']);
  if (!b) return notFound(req);
  const peers = db()
    .adminBanners.filter((x) => x.placement === b.placement && x.isActive)
    .sort((x, y) => x.sort - y.sort);
  const i = peers.indexOf(b);
  const j = req.body?.['direction'] === 'up' ? i - 1 : i + 1;
  if (i >= 0 && j >= 0 && j < peers.length) {
    [peers[i], peers[j]] = [peers[j]!, peers[i]!];
    peers.forEach((x, k) => (x.sort = k));
    audit('banner.move', 'Banner', b.id, { sort: i }, { sort: j });
    save();
  }
  return b;
});

get('/admin/storefront/featured', () =>
  db().adminFeatured.map((id): { id: string; nameAr: string | null; vendor: string | null; active: boolean } => {
    const p = db().products.find((x) => x.id === id);
    if (!p) return { id, nameAr: null, vendor: null, active: false };
    return { id, nameAr: p.nameAr, vendor: shopById(p.vendorId)?.nameAr ?? null, active: isPublic(p) };
  }),
);

put('/admin/storefront/featured', (req) => {
  const ids = Array.isArray(req.body?.['productIds']) ? (req.body['productIds'] as unknown[]).filter((x): x is string => typeof x === 'string') : [];
  audit('storefront.featured', 'Setting', 'featured_products', { count: db().adminFeatured.length }, { count: ids.length });
  db().adminFeatured = ids;
  save();
  return { productIds: ids };
});

get('/admin/storefront', () => ({ banners: db().adminBanners, featured: db().adminFeatured }));

/** منتقي المنتجات المنشورة للمميّز */
get('/admin/products/picker', (req) => {
  const q = req.query.get('search');
  const rows = db()
    .products.filter(isPublic)
    .filter((p) => {
      const s = shopById(p.vendorId);
      return matches(q, p.nameAr, p.nameEn, s?.nameAr, s?.nameEn);
    });
  return {
    items: rows.slice(0, 20).map((p) => ({ id: p.id, nameAr: p.nameAr, nameEn: p.nameEn, vendor: { nameAr: shopById(p.vendorId)?.nameAr ?? '' } })),
    total: rows.length,
  };
});

// ═════════════════════════ صفحات المحتوى ═════════════════════════

get('/admin/pages', (req) => {
  const q = req.query.get('search');
  const status = req.query.get('status');
  const searched = db().adminPages.filter((p) => matches(q, p.titleAr, p.titleEn, p.slug));
  const counts = { all: searched.length, published: searched.filter((p) => p.isPublished).length, draft: searched.filter((p) => !p.isPublished).length };
  const rows = searched
    .filter((p) => (status === 'published' ? p.isPublished : status === 'draft' ? !p.isPublished : true))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return { ...paginate(rows, req), counts };
});

get('/admin/pages/:id', (req) => db().adminPages.find((p) => p.id === req.params['id']) ?? notFound(req));

function pageBody(req: MockRequest) {
  const b = req.body ?? {};
  return {
    slug: str(b['slug']).trim().toLowerCase(),
    titleAr: str(b['titleAr']).trim(),
    bodyAr: str(b['bodyAr']),
    titleEn: strOrNull(b['titleEn']),
    bodyEn: strOrNull(b['bodyEn']),
    isPublished: b['isPublished'] === true,
  };
}

post('/admin/pages', (req) => {
  const v = pageBody(req);
  if (!v.slug || !v.titleAr) return fail(400, en(req) ? 'Title and slug are required.' : 'العنوان والمعرّف النصّي مطلوبان.');
  if (db().adminPages.some((p) => p.slug === v.slug)) return failField(409, en(req) ? 'That slug is already used.' : 'المعرّف مستعمل لصفحة أخرى.', 'slug');
  const page = { id: newId(), ...v, updatedAt: nowIso(), slugLocked: false };
  db().adminPages.unshift(page);
  audit('page.save', 'CmsPage', page.id, null, { slug: v.slug, isPublished: v.isPublished });
  save();
  return page;
});

put('/admin/pages/:id', (req) => {
  const page = db().adminPages.find((p) => p.id === req.params['id']);
  if (!page) return notFound(req);
  const v = pageBody(req);
  if (!v.titleAr) return failField(400, en(req) ? 'Write the title.' : 'اكتب العنوان.', 'titleAr');
  const before = { titleAr: page.titleAr, isPublished: page.isPublished };
  Object.assign(page, v, { slug: page.slugLocked ? page.slug : v.slug || page.slug, updatedAt: nowIso() });
  audit('page.save', 'CmsPage', page.id, before, { titleAr: page.titleAr, isPublished: page.isPublished });
  save();
  return page;
});

del('/admin/pages/:id', (req) => {
  db().adminPages = db().adminPages.filter((p) => p.id !== req.params['id'] || p.slugLocked);
  save();
  return undefined;
});

// ═════════════════════════ قوالب الإشعارات ═════════════════════════

const CHANNELS = [
  { code: 'email', label: 'البريد' },
  { code: 'sms', label: 'رسالة نصية' },
  { code: 'in_app', label: 'داخل الموقع' },
];

get('/admin/notifications/templates', (req) => ({
  channels: CHANNELS,
  events: db().adminTemplates.map(({ labelEn, ...e }) => ({ ...e, labelAr: en(req) ? labelEn : e.labelAr })),
}));

put('/admin/notifications/templates/:event/:channel', (req) => {
  const e = db().adminTemplates.find((x) => x.code === req.params['event']);
  const channel = req.params['channel'] ?? '';
  if (!e || !CHANNELS.some((c) => c.code === channel)) return notFound(req);
  if (e.locked) return fail(403, en(req) ? 'Security code templates cannot be edited.' : 'قالب رمز أمان لا يُحرَّر.');
  const b = req.body ?? {};
  const body = str(b['body']);
  if (!body.trim()) return fail(400, en(req) ? 'Write the text.' : 'اكتب النص.');
  const subject = strOrNull(b['subject']);
  const isEnabled = e.mandatory ? true : b['isEnabled'] !== false;
  const stamp = { reviewedAt: null, reviewedBy: null, updatedAt: nowIso() };
  if (b['locale'] === 'en') {
    const tpl = e.templatesEn.find((x) => x.channel === channel);
    if (tpl) Object.assign(tpl, { subject, body }, stamp);
    else e.templatesEn.push({ channel, subject, body, ...stamp });
    const ar = e.templates.find((x) => x.channel === channel);
    if (ar) ar.isEnabled = isEnabled;
  } else {
    const tpl = e.templates.find((x) => x.channel === channel);
    if (tpl) Object.assign(tpl, { subject, body, isEnabled }, stamp);
    else e.templates.push({ channel, subject, body, isEnabled, ...stamp });
    // النسخة الإنجليزية تُحفظ مع العربية في الطلب نفسه حين تُطلب (#264)
    if ('bodyEn' in b || 'subjectEn' in b) {
      const bodyEn = str(b['bodyEn']);
      const subjectEn = strOrNull(b['subjectEn']);
      const tplEn = e.templatesEn.find((x) => x.channel === channel);
      if (tplEn) Object.assign(tplEn, { subject: subjectEn, body: bodyEn }, stamp);
      else e.templatesEn.push({ channel, subject: subjectEn, body: bodyEn, ...stamp });
    }
  }
  audit('notification_template.save', 'NotificationTemplate', `${e.code}:${channel}`, null, { subject, locale: b['locale'] ?? 'ar' });
  save();
  return { ok: true };
});

post('/admin/notifications/templates/:event/:channel/review', (req) => {
  const e = db().adminTemplates.find((x) => x.code === req.params['event']);
  if (!e) return notFound(req);
  const list = req.body?.['locale'] === 'en' ? e.templatesEn : e.templates;
  const tpl = list.find((x) => x.channel === req.params['channel']);
  if (!tpl) return notFound(req);
  tpl.reviewedAt = nowIso();
  tpl.reviewedBy = str(req.body?.['reviewer']).trim() || DEMO_USER.nameAr;
  audit('notification_template.review', 'NotificationTemplate', `${e.code}:${tpl.channel}`, null, { reviewer: tpl.reviewedBy });
  save();
  return { ok: true };
});

post('/admin/notifications/templates/:event/:channel/test', (req) => {
  const channel = req.params['channel'] ?? '';
  return {
    status: 'sent',
    recipient: channel === 'sms' ? DEMO_USER.phone : DEMO_USER.email,
    deliveryRef: `demo-${Date.now().toString(36)}`,
    error: null,
  };
});

// ═════════════════════════ العمولة ورموز خصمها ═════════════════════════

const ruleRow = (r: AdminCommissionRule) => {
  const s = r.vendorId ? shopById(r.vendorId) : undefined;
  return { ...r, vendor: s ? { nameAr: s.nameAr, nameEn: s.nameEn } : null };
};

function commissionView(req: MockRequest) {
  const rules = db().adminCommissionRules;
  const global = rules.filter((r) => r.scope === 'global').sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0] ?? null;
  const current = rules.filter((r) => r.scope === 'vendor' && !r.effectiveTo);
  const q = req.query.get('search');
  const rows = current
    .filter((r) => {
      const s = r.vendorId ? shopById(r.vendorId) : undefined;
      return matches(q, s?.nameAr, s?.nameEn, s?.slug);
    })
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));
  const page = paginate(rows, req);
  return {
    ...page,
    items: page.items.map(ruleRow),
    global: global ? ruleRow(global) : null,
    counts: { vendor: current.length },
    history: rules.filter((r) => r.scope === 'global').map(ruleRow),
  };
}

get('/admin/finance/commissions', commissionView);
get('/admin/commissions', commissionView);

get('/admin/finance/commissions/vendors', (req) => {
  const q = req.query.get('search');
  const limit = Number(req.query.get('limit')) || 20;
  const rows = db()
    .shops.filter((s) => s.status !== 'banned' && s.status !== 'pending')
    .filter((s) => matches(q, s.nameAr, s.nameEn, s.slug));
  return { items: rows.slice(0, limit).map((s) => ({ id: s.id, nameAr: s.nameAr, nameEn: s.nameEn, slug: s.slug, status: s.status })), total: rows.length };
});

post('/admin/finance/commissions', (req) => {
  const b = req.body ?? {};
  const rateBps = typeof b['rateBps'] === 'number' ? b['rateBps'] : NaN;
  if (!Number.isFinite(rateBps) || rateBps < 0 || rateBps > 5000) return fail(400, en(req) ? 'The rate must be between 0 and 50%.' : 'النسبة بين 0 و50%.');
  const scope = b['scope'] === 'vendor' ? 'vendor' : 'global';
  const vendorId = scope === 'vendor' ? strOrNull(b['vendorId']) : null;
  if (scope === 'vendor' && !vendorId) return fail(400, en(req) ? 'Pick a shop.' : 'اختر متجراً.');
  const at = nowIso();
  for (const r of db().adminCommissionRules) {
    if (r.scope === scope && r.vendorId === vendorId && !r.effectiveTo) r.effectiveTo = at;
  }
  const rule = { id: newId(), scope, vendorId, rateBps, effectiveFrom: at, effectiveTo: null } as const;
  db().adminCommissionRules.push({ ...rule });
  const s = vendorId ? shopById(vendorId) : undefined;
  if (s) s.commissionBps = rateBps;
  audit('commission.set', 'CommissionRule', rule.id, null, { scope, vendorId, rateBps });
  save();
  return ruleRow({ ...rule });
});

del('/admin/finance/commissions/vendor/:id', (req) => {
  const at = nowIso();
  for (const r of db().adminCommissionRules) {
    if (r.scope === 'vendor' && r.vendorId === req.params['id'] && !r.effectiveTo) {
      r.effectiveTo = at;
      audit('commission.end', 'CommissionRule', r.id, { rateBps: r.rateBps }, { effectiveTo: at });
    }
  }
  save();
  return undefined;
});

type CodeState = 'active' | 'scheduled' | 'expired' | 'exhausted' | 'off';

function codeState(c: AdminCommissionCode): CodeState {
  if (!c.isActive) return 'off';
  if (c.endsAt && ms(c.endsAt) < now()) return 'expired';
  if (c.maxRedemptions !== null && c.redemptions.length >= c.maxRedemptions) return 'exhausted';
  if (c.startsAt && ms(c.startsAt) > now()) return 'scheduled';
  return 'active';
}

const codeRow = ({ redemptions, createdAt: _c, ...c }: AdminCommissionCode) => ({ ...c, redeemedCount: redemptions.length, state: codeState({ ...c, createdAt: _c, redemptions }) });

get('/admin/finance/commission-codes', (req) => {
  const rows = [...db().adminCommissionCodes].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const page = paginate(rows, req);
  return { ...page, items: page.items.map(codeRow) };
});

post('/admin/finance/commission-codes', (req) => {
  const b = req.body ?? {};
  const code = str(b['code']).trim().toUpperCase();
  if (!/^[A-Z0-9_-]{3,30}$/.test(code)) return failField(400, en(req) ? 'Use 3–30 Latin letters or digits.' : 'من 3 إلى 30 حرفاً لاتينياً أو رقماً.', 'code');
  if (db().adminCommissionCodes.some((c) => c.code === code)) return failField(409, en(req) ? 'That code already exists.' : 'الرمز موجود من قبل.', 'code');
  const c: AdminCommissionCode = {
    id: newId(),
    code,
    pointsBps: typeof b['pointsBps'] === 'number' ? b['pointsBps'] : 100,
    startsAt: strOrNull(b['startsAt']) ?? nowIso(),
    endsAt: strOrNull(b['endsAt']),
    durationDays: typeof b['durationDays'] === 'number' ? b['durationDays'] : 30,
    maxRedemptions: typeof b['maxRedemptions'] === 'number' ? b['maxRedemptions'] : null,
    isActive: true,
    createdAt: nowIso(),
    redemptions: [],
  };
  db().adminCommissionCodes.unshift(c);
  audit('commission.code_create', 'CommissionCoupon', c.id, null, { code, pointsBps: c.pointsBps });
  if (b['announce'] === true) {
    db().adminPopups.unshift({
      id: newId(),
      kind: 'admin_vendor',
      titleAr: `رمز خصم عمولة: ${code}`,
      bodyAr: `اكتب ${code} في «المحفظة» لتنخفض عمولتك ${c.pointsBps / 100} نقطة مدة ${c.durationDays} يوماً.`,
      imageKey: null,
      imageUrl: null,
      ctaLabel: 'المحفظة',
      ctaPath: '/vendor/finance',
      ctaKind: 'internal',
      audience: 'approved',
      startsAt: c.startsAt,
      endsAt: c.endsAt ?? daysAgo(-30),
      isActive: true,
      stopped: false,
      views: 0,
      clicks: 0,
      createdAt: nowIso(),
      shopId: null,
      commissionCode: { id: c.id, code },
    });
  }
  save();
  return codeRow(c);
});

post('/admin/finance/commission-codes/:id/deactivate', (req) => {
  const c = db().adminCommissionCodes.find((x) => x.id === req.params['id']);
  if (!c) return notFound(req);
  c.isActive = false;
  for (const p of db().adminPopups) if (p.commissionCode?.id === c.id) p.isActive = false;
  audit('commission.code_deactivate', 'CommissionCoupon', c.id, { isActive: true }, { isActive: false });
  save();
  return codeRow(c);
});

get('/admin/finance/commission-codes/:id/redemptions', (req) => {
  const c = db().adminCommissionCodes.find((x) => x.id === req.params['id']);
  if (!c) return notFound(req);
  const rows = [...c.redemptions]
    .sort((a, b) => b.redeemedAt.localeCompare(a.redeemedAt))
    .map((r) => {
      const s = shopById(r.vendorId);
      return { ...r, pointsBps: c.pointsBps, active: ms(r.expiresAt) > now(), vendor: { nameAr: s?.nameAr ?? '—', slug: s?.slug ?? '' } };
    });
  return paginate(rows, req);
});

// ═════════════════════════ العملات وأسعار الصرف ═════════════════════════

const CURRENCY_ROWS = [
  { code: 'USD', nameAr: 'دولار أمريكي', symbol: '$', minorUnitDigits: 2, minPayoutMinorUnits: '2500', isActive: true, isBase: true },
  { code: 'JOD', nameAr: 'دينار أردني', symbol: 'د.أ', minorUnitDigits: 3, minPayoutMinorUnits: '20000', isActive: true, isBase: false },
  { code: 'SAR', nameAr: 'ريال سعودي', symbol: 'ر.س', minorUnitDigits: 2, minPayoutMinorUnits: '10000', isActive: true, isBase: false },
  { code: 'EGP', nameAr: 'جنيه مصري', symbol: 'ج.م', minorUnitDigits: 2, minPayoutMinorUnits: '100000', isActive: false, isBase: false },
];

/** أحدث سعر لكل عملة قبل الآن — «الساري» */
function currentRates(): Map<string, string> {
  const out = new Map<string, string>();
  const rows = [...db().adminFxRates].filter((r) => ms(r.effectiveAt) <= now()).sort((a, b) => b.effectiveAt.localeCompare(a.effectiveAt));
  for (const r of rows) if (!out.has(r.quoteCode)) out.set(r.quoteCode, r.id);
  return out;
}

const settingValue = (key: string) => db().adminSettings.find((s) => s.key === key)?.value;

get('/admin/currencies', () => {
  const current = currentRates();
  return {
    spreadBps: Number(settingValue('fx_spread_bps') ?? 0),
    currencies: CURRENCY_ROWS.map((c) => {
      const id = current.get(c.code);
      return { ...c, currentRate: c.isBase ? '1' : (db().adminFxRates.find((r) => r.id === id)?.rate ?? null) };
    }),
  };
});

get('/admin/fx-rates', (req) => {
  const current = new Set(currentRates().values());
  const rows = [...db().adminFxRates].sort((a, b) => b.effectiveAt.localeCompare(a.effectiveAt)).map((r) => ({ ...r, current: current.has(r.id) }));
  return paginate(rows, req);
});

post('/admin/fx-rates', (req) => {
  const b = req.body ?? {};
  const quote = str(b['quote']);
  const rate = str(b['rate']).trim();
  if (!quote || !/^\d+(\.\d{1,10})?$/.test(rate) || Number(rate) <= 0) return fail(400, en(req) ? 'Pick a currency and enter a valid rate.' : 'اختر العملة واكتب سعراً صحيحاً.');
  const row = { id: newId(), quoteCode: quote, rate, source: str(b['source']).trim() || (en(req) ? 'Manual entry' : 'إدخال يدوي'), effectiveAt: nowIso() };
  db().adminFxRates.unshift(row);
  audit('fx.add', 'ExchangeRate', row.id, null, { quote, rate });
  save();
  return { ...row, current: true };
});

// ═════════════════════════ الإعدادات والضرائب ═════════════════════════

interface SpecText {
  ar: string;
  en: string;
}
interface Spec {
  label: SpecText;
  kind: 'int' | 'currency' | 'enum' | 'text';
  min?: number;
  max?: number;
  unit?: SpecText;
  options?: string[];
  financial?: SpecText;
  maxLength?: number;
  hint?: SpecText;
}

const DAY: SpecText = { ar: 'يوم', en: 'days' };
const HOUR: SpecText = { ar: 'ساعة', en: 'hours' };

const SETTINGS_SPEC: Record<string, Spec> = {
  hold_period_days: {
    label: { ar: 'تعليق رصيد البائع', en: 'Seller balance hold' },
    kind: 'int',
    min: 0,
    max: 60,
    unit: DAY,
    financial: { ar: 'يسري على الطلبات التي تُسلَّم بعد الحفظ؛ ما سُلّم قبله يبقى على موعده.', en: 'Applies to orders delivered after saving; earlier deliveries keep their date.' },
  },
  suspension_payout_hold_days: {
    label: { ar: 'حجز رصيد المتجر المعلَّق', en: 'Suspended shop balance hold' },
    kind: 'int',
    min: 0,
    max: 365,
    unit: DAY,
    financial: { ar: 'المتجر المعلَّق يسحب رصيده بعد هذه المدة من تعليقه — حجز احترازي لا مصادرة.', en: 'A suspended shop can withdraw its balance after this period — a precautionary hold, not a seizure.' },
  },
  return_window_days: {
    label: { ar: 'مهلة الإرجاع', en: 'Return window' },
    kind: 'int',
    min: 0,
    max: 60,
    unit: DAY,
    financial: { ar: 'أقصر من فترة التعليق يعني تحرير مال قد يُطلب ردّه بعد صرفه.', en: 'Shorter than the hold means releasing money that may be refunded after it is paid out.' },
  },
  reservation_ttl_minutes: { label: { ar: 'مهلة حجز المخزون', en: 'Stock reservation time' }, kind: 'int', min: 5, max: 60, unit: { ar: 'دقيقة', en: 'minutes' } },
  vendor_accept_timeout_hours: { label: { ar: 'مهلة قبول البائع', en: 'Seller acceptance deadline' }, kind: 'int', min: 6, max: 168, unit: HOUR },
  cart_expiry_hours: { label: { ar: 'انتهاء السلة', en: 'Cart expiry' }, kind: 'int', min: 1, max: 720, unit: HOUR },
  fx_spread_bps: {
    label: { ar: 'هامش الصرف', en: 'Exchange spread' },
    kind: 'int',
    min: 0,
    max: 1000,
    unit: { ar: 'نقطة أساس', en: 'basis points' },
    financial: { ar: 'يغيّر السعر المعروض للمشتري بين العملات من الآن؛ المستحقات السابقة على لقطتها.', en: 'Changes the price shown to buyers across currencies from now on; past dues keep their snapshot.' },
  },
  default_display_currency: {
    label: { ar: 'عملة العرض الافتراضية', en: 'Default display currency' },
    kind: 'currency',
    options: ['JOD', 'USD', 'SAR', 'EGP'],
    hint: { ar: 'ما يرى به الزائر الجديد الأسعار ويدفع، حتى يختار عملته من رأس المتجر', en: 'What a new visitor sees prices and pays in, until they pick a currency' },
  },
};

function settingRow(key: string, req: MockRequest) {
  const spec = SETTINGS_SPEC[key];
  const stored = db().adminSettings.find((s) => s.key === key);
  if (!spec) return null;
  const tx = (t: SpecText | undefined) => (t ? (en(req) ? t.en : t.ar) : undefined);
  return {
    key,
    labelAr: tx(spec.label)!,
    kind: spec.kind,
    ...(spec.min !== undefined ? { min: spec.min } : {}),
    ...(spec.max !== undefined ? { max: spec.max } : {}),
    ...(spec.unit ? { unit: tx(spec.unit) } : {}),
    ...(spec.options ? { options: spec.options } : {}),
    ...(spec.financial ? { financial: tx(spec.financial) } : {}),
    ...(spec.maxLength ? { maxLength: spec.maxLength } : {}),
    ...(spec.hint ? { hint: tx(spec.hint) } : {}),
    value: stored?.value ?? null,
    updatedAt: stored?.updatedAt ?? null,
  };
}

get('/admin/settings', (req) => ({
  settings: db()
    .adminSettings.map((s) => settingRow(s.key, req))
    .filter((s) => s !== null),
  taxes: [...db().adminTaxes].sort((a, b) => a.country.localeCompare(b.country)),
}));

get('/admin/settings/:key', (req) => settingRow(req.params['key'] ?? '', req) ?? notFound(req));

put('/admin/settings/:key', (req) => {
  const key = req.params['key'] ?? '';
  const spec = SETTINGS_SPEC[key];
  if (!spec) return notFound(req);
  const raw = req.body?.['value'];
  let value: string | number;
  if (spec.kind === 'int') {
    const n = typeof raw === 'number' ? raw : Number(raw);
    if (!Number.isInteger(n) || (spec.min !== undefined && n < spec.min) || (spec.max !== undefined && n > spec.max)) {
      return fail(400, en(req) ? `Enter a whole number from ${spec.min} to ${spec.max}.` : `اكتب رقماً صحيحاً من ${spec.min} إلى ${spec.max}.`);
    }
    value = n;
  } else {
    value = typeof raw === 'string' ? raw.trim() : String(raw ?? '');
    if (spec.options && !spec.options.includes(value)) return fail(400, en(req) ? 'Pick one of the options.' : 'اختر من القائمة.');
  }
  let row = db().adminSettings.find((s) => s.key === key);
  const before = row?.value ?? null;
  if (!row) {
    row = { key, value, updatedAt: nowIso() };
    db().adminSettings.push(row);
  } else {
    row.value = value;
    row.updatedAt = nowIso();
  }
  audit('setting.update', 'Setting', key, { value: before }, { value });
  save();
  return settingRow(key, req);
});

put('/admin/taxes/:country', (req) => {
  const country = (req.params['country'] ?? '').toUpperCase();
  const rateBps = req.body?.['rateBps'];
  if (typeof rateBps !== 'number' || rateBps < 0 || rateBps > 5000) return fail(400, en(req) ? 'The rate must be between 0 and 50%.' : 'النسبة بين 0 و50%.');
  const isPriceInclusive = req.body?.['isPriceInclusive'] === true;
  let tax = db().adminTaxes.find((x) => x.country === country);
  const before = tax ? { rateBps: tax.rateBps, isPriceInclusive: tax.isPriceInclusive } : null;
  if (tax) Object.assign(tax, { rateBps, isPriceInclusive, effectiveFrom: nowIso() });
  else {
    tax = { id: newId(), country, rateBps, isPriceInclusive, effectiveFrom: nowIso() };
    db().adminTaxes.push(tax);
  }
  audit('tax.set', 'TaxRate', tax.id, before, { country, rateBps, isPriceInclusive });
  save();
  return tax;
});

// ═════════════════════════ مستخدمو الإدارة ═════════════════════════

const PERMISSION_LIST: { code: string; labelAr: string; hint: string }[] = [
  { code: 'vendors.review', labelAr: 'مراجعة البائعين', hint: 'اعتماد المتاجر ورفضها وتعليقها وقراءة وثائقها' },
  { code: 'catalog.manage', labelAr: 'الكتالوج', hint: 'مكتبة السمات وقيمها، ومتابعة المنتجات المنشورة وإيقاف المخالف منها' },
  { code: 'orders.manage', labelAr: 'الطلبات', hint: 'البحث في الطلبات والتدخّل في المرتجعات المتعثّرة' },
  { code: 'orders.cancel', labelAr: 'إلغاء الطلبات', hint: 'إلغاء طلب قبل شحنه مع ردّ المبلغ للمشتري' },
  { code: 'disputes.resolve', labelAr: 'حسم النزاعات', hint: 'قرار نهائي في نزاع مصعَّد' },
  { code: 'payouts.approve', labelAr: 'السحوبات', hint: 'سحوبات البائعين — اعتمادها وتسجيلها يحرّك مالاً' },
  { code: 'commissions.edit', labelAr: 'العمولات', hint: 'تغيير النسب — تسري على الطلبات الجديدة وحدها' },
  { code: 'coupons.manage', labelAr: 'الكوبونات', hint: 'عرض كوبونات المتاجر وإيقافها' },
  { code: 'content.manage', labelAr: 'المحتوى والإشعارات', hint: 'الصفحات والبانرات والمميَّز وقوالب الإشعارات ومراجعات المنتجات' },
  { code: 'customers.manage', labelAr: 'العملاء', hint: 'عرض حسابات المشترين وتعليقها' },
  { code: 'settings.edit', labelAr: 'الإعدادات', hint: 'إعدادات المنصة والضرائب وأسعار الصرف — أثرها مالي' },
  { code: 'reports.view', labelAr: 'التقارير', hint: 'لوحة المؤشرات والتقارير المالية وتصديرها' },
  { code: 'audit.view', labelAr: 'سجل التدقيق', hint: 'قراءة سجل من فعل ماذا ومتى' },
  { code: 'users.manage', labelAr: 'مستخدمو الإدارة', hint: 'منح صلاحيات الإدارة وسحبها' },
];

get('/admin/permissions', () => PERMISSION_LIST);

const cleanPerms = (v: unknown): string[] => (Array.isArray(v) ? v.filter((p): p is string => typeof p === 'string' && ADMIN_PERMISSIONS.includes(p)) : []);

get('/admin/users', (req) => {
  const q = req.query.get('search');
  const filter = req.query.get('filter');
  const searched = db().adminUsers.filter((u) => matches(q, u.fullName, u.email));
  const counts = { all: searched.length, tfa_off: searched.filter((u) => !u.twoFactor).length };
  const rows = searched.filter((u) => filter !== 'tfa_off' || !u.twoFactor);
  return { ...paginate(rows, req), counts, iAmOwner: true };
});

post('/admin/users/grant', (req) => {
  const email = str(req.body?.['email']).trim().toLowerCase();
  const permissions = cleanPerms(req.body?.['permissions']);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return failField(400, en(req) ? 'Enter a valid email.' : 'اكتب بريداً صحيحاً.', 'email');
  if (!permissions.length) return failField(400, en(req) ? 'Pick at least one permission.' : 'اختر صلاحية واحدة على الأقل.', 'permissions');
  let user = db().adminUsers.find((u) => u.email === email);
  if (user) user.permissions = permissions;
  else {
    const customer = db().customers.find((c) => c.email === email);
    user = {
      id: customer?.id ?? newId(),
      email,
      fullName: customer?.nameAr ?? email.split('@')[0]!,
      status: 'active',
      twoFactor: false,
      lastLoginAt: customer?.lastLoginAt ?? null,
      permissions,
      isOwner: false,
    } satisfies AdminUser;
    db().adminUsers.push(user);
  }
  audit('admin.grant', 'User', user.id, null, { email, permissions });
  save();
  return user;
});

put('/admin/users/:id/permissions', (req) => {
  const user = db().adminUsers.find((u) => u.id === req.params['id']);
  if (!user) return notFound(req);
  const permissions = cleanPerms(req.body?.['permissions']);
  audit('admin.permissions', 'User', user.id, { permissions: user.permissions }, { permissions });
  user.permissions = user.isOwner ? [...ADMIN_PERMISSIONS] : permissions;
  save();
  return user;
});

post('/admin/users/:id/revoke', (req) => {
  const user = db().adminUsers.find((u) => u.id === req.params['id']);
  if (!user) return notFound(req);
  if (user.isOwner) return fail(403, en(req) ? 'The platform owner cannot be revoked.' : 'لا تُسحب الإدارة من مالك المنصة.');
  db().adminUsers = db().adminUsers.filter((u) => u.id !== user.id);
  audit('admin.revoke', 'User', user.id, { permissions: user.permissions }, { permissions: [] });
  save();
  return { ok: true };
});

// ═════════════════════════ سجل التدقيق ═════════════════════════

get('/admin/audit', (req) => {
  const actor = req.query.get('actor');
  const action = req.query.get('action')?.trim().toLowerCase() ?? '';
  const entityType = req.query.get('entityType');
  const entityId = req.query.get('entityId');
  const from = req.query.get('from');
  const to = req.query.get('to');
  if (from && to && to < from) return fail(400, en(req) ? 'The end date is before the start date.' : 'تاريخ النهاية قبل البداية.');
  const rows = db()
    .adminAudit.filter((e) => !actor?.trim() || (e.actor ? matches(actor, e.actor.fullName, e.actor.email) : false))
    .filter((e) => !action || e.action.toLowerCase().includes(action))
    .filter((e) => !entityType || e.entityType === entityType)
    .filter((e) => !entityId || e.entityId === entityId)
    .filter((e) => !from || e.createdAt.slice(0, 10) >= from)
    .filter((e) => !to || e.createdAt.slice(0, 10) <= to)
    .sort((a, b) => (req.query.get('sort') === 'oldest' ? a.createdAt.localeCompare(b.createdAt) : b.createdAt.localeCompare(a.createdAt)));
  return paginate(rows, req, 25);
});

// ═════════════════════════ التقارير ═════════════════════════

const DAY_MS = 86_400_000;

/** فترة التقرير بالأيام — أو رفض مقروء */
function reportRange(req: MockRequest): number | MockReply {
  const from = req.query.get('from');
  const to = req.query.get('to');
  const a = from ? Date.parse(from) : NOW - 30 * DAY_MS;
  const b = to ? Date.parse(to) : NOW;
  if (Number.isNaN(a) || Number.isNaN(b)) return fail(400, en(req) ? 'Invalid dates.' : 'تاريخان غير صالحين.');
  if (b < a) return fail(400, en(req) ? 'The end date is before the start date.' : 'تاريخ النهاية قبل البداية.');
  const days = Math.round((b - a) / DAY_MS) + 1;
  if (days > 366) return fail(400, en(req) ? 'The period cannot be longer than a year.' : 'الفترة لا تزيد على سنة.');
  return days;
}

/** أرقام عرض ثابتة تكبر مع طول الفترة — لا دفتر حقيقي خلفها */
function report(days: number) {
  const f = (perDay: number) => Math.round(perDay * days);
  const jod = { orders: f(4.2), gross: f(186_400), refunded: f(9_300), spread: f(1_150) };
  const usd = { orders: f(1.1), gross: f(5_820), refunded: f(240), spread: f(41) };
  const ledger = (gross: number, refunded: number, rate: number) => {
    const commission = Math.round(gross * rate);
    const tax = Math.round(gross * 0.04);
    const subsidy = Math.round(gross * 0.006);
    const vendorSales = gross - commission;
    return {
      commissionMinorUnits: String(commission),
      taxHeldMinorUnits: String(tax),
      discountSubsidyMinorUnits: String(subsidy),
      roundingMinorUnits: String(Math.round(days / 3)),
      platformNetMinorUnits: String(commission - subsidy),
      vendorSalesMinorUnits: String(vendorSales),
      vendorRefundsMinorUnits: String(refunded),
      vendorDuesNetMinorUnits: String(vendorSales - refunded),
      payoutsPaidMinorUnits: String(Math.round((vendorSales - refunded) * 0.72)),
    };
  };
  const avg = (gross: number, orders: number) => String(orders ? Math.round(gross / orders) : 0);
  const carts = f(19);
  const paid = jod.orders + usd.orders;
  const usdOf = (minor: number, digits: number, rate: number) => ((minor / 10 ** digits) / rate).toFixed(2);
  return {
    sales: [
      { currency: 'JOD', orders: jod.orders, grossMinorUnits: String(jod.gross), refundedMinorUnits: String(jod.refunded), refundPendingMinorUnits: String(Math.round(jod.refunded * 0.1)), averageOrderMinorUnits: avg(jod.gross, jod.orders), fxSpreadMinorUnits: String(jod.spread) },
      { currency: 'USD', orders: usd.orders, grossMinorUnits: String(usd.gross), refundedMinorUnits: String(usd.refunded), refundPendingMinorUnits: String(Math.round(usd.refunded * 0.1)), averageOrderMinorUnits: avg(usd.gross, usd.orders), fxSpreadMinorUnits: String(usd.spread) },
    ],
    ledger: [
      { currency: 'JOD', ...ledger(jod.gross, jod.refunded, 0.1) },
      { currency: 'USD', ...ledger(usd.gross, usd.refunded, 0.075) },
    ],
    activeVendors: Math.min(6, 2 + Math.ceil(days / 15)),
    conversion: { carts, paidOrders: paid, ratePct: carts ? Math.round((paid / carts) * 1000) / 10 : null },
    usd: {
      note: 'تحويل عرض فقط بآخر سعر مسجَّل — لا يدخل أي دفتر',
      rows: [
        { metric: 'المبيعات', currency: 'JOD', rate: 0.709, usd: usdOf(jod.gross, 3, 0.709) },
        { metric: 'المبيعات', currency: 'USD', rate: 1, usd: usdOf(usd.gross, 2, 1) },
        { metric: 'العمولة', currency: 'JOD', rate: 0.709, usd: usdOf(Math.round(jod.gross * 0.1), 3, 0.709) },
        { metric: 'العمولة', currency: 'USD', rate: 1, usd: usdOf(Math.round(usd.gross * 0.075), 2, 1) },
      ],
    },
  };
}

get('/admin/reports/financial', (req) => {
  const days = reportRange(req);
  return typeof days === 'number' ? report(days) : days;
});
get('/admin/reports', (req) => {
  const days = reportRange(req);
  return typeof days === 'number' ? report(days) : days;
});

function reportCsv(req: MockRequest): MockReply {
  const days = reportRange(req);
  if (typeof days !== 'number') return days;
  const r = report(days);
  const lines = [
    `from,${req.query.get('from') ?? ''},to,${req.query.get('to') ?? ''}`,
    'currency,orders,gross_minor,refunded_minor,average_order_minor,fx_spread_minor',
    ...r.sales.map((s) => [s.currency, s.orders, s.grossMinorUnits, s.refundedMinorUnits, s.averageOrderMinorUnits, s.fxSpreadMinorUnits].join(',')),
    '',
    'currency,commission_minor,tax_held_minor,platform_net_minor,vendor_dues_net_minor,payouts_paid_minor',
    ...r.ledger.map((l) => [l.currency, l.commissionMinorUnits, l.taxHeldMinorUnits, l.platformNetMinorUnits, l.vendorDuesNetMinorUnits, l.payoutsPaidMinorUnits].join(',')),
  ];
  return textFile(`﻿${lines.join('\n')}\n`);
}

get('/admin/reports/financial.csv', reportCsv);
get('/admin/reports/financial.xlsx', (req) => {
  const out = reportCsv(req);
  return out.status === 200 ? textFile(String(out.body), 'application/vnd.ms-excel') : out;
});
get('/admin/reports/financial.pdf', (req) => {
  const out = reportCsv(req);
  return out.status === 200 ? textFile(String(out.body), 'text/plain;charset=utf-8') : out;
});

// ——— سجل إرسال الإشعارات ———

const LOG_CODES = ['order_placed', 'order_shipped', 'payout_paid', 'return_requested', 'email_verification', 'low_stock'];
const LOG_STATUSES = ['sent', 'sent', 'sent', 'queued', 'sent', 'failed', 'sent', 'skipped'];
const LOG_CHANNELS = ['email', 'in_app', 'push'];

get('/admin/notifications/log', (req) => {
  const status = req.query.get('status');
  const channel = req.query.get('channel');
  const rows = Array.from({ length: 64 }, (_, i) => {
    const at = new Date(now() - (i + 1) * 47 * 60_000).toISOString();
    const st = LOG_STATUSES[i % LOG_STATUSES.length]!;
    return {
      id: `log-${i + 1}`,
      channel: LOG_CHANNELS[i % LOG_CHANNELS.length]!,
      templateCode: LOG_CODES[i % LOG_CODES.length]!,
      status: st,
      error: st === 'failed' ? 'mailbox unavailable' : null,
      recipient: `${'abcdefgh'[i % 8]}***@mail.demo`,
      subject: null,
      createdAt: at,
      sentAt: st === 'sent' ? at : null,
      attempts: st === 'failed' ? 3 : 1,
    };
  }).filter((r) => (!status || r.status === status) && (!channel || r.channel === channel));
  return { ...paginate(rows, req, 20), recipientsMasked: true };
});

// ——— فهرس البحث (شكلي) ———

let rebuiltAt: string | null = null;
const indexStatus = () => {
  const visible = db().products.filter(isPublic).length;
  return { up: true, documents: visible, visible, healthy: true, rebuilding: false, pendingRetries: 0, lastSyncAt: nowIso(), lastRebuild: rebuiltAt ? { at: rebuiltAt, indexed: visible, error: null } : null };
};
get('/admin/search/status', indexStatus);
post('/admin/search/reindex', () => {
  rebuiltAt = nowIso();
  return indexStatus();
});
