import { labelOf, STATUS_LABEL } from '@/lib/orders';
import { fail, get, post, textFile, type MockRequest } from '../core';
import { categoryById, convert, customerById, imageUrls, matches, optionsOf, productById, shopById, upload, variantLabel, variantOf } from '../helpers';
import { daysAgo, NOW, type Order, type Product, type Review, type Shop, type SubOrder, type SubStatus } from '../seed';
import type { AdminApplicant, AdminDispute, AdminRefund, AdminReturn, AdminVendorDoc, AdminVendorMeta } from '../seed/admin-ops';
import { db, newId, nowIso, save } from '../store';

/**
 * معالجات «admin-ops» الوهمية — نصف العمليات من لوحة الإدارة: اللوحة، والمتاجر ووثائقها
 * وحساباتها البنكية، والمنتجات، والطلبات، والتحويلات، والسحوبات، والنزاعات، والمرتجعات،
 * والعملاء، والتقييمات. كل إجراء يغيّر الحالة المعروضة وحدها: لا دفتر ولا عمولات ولا مال حقيقي.
 *
 * Mock handlers for the admin OPERATIONS half (dashboard, vendors, products, orders, transfers,
 * payouts, disputes, returns, customers, reviews). Visual state changes only.
 */

type Lang = 'ar' | 'en';
const tr = (req: MockRequest, ar: string, en: string): string => (req.lang === 'en' ? en : ar);
const notFound = (req: MockRequest) => fail(404, tr(req, 'غير موجود.', 'Not found.'), 'NOT_FOUND');
const HOUR = 3_600_000;
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

// ——— الترقيم والترتيب ———

/** صفحة من القائمة: `offset` إن أُرسل، وإلا `page` — بحجم `limit`/`pageSize` */
function pageOf<T>(items: T[], req: MockRequest, defaultSize = 50): { items: T[]; total: number; page: number; pageSize: number } {
  const size = Math.max(1, Math.min(200, Number(req.query.get('limit') ?? req.query.get('pageSize')) || defaultSize));
  const offsetParam = req.query.get('offset');
  const page = Math.max(1, Number(req.query.get('page')) || 1);
  const start = offsetParam !== null ? Math.max(0, Number(offsetParam) || 0) : (page - 1) * size;
  return { items: items.slice(start, start + size), total: items.length, page, pageSize: size };
}

/** الأحدث أولاً إلا إن طُلب `sort=oldest` (أو كان الافتراضي الأقدم) */
function sorted<T>(items: T[], req: MockRequest, at: (x: T) => string | null, fallback: 'newest' | 'oldest' = 'newest'): T[] {
  const order = req.query.get('sort') === 'oldest' || (req.query.get('sort') === null && fallback === 'oldest') ? 1 : -1;
  return [...items].sort((a, b) => order * ((at(a) ?? '').localeCompare(at(b) ?? '')));
}

const searchOf = (req: MockRequest): string | null => req.query.get('search') ?? req.query.get('q');

// ——— الطلبات ———

function findSub(id: string): { order: Order; sub: SubOrder; index: number } | undefined {
  for (const order of db().orders) {
    const index = order.subOrders.findIndex((s) => s.id === id);
    if (index >= 0) return { order, sub: order.subOrders[index]!, index };
  }
  return undefined;
}

const subNumber = (order: Order, index: number): string => `${order.number}-${index + 1}`;
const shopCurrency = (vendorId: string): string => shopById(vendorId)?.currency ?? 'JOD';
const itemsMinor = (sub: SubOrder): number => sub.items.reduce((n, i) => n + i.qty * i.unitMinor, 0);
const subTotalMinor = (sub: SubOrder): number => itemsMinor(sub) + sub.shippingMinor;

function grandTotal(order: Order): number {
  const sum = order.subOrders.reduce((n, s) => n + convert(subTotalMinor(s), shopCurrency(s.vendorId), order.currency), 0);
  return Math.max(0, sum - order.discountMinor);
}

const CLOSED: SubStatus[] = ['rejected_by_vendor', 'canceled_by_customer', 'canceled_by_admin', 'refunded', 'returned'];
const CANCELABLE: SubStatus[] = ['awaiting_vendor', 'accepted', 'preparing', 'ready_to_ship'];

function parentStatus(order: Order): string {
  if (order.paymentStatus === 'awaiting_transfer') return 'pending_payment';
  if (order.paymentStatus === 'refunded') return 'refunded';
  const st = order.subOrders.map((s) => s.status);
  if (st.every((s) => CLOSED.includes(s))) return 'canceled';
  if (st.every((s) => s === 'completed')) return 'completed';
  if (st.some((s) => s === 'completed') && st.every((s) => s === 'completed' || CLOSED.includes(s))) return 'partially_completed';
  return 'processing';
}

/** موعد انقضاء مهلة القبول (48 ساعة) — وما انقضى في البذرة يُعرض قريباً كي يظهر الطابور */
function acceptBy(order: Order, sub: SubOrder, index: number): string | null {
  if (sub.status !== 'awaiting_vendor') return null;
  const base = new Date(order.createdAt).getTime() + 48 * HOUR;
  return new Date(base > NOW ? base : NOW + (4 + index * 3) * HOUR).toISOString();
}
const acceptanceDue = (at: string | null): boolean => at !== null && new Date(at).getTime() - Date.now() < 12 * HOUR;

const customerName = (id: string, lang: Lang): string | null => {
  const c = customerById(id);
  return c ? (lang === 'en' ? c.nameEn : c.nameAr) : null;
};

const vendorRef = (vendorId: string) => {
  const s = shopById(vendorId);
  return { id: vendorId, slug: s?.slug ?? '', nameAr: s?.nameAr ?? '—', nameEn: s?.nameEn ?? null };
};

