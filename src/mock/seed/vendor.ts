import { uid } from './catalog';
import { daysAgo, NOW } from './core';

/**
 * بذرة قسم «vendor» — ما يخصّ لوحة التاجر وحدها فوق البذرة المشتركة (core.ts): وثائق التأهيل
 * والحساب البنكي، وصور المنتجات وسماتها، وحركات المخزون، ومناطق الشحن، والكوبونات، والنافذة
 * الإعلانية، والمحفظة ودفترها والسحوبات، والمحادثات والنزاعات. كلها أرقام ثابتة للعرض — لا حسابات.
 *
 * Section seed slice for "vendor" (extra collections beyond the shared core). The vendor is the
 * owner of DEMO_SHOP_ID (بيت الفخار). Every number here is a fixture, not a computed rule.
 */

export type DocType = 'commercial_register' | 'national_id' | 'tax_card' | 'bank_proof';

export interface VendorDoc {
  type: DocType;
  status: 'missing' | 'pending' | 'accepted' | 'rejected';
  originalName: string | null;
  sizeBytes: number | null;
  uploadedAt: string | null;
}

export interface VendorOnboardingState {
  submittedAt: string | null;
  approvedAt: string | null;
  settlementCurrency: string;
  documents: VendorDoc[];
  bank: { holderName: string; iban: string; bankName: string; swift: string | null } | null;
  /** شعار وغلاف رفعهما الزائر (blob:) — وإلا صورتا المتجر المشتركتان */
  logoUrl: string | null | undefined;
  coverUrl: string | null | undefined;
}

export interface VendorImage {
  id: string;
  variantId: string | null;
  optionValueId: string | null;
  url: string;
  sort: number;
}

export interface VendorAttrValue {
  attributeId: string;
  valueId: string | null;
  text: string | null;
  textEn: string | null;
  number: string | null;
  boolean: boolean | null;
}

export interface VendorVariantExtra {
  barcode: string | null;
  weightGrams: number | null;
  isActive: boolean;
}

export interface VendorMovement {
  id: string;
  variantId: string;
  delta: number;
  reason: string;
  note: string | null;
  createdAt: string;
  balance: number;
}

export interface VendorRate {
  id: string;
  method: 'flat' | 'by_weight' | 'free_over';
  priceMinorUnits: string;
  perKgMinorUnits: string | null;
  freeOverMinorUnits: string | null;
  minDays: number;
  maxDays: number;
  isActive: boolean;
}

export interface VendorZone {
  id: string;
  nameAr: string;
  nameEn: string | null;
  isActive: boolean;
  regions: { country: string; region: string | null; city: string | null }[];
  rates: VendorRate[];
}

export interface VendorCouponRec {
  id: string;
  code: string;
  type: 'percent' | 'fixed' | 'free_shipping';
  valueBps: number | null;
  valueMinorUnits: string | null;
  maxDiscountMinorUnits: string | null;
  minOrderMinorUnits: string | null;
  usageLimitTotal: number | null;
  usageLimitPerUser: number | null;
  usedCount: number;
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
  campaignId: string | null;
  createdAt: string;
}

export interface VendorCampaign {
  id: string;
  nameAr: string;
  nameEn?: string | null;
  startsAt: string;
  endsAt: string;
}

export interface VendorPopupRec {
  id: string;
  titleAr: string;
  bodyAr: string | null;
  /** العنوان والنصّ بالإنجليزية — بلاهما يرى الزائر الإنجليزي العربي */
  titleEn?: string | null;
  bodyEn?: string | null;
  imageKey: string | null;
  imageUrl: string | null;
  ctaKind: 'product' | 'category' | 'coupon' | null;
  ctaLabel: string | null;
  productId: string | null;
  vendorCategoryId: string | null;
  couponId: string | null;
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
  stoppedByAdmin: boolean;
  views: number;
  clicks: number;
  createdAt: string;
}

