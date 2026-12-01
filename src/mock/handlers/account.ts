import { labelOf } from '@/lib/orders';
import { del, fail, get, patch, post, put, type MockRequest } from '../core';
import { available, convert, displayCurrencyOf, isPublic, nameOf, paginate, price, productById, shopById, upload, variantLabel, variantOf } from '../helpers';
import { DEMO_USER, type Order, type SubOrder, type SubStatus } from '../seed';
import type { StoreAddress, StoreConversation, StoreDispute, StoreNotification } from '../seed/store';
import { db, newId, nowIso, save } from '../store';
import {
  awaitingTransfer,
  orderByNumber,
  orderMoney,
  pushNotification,
  shipmentOf,
  subMoney,
  textMatches,
  transferCanceled,
  transferView,
} from './storefront';

/**
 * حساب المشتري (/me/*): الملف والجلسات وتأكيد البريد، والعناوين، والطلبات وإلغاؤها وإرجاعها،
 * والمراجعات، والمفضّلة، والإشعارات (الجرس نفسه في كل الأقسام)، والمحادثات مع المتاجر،
 * والنزاعات. كل شيء يُحفظ في متصفّح الزائر وحده.
 *
 * Buyer account mock handlers.
 */

type Lang = 'ar' | 'en';
const tr = (lang: Lang, ar: string, en: string): string => (lang === 'en' ? en : ar);
const me = () => db().storeProfile;

// ——————————————————————————————————————————— الملف والجلسات

const profileView = () => {
  const p = me();
  return {
    id: p.id,
    email: p.email,
    fullName: p.fullName,
    phone: p.phone,
    emailVerifiedAt: p.emailVerifiedAt,
    phoneVerifiedAt: p.phoneVerifiedAt,
    totpEnabled: p.totpEnabled,
    recoveryCodesLeft: p.recoveryCodesLeft,
    isAdmin: true,
    createdAt: p.createdAt,
    preferredCurrency: p.preferredCurrency,
    locale: p.locale,
  };
};

get('/me/account', () => profileView());

patch('/me/account', (req) => {
  const name = String(req.body?.['fullName'] ?? '').trim();
  if (name.length < 2) return fail(400, tr(req.lang, 'اكتب اسمك الكامل.', 'Enter your full name.'), 'VALIDATION', { fields: { fullName: tr(req.lang, 'اكتب اسمك الكامل.', 'Enter your full name.') } });
  const phone = String(req.body?.['phone'] ?? '').trim();
  me().fullName = name;
  me().phone = phone || null;
  save();
  return profileView();
});

put('/me/account/locale', (req) => {
  me().locale = req.body?.['locale'] === 'en' ? 'en' : 'ar';
  save();
  return profileView();
});

put('/me/account/currency', (req) => {
  const c = String(req.body?.['currency'] ?? '');
  if (/^[A-Z]{3}$/.test(c)) me().preferredCurrency = c;
  save();
  return profileView();
});

post('/me/account/password', (req) => {
  if (!String(req.body?.['newPassword'] ?? '')) return fail(400, tr(req.lang, 'اكتب كلمة المرور الجديدة.', 'Enter the new password.'));
  const others = db().storeSessions.filter((s) => !s.current).length;
  db().storeSessions = db().storeSessions.filter((s) => s.current);
  save();
  return { revokedSessions: others, currentKept: true };
});

get('/me/account/sessions', () => ({ items: db().storeSessions }));

del('/me/account/sessions/:id', (req) => {
  db().storeSessions = db().storeSessions.filter((s) => s.id !== req.params['id'] || s.current);
  save();
  return undefined;
});

post('/me/account/sessions/revoke-others', () => {
  const others = db().storeSessions.filter((s) => !s.current).length;
  db().storeSessions = db().storeSessions.filter((s) => s.current);
  save();
  return { revokedSessions: others };
});

const verificationView = () => {
  const p = me();
  const pending = !p.emailVerifiedAt && p.verificationExpiresAt && p.verificationExpiresAt > nowIso();
  return {
    email: p.email,
    verified: p.emailVerifiedAt !== null,
    verifiedAt: p.emailVerifiedAt,
    pending: pending ? { expiresAt: p.verificationExpiresAt!, attemptsLeft: 5 } : null,
    resendAfterSeconds: 0,
  };
};

get('/me/account/email-verification', () => verificationView());

post('/me/account/email-verification', () => {
  if (!me().emailVerifiedAt) me().verificationExpiresAt = new Date(Date.now() + 15 * 60_000).toISOString();
  save();
  return verificationView();
});

post('/me/account/email-verification/confirm', (req) => {
  const code = String(req.body?.['code'] ?? '');
  if (!/^\d{6}$/.test(code)) {
    return fail(400, tr(req.lang, 'الرمز ستة أرقام.', 'The code is six digits.'), 'INVALID_CODE', { reason: 'invalid', attemptsLeft: 4 });
  }
  me().emailVerifiedAt = nowIso();
  me().verificationExpiresAt = null;
  save();
  return verificationView();
});