function orderRow(order: Order, lang: Lang) {
  const c = customerById(order.customerId);
  return {
    orderNumber: order.number,
    status: parentStatus(order),
    currency: order.currency,
    grandTotalMinorUnits: String(grandTotal(order)),
    placedAt: order.createdAt,
    guestEmail: null,
    customer: c ? { fullName: lang === 'en' ? c.nameEn : c.nameAr, email: c.email } : null,
    payment: { status: order.paymentStatus },
    subOrders: order.subOrders.map((s, i) => {
      const by = acceptBy(order, s, i);
      const v = vendorRef(s.vendorId);
      return { id: s.id, subOrderNumber: subNumber(order, i), status: s.status, vendor: { nameAr: v.nameAr, nameEn: v.nameEn }, acceptBy: by, acceptanceDue: acceptanceDue(by) };
    }),
  };
}

function subView(order: Order, sub: SubOrder, index: number, lang: Lang) {
  const currency = shopCurrency(sub.vendorId);
  const delivered = sub.history.find((h) => h.status === 'delivered');
  const shipped = sub.history.find((h) => h.status === 'shipped');
  const canceled = [...sub.history].reverse().find((h) => CLOSED.includes(h.status) && h.reason);
  const actions: SubStatus[] = [];
  if (CANCELABLE.includes(sub.status)) actions.push('canceled_by_admin');
  if (sub.status === 'return_requested') actions.push('returned');
  return {
    id: sub.id,
    number: subNumber(order, index),
    status: sub.status,
    statusLabel: labelOf(sub.status, lang),
    actions,
    currency,
    totalMinorUnits: String(subTotalMinor(sub)),
    shippingMinorUnits: String(sub.shippingMinor),
    placedAt: order.createdAt,
    deliveredAt: delivered?.at ?? null,
    cancelReason: canceled?.reason ?? null,
    vendor: vendorRef(sub.vendorId),
    items: sub.items.map((it) => {
      const found = variantOf(it.variantId);
      const product = found?.product ?? productById(it.productId);
      const line = String(it.qty * it.unitMinor);
      return {
        id: it.id,
        productId: it.productId,
        productNameSnapshotAr: product?.nameAr ?? '—',
        productNameSnapshotEn: product?.nameEn ?? null,
        variantLabelSnapshot: found ? variantLabel(found.variant, 'ar') : null,
        skuSnapshot: found?.variant.sku ?? '',
        unitPriceMinorUnits: String(it.unitMinor),
        qty: it.qty,
        refundedQty: 0,
        returnedQty: sub.status === 'returned' ? it.qty : 0,
        lineSubtotalMinorUnits: line,
        lineTotalMinorUnits: line,
        review: null,
      };
    }),
    history: sub.history.map((h, i) => ({
      fromStatus: i ? sub.history[i - 1]!.status : null,
      toStatus: h.status,
      toLabel: STATUS_LABEL[h.status],
      actorRole: h.actor === 'vendor' ? 'vendor_owner' : h.actor,
      reason: h.reason ?? null,
      createdAt: h.at,
    })),
    shipment: sub.trackingNumber
      ? {
          carrierCode: 'aramex',
          trackingNumber: sub.trackingNumber,
          status: delivered ? 'delivered' : 'in_transit',
          shippedAt: shipped?.at ?? null,
          deliveredAt: delivered?.at ?? null,
          events: [],
        }
      : null,
    returns: db()
      .adminReturns.filter((r) => r.subOrderId === sub.id)
      .map((r) => ({ id: r.id, itemsJson: r.items, reasonCode: r.reasonCode, description: r.description, status: r.status, requestedAt: r.requestedAt, resolvedAt: null, resolutionNote: null })),
    refunds: db()
      .adminRefunds.filter((r) => r.subOrderId === sub.id)
      .map((r) => ({ id: r.id, amountMinorUnits: String(r.amountMinor), reason: r.reason, status: r.status, transferReference: r.reference, createdAt: r.createdAt })),
    disputes: db()
      .adminDisputes.filter((d) => d.subOrderId === sub.id)
      .map((d) => ({ id: d.id, reasonCode: d.reasonCode, status: d.status, createdAt: d.createdAt })),
  };
}

/** يضيف خطوة إلى مسار الطلب الفرعي بفاعل الإدارة */
function moveSub(sub: SubOrder, to: SubStatus, reason?: string): void {
  sub.status = to;
  sub.history.push({ status: to, at: nowIso(), actor: 'admin', ...(reason ? { reason } : {}) });
}

function buyerOf(order: Order) {
  const c = customerById(order.customerId);
  return { name: c?.nameAr ?? order.address.fullName, email: c?.email ?? '', phone: c?.phone ?? order.address.phone };
}

/** ردّ جديد لطلب فرعي ألغته الإدارة أو استُلم مرتجعه — «بانتظار التحويل» لما دُفع بتحويل */
function addRefund(order: Order, sub: SubOrder, index: number, reason: string, amountMinor = subTotalMinor(sub)): void {
  const paid = order.paymentStatus === 'captured' || order.paymentStatus === 'partially_refunded';
  if (!paid) return;
  const transfer = db().adminTransfers.find((t) => t.orderNumber === order.number);
  const refund: AdminRefund = {
    id: newId(),
    subOrderId: sub.id,
    orderNumber: order.number,
    subOrderNumber: subNumber(order, index),
    vendorId: sub.vendorId,
    amountMinor: convert(amountMinor, shopCurrency(sub.vendorId), order.currency),
    currency: order.currency,
    vendorChargeMinor: Math.round(amountMinor * 0.9),
    vendorNegativeMinor: null,
    reason,
    createdAt: nowIso(),
    status: order.paymentMethod === 'bank_transfer' ? 'awaiting_transfer' : 'succeeded',
    reference: order.paymentMethod === 'bank_transfer' ? null : 'COD',
    buyer: buyerOf(order),
    paidWith: { reference: transfer?.reference ?? null, note: transfer?.note ?? null },
  };
  db().adminRefunds.unshift(refund);
}

