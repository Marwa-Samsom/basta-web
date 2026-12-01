import { uid } from './catalog';
import { daysAgo, NOW } from './core';

/**
 * بذرة قسم «admin-ops» — ما يخصّ عمليات الإدارة وحدها (فوق البذرة المشتركة في core.ts):
 * طلبات متاجر جديدة، ووثائق البائعين وحساباتهم البنكية، وتحويلات المشترين، والمبالغ المعادة،
 * وطلبات السحب، والنزاعات، والمرتجعات. المتاجر والمنتجات والطلبات والعملاء والتقييمات من
 * البذرة المشتركة نفسها.
 *
 * Section seed slice for "admin-ops" (extra collections beyond the shared core).
 */

/** متجر تقدّم ولم يُعتمد بعد — يظهر في الإدارة وحدها، لا في السوق */
export interface AdminApplicant {
  id: string;
  slug: string;
  nameAr: string;
  nameEn: string;
  country: string;
  currency: string;
  status: 'pending' | 'in_review' | 'approved' | 'rejected' | 'suspended' | 'banned';
  ownerEmail: string;
  businessType: string;
  descriptionAr: string;
  shippingPolicyAr: string;
  returnPolicyAr: string;
}

/** ما يخصّ الإدارة من ملف كل متجر: تواريخ المراجعة وأسبابها */
export interface AdminVendorMeta {
  vendorId: string;
  submittedAt: string | null;
  approvedAt: string | null;
  rejectionReason: string | null;
  suspendReason: string | null;
}

export interface AdminVendorDoc {
  id: string;
  vendorId: string;
  type: 'commercial_register' | 'national_id' | 'tax_card' | 'bank_proof';
  status: 'missing' | 'pending' | 'accepted' | 'rejected';
  rejectReason: string | null;
  originalName: string | null;
  sizeBytes: number | null;
  uploadedAt: string | null;
}

export interface AdminBankAccount {
  id: string;
  vendorId: string;
  holderName: string;
  bankName: string;
  iban: string;
  swift: string | null;
  isDefault: boolean;
  verified: boolean;
  createdAt: string;
}

/** تحويل مشترٍ بنكي — ينتظر التأكيد أو أُكّد */
export interface AdminTransfer {
  orderNumber: string;
  placedAt: string;
  expiresAt: string;
  /** للطلبات غير الموجودة في البذرة المشتركة — وإلا يُحسب من الطلب نفسه */
  amountMinor: number;
  currency: string;
  storeCount: number;
  buyer: { name: string; email: string; phone: string };
  status: 'waiting' | 'confirmed';
  reference: string | null;
  note: string | null;
  confirmedAt: string | null;
  confirmedBy: string | null;
}

/** مبلغ يُعاد للمشتري */
export interface AdminRefund {
  id: string;
  subOrderId: string | null;
  orderNumber: string;
  subOrderNumber: string;
  vendorId: string;
  amountMinor: number;
  currency: string;
  vendorChargeMinor: number | null;
  vendorNegativeMinor: number | null;
  reason: string;
  createdAt: string;
  status: 'awaiting_transfer' | 'succeeded';
  reference: string | null;
  buyer: { name: string; email: string; phone: string };
  paidWith: { reference: string | null; note: string | null };
}

export interface AdminPayout {
  id: string;
  vendorId: string;
  currency: string;
  amountMinor: number;
  status: 'requested' | 'approved' | 'paid' | 'rejected';
  requestedAt: string;
  approvedAt: string | null;
  paidAt: string | null;
  transferReference: string | null;
  rejectReason: string | null;
  bank: { bankName: string; holderName: string; ibanLast4: string };
}

export interface AdminDispute {
  id: string;
  subOrderId: string;
  reasonCode: 'not_received' | 'damaged' | 'not_as_described' | 'return_refused' | 'refund_missing' | 'other';
  status: 'open' | 'escalated' | 'withdrawn' | 'resolved_customer' | 'resolved_vendor';
  createdAt: string;
  resolution: string | null;
  messages: { id: string; senderRole: 'customer' | 'vendor_owner' | 'admin'; body: string; createdAt: string }[];
}