export interface VendorLedgerEntry {
  id: string;
  createdAt: string;
  entryType: string;
  direction: 'credit' | 'debit';
  bucket: 'pending' | 'available';
  amountMinor: number;
  subOrderNumber: string | null;
  memo: string | null;
}

export interface VendorPayoutRec {
  id: string;
  amountMinor: number;
  status: 'requested' | 'approved' | 'processing' | 'paid' | 'rejected';
  requestedAt: string;
  paidAt: string | null;
  transferReference: string | null;
  rejectReason: string | null;
  bankId: string;
}

export interface VendorBankRec {
  id: string;
  bankName: string;
  holderName: string;
  iban: string;
  swift: string | null;
  isDefault: boolean;
  verified: boolean;
  archived: boolean;
}

export interface VendorMessage {
  id: string;
  side: 'customer' | 'vendor';
  body: string;
  createdAt: string;
}

export interface VendorConversation {
  id: string;
  customerId: string;
  kind: 'product' | 'order' | 'general';
  productId: string | null;
  subOrderId: string | null;
  unread: boolean;
  messages: VendorMessage[];
}

export interface VendorDispute {
  id: string;
  subOrderId: string;
  reasonCode: string;
  status: 'open' | 'escalated' | 'withdrawn' | 'resolved_customer' | 'resolved_vendor';
  createdAt: string;
  resolution: string | null;
  messages: { id: string; senderRole: string; body: string; createdAt: string }[];
}

export interface VendorReturn {
  id: string;
  subOrderId: string;
  items: { orderItemId: string; qty: number }[];
  reasonCode: string;
  description: string | null;
  status: 'requested' | 'approved' | 'rejected';
  requestedAt: string;
  resolvedAt: string | null;
  resolutionNote: string | null;
}

export interface VendorSlice {
  vendorOnboarding: VendorOnboardingState;
  /** صور المنتج كما رتّبها التاجر — المنتج الغائب هنا صورته الأولى من البذرة */
  vendorImages: Record<string, VendorImage[]>;
  vendorAttrs: Record<string, VendorAttrValue[]>;
  vendorVariantExtras: Record<string, VendorVariantExtra>;
  vendorMovements: VendorMovement[];
  vendorZones: VendorZone[];
  vendorCoupons: VendorCouponRec[];
  vendorCampaigns: VendorCampaign[];
  vendorPopups: VendorPopupRec[];
  /** إعلان الإدارة في اللوحة أُغلق — لا يعود */
  vendorAnnouncementSeen: boolean;
  vendorLedger: VendorLedgerEntry[];
  vendorPayouts: VendorPayoutRec[];
  vendorBanks: VendorBankRec[];
  vendorCommission: { baseBps: number; discount: { code: string; pointsBps: number; expiresAt: string } | null };
  vendorConversations: VendorConversation[];
  vendorDisputes: VendorDispute[];
  vendorReturns: VendorReturn[];
}

const DAY = 86_400_000;
const daysAhead = (d: number): string => new Date(NOW + d * DAY).toISOString();
/** معرّفات هذا القسم: الأنواع 20 وما بعدها لا تتصادم مع البذرة المشتركة */
const id = (kind: number, n: number): string => uid(kind, n);