// ——————————————————————————————————————————— العناوين

const addressView = ({ deletedAt: _d, ...a }: StoreAddress) => a;
const liveAddresses = () =>
  db()
    .storeAddresses.filter((a) => !a.deletedAt)
    .sort((a, b) => Number(b.isDefault) - Number(a.isDefault));

const ADDRESS_FIELDS = ['label', 'recipientName', 'phone', 'country', 'region', 'city', 'area', 'street', 'building', 'floor', 'landmark'] as const;

function applyAddress(a: StoreAddress, body: Record<string, unknown>): void {
  for (const k of ADDRESS_FIELDS) {
    if (!(k in body)) continue;
    const v = typeof body[k] === 'string' ? (body[k] as string).trim() : '';
    if (k === 'recipientName' || k === 'phone' || k === 'country' || k === 'region' || k === 'city' || k === 'street') a[k] = v;
    else a[k] = v || null;
  }
}

function makeDefault(id: string): void {
  for (const a of db().storeAddresses) a.isDefault = a.id === id;
}

get('/me/addresses', () => ({ items: liveAddresses().map(addressView) }));

post('/me/addresses', (req) => {
  const body = req.body ?? {};
  if (!String(body['recipientName'] ?? '').trim() || !String(body['street'] ?? '').trim()) {
    return fail(400, tr(req.lang, 'اكتب اسم المستلم والشارع.', 'Enter the recipient name and street.'));
  }
  const a: StoreAddress = {
    id: newId(),
    label: null,
    recipientName: '',
    phone: '',
    country: 'JO',
    region: '',
    city: '',
    area: null,
    street: '',
    building: null,
    floor: null,
    landmark: null,
    isDefault: false,
    deletedAt: null,
  };
  applyAddress(a, body);
  db().storeAddresses.push(a);
  if (body['isDefault'] === true || liveAddresses().length === 1) makeDefault(a.id);
  save();
  return addressView(a);
});

const addressById = (id: string | undefined) => db().storeAddresses.find((a) => a.id === id);
const noAddress = (lang: Lang) => fail(404, tr(lang, 'العنوان غير موجود.', 'Address not found.'), 'NOT_FOUND');

patch('/me/addresses/:id', (req) => {
  const a = addressById(req.params['id']);
  if (!a || a.deletedAt) return noAddress(req.lang);
  applyAddress(a, req.body ?? {});
  if (req.body?.['isDefault'] === true) makeDefault(a.id);
  save();
  return addressView(a);
});

del('/me/addresses/:id', (req) => {
  const a = addressById(req.params['id']);
  if (!a) return noAddress(req.lang);
  a.deletedAt = nowIso();
  if (a.isDefault) {
    a.isDefault = false;
    const next = liveAddresses()[0];
    if (next) next.isDefault = true;
  }
  save();
  return undefined;
});

post('/me/addresses/:id/restore', (req) => {
  const a = addressById(req.params['id']);
  if (!a) return noAddress(req.lang);
  a.deletedAt = null;
  if (!liveAddresses().some((x) => x.isDefault)) a.isDefault = true;
  save();
  return addressView(a);
});

post('/me/addresses/:id/default', (req) => {
  const a = addressById(req.params['id']);
  if (!a || a.deletedAt) return noAddress(req.lang);
  makeDefault(a.id);
  save();
  return addressView(a);
});

// ——————————————————————————————————————————— الطلبات

const CANCELED: SubStatus[] = ['rejected_by_vendor', 'canceled_by_customer', 'canceled_by_admin', 'refunded'];
const DONE: SubStatus[] = ['completed', 'delivered', 'returned'];

function parentStatus(o: Order): string {
  if (awaitingTransfer(o)) return 'pending_payment';
  if (transferCanceled(o)) return 'payment_failed';
  const st = o.subOrders.map((s) => s.status);
  if (st.every((s) => CANCELED.includes(s))) return st.every((s) => s === 'refunded') ? 'refunded' : 'canceled';
  if (st.every((s) => DONE.includes(s) || CANCELED.includes(s))) return st.some((s) => CANCELED.includes(s)) ? 'partially_completed' : 'completed';
  return 'processing';
}

const TAB: Record<string, string[]> = {
  active: ['processing', 'pending_payment'],
  completed: ['completed', 'partially_completed'],
  canceled: ['canceled', 'refunded', 'payment_failed'],
};

const subNumber = (o: Order, s: SubOrder): string => `${o.number}-${o.subOrders.indexOf(s) + 1}`;