export interface AdminReturn {
  id: string;
  subOrderId: string;
  reasonCode: 'damaged' | 'wrong_item' | 'not_as_described' | 'size_issue' | 'changed_mind' | 'other';
  description: string | null;
  status: 'requested' | 'received' | 'rejected';
  requestedAt: string;
  items: { orderItemId: string; qty: number }[];
}

export interface AdminOpsSlice {
  adminApplicants: AdminApplicant[];
  adminVendorMeta: AdminVendorMeta[];
  adminVendorDocs: AdminVendorDoc[];
  adminBankAccounts: AdminBankAccount[];
  /** سبب إيقاف المنتج — المفتاح معرّف المنتج */
  adminProductReasons: Record<string, string>;
  /** سبب إخفاء التقييم — المفتاح معرّف التقييم */
  adminReviewReasons: Record<string, string>;
  adminTransfers: AdminTransfer[];
  adminRefunds: AdminRefund[];
  adminPayouts: AdminPayout[];
  adminDisputes: AdminDispute[];
  adminReturns: AdminReturn[];
  /** العملاء الذين فعّلوا التحقق بخطوتين */
  adminTotpCustomers: string[];
}

const HOUR = 3_600_000;
/** معرّف السجلات الخاصة بالقسم: النوع 20 فما فوق كي لا يتصادم مع البذرة المشتركة */
const oid = (kind: number, n: number) => uid(20 + kind, n);
/** الطلب الفرعي المشترك: رقم الطلب × 10 + ترتيب المتجر فيه */
const sub = (orderNo: number, index = 0) => uid(9, orderNo * 10 + index);
const item = (orderNo: number, subIndex = 0, line = 0) => uid(10, orderNo * 100 + subIndex * 10 + line);

const APPLICANTS: AdminApplicant[] = [
  {
    id: uid(1, 101),
    slug: 'gaza-embroidery',
    nameAr: 'تطريز غزّة',
    nameEn: 'Gaza Embroidery',
    country: 'PS',
    currency: 'USD',
    status: 'in_review',
    ownerEmail: 'huda@gaza-embroidery.demo',
    businessType: 'individual',
    descriptionAr: 'قطع مطرّزة يدوياً بأيدي نساء من غزّة — وسائد ومحافظ وأغطية طاولات.',
    shippingPolicyAr: 'نشحن خلال خمسة أيام عمل عبر شركة شحن دولية.',
    returnPolicyAr: 'الإرجاع خلال 7 أيام للقطع غير المستعملة.',
  },
  {
    id: uid(1, 102),
    slug: 'dead-sea-care',
    nameAr: 'عناية البحر الميت',
    nameEn: 'Dead Sea Care',
    country: 'JO',
    currency: 'JOD',
    status: 'in_review',
    ownerEmail: 'omar@deadsea.demo',
    businessType: 'company',
    descriptionAr: 'أملاح وطين البحر الميت ومستحضرات طبيعية للعناية بالبشرة.',
    shippingPolicyAr: 'شحن خلال يومين داخل الأردن.',
    returnPolicyAr: 'لا يُقبل إرجاع المستحضرات المفتوحة.',
  },
  {
    id: uid(1, 103),
    slug: 'wood-art',
    nameAr: 'فنّ الخشب',
    nameEn: 'Wood Art',
    country: 'JO',
    currency: 'JOD',
    status: 'rejected',
    ownerEmail: 'yazan@woodart.demo',
    businessType: 'individual',
    descriptionAr: 'صناديق وألواح تقديم من خشب الزيتون محفورة باليد.',
    shippingPolicyAr: 'شحن خلال ثلاثة أيام.',
    returnPolicyAr: 'الإرجاع خلال 14 يوماً.',
  },
  {
    id: uid(1, 104),
    slug: 'little-hands',
    nameAr: 'أيادٍ صغيرة',
    nameEn: 'Little Hands',
    country: 'JO',
    currency: 'JOD',
    status: 'pending',
    ownerEmail: 'noor@littlehands.demo',
    businessType: 'individual',
    descriptionAr: 'ألعاب تعليمية من القماش والخشب للأطفال.',
    shippingPolicyAr: '',
    returnPolicyAr: '',
  },
];