function ledger(): VendorLedgerEntry[] {
  // [قبل كم يوم، النوع، الاتجاه، الجيب، المبلغ بالفلس، الطلب الفرعي، ملاحظة]
  const rows: [number, string, 'credit' | 'debit', 'pending' | 'available', number, string | null, string | null][] = [
    [72, 'sale_credit', 'credit', 'pending', 285000, 'BST-2026-001018-1', 'طلب جملة — 30 طبقاً لمطعم'],
    [72, 'commission_debit', 'debit', 'pending', 28500, 'BST-2026-001018-1', null],
    [57, 'hold_release_out', 'debit', 'pending', 256500, 'BST-2026-001018-1', null],
    [57, 'hold_release_in', 'credit', 'available', 256500, 'BST-2026-001018-1', null],
    [58, 'sale_credit', 'credit', 'pending', 37000, 'BST-2026-001030-1', null],
    [58, 'commission_debit', 'debit', 'pending', 3700, 'BST-2026-001030-1', null],
    [55, 'sale_credit', 'credit', 'pending', 48500, 'BST-2026-001031-1', null],
    [55, 'shipping_credit', 'credit', 'pending', 2500, 'BST-2026-001031-1', null],
    [55, 'commission_debit', 'debit', 'pending', 4850, 'BST-2026-001031-1', null],
    [44, 'hold_release_out', 'debit', 'pending', 33300, 'BST-2026-001030-1', null],
    [44, 'hold_release_in', 'credit', 'available', 33300, 'BST-2026-001030-1', null],
    [41, 'hold_release_out', 'debit', 'pending', 46150, 'BST-2026-001031-1', null],
    [41, 'hold_release_in', 'credit', 'available', 46150, 'BST-2026-001031-1', null],
    [40, 'payout_debit', 'debit', 'available', 60000, null, 'تحويل إلى البنك العربي'],
    [30, 'sale_credit', 'credit', 'pending', 32000, 'BST-2026-001035-1', null],
    [30, 'shipping_credit', 'credit', 'pending', 2500, 'BST-2026-001035-1', null],
    [30, 'commission_debit', 'debit', 'pending', 3200, 'BST-2026-001035-1', null],
    [25, 'sale_credit', 'credit', 'pending', 33500, 'BST-2026-001036-1', null],
    [25, 'shipping_credit', 'credit', 'pending', 2500, 'BST-2026-001036-1', null],
    [25, 'commission_debit', 'debit', 'pending', 3350, 'BST-2026-001036-1', null],
    [18, 'hold_release_out', 'debit', 'pending', 31300, 'BST-2026-001035-1', null],
    [18, 'hold_release_in', 'credit', 'available', 31300, 'BST-2026-001035-1', null],
    [15, 'sale_credit', 'credit', 'pending', 24000, 'BST-2026-001039-1', null],
    [15, 'commission_debit', 'debit', 'pending', 2400, 'BST-2026-001039-1', null],
    [13, 'sale_credit', 'credit', 'pending', 6500, 'BST-2026-001040-1', null],
    [13, 'shipping_credit', 'credit', 'pending', 2500, 'BST-2026-001040-1', null],
    [13, 'commission_debit', 'debit', 'pending', 650, 'BST-2026-001040-1', null],
    [11, 'hold_release_out', 'debit', 'pending', 32650, 'BST-2026-001036-1', null],
    [11, 'hold_release_in', 'credit', 'available', 32650, 'BST-2026-001036-1', null],
    [10, 'payout_debit', 'debit', 'available', 45000, null, 'تحويل إلى البنك العربي'],
    [9, 'adjustment_credit', 'credit', 'available', 1500, null, 'تعويض فرق شحن طلب سابق'],
    [8, 'sale_credit', 'credit', 'pending', 37000, 'BST-2026-001042-1', null],
    [8, 'shipping_credit', 'credit', 'pending', 2500, 'BST-2026-001042-1', null],
    [8, 'commission_debit', 'debit', 'pending', 3700, 'BST-2026-001042-1', null],
    [3, 'sale_credit', 'credit', 'pending', 32000, 'BST-2026-001045-1', null],
    [3, 'shipping_credit', 'credit', 'pending', 2500, 'BST-2026-001045-1', null],
    [3, 'commission_debit', 'debit', 'pending', 3200, 'BST-2026-001045-1', null],
    [2, 'refund_debit', 'debit', 'pending', 4000, 'BST-2026-001039-1', 'ردّ جزئي — حافة مكسورة'],
  ];
  return rows.map(([d, entryType, direction, bucket, amountMinor, subOrderNumber, memo], i) => ({
    id: id(30, i + 1),
    createdAt: daysAgo(d, 10 - (i % 8)),
    entryType,
    direction,
    bucket,
    amountMinor,
    subOrderNumber,
    memo,
  }));
}