/** شحنة برقمها (BST-…-1) أو بمعرّفها */
export function findSub(key: string): { order: Order; sub: SubOrder } | undefined {
  for (const order of db().orders) {
    for (const sub of order.subOrders) if (sub.id === key || subNumber(order, sub) === key) return { order, sub };
  }
  return undefined;
}

const myOrders = () =>
  db()
    .orders.filter((o) => o.customerId === DEMO_USER.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

function orderRow(o: Order) {
  const status = parentStatus(o);
  const t = db().storeTransfers[o.number];
  return {
    number: o.number,
    status,
    currency: o.currency,
    grandTotalMinorUnits: String(orderMoney(o).grand),
    placedAt: o.createdAt,
    payment:
      o.paymentStatus === 'awaiting_transfer'
        ? { status: transferCanceled(o) ? 'failed' : 'awaiting_transfer', failureCode: transferCanceled(o) ? 'canceled_by_customer' : null, expiresAt: t?.expiresAt ?? null }
        : { status: o.paymentStatus, failureCode: null, expiresAt: null },
    stores: o.subOrders.map((s) => {
      const shop = shopById(s.vendorId)!;
      return {
        vendor: shop.nameAr,
        vendorEn: shop.nameEn,
        status: s.status,
        items: s.items.map((i) => {
          const p = productById(i.productId);
          return { productNameSnapshotAr: p?.nameAr ?? '—', productNameSnapshotEn: p?.nameEn ?? null, imageKeySnapshot: p?.imageKey ?? null, qty: i.qty };
        }),
      };
    }),
  };
}

get('/me/orders', (req) => {
  const tab = req.query.get('status') ?? '';
  const search = (req.query.get('search') ?? '').trim().toUpperCase();
  const all = myOrders();
  const counts = { all: all.length, active: 0, completed: 0, canceled: 0 };
  for (const o of all) {
    const st = parentStatus(o);
    for (const [k, list] of Object.entries(TAB)) if (list.includes(st)) counts[k as 'active']++;
  }
  const rows = all.filter((o) => (!tab || TAB[tab]?.includes(parentStatus(o))) && (!search || o.number.includes(search)));
  const out = paginate(rows, req, 20);
  return { ...out, items: out.items.map(orderRow), counts };
});

const ACTOR_ROLE: Record<string, string> = { customer: 'customer', vendor: 'vendor_owner', admin: 'admin', system: 'system' };

function storeView(o: Order, s: SubOrder, lang: Lang) {
  const shop = shopById(s.vendorId)!;
  const money = subMoney(o, s);
  const returns = db().storeReturns.filter((r) => r.subOrderId === s.id);
  const received = (itemId: string) =>
    returns.filter((r) => r.status === 'received').reduce((n, r) => n + (r.items.find((i) => i.orderItemId === itemId)?.qty ?? 0), 0);
  const shipment = shipmentOf(s, lang);
  return {
    id: s.id,
    number: subNumber(o, s),
    status: s.status,
    statusLabel: labelOf(s.status, lang),
    actions: !awaitingTransfer(o) && (s.status === 'awaiting_vendor' || s.status === 'accepted') ? (['canceled_by_customer'] as SubStatus[]) : [],
    currency: o.currency,
    totalMinorUnits: String(money.total),
    chargeTotalMinorUnits: String(money.total),
    shippingMinorUnits: String(money.shipping),
    placedAt: o.createdAt,
    deliveredAt: s.history.find((h) => h.status === 'delivered')?.at ?? null,
    cancelReason: s.history.find((h) => CANCELED.includes(h.status))?.reason ?? null,
    vendor: { id: shop.id, slug: shop.slug, nameAr: shop.nameAr, nameEn: shop.nameEn },
    items: s.items.map((i) => {
      const found = variantOf(i.variantId);
      const p = productById(i.productId);
      const unit = convert(i.unitMinor, shop.currency, o.currency);
      const reviewId = db().storeReviewLinks[i.id];
      const review = reviewId ? db().reviews.find((r) => r.id === reviewId) : undefined;
      return {
        id: i.id,
        productId: i.productId,
        productNameSnapshotAr: p?.nameAr ?? '—',
        productNameSnapshotEn: p?.nameEn ?? null,
        variantLabelSnapshot: found ? variantLabel(found.variant, lang) : null,
        skuSnapshot: found?.variant.sku ?? '',
        unitPriceMinorUnits: String(unit),
        qty: i.qty,
        refundedQty: s.status === 'refunded' || s.status === 'returned' ? i.qty : 0,
        returnedQty: received(i.id),
        lineSubtotalMinorUnits: String(unit * i.qty),
        lineTotalMinorUnits: String(unit * i.qty),
        chargeSubtotalMinorUnits: String(unit * i.qty),
        imageKeySnapshot: p?.imageKey ?? null,
        review: review ? { id: review.id, rating: review.rating } : null,
      };
    }),
    history: s.history.map((h, k) => ({
      fromStatus: k > 0 ? (s.history[k - 1]?.status ?? null) : null,
      toStatus: h.status,
      toLabel: labelOf(h.status, lang),
      actorRole: ACTOR_ROLE[h.actor] ?? h.actor,
      reason: h.reason ?? null,
      createdAt: h.at,
    })),
    shipment,
    returns: returns.map((r) => ({
      id: r.id,
      itemsJson: r.items,
      reasonCode: r.reasonCode,
      description: r.description,
      status: r.status,
      requestedAt: r.requestedAt,
      resolvedAt: null,
      resolutionNote: null,
    })),
    refunds: db()
      .storeRefunds.filter((r) => r.subOrderId === s.id)
      .map((r) => ({ id: r.id, amountMinorUnits: String(r.amountMinor), reason: r.reason, status: r.status, transferReference: null, createdAt: r.createdAt })),
    disputes: db()
      .storeDisputes.filter((d) => d.subOrderId === s.id)
      .map((d) => ({ id: d.id, reasonCode: d.reasonCode, status: d.status, createdAt: d.createdAt })),
    returnable: s.status === 'delivered' && !returns.some((r) => r.status === 'requested'),
    reviewable: s.status === 'delivered' || s.status === 'completed',
  };
}

function orderView(o: Order, lang: Lang) {
  const m = orderMoney(o);
  const unsplit = o.paymentStatus === 'awaiting_transfer';
  const tax = Math.round(((m.items - m.discount) * 0.16) / 1.16);
  return {
    number: o.number,
    status: parentStatus(o),
    currency: o.currency,
    placedAt: o.createdAt,
    grandTotalMinorUnits: String(m.grand),
    itemsSubtotalMinorUnits: String(m.items),
    shippingTotalMinorUnits: String(m.shipping),
    discountTotalMinorUnits: String(m.discount),
    couponCode: o.couponCode,
    taxTotalMinorUnits: String(Math.max(0, tax)),
    taxInclusive: true,
    paymentStatus: transferCanceled(o) ? 'failed' : o.paymentStatus,
    paymentMethod: o.paymentMethod,
    shippingAddress: {
      recipientName: o.address.fullName,
      country: o.address.country,
      region: o.address.region,
      city: o.address.city,
      area: null,
      street: o.address.line1,
      building: o.address.line2,
    },
    ...(awaitingTransfer(o) ? { transfer: transferView(o) } : {}),
    ...(transferCanceled(o)
      ? { paymentFailure: { code: 'canceled_by_customer', message: tr(lang, 'ألغيت الطلب قبل التحويل.', 'You canceled the order before transferring.') } }
      : {}),
    ...(unsplit
      ? {
          lines: o.subOrders.flatMap((s) => {
            const shop = shopById(s.vendorId)!;
            return s.items.map((i) => {
              const p = productById(i.productId);
              const v = variantOf(i.variantId)?.variant;
              return {
                store: shop.nameAr,
                storeEn: shop.nameEn,
                name: p?.nameAr ?? '—',
                nameEn: p?.nameEn ?? null,
                variantLabel: v ? variantLabel(v, lang) : null,
                qty: i.qty,
                imageKey: p?.imageKey ?? null,
              };
            });
          }),
        }
      : {}),
    stores: unsplit ? [] : o.subOrders.map((s) => storeView(o, s, lang)),
  };
}

const noOrder = (lang: Lang) => fail(404, tr(lang, 'الطلب غير موجود.', 'Order not found.'), 'NOT_FOUND');

get('/me/orders/:number', (req) => {
  const o = orderByNumber(req.params['number'] ?? '');
  return o ? orderView(o, req.lang) : noOrder(req.lang);
});

function subOf(req: MockRequest): { order: Order; sub: SubOrder } | null {
  const order = orderByNumber(req.params['number'] ?? '');
  const sub = order?.subOrders.find((s) => s.id === req.params['id']);
  return order && sub ? { order, sub } : null;
}

const conflict = (lang: Lang) =>
  fail(409, tr(lang, 'تغيّرت حالة الطلب — حدّث الصفحة.', 'The order status changed — refresh the page.'), 'INVALID_STATE');

post('/me/orders/:number/stores/:id/cancel', (req) => {
  const found = subOf(req);
  if (!found) return noOrder(req.lang);
  const { order, sub } = found;
  if (sub.status !== 'awaiting_vendor' && sub.status !== 'accepted') return conflict(req.lang);
  sub.status = 'canceled_by_customer';
  sub.history.push({ status: 'canceled_by_customer', at: nowIso(), actor: 'customer', reason: tr(req.lang, 'ألغاه المشتري', 'Canceled by buyer') });
  for (const i of sub.items) {
    const v = variantOf(i.variantId)?.variant;
    if (v) v.reserved = Math.max(0, v.reserved - i.qty);
  }
  if (order.paymentStatus === 'captured') {
    db().storeRefunds.push({
      id: newId(),
      subOrderId: sub.id,
      amountMinor: subMoney(order, sub).total,
      reason: tr(req.lang, 'إلغاء قبل الشحن', 'Canceled before shipping'),
      status: 'pending',
      createdAt: nowIso(),
    });
  }
  const shop = shopById(sub.vendorId)!;
  pushNotification(
    'order_canceled',
    `ألغيت طلبك من «${shop.nameAr}» في الطلب ${order.number}.`,
    `You canceled your order from ${shop.nameEn} in order ${order.number}.`,
    `/account/orders/${order.number}`,
  );
  pushNotification('vendor_order_canceled', `ألغى المشتري الطلب ${subNumber(order, sub)}.`, `The buyer canceled order ${subNumber(order, sub)}.`, '/vendor/orders', 'vendor');
  save();
  return orderView(order, req.lang);
});

post('/me/orders/:number/stores/:id/return', (req) => {
  const found = subOf(req);
  if (!found) return noOrder(req.lang);
  const { order, sub } = found;
  if (sub.status !== 'delivered') return conflict(req.lang);
  const items = Array.isArray(req.body?.['items']) ? (req.body['items'] as { orderItemId: string; qty: number }[]) : [];
  if (!items.length) return fail(400, tr(req.lang, 'اختر قطعة واحدة على الأقل.', 'Choose at least one item.'));
  const reasonCode = String(req.body?.['reasonCode'] ?? 'other');
  const description = typeof req.body?.['description'] === 'string' ? (req.body['description'] as string) : null;
  db().storeReturns.unshift({ id: newId(), subOrderId: sub.id, items, reasonCode, description, status: 'requested', requestedAt: nowIso() });
  sub.status = 'return_requested';
  sub.history.push({ status: 'return_requested', at: nowIso(), actor: 'customer', reason: reasonCode });
  pushNotification('return_requested', `طلب إرجاع جديد على الطلب ${subNumber(order, sub)}.`, `New return request on order ${subNumber(order, sub)}.`, '/vendor/returns', 'vendor');
  save();
  return { order: orderView(order, req.lang) };
});

post('/me/reviews', (req) => {
  const itemId = String(req.body?.['orderItemId'] ?? '');
  const rating = Math.min(5, Math.max(1, Math.round(Number(req.body?.['rating']) || 0)));
  let productId: string | null = null;
  let orderId: string | null = null;
  for (const o of db().orders) {
    for (const s of o.subOrders) {
      const i = s.items.find((x) => x.id === itemId);
      if (i) {
        productId = i.productId;
        orderId = o.id;
      }
    }
  }
  if (!productId) return fail(404, tr(req.lang, 'البند غير موجود.', 'Item not found.'), 'NOT_FOUND');
  if (db().storeReviewLinks[itemId]) return fail(409, tr(req.lang, 'قيّمت هذا المنتج من قبل.', 'You already reviewed this product.'), 'ALREADY_REVIEWED');
  const body = typeof req.body?.['body'] === 'string' ? (req.body['body'] as string) : null;
  const id = newId();
  db().reviews.unshift({ id, productId, customerId: DEMO_USER.id, orderId, rating, title: null, body, createdAt: nowIso(), status: 'published' });
  db().storeReviewLinks[itemId] = id;
  const p = productById(productId);
  if (p) {
    p.ratingAvg = Math.round(((p.ratingAvg * p.ratingCount + rating) / (p.ratingCount + 1)) * 10) / 10;
    p.ratingCount++;
  }
  save();
  return { id, rating };
});

// ——————————————————————————————————————————— المفضّلة

get('/me/wishlist/ids', () => ({ ids: db().storeWishlist.map((w) => w.productId) }));

get('/me/wishlist', (req) => {
  const cur = displayCurrencyOf(req);
  const items = db()
    .storeWishlist.slice()
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt))
    .flatMap((w) => {
      const p = productById(w.productId);
      if (!p) return [];
      const shop = shopById(p.vendorId)!;
      const cheapest = p.variants.reduce((a, b) => (b.priceMinor < a.priceMinor ? b : a));
      const pub = isPublic(p);
      const avail = available(p);
      const saved = convert(w.savedMinor, shop.currency, cur);
      const current = convert(cheapest.priceMinor, shop.currency, cur);
      const state = !pub ? 'unavailable' : avail === 0 ? 'sold_out' : current < saved ? 'drop' : current > saved ? 'rise' : avail <= 3 ? 'low' : 'ok';
      return [
        {
          productId: p.id,
          slug: p.slug,
          nameAr: p.nameAr,
          nameEn: p.nameEn,
          image: upload(p.imageKey),
          shop: { slug: shop.slug, nameAr: shop.nameAr, nameEn: shop.nameEn },
          savedPrice: price(saved, cur, cur, req.lang),
          currentPrice: pub ? price(current, cur, cur, req.lang) : null,
          delta: pub && current !== saved ? price(Math.abs(current - saved), cur, cur, req.lang) : null,
          state,
          available: avail,
          hasVariants: p.variants.length > 1,
          variantId: p.variants.length === 1 ? (p.variants[0]?.id ?? null) : null,
          savedAt: w.savedAt,
        },
      ];
    });
  return { items, count: items.length, max: 200 };
});