/** [المتجر، أُرسل قبل كم يوم (أو ساعة)، اعتُمد قبل كم يوم] */
function buildMeta(): AdminVendorMeta[] {
  const meta = (vendorId: string, submittedAt: string | null, approvedAt: string | null, rejectionReason: string | null = null): AdminVendorMeta => ({
    vendorId,
    submittedAt,
    approvedAt,
    rejectionReason,
    suspendReason: null,
  });
  return [
    meta(uid(1, 1), '2025-03-11T10:00:00.000Z', '2025-03-14T09:00:00.000Z'),
    meta(uid(1, 2), '2024-10-30T10:00:00.000Z', '2024-11-02T09:00:00.000Z'),
    meta(uid(1, 3), '2025-01-18T10:00:00.000Z', '2025-01-20T09:00:00.000Z'),
    meta(uid(1, 4), '2025-05-06T10:00:00.000Z', '2025-05-08T09:00:00.000Z'),
    meta(uid(1, 5), '2025-06-28T10:00:00.000Z', '2025-07-01T09:00:00.000Z'),
    meta(uid(1, 6), '2025-09-10T10:00:00.000Z', '2025-09-12T09:00:00.000Z'),
    meta(uid(1, 7), daysAgo(3, 2), null),
    { ...meta(uid(1, 8), '2025-04-01T10:00:00.000Z', '2025-04-03T09:00:00.000Z'), suspendReason: 'شكاوى متكرّرة من منتجات لا تطابق الوصف' },
    meta(uid(1, 101), daysAgo(0, 9), null),
    meta(uid(1, 102), daysAgo(1, 5), null),
    meta(uid(1, 103), daysAgo(9), null, 'صورة السجل التجاري غير واضحة، والاسم على الحساب البنكي لا يطابق السجل.'),
    meta(uid(1, 104), null, null),
  ];
}

const DOC_TYPES: AdminVendorDoc['type'][] = ['commercial_register', 'national_id', 'tax_card', 'bank_proof'];
const DOC_FILES: Record<AdminVendorDoc['type'], string> = {
  commercial_register: 'commercial-register.pdf',
  national_id: 'national-id.jpg',
  tax_card: 'tax-certificate.pdf',
  bank_proof: 'bank-letter.pdf',
};

function buildDocs(): AdminVendorDoc[] {
  /** حالة كل وثيقة لكل متجر بترتيب DOC_TYPES */
  const plan: [number, AdminVendorDoc['status'][], number][] = [
    [1, ['accepted', 'accepted', 'accepted', 'accepted'], 600],
    [2, ['accepted', 'accepted', 'accepted', 'accepted'], 760],
    [3, ['accepted', 'accepted', 'accepted', 'accepted'], 680],
    [4, ['accepted', 'accepted', 'missing', 'accepted'], 570],
    [5, ['accepted', 'accepted', 'accepted', 'accepted'], 520],
    [6, ['accepted', 'accepted', 'accepted', 'accepted'], 440],
    [7, ['pending', 'accepted', 'pending', 'pending'], 3],
    [8, ['accepted', 'accepted', 'accepted', 'accepted'], 600],
    [101, ['pending', 'pending', 'missing', 'pending'], 0],
    [102, ['accepted', 'pending', 'pending', 'pending'], 1],
    [103, ['rejected', 'accepted', 'missing', 'rejected'], 9],
    [104, ['missing', 'missing', 'missing', 'missing'], 0],
  ];
  return plan.flatMap(([n, statuses, days]) =>
    statuses.map((status, i) => {
      const type = DOC_TYPES[i]!;
      const uploaded = status !== 'missing';
      return {
        id: oid(1, n * 10 + i),
        vendorId: uid(1, n),
        type,
        status,
        rejectReason:
          status === 'rejected' ? (type === 'commercial_register' ? 'الصورة غير واضحة — صوّر الصفحة كاملة بإضاءة جيدة.' : 'اسم صاحب الحساب لا يطابق الاسم التجاري.') : null,
        originalName: uploaded ? DOC_FILES[type] : null,
        sizeBytes: uploaded ? 180_000 + n * 3_000 + i * 41_000 : null,
        uploadedAt: uploaded ? daysAgo(days, 3 + i) : null,
      };
    }),
  );
}