function conversations(): VendorConversation[] {
  const c = (n: number) => uid(7, n);
  const m = (convo: number, k: number, side: 'customer' | 'vendor', body: string, days: number, hours = 0): VendorMessage => ({
    id: id(40, convo * 100 + k),
    side,
    body,
    createdAt: daysAgo(days, hours),
  });
  return [
    {
      id: id(39, 1),
      customerId: c(3),
      kind: 'product',
      productId: uid(3, 1),
      subOrderId: null,
      unread: true,
      messages: [
        m(1, 1, 'customer', 'مرحباً، هل الطبق الخليلي آمن للاستعمال في الفرن؟', 0, 5),
        m(1, 2, 'customer', 'وهل يتوفّر بقطر أكبر من 28 سم؟', 0, 4),
      ],
    },
    {
      id: id(39, 2),
      customerId: c(1),
      kind: 'order',
      productId: null,
      subOrderId: uid(9, 10480),
      unread: true,
      messages: [m(2, 1, 'customer', 'طلبت كوبين باللون الأخضر، هل يمكن تغيير أحدهما إلى العنّابي قبل الشحن؟', 0, 2)],
    },
    {
      id: id(39, 3),
      customerId: c(4),
      kind: 'product',
      productId: uid(3, 3),
      subOrderId: null,
      unread: false,
      messages: [
        m(3, 1, 'customer', 'هل المزهرية الكبيرة تتحمّل الماء للزهور الطبيعية؟', 2, 3),
        m(3, 2, 'vendor', 'نعم، داخلها مزجج بالكامل ولا يسرّب الماء.', 2, 1),
        m(3, 3, 'customer', 'ممتاز، شكراً لكم.', 1, 20),
      ],
    },
    {
      id: id(39, 4),
      customerId: c(7),
      kind: 'order',
      productId: null,
      subOrderId: uid(9, 10390),
      unread: false,
      messages: [
        m(4, 1, 'customer', 'وصلت المزهرية وحافتها مكسورة، أرسلت طلب إرجاع مع صورة.', 14, 6),
        m(4, 2, 'vendor', 'نعتذر جداً عن ذلك. استلمنا الطلب ونراجعه اليوم.', 14, 2),
      ],
    },
    {
      id: id(39, 5),
      customerId: c(5),
      kind: 'general',
      productId: null,
      subOrderId: null,
      unread: false,
      messages: [
        m(5, 1, 'customer', 'هل تقبلون طلبات بالجملة لمطعم؟ نحتاج 40 طبقاً.', 6, 8),
        m(5, 2, 'vendor', 'أهلاً بك! نعم، نجهّز الكميات الكبيرة خلال أسبوعين. سنرسل لك عرض سعر.', 6, 5),
      ],
    },
    {
      id: id(39, 6),
      customerId: c(8),
      kind: 'product',
      productId: uid(3, 5),
      subOrderId: null,
      unread: false,
      messages: [
        m(6, 1, 'customer', 'متى تعود فناجين الشاي المزججة؟', 9, 4),
        m(6, 2, 'vendor', 'هذا المقاس غير متوفّر حالياً، ونخبرك حين يعود.', 9, 1),
      ],
    },
  ];
}