put('/me/wishlist/:productId', (req) => {
  const p = productById(req.params['productId'] ?? '');
  if (!p) return fail(404, tr(req.lang, 'المنتج غير موجود.', 'Product not found.'), 'NOT_FOUND');
  if (!db().storeWishlist.some((w) => w.productId === p.id)) {
    db().storeWishlist.unshift({ productId: p.id, savedMinor: Math.min(...p.variants.map((v) => v.priceMinor)), savedAt: nowIso() });
    save();
  }
  return { ok: true };
});

del('/me/wishlist/:productId', (req) => {
  db().storeWishlist = db().storeWishlist.filter((w) => w.productId !== req.params['productId']);
  save();
  return undefined;
});

// ——————————————————————————————————————————— الإشعارات

/** الجرس واحد في كل الأقسام: لوحة الإدارة تعرض أحداثها، ولوحة التاجر أحداثه، والمتجر أحداث المشتري */
function audienceNow(): StoreNotification['audience'] {
  const path = typeof window === 'undefined' ? '/' : window.location.pathname;
  if (path.startsWith('/admin')) return 'admin';
  if (path.startsWith('/vendor')) return 'vendor';
  return 'buyer';
}

const notificationView = (n: StoreNotification, lang: Lang) => ({
  id: n.id,
  code: n.code,
  body: tr(lang, n.bodyAr, n.bodyEn),
  link: n.link,
  readAt: n.readAt,
  createdAt: n.createdAt,
});