const BANKS: [number, string, string, string, string | null][] = [
  [1, 'ليلى حداد', 'البنك العربي', 'JO71ARAB1180000000118000123456', 'ARABJOAX'],
  [2, 'سامي العلي', 'بنك الإسكان', 'JO32HBHO0320000000032000456789', 'HBHOJOAX'],
  [3, 'مريم خليل', 'بنك الاتحاد', 'JO15UBSI1030000000103000987654', 'UBSIJOAX'],
  [4, 'خالد منصور', 'البنك الأردني الكويتي', 'JO44JKBA1050000000105000246810', null],
  [5, 'رامي شامي', 'بنك القاهرة عمّان', 'JO09CAAB1010000000101000135790', 'CAABJOAM'],
  [6, 'هبة سعيد', 'البنك الإسلامي الأردني', 'JO27JIBA1200000000120000112233', null],
  [7, 'نور الحسن', 'البنك العربي', 'JO56ARAB1180000000118000778899', 'ARABJOAX'],
  [8, 'فادي عمر', 'بنك الإسكان', 'JO81HBHO0320000000032000665544', 'HBHOJOAX'],
  [101, 'هدى أبو شعبان', 'بنك فلسطين', 'PS92PALS000000000400123456702', 'PALSPS22'],
  [102, 'عمر الخطيب', 'البنك الأهلي الأردني', 'JO60JONB1000000000100000445566', null],
];

function buildBanks(): AdminBankAccount[] {
  const out: AdminBankAccount[] = BANKS.map(([n, holderName, bankName, iban, swift], i) => ({
    id: oid(2, n),
    vendorId: uid(1, n),
    holderName,
    bankName,
    iban,
    swift,
    isDefault: true,
    verified: n <= 8 && n !== 7,
    createdAt: daysAgo(n > 100 ? 1 : 300 - i * 20),
  }));
  // حساب ثانٍ أضافه «بيت الفخار» بعد الاعتماد — ينتظر التوثيق
  out.push({
    id: oid(2, 1001),
    vendorId: uid(1, 1),
    holderName: 'ليلى حداد',
    bankName: 'بنك الإسكان',
    iban: 'JO18HBHO0320000000032000901234',
    swift: 'HBHOJOAX',
    isDefault: false,
    verified: false,
    createdAt: daysAgo(2, 6),
  });
  return out;
}

function buildTransfers(): AdminTransfer[] {
  const waiting = (n: number, hoursAgo: number, amountMinor: number, storeCount: number, buyer: AdminTransfer['buyer']): AdminTransfer => ({
    orderNumber: `BST-2026-${String(n).padStart(6, '0')}`,
    placedAt: new Date(NOW - hoursAgo * HOUR).toISOString(),
    expiresAt: new Date(NOW - hoursAgo * HOUR + 48 * HOUR).toISOString(),
    amountMinor,
    currency: 'JOD',
    storeCount,
    buyer,
    status: 'waiting',
    reference: null,
    note: null,
    confirmedAt: null,
    confirmedBy: null,
  });
  const confirmed = (n: number, days: number, amountMinor: number, name: string, reference: string, note: string | null): AdminTransfer => ({
    ...waiting(n, days * 24 + 6, amountMinor, 1, { name, email: '', phone: '' }),
    status: 'confirmed',
    reference,
    note,
    confirmedAt: daysAgo(days),
    confirmedBy: 'سارة أحمد',
  });
  return [
    // الطلب 1048 في البذرة المشتركة — المبلغ يُحسب منه
    waiting(1048, 4, 0, 2, { name: 'سارة أحمد', email: 'demo@basta.demo', phone: '+962791234567' }),
    waiting(1049, 2, 42_500, 1, { name: 'عبير النمر', email: 'abeer@mail.demo', phone: '+962795551201' }),
    waiting(1050, 19, 18_750, 1, { name: 'يوسف الزعبي', email: 'yousef@mail.demo', phone: '+962785551202' }),
    waiting(1051, 31, 96_000, 3, { name: 'مها درويش', email: 'maha@mail.demo', phone: '+962775551203' }),
    waiting(1052, 50, 12_000, 1, { name: 'سليم حجازي', email: 'salim@mail.demo', phone: '+962795551204' }),
    confirmed(1046, 2, 0, 'سارة أحمد', 'TRX-88213', 'سارة أحمد — البنك العربي'),
    confirmed(1045, 3, 0, 'رنا سليمان', 'TRX-88102', null),
    confirmed(1043, 6, 0, 'سارة أحمد', 'TRX-87644', 'محفظة زين كاش'),
    confirmed(1042, 8, 0, 'دينا فارس', 'TRX-87390', null),
    confirmed(1040, 13, 0, 'سارة أحمد', 'TRX-86021', null),
    confirmed(1036, 25, 0, 'هالة مصطفى', 'TRX-84417', 'هالة مصطفى — بنك الإسكان'),
    confirmed(1034, 40, 0, 'رنا سليمان', 'TRX-81950', null),
  ];
}