get('/admin/orders', (req) => {
  const status = req.query.get('status');
  const due = req.query.get('due') === 'acceptance';
  const q = searchOf(req);
  const rows = db().orders.filter((o) => {
    if (status && parentStatus(o) !== status) return false;
    if (due && !o.subOrders.some((s, i) => acceptanceDue(acceptBy(o, s, i)))) return false;
    const c = customerById(o.customerId);
    return matches(q, o.number, c?.email, c?.nameAr, c?.nameEn, ...o.subOrders.flatMap((s) => [shopById(s.vendorId)?.nameAr, shopById(s.vendorId)?.nameEn]));
  });
  const page = pageOf(sorted(rows, req, (o) => o.createdAt), req, 50);
  return { ...page, items: page.items.map((o) => orderRow(o, req.lang)) };
});

get('/admin/orders/:number', (req) => {
  const order = db().orders.find((o) => o.number === req.params.number);
  if (!order) return notFound(req);
  return {
    number: order.number,
    status: parentStatus(order),
    currency: order.currency,
    grandTotalMinorUnits: String(grandTotal(order)),
    paymentStatus: order.paymentStatus,
    stores: order.subOrders.map((s, i) => subView(order, s, i, req.lang)),
  };
});

post('/admin/orders/stores/:id/cancel', (req) => {
  const found = findSub(req.params.id!);
  if (!found) return notFound(req);
  const reason = str(req.body?.reason).trim();
  if (!reason) return fail(400, tr(req, 'اكتب سبب الإلغاء.', 'Write the cancellation reason.'));
  if (!CANCELABLE.includes(found.sub.status)) return fail(409, tr(req, 'لا يُلغى بعد الشحن.', 'It cannot be canceled after shipping.'));
  moveSub(found.sub, 'canceled_by_admin', reason);
  addRefund(found.order, found.sub, found.index, `${tr(req, 'ألغته الإدارة', 'Canceled by admin')}: ${reason}`);
  save();
  return subView(found.order, found.sub, found.index, req.lang);
});

post('/admin/orders/stores/:id/transition', (req) => {
  const found = findSub(req.params.id!);
  if (!found) return notFound(req);
  const to = str(req.body?.to) as SubStatus;
  if (!(to in STATUS_LABEL)) return fail(400, tr(req, 'حالة غير معروفة.', 'Unknown status.'));
  const returnId = str(req.body?.returnRequestId);
  moveSub(found.sub, to, str(req.body?.reason) || undefined);
  if (returnId) {
    const ret = db().adminReturns.find((r) => r.id === returnId);
    if (ret) {
      ret.status = 'received';
      const qty = new Map(ret.items.map((i) => [i.orderItemId, i.qty]));
      const amount = found.sub.items.reduce((n, it) => n + (qty.get(it.id) ?? 0) * it.unitMinor, 0);
      addRefund(found.order, found.sub, found.index, tr(req, 'مرتجع استلمته الإدارة', 'Return received by admin'), amount || itemsMinor(found.sub));
    }
  }
  save();
  return subView(found.order, found.sub, found.index, req.lang);
});

// ——— المتاجر ———

interface VendorRec {
  id: string;
  slug: string;
  nameAr: string;
  nameEn: string;
  country: string;
  currency: string;
  status: Shop['status'];
  ownerEmail: string;
  businessType: string;
  descriptionAr: string;
  shippingPolicyAr: string;
  returnPolicyAr: string;
}

const fromShop = (s: Shop): VendorRec => ({
  id: s.id,
  slug: s.slug,
  nameAr: s.nameAr,
  nameEn: s.nameEn,
  country: s.country,
  currency: s.currency,
  status: s.status,
  ownerEmail: s.owner.email,
  businessType: s.businessType,
  descriptionAr: s.descriptionAr,
  shippingPolicyAr: s.shippingPolicyAr,
  returnPolicyAr: s.returnPolicyAr,
});
const fromApplicant = (a: AdminApplicant): VendorRec => ({ ...a });

const allVendors = (): VendorRec[] => [...db().shops.map(fromShop), ...db().adminApplicants.map(fromApplicant)];
const vendorRec = (id: string): VendorRec | undefined => allVendors().find((v) => v.id === id);

/** الحالة على السجل نفسه: المتجر المشترك (فيختفي من السوق أو يظهر) أو طلب المتجر الجديد */
function setVendorStatus(id: string, status: Shop['status']): void {
  const shop = shopById(id);
  if (shop) shop.status = status;
  const applicant = db().adminApplicants.find((a) => a.id === id);
  if (applicant) applicant.status = status;
}

function metaOf(vendorId: string): AdminVendorMeta {
  let m = db().adminVendorMeta.find((x) => x.vendorId === vendorId);
  if (!m) {
    m = { vendorId, submittedAt: null, approvedAt: null, rejectionReason: null, suspendReason: null };
    db().adminVendorMeta.push(m);
  }
  return m;
}

const docsOf = (vendorId: string): AdminVendorDoc[] => db().adminVendorDocs.filter((d) => d.vendorId === vendorId);

const DOC_LABEL: Record<AdminVendorDoc['type'], string> = {
  commercial_register: 'السجل التجاري',
  national_id: 'الهوية الشخصية',
  tax_card: 'الشهادة الضريبية',
  bank_proof: 'إثبات الحساب البنكي',
};

const docView = (d: AdminVendorDoc) => ({
  type: d.type,
  label: DOC_LABEL[d.type],
  uploaded: d.status !== 'missing',
  status: d.status,
  rejectReason: d.rejectReason,
  originalName: d.originalName,
  sizeBytes: d.sizeBytes,
  uploadedAt: d.uploadedAt,
  downloadPath: d.status !== 'missing' ? `/admin/vendors/${d.vendorId}/documents/${d.id}` : null,
});

function vendorRow(v: VendorRec) {
  const m = metaOf(v.id);
  const docs = docsOf(v.id);
  return {
    id: v.id,
    nameAr: v.nameAr,
    nameEn: v.nameEn,
    slug: v.slug,
    country: v.country,
    status: v.status,
    submittedAt: m.submittedAt,
    waitingHours: v.status === 'in_review' && m.submittedAt ? Math.max(0, Math.floor((Date.now() - new Date(m.submittedAt).getTime()) / HOUR)) : null,
    documentsAccepted: docs.filter((d) => d.status === 'accepted').length,
    documentsTotal: docs.length,
  };
}