get('/me/notifications', (req) => {
  const audience = audienceNow();
  const mine = db()
    .storeNotifications.filter((n) => n.audience === audience)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const codes = (req.query.get('codes') ?? '').split(',').filter(Boolean);
  const unreadOnly = req.query.get('unread') === '1' || req.query.get('unread') === 'true';
  const shown = mine.filter((n) => (!codes.length || codes.includes(n.code)) && (!unreadOnly || !n.readAt));
  const limit = Math.max(1, Math.min(100, Number(req.query.get('limit')) || 30));
  const before = req.query.get('before');
  const start = before ? shown.findIndex((n) => n.id === before) + 1 : 0;
  const page = shown.slice(start, start + limit);
  const counts: Record<string, number> = {};
  for (const n of mine) counts[n.code] = (counts[n.code] ?? 0) + 1;
  return {
    unread: mine.filter((n) => !n.readAt).length,
    items: page.map((n) => notificationView(n, req.lang)),
    nextCursor: start + limit < shown.length ? (page.at(-1)?.id ?? null) : null,
    total: shown.length,
    ...(req.query.get('counts') ? { counts } : {}),
  };
});

post('/me/notifications/read', () => {
  const audience = audienceNow();
  const at = nowIso();
  for (const n of db().storeNotifications) if (n.audience === audience && !n.readAt) n.readAt = at;
  save();
  return { ok: true };
});