function buildRefunds(): AdminRefund[] {
  const buyer = (name: string, email: string, phone: string) => ({ name, email, phone });
  return [
    {
      id: oid(3, 1),
      subOrderId: sub(1039),
      orderNumber: 'BST-2026-001039',
      subOrderNumber: 'BST-2026-001039-1',
      vendorId: uid(1, 1),
      amountMinor: 32_000,
      currency: 'JOD',
      vendorChargeMinor: 28_800,
      vendorNegativeMinor: null,
      reason: 'مرتجع: وصلت القطعة مكسورة الحافة',
      createdAt: daysAgo(2, 3),
      status: 'awaiting_transfer',
      reference: null,
      buyer: buyer('لينا عيسى', 'lina@mail.demo', '+96279187'),
      paidWith: { reference: 'TRX-85530', note: 'لينا عيسى — بنك الاتحاد' },
    },
    {
      id: oid(3, 2),
      subOrderId: sub(1034),
      orderNumber: 'BST-2026-001034',
      subOrderNumber: 'BST-2026-001034-1',
      vendorId: uid(1, 1),
      amountMinor: 14_500,
      currency: 'JOD',
      vendorChargeMinor: 13_050,
      vendorNegativeMinor: 4_200,
      reason: 'تعذّر التوصيل — أُلغي وأُعيد المبلغ',
      createdAt: daysAgo(1, 8),
      status: 'awaiting_transfer',
      reference: null,
      buyer: buyer('رنا سليمان', 'rana@mail.demo', '+96279146'),
      paidWith: { reference: 'TRX-81950', note: null },
    },
    {
      id: oid(3, 3),
      subOrderId: null,
      orderNumber: 'BST-2026-001031',
      subOrderNumber: 'BST-2026-001031-2',
      vendorId: uid(1, 3),
      amountMinor: 55_000,
      currency: 'JOD',
      vendorChargeMinor: 49_500,
      vendorNegativeMinor: null,
      reason: 'رفض المتجر الطلب: المقاس غير متوفّر',
      createdAt: daysAgo(0, 7),
      status: 'awaiting_transfer',
      reference: null,
      buyer: buyer('باسل نجّار', 'basel@mail.demo', '+96279801'),
      paidWith: { reference: 'TRX-89012', note: 'باسل نجّار — محفظة' },
    },
    {
      id: oid(3, 4),
      subOrderId: sub(1037),
      orderNumber: 'BST-2026-001037',
      subOrderNumber: 'BST-2026-001037-1',
      vendorId: uid(1, 4),
      amountMinor: 11_000,
      currency: 'JOD',
      vendorChargeMinor: null,
      vendorNegativeMinor: null,
      reason: 'ألغاه المشتري قبل القبول',
      createdAt: daysAgo(20),
      status: 'succeeded',
      reference: 'RF-55102',
      buyer: buyer('سارة أحمد', 'demo@basta.demo', '+962791234567'),
      paidWith: { reference: 'TRX-82970', note: null },
    },
    {
      id: oid(3, 5),
      subOrderId: null,
      orderNumber: 'BST-2026-001028',
      subOrderNumber: 'BST-2026-001028-1',
      vendorId: uid(1, 2),
      amountMinor: 9_500,
      currency: 'JOD',
      vendorChargeMinor: 8_740,
      vendorNegativeMinor: null,
      reason: 'مرتجع: لا يطابق الوصف',
      createdAt: daysAgo(33),
      status: 'succeeded',
      reference: 'RF-54011',
      buyer: buyer('محمد يوسف', 'mohammad@mail.demo', '+96279123'),
      paidWith: { reference: 'TRX-80114', note: null },
    },
  ];
}