function vendorDetail(v: VendorRec, lang: Lang) {
  const m = metaOf(v.id);
  return {
    id: v.id,
    slug: v.slug,
    nameAr: v.nameAr,
    nameEn: v.nameEn,
    country: v.country,
    businessType: v.businessType === 'company' ? (lang === 'en' ? 'Company' : 'شركة') : v.businessType === 'individual' ? (lang === 'en' ? 'Individual' : 'فرد') : v.businessType,
    status: v.status,
    rejectionReason: v.status === 'rejected' || v.status === 'in_review' ? m.rejectionReason : null,
    submittedAt: m.submittedAt,
    approvedAt: m.approvedAt,
    settlementCurrency: v.currency,
    descriptionAr: v.descriptionAr || null,
    shippingPolicyAr: v.shippingPolicyAr || null,
    returnPolicyAr: v.returnPolicyAr || null,
    documents: docsOf(v.id).map(docView),
  };
}

get('/admin/vendors', (req) => {
  const status = req.query.get('status');
  const q = searchOf(req);
  const rows = allVendors()
    .filter((v) => (!status || v.status === status) && matches(q, v.nameAr, v.nameEn, v.slug, v.ownerEmail))
    .map(vendorRow);
  // الطابور بالأقدم أولاً — من انتظر أطول يُراجَع أولاً
  return pageOf(sorted(rows, req, (v) => v.submittedAt, 'oldest'), req, 100);
});

get('/admin/vendors/:id', (req) => {
  const v = vendorRec(req.params.id!);
  return v ? vendorDetail(v, req.lang) : notFound(req);
});