post('/me/notifications/:id/read', (req) => {
  const n = db().storeNotifications.find((x) => x.id === req.params['id']);
  if (n && !n.readAt) {
    n.readAt = nowIso();
    save();
  }
  return { ok: true };
});

const PREFS: { key: string; labelAr: string; noteAr: string }[] = [
  { key: 'orders', labelAr: 'الطلبات الجديدة وتغيّر حالاتها', noteAr: 'بريد عند كل طلب جديد أو إلغاء.' },
  { key: 'messages', labelAr: 'رسائل المشترين', noteAr: 'بريد حين يسألك مشترٍ عن منتج أو طلب.' },
  { key: 'disputes', labelAr: 'النزاعات', noteAr: 'بريد عند فتح نزاع أو رسالة جديدة فيه.' },
  { key: 'payouts', labelAr: 'التحويلات والسحب', noteAr: 'بريد حين يُنفَّذ تحويل رصيدك أو يُرفض.' },
  { key: 'low_stock', labelAr: 'المخزون المنخفض', noteAr: 'بريد يومي بالمنتجات القريبة من النفاد.' },
  { key: 'marketing', labelAr: 'عروض بسطة والحملات', noteAr: 'دعوات المشاركة في الحملات والعروض.' },
];
const prefsView = () => ({ items: PREFS.map((p) => ({ ...p, email: me().emailPrefs[p.key] ?? true })) });