function buildPayouts(): AdminPayout[] {
  const bank = (n: number) => {
    const b = BANKS.find((x) => x[0] === n)!;
    return { bankName: b[2], holderName: b[1], ibanLast4: b[3].slice(-4) };
  };
  const rows: [number, number, string, AdminPayout['status'], number, string | null][] = [
    [1, 1, 'JOD', 'requested', 0.3, null],
    [2, 2, 'JOD', 'requested', 1.2, null],
    [3, 5, 'USD', 'requested', 2, null],
    [4, 3, 'JOD', 'requested', 3.5, null],
    [5, 4, 'JOD', 'approved', 2, null],
    [6, 6, 'JOD', 'approved', 4, null],
    [7, 1, 'JOD', 'paid', 12, null],
    [8, 2, 'JOD', 'paid', 15, null],
    [9, 3, 'JOD', 'paid', 21, null],
    [10, 5, 'USD', 'paid', 28, null],
    [11, 8, 'JOD', 'rejected', 18, 'المتجر معلّق — الرصيد محجوز احترازياً 90 يوماً'],
    [12, 6, 'JOD', 'rejected', 35, 'اسم صاحب الحساب لا يطابق الاسم التجاري'],
  ];
  const amounts = [184_250, 412_900, 96_400, 233_000, 150_000, 78_500, 260_300, 515_000, 190_750, 120_000, 88_000, 64_250];
  return rows.map(([n, shop, currency, status, days, rejectReason], i) => ({
    id: oid(4, n),
    vendorId: uid(1, shop),
    currency,
    amountMinor: amounts[i]!,
    status,
    requestedAt: daysAgo(days),
    approvedAt: status === 'approved' || status === 'paid' ? daysAgo(Math.max(0, days - 0.5)) : null,
    paidAt: status === 'paid' ? daysAgo(Math.max(0, days - 1)) : null,
    transferReference: status === 'paid' ? `PO-${7700 + n}` : null,
    rejectReason,
    bank: bank(shop),
  }));
}