/** الوثيقة نفسها: صورة SVG بسيطة تحمل اسمها — لا ملف حقيقي في نسخة العرض */
get('/admin/vendors/:id/documents/:docId', (req) => {
  const d = db().adminVendorDocs.find((x) => x.id === req.params.docId && x.vendorId === req.params.id);
  const v = vendorRec(req.params.id!);
  if (!d || !v || d.status === 'missing') return notFound(req);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="620" height="820" viewBox="0 0 620 820"><rect width="620" height="820" fill="#f7f1e8"/><rect x="40" y="40" width="540" height="740" rx="12" fill="#fff" stroke="#8C2F46" stroke-width="3"/><text x="310" y="140" font-family="sans-serif" font-size="34" text-anchor="middle" fill="#8C2F46">${DOC_LABEL[d.type]}</text><text x="310" y="200" font-family="sans-serif" font-size="24" text-anchor="middle" fill="#333">${v.nameAr} — ${v.nameEn}</text><text x="310" y="250" font-family="monospace" font-size="18" text-anchor="middle" fill="#666">${d.originalName ?? ''}</text><text x="310" y="700" font-family="sans-serif" font-size="20" text-anchor="middle" fill="#999">نسخة عرض — وثيقة وهمية · Demo document</text></svg>`;
  return textFile(svg, 'image/svg+xml');
});

post('/admin/vendors/:id/documents/:docId/decision', (req) => {
  const d = db().adminVendorDocs.find((x) => x.id === req.params.docId && x.vendorId === req.params.id);
  if (!d) return notFound(req);
  const accept = req.body?.accept === true;
  const reason = str(req.body?.reason).trim();
  if (!accept && !reason) return fail(400, tr(req, 'اكتب سبب الرفض.', 'Write the rejection reason.'));
  d.status = accept ? 'accepted' : 'rejected';
  d.rejectReason = accept ? null : reason;
  save();
  return docView(d);
});

get('/admin/vendors/:id/bank-accounts', (req) => ({
  items: db()
    .adminBankAccounts.filter((b) => b.vendorId === req.params.id)
    .sort((a, b) => Number(b.isDefault) - Number(a.isDefault))
    .map((b) => ({ id: b.id, holderName: b.holderName, bankName: b.bankName, iban: b.iban, swift: b.swift, isDefault: b.isDefault, verified: b.verified, createdAt: b.createdAt })),
}));

post('/admin/vendors/:id/bank-accounts/:bankId/verify', (req) => {
  const b = db().adminBankAccounts.find((x) => x.id === req.params.bankId && x.vendorId === req.params.id);
  if (!b) return notFound(req);
  b.verified = true;
  save();
  return { ok: true };
});

/** قرار الإدارة على المتجر: approve · reject · suspend · reinstate · ban */
post('/admin/vendors/:id/:action', (req) => {
  const v = vendorRec(req.params.id!);
  if (!v) return notFound(req);
  const m = metaOf(v.id);
  const reason = str(req.body?.reason).trim();
  const needsReason = (): boolean => !reason;
  switch (req.params.action) {
    case 'approve':
      setVendorStatus(v.id, 'approved');
      m.approvedAt = nowIso();
      m.rejectionReason = null;
      for (const d of docsOf(v.id)) if (d.status === 'pending') d.status = 'accepted';
      for (const b of db().adminBankAccounts) if (b.vendorId === v.id && b.isDefault) b.verified = true;
      break;
    case 'reject':
      if (needsReason()) return fail(400, tr(req, 'اكتب سبب الرفض.', 'Write the rejection reason.'));
      setVendorStatus(v.id, 'rejected');
      m.rejectionReason = reason;
      break;
    case 'suspend':
      if (needsReason()) return fail(400, tr(req, 'اكتب سبب التعليق.', 'Write the suspension reason.'));
      setVendorStatus(v.id, 'suspended');
      m.suspendReason = reason;
      break;
    case 'reinstate':
      setVendorStatus(v.id, 'approved');
      m.suspendReason = null;
      break;
    case 'ban':
      setVendorStatus(v.id, 'banned');
      break;
    default:
      return notFound(req);
  }
  save();
  return vendorDetail(vendorRec(v.id)!, req.lang);
});

// ——— المنتجات ———

const adminProductStatus = (p: Product): string => (p.blocked ? 'rejected' : p.status);

get('/admin/products', (req) => {
  const status = req.query.get('status');
  const q = searchOf(req);
  const rows = db().products.filter((p) => {
    if (status && adminProductStatus(p) !== status) return false;
    const s = shopById(p.vendorId);
    return matches(q, p.nameAr, p.nameEn, s?.nameAr, s?.nameEn);
  });
  const page = pageOf(sorted(rows, req, (p) => p.updatedAt), req, 100);
  return {
    ...page,
    items: page.items.map((p) => {
      const s = shopById(p.vendorId);
      const cat = categoryById(p.categoryId);
      const cheapest = p.variants.length ? Math.min(...p.variants.map((v) => v.priceMinor)) : null;
      return {
        id: p.id,
        nameAr: p.nameAr,
        nameEn: p.nameEn,
        status: adminProductStatus(p),
        rejectReason: p.blocked ? (db().adminProductReasons[p.id] ?? null) : null,
        vendor: { id: p.vendorId, nameAr: s?.nameAr ?? '—', nameEn: s?.nameEn ?? null, status: s?.status ?? 'approved' },
        vendorCategoryNameAr: cat?.nameAr ?? null,
        vendorCategoryNameEn: cat?.nameEn ?? null,
        variantCount: p.variants.length,
        priceFrom: cheapest === null ? null : { minorUnits: String(cheapest), currency: s?.currency ?? 'JOD' },
        thumbnail: upload(p.imageKey),
        updatedAt: p.updatedAt,
      };
    }),
  };
});

function productDetail(p: Product) {
  const currency = shopCurrency(p.vendorId);
  const cat = categoryById(p.categoryId);
  return {
    id: p.id,
    nameAr: p.nameAr,
    status: adminProductStatus(p),
    rejectReason: p.blocked ? (db().adminProductReasons[p.id] ?? null) : null,
    descriptionAr: p.descriptionAr,
    vendorCategory: cat ? { nameAr: cat.nameAr } : null,
    currency,
    attributes: [
      { attributeId: 'demo-handmade', nameAr: 'صناعة يدوية', valueAr: null, number: null, boolean: true },
      { attributeId: 'demo-origin', nameAr: 'بلد الصنع', valueAr: 'الأردن', number: null, boolean: null },
    ],
    variants: p.variants.map((v) => ({
      id: v.id,
      sku: v.sku,
      options: optionsOf(v).map((o) => ({ nameAr: o.attribute.nameAr, valueAr: o.value.valueAr })),
      price: { minorUnits: String(v.priceMinor), currency },
      isActive: true,
      stock: { available: Math.max(0, v.stock - v.reserved) },
    })),
    images: [{ id: `${p.id}-img`, altAr: p.nameAr, urls: imageUrls(p.imageKey) }],
  };
}

get('/admin/products/:id', (req) => {
  const p = productById(req.params.id!);
  return p ? productDetail(p) : notFound(req);
});

/** الإيقاف يضع `blocked` على المنتج المشترك — فيختفي من السوق فوراً */
post('/admin/products/:id/reject', (req) => {
  const p = productById(req.params.id!);
  if (!p) return notFound(req);
  const reason = str(req.body?.reason).trim();
  if (!reason) return fail(400, tr(req, 'اكتب سبب الإيقاف.', 'Write the takedown reason.'));
  p.blocked = true;
  p.updatedAt = nowIso();
  db().adminProductReasons[p.id] = reason;
  save();
  return productDetail(p);
});

const unblock = (req: MockRequest) => {
  const p = productById(req.params.id!);
  if (!p) return notFound(req);
  p.blocked = false;
  p.updatedAt = nowIso();
  delete db().adminProductReasons[p.id];
  save();
  return productDetail(p);
};
post('/admin/products/:id/unblock', unblock);
post('/admin/products/:id/restore', unblock);
post('/admin/products/:id/block', (req) => {
  const p = productById(req.params.id!);
  if (!p) return notFound(req);
  p.blocked = true;
  p.updatedAt = nowIso();
  db().adminProductReasons[p.id] = str(req.body?.reason) || tr(req, 'أوقفته الإدارة', 'Taken down by admin');
  save();
  return productDetail(p);
});

// ——— التحويلات البنكية ———

function transferAmount(orderNumber: string, fallback: number): number {
  const order = db().orders.find((o) => o.number === orderNumber);
  return order ? grandTotal(order) : fallback;
}

get('/admin/payments/transfers', (req) => {
  const q = searchOf(req);
  const rows = db().adminTransfers.filter((t) => t.status === 'waiting' && matches(q, t.orderNumber, t.buyer.name, t.buyer.email, t.buyer.phone));
  const page = pageOf(sorted(rows, req, (t) => t.placedAt, 'oldest'), req, 50);
  return {
    ...page,
    items: page.items.map((t) => ({
      orderNumber: t.orderNumber,
      placedAt: t.placedAt,
      expiresAt: t.expiresAt,
      expired: new Date(t.expiresAt).getTime() <= Date.now(),
      amountMinorUnits: String(transferAmount(t.orderNumber, t.amountMinor)),
      currency: t.currency,
      storeCount: t.storeCount,
      buyer: t.buyer,
    })),
  };
});

get('/admin/payments/transfers/confirmed', (req) => {
  const q = searchOf(req);
  const rows = db().adminTransfers.filter((t) => t.status === 'confirmed' && matches(q, t.orderNumber, t.buyer.name, t.reference, t.note));
  const page = pageOf(sorted(rows, req, (t) => t.confirmedAt), req, 50);
  return {
    ...page,
    items: page.items.map((t) => ({
      orderNumber: t.orderNumber,
      buyerName: t.buyer.name,
      amountMinorUnits: String(transferAmount(t.orderNumber, t.amountMinor)),
      currency: t.currency,
      reference: t.reference,
      note: t.note,
      confirmedAt: t.confirmedAt,
      confirmedBy: t.confirmedBy,
    })),
  };
});

post('/admin/payments/transfers/:number/confirm', (req) => {
  const t = db().adminTransfers.find((x) => x.orderNumber === req.params.number && x.status === 'waiting');
  if (!t) return notFound(req);
  const reference = str(req.body?.reference).trim();
  if (!reference) return fail(400, tr(req, 'اكتب مرجع التحويل.', 'Write the transfer reference.'));
  t.status = 'confirmed';
  t.reference = reference;
  t.note = str(req.body?.note).trim() || null;
  t.confirmedAt = nowIso();
  t.confirmedBy = req.lang === 'en' ? 'Sara Ahmad' : 'سارة أحمد';
  const order = db().orders.find((o) => o.number === t.orderNumber);
  if (order) order.paymentStatus = 'captured';
  save();
  return { ok: true, orderNumber: t.orderNumber };
});

function refundRow(r: AdminRefund, lang: Lang) {
  const s = shopById(r.vendorId);
  return {
    id: r.id,
    amountMinorUnits: String(r.amountMinor),
    currency: r.currency,
    reason: r.reason,
    createdAt: r.createdAt,
    orderNumber: r.orderNumber,
    subOrderNumber: r.subOrderNumber,
    store: s ? (lang === 'en' ? s.nameEn : s.nameAr) : '—',
    buyer: r.buyer,
    paidWith: r.paidWith,
  };
}

get('/admin/refunds/awaiting-transfer', (req) => {
  const q = searchOf(req);
  const rows = db().adminRefunds.filter((r) => r.status === 'awaiting_transfer' && matches(q, r.orderNumber, r.subOrderNumber, r.buyer.name, r.paidWith.reference));
  const page = pageOf(sorted(rows, req, (r) => r.createdAt, 'oldest'), req, 50);
  return { ...page, items: page.items.map((r) => refundRow(r, req.lang)) };
});

post('/admin/refunds/:id/transfer', (req) => {
  const r = db().adminRefunds.find((x) => x.id === req.params.id);
  if (!r) return notFound(req);
  const reference = str(req.body?.reference).trim();
  if (reference.length < 3) return fail(400, tr(req, 'اكتب مرجع التحويل.', 'Write the transfer reference.'));
  r.status = 'succeeded';
  r.reference = reference;
  save();
  return refundRow(r, req.lang);
});

// ——— طلبات السحب ———

function payoutRow(id: string, lang: Lang) {
  const p = db().adminPayouts.find((x) => x.id === id)!;
  const s = shopById(p.vendorId);
  return {
    id: p.id,
    vendor: s ? (lang === 'en' ? s.nameEn : s.nameAr) : '—',
    currency: p.currency,
    amountMinorUnits: String(p.amountMinor),
    status: p.status,
    requestedAt: p.requestedAt,
    approvedAt: p.approvedAt,
    paidAt: p.paidAt,
    transferReference: p.transferReference,
    rejectReason: p.rejectReason,
    bank: p.bank,
  };
}

get('/admin/finance/payouts', (req) => {
  const status = req.query.get('status');
  const q = searchOf(req);
  const rows = db().adminPayouts.filter((p) => {
    if (status && p.status !== status) return false;
    const s = shopById(p.vendorId);
    return matches(q, s?.nameAr, s?.nameEn, s?.slug, p.transferReference);
  });
  const page = pageOf(sorted(rows, req, (p) => p.requestedAt), req, 50);
  return { ...page, items: page.items.map((p) => payoutRow(p.id, req.lang)) };
});

post('/admin/finance/payouts/:id/:action', (req) => {
  const p = db().adminPayouts.find((x) => x.id === req.params.id);
  if (!p) return notFound(req);
  switch (req.params.action) {
    case 'approve':
      p.status = 'approved';
      p.approvedAt = nowIso();
      break;
    case 'paid': {
      const ref = str(req.body?.transferReference).trim();
      if (!ref) return fail(400, tr(req, 'اكتب مرجع التحويل.', 'Write the transfer reference.'));
      p.status = 'paid';
      p.paidAt = nowIso();
      p.transferReference = ref;
      p.approvedAt ??= nowIso();
      break;
    }
    case 'reject': {
      const reason = str(req.body?.reason).trim();
      if (!reason) return fail(400, tr(req, 'اكتب سبب الرفض.', 'Write the rejection reason.'));
      p.status = 'rejected';
      p.rejectReason = reason;
      break;
    }
    default:
      return notFound(req);
  }
  save();
  return payoutRow(p.id, req.lang);
});

post('/admin/finance/release-due', () => ({ released: 0, ok: true }));

// ——— النزاعات ———

function disputeSub(d: AdminDispute) {
  const found = findSub(d.subOrderId);
  const v = vendorRef(found?.sub.vendorId ?? '');
  return {
    id: d.subOrderId,
    subOrderNumber: found ? subNumber(found.order, found.index) : '—',
    status: found?.sub.status ?? 'delivered',
    vendor: { nameAr: v.nameAr, nameEn: v.nameEn },
    order: { orderNumber: found?.order.number ?? '—' },
  };
}

const disputeThread = (d: AdminDispute) => ({
  id: d.id,
  status: d.status,
  reasonCode: d.reasonCode,
  resolution: d.resolution,
  messages: d.messages,
  subOrder: disputeSub(d),
});

get('/admin/disputes', (req) => {
  const status = req.query.get('status');
  const q = searchOf(req);
  const rows = db().adminDisputes.filter((d) => {
    if (status && d.status !== status) return false;
    const found = findSub(d.subOrderId);
    const shop = found ? shopById(found.sub.vendorId) : undefined;
    return matches(q, found?.order.number, shop?.nameAr, shop?.nameEn, found ? customerName(found.order.customerId, 'ar') : null, found ? customerName(found.order.customerId, 'en') : null);
  });
  const page = pageOf(sorted(rows, req, (d) => d.createdAt), req, 50);
  return {
    ...page,
    items: page.items.map((d) => {
      const s = disputeSub(d);
      return { id: d.id, reasonCode: d.reasonCode, status: d.status, createdAt: d.createdAt, subOrder: { id: s.id, subOrderNumber: s.subOrderNumber, vendor: s.vendor, order: s.order }, _count: { messages: d.messages.length } };
    }),
  };
});

get('/admin/disputes/:id', (req) => {
  const d = db().adminDisputes.find((x) => x.id === req.params.id);
  return d ? disputeThread(d) : notFound(req);
});

post('/admin/disputes/:id/messages', (req) => {
  const d = db().adminDisputes.find((x) => x.id === req.params.id);
  if (!d) return notFound(req);
  const body = str(req.body?.body).trim();
  if (!body) return fail(400, tr(req, 'اكتب الرسالة.', 'Write the message.'));
  const message = { id: newId(), senderRole: 'admin' as const, body, createdAt: nowIso() };
  d.messages.push(message);
  save();
  return message;
});

post('/admin/disputes/:id/resolve', (req) => {
  const d = db().adminDisputes.find((x) => x.id === req.params.id);
  if (!d) return notFound(req);
  const outcome = str(req.body?.outcome);
  const resolution = str(req.body?.resolution).trim();
  if (outcome !== 'customer' && outcome !== 'vendor') return fail(400, tr(req, 'اختر لمن الحكم.', 'Choose who the decision is for.'));
  if (!resolution) return fail(400, tr(req, 'اكتب القرار.', 'Write the decision.'));
  d.status = outcome === 'customer' ? 'resolved_customer' : 'resolved_vendor';
  d.resolution = resolution;
  d.messages.push({ id: newId(), senderRole: 'admin', body: resolution, createdAt: nowIso() });
  save();
  return disputeThread(d);
});

// ——— المرتجعات والمبالغ المعادة ———

function returnRow(r: AdminReturn) {
  const found = findSub(r.subOrderId);
  const v = vendorRef(found?.sub.vendorId ?? '');
  return {
    id: r.id,
    reasonCode: r.reasonCode,
    description: r.description,
    status: r.status,
    requestedAt: r.requestedAt,
    itemsJson: r.items,
    subOrder: {
      id: r.subOrderId,
      subOrderNumber: found ? subNumber(found.order, found.index) : '—',
      status: found?.sub.status ?? 'delivered',
      vendor: { nameAr: v.nameAr, nameEn: v.nameEn },
    },
  };
}

function returnMatches(q: string | null, subOrderId: string | null, extra: (string | null)[] = []): boolean {
  const found = subOrderId ? findSub(subOrderId) : undefined;
  const shop = found ? shopById(found.sub.vendorId) : undefined;
  return matches(q, found?.order.number, shop?.nameAr, shop?.nameEn, found ? customerName(found.order.customerId, 'ar') : null, found ? customerName(found.order.customerId, 'en') : null, ...extra);
}

get('/admin/returns', (req) => {
  const q = searchOf(req);
  const rows = db().adminReturns.filter((r) => returnMatches(q, r.subOrderId));
  const page = pageOf(sorted(rows, req, (r) => r.requestedAt), req, 50);
  return { ...page, items: page.items.map(returnRow) };
});

get('/admin/returns/refunds', (req) => {
  const q = searchOf(req);
  const rows = db().adminRefunds.filter((r) => returnMatches(q, r.subOrderId, [r.orderNumber, r.subOrderNumber, r.buyer.name, shopById(r.vendorId)?.nameAr ?? null]));
  const page = pageOf(sorted(rows, req, (r) => r.createdAt), req, 50);
  return {
    ...page,
    items: page.items.map((r) => {
      const v = vendorRef(r.vendorId);
      const settlement = shopCurrency(r.vendorId);
      return {
        id: r.id,
        amountMinorUnits: String(r.amountMinor),
        vendorAmountMinorUnits: r.vendorChargeMinor === null ? null : String(r.vendorChargeMinor),
        vendorChargeMinorUnits: r.vendorChargeMinor === null ? null : String(r.vendorChargeMinor),
        currency: r.currency,
        reason: r.reason,
        status: r.status,
        providerRefundId: r.reference ? `manual:${r.reference}` : null,
        createdAt: r.createdAt,
        vendorNegative: r.vendorNegativeMinor === null ? null : String(r.vendorNegativeMinor),
        subOrder: { subOrderNumber: r.subOrderNumber, settlementCurrency: settlement, vendor: { nameAr: v.nameAr, nameEn: v.nameEn } },
      };
    }),
  };
});

// ——— العملاء ———

const ordersOf = (customerId: string): Order[] => db().orders.filter((o) => o.customerId === customerId);

function customerRow(id: string, lang: Lang) {
  const c = customerById(id)!;
  return {
    id: c.id,
    fullName: lang === 'en' ? c.nameEn : c.nameAr,
    email: c.email,
    phone: c.phone,
    status: c.status,
    createdAt: c.createdAt,
    lastLoginAt: c.lastLoginAt,
    orders: ordersOf(c.id).length,
  };
}

get('/admin/customers', (req) => {
  const q = searchOf(req);
  const rows = db().customers.filter((c) => matches(q, c.nameAr, c.nameEn, c.email, c.phone));
  const page = pageOf(sorted(rows, req, (c) => c.createdAt), req, 50);
  return { ...page, items: page.items.map((c) => customerRow(c.id, req.lang)) };
});

function customerProfile(id: string, lang: Lang) {
  const row: Partial<ReturnType<typeof customerRow>> = customerRow(id, lang);
  delete row.orders;
  const totp = db().adminTotpCustomers.includes(id);
  const disputes = db().adminDisputes.filter((d) => findSub(d.subOrderId)?.order.customerId === id).length;
  return { ...row, disputes, totpEnabled: totp, totpResettable: totp };
}

get('/admin/customers/:id', (req) => (customerById(req.params.id!) ? customerProfile(req.params.id!, req.lang) : notFound(req)));

get('/admin/customers/:id/orders', (req) => {
  if (!customerById(req.params.id!)) return notFound(req);
  const page = pageOf(sorted(ordersOf(req.params.id!), req, (o) => o.createdAt), req, 10);
  return {
    ...page,
    items: page.items.map((o) => ({ orderNumber: o.number, status: parentStatus(o), currency: o.currency, grandTotalMinorUnits: String(grandTotal(o)), placedAt: o.createdAt })),
  };
});

post('/admin/customers/:id/:action', (req) => {
  const c = customerById(req.params.id!);
  if (!c) return notFound(req);
  switch (req.params.action) {
    case 'suspend':
      if (!str(req.body?.reason).trim()) return fail(400, tr(req, 'اكتب سبب التعليق.', 'Write the suspension reason.'));
      c.status = 'suspended';
      break;
    case 'reinstate':
      c.status = 'active';
      break;
    case 'reset-2fa':
      db().adminTotpCustomers = db().adminTotpCustomers.filter((x) => x !== c.id);
      break;
    default:
      return notFound(req);
  }
  save();
  return customerProfile(c.id, req.lang);
});

// ——— التقييمات ———

const reviewStatus = (r: Review): 'published' | 'rejected' => (r.status === 'hidden' ? 'rejected' : 'published');

function reviewRow(r: Review, lang: Lang) {
  const p = productById(r.productId);
  return {
    id: r.id,
    rating: r.rating,
    title: r.title,
    body: r.body,
    status: reviewStatus(r),
    rejectReason: r.status === 'hidden' ? (db().adminReviewReasons[r.id] ?? null) : null,
    createdAt: r.createdAt,
    product: { nameAr: p ? (lang === 'en' ? p.nameEn : p.nameAr) : '—', slug: p?.slug ?? '' },
    user: { fullName: customerName(r.customerId, lang) },
  };
}

get('/admin/reviews', (req) => {
  const status = req.query.get('status');
  const q = searchOf(req);
  const rows = db().reviews.filter((r) => {
    if (status && reviewStatus(r) !== status) return false;
    const p = productById(r.productId);
    return matches(q, p?.nameAr, p?.nameEn, customerName(r.customerId, 'ar'), customerName(r.customerId, 'en'), r.title, r.body);
  });
  const page = pageOf(sorted(rows, req, (r) => r.createdAt), req, 50);
  return { ...page, items: page.items.map((r) => reviewRow(r, req.lang)) };
});

post('/admin/reviews/:id/moderate', (req) => {
  const r = db().reviews.find((x) => x.id === req.params.id);
  if (!r) return notFound(req);
  const next = str(req.body?.status);
  if (next === 'rejected') {
    r.status = 'hidden';
    db().adminReviewReasons[r.id] = str(req.body?.reason).trim() || tr(req, 'أخفته الإدارة', 'Hidden by admin');
  } else if (next === 'published') {
    r.status = 'published';
    delete db().adminReviewReasons[r.id];
  } else {
    return fail(400, tr(req, 'حالة غير معروفة.', 'Unknown status.'));
  }
  save();
  return reviewRow(r, req.lang);
});

// ——— اللوحة ———

get('/admin/dashboard', () => {
  const since = NOW - 30 * 24 * HOUR;
  const paid = db().orders.filter((o) => o.paymentStatus !== 'awaiting_transfer' && new Date(o.createdAt).getTime() >= since);
  type Acc = { orders: Set<string>; gross: number; refunded: number; commission: number; fx: number };
  const by = new Map<string, Acc>();
  for (const o of paid) {
    for (const s of o.subOrders) {
      const cur = shopCurrency(s.vendorId);
      const acc = by.get(cur) ?? { orders: new Set<string>(), gross: 0, refunded: 0, commission: 0, fx: 0 };
      const total = subTotalMinor(s);
      acc.orders.add(o.id);
      acc.gross += total;
      if (CLOSED.includes(s.status)) acc.refunded += total;
      acc.commission += Math.round((itemsMinor(s) * (shopById(s.vendorId)?.commissionBps ?? 1000)) / 10_000);
      if (cur !== o.currency) acc.fx += Math.round(total * 0.015);
      by.set(cur, acc);
    }
  }
  const currencies = [...by.keys()].sort((a, b) => (a === 'JOD' ? -1 : b === 'JOD' ? 1 : a.localeCompare(b)));
  const queues = {
    vendors: allVendors().filter((v) => v.status === 'in_review').length,
    payouts: db().adminPayouts.filter((p) => p.status === 'requested' || p.status === 'approved').length,
    disputes: db().adminDisputes.filter((d) => d.status === 'open' || d.status === 'escalated').length,
    overdueAcceptance: db().orders.reduce((n, o) => n + o.subOrders.filter((s, i) => acceptanceDue(acceptBy(o, s, i))).length, 0),
  };
  const carts = 212;
  return {
    sales: currencies.map((c) => {
      const a = by.get(c)!;
      return {
        currency: c,
        orders: a.orders.size,
        grossMinorUnits: String(a.gross),
        refundedMinorUnits: String(a.refunded),
        averageOrderMinorUnits: String(a.orders.size ? Math.round(a.gross / a.orders.size) : 0),
        fxSpreadMinorUnits: String(a.fx),
      };
    }),
    ledger: currencies.map((c) => {
      const a = by.get(c)!;
      return {
        currency: c,
        commissionMinorUnits: String(a.commission),
        platformNetMinorUnits: String(Math.round(a.commission * 0.84)),
        vendorDuesNetMinorUnits: String(a.gross - a.refunded - a.commission),
      };
    }),
    activeVendors: db().shops.filter((s) => s.status === 'approved').length,
    conversion: { carts, paidOrders: paid.length, ratePct: Math.round((paid.length / carts) * 1000) / 10 },
    queues,
    alerts: [],
    generatedAt: daysAgo(0),
  };
});