get('/me/notifications/prefs', () => prefsView());
put('/me/notifications/prefs', (req) => {
  const prefs = (req.body?.['prefs'] ?? {}) as Record<string, unknown>;
  for (const [k, v] of Object.entries(prefs)) if (typeof v === 'boolean') me().emailPrefs[k] = v;
  save();
  return prefsView();
});

// ——————————————————————————————————————————— المحادثات

function contextOf(c: StoreConversation, lang: Lang) {
  if (c.context.kind === 'product') {
    const p = productById(c.context.productId);
    return { kind: 'product' as const, label: p ? nameOf(p, lang) : '—', ...(p ? { productSlug: p.slug } : {}) };
  }
  if (c.context.kind === 'order') {
    const found = findSub(c.context.subOrderId);
    const subNo = found ? subNumber(found.order, found.sub) : c.context.orderNumber;
    return {
      kind: 'order' as const,
      label: tr(lang, `الطلب ${subNo}`, `Order ${subNo}`),
      orderNumber: c.context.orderNumber,
      subOrderNumber: subNo,
      subOrderId: c.context.subOrderId,
    };
  }
  return { kind: 'general' as const, label: tr(lang, 'استفسار عام', 'General question') };
}

const shopRef = (shopId: string) => {
  const s = shopById(shopId)!;
  return { nameAr: s.nameAr, nameEn: s.nameEn, slug: s.slug };
};

function conversationRow(c: StoreConversation, lang: Lang) {
  const last = c.messages.at(-1)!;
  return {
    id: c.id,
    shop: shopRef(c.shopId),
    context: contextOf(c, lang),
    lastPreview: last.body.slice(0, 140),
    lastMessageAt: last.createdAt,
    lastSenderSide: last.side,
    unread: last.side === 'vendor' && (!c.customerReadAt || c.customerReadAt < last.createdAt),
  };
}

get('/me/conversations', (req) => {
  const term = req.query.get('search') ?? '';
  const rows = db()
    .storeConversations.filter((c) => c.messages.length)
    .map((c) => conversationRow(c, req.lang))
    .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
  const hits = rows.filter((r) => textMatches(term, r.shop.nameAr, r.shop.nameEn, r.context.label, r.lastPreview));
  const out = paginate(hits, req, 20);
  return { ...out, unread: rows.filter((r) => r.unread).length, all: rows.length };
});

const conversationById = (id: string | undefined) => db().storeConversations.find((c) => c.id === id);

get('/me/conversations/:id', (req) => {
  const c = conversationById(req.params['id']);
  if (!c) return fail(404, tr(req.lang, 'المحادثة غير موجودة.', 'Conversation not found.'), 'NOT_FOUND');
  c.customerReadAt = nowIso();
  save();
  return {
    id: c.id,
    shop: shopRef(c.shopId),
    context: contextOf(c, req.lang),
    messages: c.messages.map((m) => ({ id: m.id, side: m.side, mine: m.side === 'customer', body: m.body, createdAt: m.createdAt })),
  };
});

const MESSAGE_MAX = 1000;

post('/me/conversations', (req) => {
  const body = String(req.body?.['body'] ?? '').trim();
  if (body.length < 2) return fail(400, tr(req.lang, 'اكتب رسالتك.', 'Write your message.'));
  let shopId: string;
  let context: StoreConversation['context'];
  const productId = req.body?.['productId'];
  const orderNumber = req.body?.['orderNumber'];
  if (typeof productId === 'string') {
    const p = productById(productId);
    if (!p) return fail(404, tr(req.lang, 'المنتج غير موجود.', 'Product not found.'), 'NOT_FOUND');
    shopId = p.vendorId;
    context = { kind: 'product', productId };
  } else if (typeof orderNumber === 'string') {
    const found = findSub(orderNumber);
    if (!found) return noOrder(req.lang);
    shopId = found.sub.vendorId;
    context = { kind: 'order', orderNumber: found.order.number, subOrderId: found.sub.id };
  } else {
    return fail(400, tr(req.lang, 'لا سياق للرسالة.', 'Missing message context.'));
  }
  const same = db().storeConversations.find((c) => c.shopId === shopId && JSON.stringify(c.context) === JSON.stringify(context));
  const at = nowIso();
  const message = { id: newId(), side: 'customer' as const, body: body.slice(0, MESSAGE_MAX), createdAt: at };
  if (same) {
    same.messages.push(message);
    same.customerReadAt = at;
  } else {
    db().storeConversations.unshift({ id: newId(), shopId, context, messages: [message], customerReadAt: at });
  }
  const conv = same ?? db().storeConversations[0]!;
  pushNotification('message_to_vendor', `رسالة جديدة من ${me().fullName}.`, `New message from ${me().fullName}.`, '/vendor/messages', 'vendor');
  save();
  return { id: conv.id };
});