function buildDisputes(): AdminDispute[] {
  const msg = (n: number, senderRole: AdminDispute['messages'][number]['senderRole'], body: string, at: string) => ({ id: oid(6, n), senderRole, body, createdAt: at });
  return [
    {
      id: oid(5, 1),
      subOrderId: sub(1045),
      reasonCode: 'not_received',
      status: 'escalated',
      createdAt: daysAgo(1, 5),
      resolution: null,
      messages: [
        msg(11, 'customer', 'مرّ أسبوع على الشحن ولم يصلني الطلب، وشركة الشحن لا ترد.', daysAgo(1, 5)),
        msg(12, 'vendor_owner', 'سلّمنا الطرد لأرامكس في موعده، وهذا رقم التتبّع. سنتابع معهم.', daysAgo(1, 2)),
        msg(13, 'customer', 'التتبّع متوقّف منذ أربعة أيام. أطلب استرداد المبلغ.', daysAgo(0, 20)),
      ],
    },
    {
      id: oid(5, 2),
      subOrderId: sub(1043, 1),
      reasonCode: 'damaged',
      status: 'escalated',
      createdAt: daysAgo(3),
      resolution: null,
      messages: [
        msg(21, 'customer', 'وصل أحد العلب مفتوحاً والبهارات منسكبة داخل الكرتونة.', daysAgo(3)),
        msg(22, 'vendor_owner', 'نعتذر، نقترح إرسال علبة بديلة بدل الاسترداد.', daysAgo(2, 12)),
      ],
    },
    {
      id: oid(5, 3),
      subOrderId: sub(1042),
      reasonCode: 'not_as_described',
      status: 'open',
      createdAt: daysAgo(2, 9),
      resolution: null,
      messages: [msg(31, 'customer', 'اللون في الصورة أزرق فاتح، والطبق الذي وصلني كحلي غامق.', daysAgo(2, 9))],
    },
    {
      id: oid(5, 4),
      subOrderId: sub(1044, 1),
      reasonCode: 'other',
      status: 'open',
      createdAt: daysAgo(0, 6),
      resolution: null,
      messages: [msg(41, 'customer', 'طلبت تغيير المقاس قبل الشحن ولم يردّ المتجر.', daysAgo(0, 6))],
    },
    {
      id: oid(5, 5),
      subOrderId: sub(1036),
      reasonCode: 'damaged',
      status: 'resolved_customer',
      createdAt: daysAgo(20),
      resolution: 'الصور تُظهر كسراً واضحاً عند الاستلام — يُردّ المبلغ كاملاً للمشتري.',
      messages: [
        msg(51, 'customer', 'الزبدية مكسورة من المنتصف، أرفقت صورة.', daysAgo(20)),
        msg(52, 'admin', 'راجعنا الصور، والقرار للمشتري.', daysAgo(18)),
      ],
    },
    {
      id: oid(5, 6),
      subOrderId: sub(1035, 1),
      reasonCode: 'not_received',
      status: 'resolved_vendor',
      createdAt: daysAgo(26),
      resolution: 'إثبات التسليم موقّع من المشتري نفسه — القرار للبائع.',
      messages: [
        msg(61, 'customer', 'لم يصلني زيت الزيتون.', daysAgo(26)),
        msg(62, 'vendor_owner', 'هذا إيصال التسليم بتوقيع المستلم.', daysAgo(25)),
      ],
    },
    {
      id: oid(5, 7),
      subOrderId: sub(1041),
      reasonCode: 'not_as_described',
      status: 'withdrawn',
      createdAt: daysAgo(9),
      resolution: null,
      messages: [msg(71, 'customer', 'آسفة، تبيّن أن الطلب صحيح. أسحب النزاع.', daysAgo(8))],
    },
  ];
}

function buildReturns(): AdminReturn[] {
  return [
    {
      id: oid(7, 1),
      subOrderId: sub(1039),
      reasonCode: 'damaged',
      description: 'وصلت القطعة مكسورة الحافة.',
      status: 'requested',
      requestedAt: daysAgo(4, 2),
      items: [{ orderItemId: item(1039), qty: 1 }],
    },
    {
      id: oid(7, 2),
      subOrderId: sub(1043),
      reasonCode: 'size_issue',
      description: 'المقاس أصغر من الجدول المذكور.',
      status: 'requested',
      requestedAt: daysAgo(0, 10),
      items: [{ orderItemId: item(1043), qty: 1 }],
    },
    {
      id: oid(7, 3),
      subOrderId: sub(1040),
      reasonCode: 'changed_mind',
      description: null,
      status: 'rejected',
      requestedAt: daysAgo(10),
      items: [{ orderItemId: item(1040), qty: 1 }],
    },
    {
      id: oid(7, 4),
      subOrderId: sub(1036),
      reasonCode: 'not_as_described',
      description: 'اللون مختلف عن الصورة.',
      status: 'received',
      requestedAt: daysAgo(22),
      items: [{ orderItemId: item(1036, 0, 1), qty: 1 }],
    },
  ];
}

export function seedAdminOps(): AdminOpsSlice {
  return {
    adminApplicants: APPLICANTS.map((a) => ({ ...a })),
    adminVendorMeta: buildMeta(),
    adminVendorDocs: buildDocs(),
    adminBankAccounts: buildBanks(),
    adminProductReasons: {},
    adminReviewReasons: { [uid(11, 42)]: 'يحتوي على رقم هاتف وإعلان لمتجر آخر.' },
    adminTransfers: buildTransfers(),
    adminRefunds: buildRefunds(),
    adminPayouts: buildPayouts(),
    adminDisputes: buildDisputes(),
    adminReturns: buildReturns(),
    adminTotpCustomers: [uid(7, 1), uid(7, 3), uid(7, 6)],
  };
}