export function seedVendor(): VendorSlice {
  const bankId = id(33, 1);
  return {
    vendorOnboarding: {
      submittedAt: '2025-03-10T09:00:00.000Z',
      approvedAt: '2025-03-14T09:00:00.000Z',
      settlementCurrency: 'JOD',
      documents: [
        { type: 'commercial_register', status: 'accepted', originalName: 'سجل-تجاري-بيت-الفخار.pdf', sizeBytes: 482_113, uploadedAt: '2025-03-09T10:12:00.000Z' },
        { type: 'national_id', status: 'accepted', originalName: 'هوية-ليلى-حداد.jpg', sizeBytes: 1_204_551, uploadedAt: '2025-03-09T10:15:00.000Z' },
        { type: 'tax_card', status: 'accepted', originalName: 'tax-certificate.pdf', sizeBytes: 233_870, uploadedAt: '2025-03-09T10:20:00.000Z' },
        { type: 'bank_proof', status: 'accepted', originalName: 'bank-letter.pdf', sizeBytes: 158_024, uploadedAt: '2025-03-09T10:24:00.000Z' },
      ],
      bank: { holderName: 'ليلى حداد', iban: 'JO94CBJO0010000000000131000302', bankName: 'البنك العربي', swift: 'ARABJOAX' },
      logoUrl: undefined,
      coverUrl: undefined,
    },
    vendorImages: {},
    vendorAttrs: {},
    vendorVariantExtras: {},
    vendorMovements: [
      // سجلّ قصير لكل متغيّر يُبنى عند الطلب من الموجود؛ هذه حركات تاجر حقيقية فوقه
      { id: id(31, 1), variantId: uid(4, 10), delta: 20, reason: 'import', note: 'دفعة جديدة من الورشة', createdAt: daysAgo(20, 3), balance: 16 },
      { id: id(31, 2), variantId: uid(4, 10), delta: -2, reason: 'damage', note: 'كسر أثناء التغليف', createdAt: daysAgo(12, 5), balance: 14 },
      { id: id(31, 3), variantId: uid(4, 50), delta: -3, reason: 'sale', note: null, createdAt: daysAgo(9, 2), balance: 0 },
    ],
    vendorZones: [
      {
        id: id(32, 1),
        nameAr: 'عمّان الكبرى',
        nameEn: 'Greater Amman',
        isActive: true,
        regions: [
          { country: 'JO', region: 'عمّان', city: null },
          { country: 'JO', region: 'الزرقاء', city: 'الزرقاء' },
        ],
        rates: [
          { id: id(34, 1), method: 'flat', priceMinorUnits: '2500', perKgMinorUnits: null, freeOverMinorUnits: null, minDays: 1, maxDays: 2, isActive: true },
          { id: id(34, 2), method: 'free_over', priceMinorUnits: '2500', perKgMinorUnits: null, freeOverMinorUnits: '50000', minDays: 1, maxDays: 2, isActive: true },
        ],
      },
      {
        id: id(32, 2),
        nameAr: 'باقي محافظات الأردن',
        nameEn: 'Rest of Jordan',
        isActive: true,
        regions: [{ country: 'JO', region: null, city: null }],
        rates: [
          { id: id(34, 3), method: 'by_weight', priceMinorUnits: '3000', perKgMinorUnits: '500', freeOverMinorUnits: null, minDays: 2, maxDays: 4, isActive: true },
        ],
      },
      {
        id: id(32, 3),
        nameAr: 'السعودية',
        nameEn: 'Saudi Arabia',
        isActive: false,
        regions: [
          { country: 'SA', region: null, city: 'الرياض' },
          { country: 'SA', region: null, city: 'جدة' },
        ],
        rates: [
          { id: id(34, 4), method: 'flat', priceMinorUnits: '12000', perKgMinorUnits: null, freeOverMinorUnits: null, minDays: 5, maxDays: 9, isActive: true },
        ],
      },
    ],
    vendorCoupons: [
      { id: id(35, 1), code: 'POTTERY10', type: 'percent', valueBps: 1000, valueMinorUnits: null, maxDiscountMinorUnits: '5000', minOrderMinorUnits: '20000', usageLimitTotal: 100, usageLimitPerUser: 1, usedCount: 23, startsAt: daysAgo(20), endsAt: daysAhead(25), isActive: true, campaignId: null, createdAt: daysAgo(21) },
      { id: id(35, 2), code: 'MUG5', type: 'fixed', valueBps: null, valueMinorUnits: '5000', maxDiscountMinorUnits: null, minOrderMinorUnits: '30000', usageLimitTotal: 50, usageLimitPerUser: 1, usedCount: 46, startsAt: daysAgo(30), endsAt: daysAhead(5), isActive: true, campaignId: null, createdAt: daysAgo(31) },
      { id: id(35, 3), code: 'FREESHIP', type: 'free_shipping', valueBps: null, valueMinorUnits: null, maxDiscountMinorUnits: null, minOrderMinorUnits: '25000', usageLimitTotal: null, usageLimitPerUser: 2, usedCount: 0, startsAt: daysAhead(4), endsAt: daysAhead(18), isActive: true, campaignId: null, createdAt: daysAgo(1) },
      { id: id(35, 4), code: 'RAMADAN20', type: 'percent', valueBps: 2000, valueMinorUnits: null, maxDiscountMinorUnits: '10000', minOrderMinorUnits: null, usageLimitTotal: 200, usageLimitPerUser: 1, usedCount: 118, startsAt: daysAgo(90), endsAt: daysAgo(60), isActive: true, campaignId: null, createdAt: daysAgo(95) },
      { id: id(35, 5), code: 'OPENING', type: 'fixed', valueBps: null, valueMinorUnits: '3000', maxDiscountMinorUnits: null, minOrderMinorUnits: '15000', usageLimitTotal: 30, usageLimitPerUser: 1, usedCount: 12, startsAt: daysAgo(120), endsAt: daysAhead(60), isActive: false, campaignId: null, createdAt: daysAgo(121) },
    ],
    vendorCampaigns: [
      { id: id(36, 1), nameAr: 'تخفيضات الشتاء', nameEn: 'Winter sale', startsAt: daysAgo(2), endsAt: daysAhead(20) },
      { id: id(36, 2), nameAr: 'هدايا العيد', nameEn: 'Eid gifts', startsAt: daysAhead(10), endsAt: daysAhead(30) },
    ],
    vendorPopups: [
      {
        id: id(37, 1),
        titleAr: 'خصم 10% على كل الفخار',
        bodyAr: 'استعمل الكوبون POTTERY10 على طلب من 20 ديناراً فأكثر.',
        titleEn: '10% off all pottery',
        bodyEn: 'Use coupon POTTERY10 on orders of 20 JOD or more.',
        imageKey: 'popups/winter',
        imageUrl: '/uploads/popups/winter/full.webp',
        ctaKind: 'coupon',
        ctaLabel: 'انسخ الكوبون',
        productId: null,
        vendorCategoryId: null,
        couponId: id(35, 1),
        startsAt: daysAgo(5),
        endsAt: daysAhead(15),
        isActive: true,
        stoppedByAdmin: false,
        views: 842,
        clicks: 97,
        createdAt: daysAgo(6),
      },
      {
        id: id(37, 2),
        titleAr: 'تشكيلة الأكواب الجديدة',
        bodyAr: 'أكواب قهوة فخارية بثلاثة ألوان.',
        titleEn: 'The new mug collection',
        bodyEn: 'Clay coffee mugs in three colors.',
        imageKey: null,
        imageUrl: null,
        ctaKind: 'product',
        ctaLabel: 'شاهد الأكواب',
        productId: uid(3, 2),
        vendorCategoryId: null,
        couponId: null,
        startsAt: daysAgo(40),
        endsAt: daysAgo(25),
        isActive: false,
        stoppedByAdmin: false,
        views: 1310,
        clicks: 154,
        createdAt: daysAgo(41),
      },
    ],
    vendorAnnouncementSeen: false,
    vendorLedger: ledger(),
    vendorPayouts: [
      { id: id(38, 1), amountMinor: 60000, status: 'paid', requestedAt: daysAgo(42), paidAt: daysAgo(40), transferReference: 'TRX-88412', rejectReason: null, bankId },
      { id: id(38, 2), amountMinor: 25000, status: 'rejected', requestedAt: daysAgo(20), paidAt: null, transferReference: null, rejectReason: 'اسم صاحب الحساب لا يطابق اسم صاحب المتجر — حُدّث الحساب بعدها.', bankId },
      { id: id(38, 3), amountMinor: 45000, status: 'paid', requestedAt: daysAgo(12), paidAt: daysAgo(10), transferReference: 'TRX-90217', rejectReason: null, bankId },
      { id: id(38, 4), amountMinor: 20000, status: 'approved', requestedAt: daysAgo(1), paidAt: null, transferReference: null, rejectReason: null, bankId },
    ],
    vendorBanks: [
      { id: bankId, bankName: 'البنك العربي', holderName: 'ليلى حداد', iban: 'JO94CBJO0010000000000131000302', swift: 'ARABJOAX', isDefault: true, verified: true, archived: false },
      { id: id(33, 2), bankName: 'بنك الإسكان', holderName: 'ليلى حداد', iban: 'JO71HBHO0320000012345678901234', swift: null, isDefault: false, verified: true, archived: false },
      { id: id(33, 3), bankName: 'بنك القاهرة عمّان', holderName: 'ليلى حداد', iban: 'JO32CAAB1110000000000123456789', swift: null, isDefault: false, verified: false, archived: false },
    ],
    vendorCommission: { baseBps: 1000, discount: null },
    vendorConversations: conversations(),
    vendorDisputes: [
      {
        id: id(41, 1),
        subOrderId: uid(9, 10390),
        reasonCode: 'damaged',
        status: 'open',
        createdAt: daysAgo(13, 4),
        resolution: null,
        messages: [
          { id: id(42, 1), senderRole: 'customer', body: 'المزهرية وصلت مكسورة الحافة والصور مرفقة بطلب الإرجاع. أريد استرداد المبلغ كاملاً.', createdAt: daysAgo(13, 4) },
          { id: id(42, 2), senderRole: 'vendor_owner', body: 'نعتذر عن ذلك. نقترح استبدال القطعة بأخرى سليمة على حسابنا، أو ردّ المبلغ بعد وصول القطعة.', createdAt: daysAgo(12, 20) },
          { id: id(42, 3), senderRole: 'customer', body: 'أفضّل الاستبدال إن كان الشحن خلال هذا الأسبوع.', createdAt: daysAgo(12, 6) },
        ],
      },
      {
        id: id(41, 2),
        subOrderId: uid(9, 10340),
        reasonCode: 'not_received',
        status: 'escalated',
        createdAt: daysAgo(30, 2),
        resolution: null,
        messages: [
          { id: id(42, 4), senderRole: 'customer', body: 'مرّ أسبوعان ولم يصلني الطلب.', createdAt: daysAgo(30, 2) },
          { id: id(42, 5), senderRole: 'vendor_owner', body: 'الناقل أبلغنا أن العنوان غير مكتمل، وحاولنا الاتصال بك مرتين.', createdAt: daysAgo(29, 10) },
        ],
      },
      {
        id: id(41, 3),
        subOrderId: uid(9, 10360),
        reasonCode: 'not_as_described',
        status: 'resolved_vendor',
        createdAt: daysAgo(22, 5),
        resolution: 'القطعة مطابقة للصور والوصف المنشور — حُسم النزاع لصالح المتجر.',
        messages: [
          { id: id(42, 6), senderRole: 'customer', body: 'لون الطبق أفتح من الصورة.', createdAt: daysAgo(22, 5) },
          { id: id(42, 7), senderRole: 'vendor_owner', body: 'كل قطعة مرسومة باليد وقد يختلف اللون قليلاً، وهذا مذكور في الوصف.', createdAt: daysAgo(22, 1) },
          { id: id(42, 8), senderRole: 'admin', body: 'راجعنا الصور والوصف: القطعة مطابقة.', createdAt: daysAgo(19, 3) },
        ],
      },
    ],
    vendorReturns: [
      {
        id: id(43, 1),
        subOrderId: uid(9, 10390),
        items: [{ orderItemId: uid(10, 103900), qty: 1 }],
        reasonCode: 'damaged',
        description: 'وصلت القطعة مكسورة الحافة',
        status: 'requested',
        requestedAt: daysAgo(14, 6),
        resolvedAt: null,
        resolutionNote: null,
      },
    ],
  };
}