post('/me/conversations/:id/messages', (req) => {
  const c = conversationById(req.params['id']);
  if (!c) return fail(404, tr(req.lang, 'المحادثة غير موجودة.', 'Conversation not found.'), 'NOT_FOUND');
  const body = String(req.body?.['body'] ?? '').trim();
  if (!body) return fail(400, tr(req.lang, 'اكتب رسالتك.', 'Write your message.'));
  const m = { id: newId(), side: 'customer' as const, body: body.slice(0, MESSAGE_MAX), createdAt: nowIso() };
  c.messages.push(m);
  c.customerReadAt = m.createdAt;
  save();
  return { ...m, mine: true };
});

// ——————————————————————————————————————————— النزاعات

function disputeSub(d: StoreDispute) {
  const found = findSub(d.subOrderId);
  const shop = found ? shopById(found.sub.vendorId) : undefined;
  return {
    id: d.subOrderId,
    subOrderNumber: found ? subNumber(found.order, found.sub) : '—',
    status: found?.sub.status ?? 'delivered',
    vendor: { nameAr: shop?.nameAr ?? '—', nameEn: shop?.nameEn ?? null },
    order: { orderNumber: found?.order.number ?? '—' },
  };
}

const disputeView = (d: StoreDispute) => ({
  id: d.id,
  reasonCode: d.reasonCode,
  status: d.status,
  createdAt: d.createdAt,
  resolution: d.resolution,
  messages: d.messages,
  subOrder: disputeSub(d),
});

get('/me/disputes', (req) => {
  const term = req.query.get('search') ?? '';
  const rows = db()
    .storeDisputes.slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((d) => ({ ...disputeView(d), _count: { messages: d.messages.length } }))
    .filter((r) => textMatches(term, r.subOrder.subOrderNumber, r.subOrder.vendor.nameAr, r.subOrder.vendor.nameEn));
  return paginate(rows, req, 20);
});

const disputeById = (id: string | undefined) => db().storeDisputes.find((d) => d.id === id);
const noDispute = (lang: Lang) => fail(404, tr(lang, 'النزاع غير موجود.', 'Dispute not found.'), 'NOT_FOUND');

get('/me/disputes/:id', (req) => {
  const d = disputeById(req.params['id']);
  return d ? disputeView(d) : noDispute(req.lang);
});

post('/me/disputes', (req) => {
  const subOrderId = String(req.body?.['subOrderId'] ?? '');
  const found = findSub(subOrderId);
  if (!found) return noOrder(req.lang);
  const message = String(req.body?.['message'] ?? '').trim();
  if (message.length < 2) return fail(400, tr(req.lang, 'اشرح المشكلة في سطر على الأقل.', 'Describe the problem in at least one line.'));
  const reasonCode = String(req.body?.['reasonCode'] ?? 'other');
  const at = nowIso();
  const d: StoreDispute = {
    id: newId(),
    subOrderId: found.sub.id,
    reasonCode,
    status: reasonCode === 'refund_missing' ? 'escalated' : 'open',
    createdAt: at,
    resolution: null,
    messages: [{ id: newId(), senderRole: 'customer', body: message, createdAt: at }],
  };
  db().storeDisputes.unshift(d);
  pushNotification(
    'vendor_dispute_opened',
    `نزاع جديد على الطلب ${subNumber(found.order, found.sub)}.`,
    `New dispute on order ${subNumber(found.order, found.sub)}.`,
    '/vendor/disputes',
    'vendor',
  );
  save();
  return disputeView(d);
});

post('/me/disputes/:id/messages', (req) => {
  const d = disputeById(req.params['id']);
  if (!d) return noDispute(req.lang);
  const body = String(req.body?.['body'] ?? '').trim();
  if (!body) return fail(400, tr(req.lang, 'اكتب رسالتك.', 'Write your message.'));
  d.messages.push({ id: newId(), senderRole: 'customer', body, createdAt: nowIso() });
  save();
  return disputeView(d);
});

post('/me/disputes/:id/escalate', (req) => {
  const d = disputeById(req.params['id']);
  if (!d) return noDispute(req.lang);
  if (d.status !== 'open') return conflict(req.lang);
  d.status = 'escalated';
  pushNotification('admin_dispute_escalated', 'نزاع مصعَّد جديد ينتظر الحسم.', 'A new escalated dispute awaits a decision.', '/admin/disputes', 'admin');
  save();
  return disputeView(d);
});

post('/me/disputes/:id/withdraw', (req) => {
  const d = disputeById(req.params['id']);
  if (!d) return noDispute(req.lang);
  if (d.status !== 'open' && d.status !== 'escalated') return conflict(req.lang);
  d.status = 'withdrawn';
  save();
  return disputeView(d);
});
