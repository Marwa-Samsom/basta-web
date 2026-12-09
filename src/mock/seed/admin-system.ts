import { uid } from './catalog';
import { daysAgo, DEMO_USER } from './core';

/**
 * بذرة قسم «admin-system» — الكتالوج والمحتوى والمال والنظام في لوحة الإدارة: الكوبونات والحملات
 * والإعلانات واللافتات والصفحات وقوالب الإشعارات والعمولة والصرف والإعدادات والمديرون والسجل.
 * أرقام ثابتة للعرض — لا حساب حقيقي.
 *
 * Section seed slice for "admin-system" (extra collections beyond the shared core).
 * Local ID kinds: 30 coupon, 31 campaign, 32 popup, 33 banner, 34 page, 35 commission rule,
 * 36 commission code, 37 redemption, 38 fx rate, 39 tax, 40 admin user, 41 audit entry.
 */

/** ما لا تحمله الخصيصة المشتركة: نوع الإدخال كما تعرضه الإدارة والوحدة والتصفية والأرشفة */
export interface AdminAttrMeta {
  inputType: 'select' | 'multiselect' | 'number' | 'text' | 'boolean';
  unit: string | null;
  isFilterable: boolean;
  archivedAt: string | null;
  /** كم منتجاً يحمل قيمة لها (للخصائص غير المحورية) — رقم عرض */
  productValues: number;
}

export interface AdminCoupon {
  id: string;
  code: string;
  scope: 'platform' | 'vendor';
  vendorId: string | null;
  type: 'percent' | 'fixed' | 'free_shipping';
  valueBps: number | null;
  valueMinorUnits: string | null;
  maxDiscountMinorUnits: string | null;
  minOrderMinorUnits: string | null;
  currency: string | null;
  usageLimitTotal: number | null;
  usageLimitPerUser: number | null;
  usedCount: number;
  fundedBy: 'platform' | 'vendor';
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
}

export interface AdminCampaign {
  id: string;
  nameAr: string;
  nameEn: string | null;
  placement: 'home_top' | 'home_middle';
  startsAt: string;
  endsAt: string;
  isActive: boolean;
  couponId: string | null;
  visitorPopup: { placement: 'home' | 'storefront'; imageKey: string | null; imageUrl: string | null } | null;
  inviteVendors: boolean;
  productIds: string[];
  participants: { shopId: string; couponId: string; joinedAt: string }[];
}

export interface AdminPopup {
  id: string;
  kind: 'admin_vendor' | 'store_visitor';
  titleAr: string;
  bodyAr: string | null;
  /** العنوان والنصّ بالإنجليزية — بلاهما يرى الزائر الإنجليزي العربي */
  titleEn?: string | null;
  bodyEn?: string | null;
  imageKey: string | null;
  imageUrl: string | null;
  ctaLabel: string | null;
  ctaPath: string | null;
  ctaKind: string | null;
  audience: 'approved' | 'approved_review' | null;
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
  /** أوقفته الإدارة نهائياً */
  stopped: boolean;
  views: number;
  clicks: number;
  createdAt: string;
  shopId: string | null;
  commissionCode: { id: string; code: string } | null;
}

export interface AdminBanner {
  id: string;
  placement: string;
  imageKey: string;
  imageUrl: string;
  linkUrl: string | null;
  titleAr: string | null;
  titleEn: string | null;
  sort: number;
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
}

export interface AdminPage {
  id: string;
  slug: string;
  titleAr: string;
  bodyAr: string;
  titleEn: string | null;
  bodyEn: string | null;
  isPublished: boolean;
  updatedAt: string;
  slugLocked: boolean;
}

export interface AdminTemplate {
  channel: string;
  subject: string | null;
  body: string;
  isEnabled: boolean;
  reviewedAt: string | null;
  reviewedBy: string | null;
  updatedAt: string;
}

export interface AdminTemplateEvent {
  code: string;
  labelAr: string;
  labelEn: string;
  audience: 'customer' | 'vendor' | 'admin';
  variables: string[];
  sample: Record<string, string>;
  sampleEn: Record<string, string>;
  locked?: boolean;
  mandatory?: boolean;
  templates: AdminTemplate[];
  templatesEn: Omit<AdminTemplate, 'isEnabled'>[];
}

export interface AdminCommissionRule {
  id: string;
  scope: 'global' | 'vendor';
  vendorId: string | null;
  rateBps: number;
  effectiveFrom: string;
  effectiveTo: string | null;
}

export interface AdminCommissionCode {
  id: string;
  code: string;
  pointsBps: number;
  startsAt: string | null;
  endsAt: string | null;
  durationDays: number;
  maxRedemptions: number | null;
  isActive: boolean;
  createdAt: string;
  redemptions: { id: string; vendorId: string; redeemedAt: string; expiresAt: string }[];
}

export interface AdminFxRate {
  id: string;
  quoteCode: string;
  rate: string;
  source: string;
  effectiveAt: string;
}

export interface AdminSetting {
  key: string;
  value: string | number;
  updatedAt: string | null;
}

export interface AdminTax {
  id: string;
  country: string;
  rateBps: number;
  isPriceInclusive: boolean;
  effectiveFrom: string;
}

export interface AdminUser {
  id: string;
  email: string;
  fullName: string;
  status: string;
  twoFactor: boolean;
  lastLoginAt: string | null;
  permissions: string[];
  isOwner: boolean;
}

export interface AdminAuditEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  actorRole: string | null;
  beforeJson: unknown;
  afterJson: unknown;
  ip: string | null;
  createdAt: string;
  actor: { email: string | null; fullName: string | null } | null;
}

export interface AdminSystemSlice {
  adminAttrMeta: Record<string, AdminAttrMeta>;
  adminCoupons: AdminCoupon[];
  adminCampaigns: AdminCampaign[];
  adminPopups: AdminPopup[];
  adminBanners: AdminBanner[];
  adminFeatured: string[];
  adminPages: AdminPage[];
  adminTemplates: AdminTemplateEvent[];
  adminCommissionRules: AdminCommissionRule[];
  adminCommissionCodes: AdminCommissionCode[];
  adminFxRates: AdminFxRate[];
  adminSettings: AdminSetting[];
  adminTaxes: AdminTax[];
  adminUsers: AdminUser[];
  adminAudit: AdminAuditEntry[];
}

/** كل الصلاحيات كما في الخادم (permissions.ts) */
export const ADMIN_PERMISSIONS = [
  'vendors.review',
  'catalog.manage',
  'orders.manage',
  'orders.cancel',
  'disputes.resolve',
  'payouts.approve',
  'commissions.edit',
  'coupons.manage',
  'content.manage',
  'customers.manage',
  'settings.edit',
  'reports.view',
  'audit.view',
  'users.manage',
];

const shop = (n: number) => uid(1, n);
const product = (n: number) => uid(3, n);

function coupons(): AdminCoupon[] {
  const c = (
    n: number,
    code: string,
    shopN: number | null,
    type: AdminCoupon['type'],
    value: number | null,
    currency: string | null,
    used: number,
    limit: number | null,
    starts: number | null,
    ends: number | null,
    isActive = true,
  ): AdminCoupon => ({
    id: uid(30, n),
    code,
    scope: shopN ? 'vendor' : 'platform',
    vendorId: shopN ? shop(shopN) : null,
    type,
    valueBps: type === 'percent' ? value : null,
    valueMinorUnits: type === 'fixed' && value !== null ? String(value) : null,
    maxDiscountMinorUnits: null,
    minOrderMinorUnits: type === 'fixed' && currency ? String(currency === 'USD' ? 3000 : 20000) : null,
    currency: type === 'fixed' ? currency : null,
    usageLimitTotal: limit,
    usageLimitPerUser: 1,
    usedCount: used,
    fundedBy: shopN ? 'vendor' : 'platform',
    startsAt: starts === null ? null : daysAgo(starts),
    endsAt: ends === null ? null : daysAgo(ends),
    isActive,
  });
  return [
    c(1, 'POTTERY10', 1, 'percent', 1000, null, 34, 100, 20, -25),
    c(2, 'OLIVE5', 2, 'fixed', 5000, 'JOD', 58, 60, 30, -10),
    c(3, 'THYME-SHIP', 2, 'free_shipping', null, null, 12, null, 5, -40),
    c(4, 'THREADS15', 3, 'percent', 1500, null, 0, 50, -5, -35),
    c(5, 'BOOKS20', 4, 'percent', 2000, null, 41, 41, 60, 5),
    c(6, 'SPICES25', 5, 'percent', 2500, null, 77, 200, 120, 60),
    c(7, 'SPICE7', 5, 'fixed', 700, 'USD', 9, 30, 10, -50, false),
    c(8, 'WINTER15', null, 'percent', 1500, null, 212, 500, 70, -20, false),
    c(9, 'POTTERY-EID', 1, 'fixed', 3000, 'JOD', 5, 25, 3, -12),
    c(10, 'PAPER5', 6, 'percent', 500, null, 18, null, 45, null),
  ];
}

function campaigns(): AdminCampaign[] {
  return [
    {
      id: uid(31, 1),
      nameAr: 'موسم الشتاء — صُنع باليد',
      nameEn: 'Winter season — handmade',
      placement: 'home_top',
      startsAt: daysAgo(10),
      endsAt: daysAgo(-20),
      isActive: true,
      couponId: uid(30, 1),
      visitorPopup: { placement: 'home', imageKey: 'popups/winter', imageUrl: '/uploads/popups/winter/full.webp' },
      inviteVendors: true,
      productIds: [1, 2, 8, 15, 21, 28].map(product),
      participants: [
        { shopId: shop(1), couponId: uid(30, 1), joinedAt: daysAgo(9) },
        { shopId: shop(2), couponId: uid(30, 3), joinedAt: daysAgo(7) },
        { shopId: shop(5), couponId: uid(30, 6), joinedAt: daysAgo(4) },
      ],
    },
    {
      id: uid(31, 2),
      nameAr: 'مؤونة البيت',
      nameEn: 'Pantry staples',
      placement: 'home_middle',
      startsAt: daysAgo(3),
      endsAt: daysAgo(-30),
      isActive: true,
      couponId: uid(30, 2),
      visitorPopup: null,
      inviteVendors: false,
      productIds: [8, 9, 10, 11].map(product),
      participants: [],
    },
    {
      id: uid(31, 3),
      nameAr: 'عيد الأم',
      nameEn: 'Mother’s Day',
      placement: 'home_top',
      startsAt: daysAgo(-12),
      endsAt: daysAgo(-26),
      isActive: true,
      couponId: null,
      visitorPopup: { placement: 'storefront', imageKey: null, imageUrl: null },
      inviteVendors: true,
      productIds: [3, 15, 16].map(product),
      participants: [{ shopId: shop(3), couponId: uid(30, 4), joinedAt: daysAgo(1) }],
    },
    {
      id: uid(31, 4),
      nameAr: 'تطريز يحكي حكاية',
      nameEn: null,
      placement: 'home_middle',
      startsAt: daysAgo(6),
      endsAt: daysAgo(-14),
      isActive: false,
      couponId: null,
      visitorPopup: null,
      inviteVendors: false,
      productIds: [15, 16, 17].map(product),
      participants: [],
    },
    {
      id: uid(31, 5),
      nameAr: 'تخفيضات الصيف',
      nameEn: 'Summer sale',
      placement: 'home_top',
      startsAt: daysAgo(150),
      endsAt: daysAgo(110),
      isActive: true,
      couponId: uid(30, 8),
      visitorPopup: null,
      inviteVendors: true,
      productIds: [1, 4, 7, 21, 22].map(product),
      participants: [{ shopId: shop(4), couponId: uid(30, 5), joinedAt: daysAgo(140) }],
    },
    {
      id: uid(31, 6),
      nameAr: 'العودة إلى المدارس',
      nameEn: 'Back to school',
      placement: 'home_middle',
      startsAt: daysAgo(95),
      endsAt: daysAgo(70),
      isActive: true,
      couponId: null,
      visitorPopup: null,
      inviteVendors: false,
      productIds: [35, 36].map(product),
      participants: [],
    },
  ];
}

function popups(): AdminPopup[] {
  const base = {
    imageKey: null,
    imageUrl: null,
    ctaKind: null,
    stopped: false,
    shopId: null,
    commissionCode: null,
  };
  return [
    {
      ...base,
      id: uid(32, 1),
      kind: 'admin_vendor',
      titleAr: 'حملة الشتاء بدأت — شارك بكوبون',
      bodyAr: 'أنشئ كوبوناً لمتجرك من «الكوبونات» واربطه بحملة الشتاء ليظهر في الرئيسية.',
      titleEn: 'The winter campaign has started — join with a coupon',
      bodyEn: 'Create a coupon for your shop under Coupons and link it to the winter campaign to appear on the home page.',
      imageKey: 'popups/winter',
      imageUrl: '/uploads/popups/winter/full.webp',
      ctaLabel: 'أنشئ كوبوناً',
      ctaPath: '/vendor/coupons',
      ctaKind: 'internal',
      audience: 'approved',
      startsAt: daysAgo(9),
      endsAt: daysAgo(-20),
      isActive: true,
      views: 6,
      clicks: 3,
      createdAt: daysAgo(9),
    },
    {
      ...base,
      id: uid(32, 2),
      kind: 'admin_vendor',
      titleAr: 'تحديث سياسة السحب',
      bodyAr: 'صار الحدّ الأدنى للسحب 20 ديناراً، وتُصرف السحوبات كل أحد وأربعاء.',
      titleEn: 'Payout policy update',
      bodyEn: 'The minimum payout is now 20 JOD, and payouts are sent every Sunday and Wednesday.',
      ctaLabel: 'المحفظة',
      ctaPath: '/vendor/finance',
      ctaKind: 'internal',
      audience: 'approved_review',
      startsAt: daysAgo(-3),
      endsAt: daysAgo(-17),
      isActive: true,
      views: 0,
      clicks: 0,
      createdAt: daysAgo(1),
    },
    {
      ...base,
      id: uid(32, 3),
      kind: 'admin_vendor',
      titleAr: 'صوّر منتجاتك بضوء النهار',
      bodyAr: 'الصور الواضحة تضاعف الزيارات — دليل قصير في ملف المتجر.',
      ctaLabel: null,
      ctaPath: null,
      audience: 'approved',
      startsAt: daysAgo(40),
      endsAt: daysAgo(25),
      isActive: true,
      views: 6,
      clicks: 2,
      createdAt: daysAgo(41),
    },
    {
      ...base,
      id: uid(32, 4),
      kind: 'admin_vendor',
      titleAr: 'صيانة مجدولة ليلة الجمعة',
      bodyAr: 'تتوقف اللوحة ساعة واحدة من 2 إلى 3 فجراً.',
      ctaLabel: null,
      ctaPath: null,
      audience: 'approved_review',
      startsAt: daysAgo(2),
      endsAt: daysAgo(-5),
      isActive: false,
      views: 2,
      clicks: 0,
      createdAt: daysAgo(3),
    },
    {
      ...base,
      id: uid(32, 5),
      kind: 'store_visitor',
      titleAr: 'خصم 10% على أول طلب',
      bodyAr: 'اكتب POTTERY10 في السلة.',
      imageKey: 'popups/winter',
      imageUrl: '/uploads/popups/winter/full.webp',
      ctaLabel: 'تسوّق الآن',
      ctaPath: '/shops/pottery-house',
      audience: null,
      startsAt: daysAgo(12),
      endsAt: daysAgo(-18),
      isActive: true,
      views: 412,
      clicks: 57,
      createdAt: daysAgo(12),
      shopId: shop(1),
    },
    {
      ...base,
      id: uid(32, 6),
      kind: 'store_visitor',
      titleAr: 'زيت الموسم الجديد وصل',
      bodyAr: 'كميات محدودة من معصرة العائلة.',
      ctaLabel: null,
      ctaPath: null,
      audience: null,
      startsAt: daysAgo(20),
      endsAt: daysAgo(-10),
      isActive: false,
      stopped: true,
      views: 230,
      clicks: 19,
      createdAt: daysAgo(20),
      shopId: shop(2),
    },
    {
      ...base,
      id: uid(32, 7),
      kind: 'store_visitor',
      titleAr: 'تخفيضات نهاية الموسم',
      bodyAr: null,
      ctaLabel: null,
      ctaPath: null,
      audience: null,
      startsAt: daysAgo(60),
      endsAt: daysAgo(30),
      isActive: true,
      views: 980,
      clicks: 102,
      createdAt: daysAgo(61),
      shopId: shop(4),
    },
  ];
}

function banners(): AdminBanner[] {
  const b = (
    n: number,
    placement: string,
    key: string,
    titleAr: string,
    titleEn: string | null,
    linkUrl: string,
    sort: number,
    isActive = true,
    ends: number | null = null,
  ): AdminBanner => ({
    id: uid(33, n),
    placement,
    imageKey: key,
    imageUrl: `/uploads/${key}/full.webp`,
    linkUrl,
    titleAr,
    titleEn,
    sort,
    startsAt: daysAgo(30 - n),
    endsAt: ends === null ? null : daysAgo(ends),
    isActive,
  });
  return [
    b(1, 'home_hero', 'banners/hero-1', 'صُنع باليد، من بيوتنا إلى بيتك', 'Handmade, from our homes to yours', '/shops', 0),
    b(2, 'home_hero', 'banners/hero-2', 'موسم الزيتون: زيت هذا العام وصل', 'Olive season: this year’s oil is here', '/shops/olive-thyme', 1),
    b(3, 'home_hero', 'banners/hero-3', 'تطريز يحكي حكاية', 'Embroidery that tells a story', '/shops/threads', 2, true, -40),
    b(4, 'home_middle', 'banners/middle-1', 'شحن مجاني فوق 40 دينار', 'Free shipping over 40 JOD', '/pages/shipping', 0),
    b(5, 'home_middle', 'popups/winter', 'خصم الشتاء 15%', 'Winter sale 15% off', '/shops', 1, false),
  ];
}

const PAGE_TEXT: [string, string, string, string, string, boolean, boolean][] = [
  [
    'about',
    'من نحن',
    'بسطة سوق إلكتروني يجمع البيوت المنتجة والورش الصغيرة في مكان واحد.\n\nنؤمن أن ما يُصنع باليد يستحق أن يصل إلى كل بيت، فنوفّر لكل بائع متجره ودفعه وشحنه، ونترك له وقته ليصنع.',
    'About us',
    'Basta is an online marketplace that brings home producers and small workshops together in one place.\n\nWe believe handmade goods deserve to reach every home, so we give each seller a shop, payments and shipping, and leave them time to create.',
    true,
    true,
  ],
  [
    'faq',
    'الأسئلة الشائعة',
    'كيف أدفع؟\nبالتحويل عبر كليك أو عند الاستلام، حسب ما يقبله المتجر.\n\nمتى يصل طلبي؟\nخلال 2–4 أيام داخل الأردن من شحنه.\n\nهل أستطيع الإرجاع؟\nنعم، خلال 14 يوماً من الاستلام إن كانت القطعة بحالتها.',
    'FAQ',
    'How do I pay?\nBy CliQ transfer or cash on delivery, depending on what the shop accepts.\n\nWhen will my order arrive?\nWithin 2–4 days inside Jordan once shipped.\n\nCan I return an item?\nYes, within 14 days of delivery if the item is in its original condition.',
    true,
    true,
  ],
  [
    'terms',
    'الشروط والأحكام',
    'باستعمالك بسطة توافق على هذه الشروط.\n\nالبائع مسؤول عن وصف منتجه وجودته، وبسطة وسيط يضمن الدفع والنزاعات وفق سياساته المعلنة.',
    'Terms and conditions',
    'By using Basta you agree to these terms.\n\nThe seller is responsible for describing their product and its quality; Basta is an intermediary that safeguards payments and disputes under its published policies.',
    true,
    false,
  ],
  [
    'returns',
    'سياسة الإرجاع',
    'يحقّ لك إرجاع القطعة خلال 14 يوماً من استلامها إن كانت بحالتها الأصلية.\n\nيُردّ المبلغ بالطريقة التي دفعت بها خلال 5 أيام عمل من استلام المتجر للقطعة.',
    'Returns policy',
    'You may return an item within 14 days of receiving it if it is in its original condition.\n\nThe amount is refunded to your original payment method within 5 working days of the shop receiving the item.',
    true,
    true,
  ],
  [
    'contact',
    'اتصل بنا',
    'فريق بسطة يردّ من الأحد إلى الخميس، 9 صباحاً – 5 مساءً.\n\nالبريد: hello@basta.demo\nالهاتف: 0790000000',
    'Contact us',
    'The Basta team replies Sunday to Thursday, 9 am – 5 pm.\n\nEmail: hello@basta.demo\nPhone: 0790000000',
    true,
    true,
  ],
  [
    'privacy',
    'سياسة الخصوصية',
    'نجمع ما يلزم لتوصيل طلبك فقط: اسمك وعنوانك وهاتفك.\n\nلا نبيع بياناتك ولا نشاركها إلا مع المتجر الذي تشتري منه وشركة الشحن.',
    'Privacy policy',
    'We collect only what is needed to deliver your order: your name, address and phone.\n\nWe never sell your data and share it only with the shop you buy from and the courier.',
    true,
    false,
  ],
  ['shipping', 'الشحن والتوصيل', 'نشحن داخل الأردن خلال يومي عمل من قبول المتجر للطلب.\n\nالشحن مجاني للطلبات فوق 40 ديناراً.', 'Shipping', 'We ship inside Jordan within two working days of the shop accepting the order.\n\nShipping is free for orders over 40 JOD.', true, false],
  ['sell-with-us', 'بِع معنا', 'افتح متجرك في دقائق، وابدأ البيع بعد مراجعة قصيرة لملفّك.', '', '', false, false],
];

function pages(): AdminPage[] {
  return PAGE_TEXT.map(([slug, titleAr, bodyAr, titleEn, bodyEn, isPublished, slugLocked], i) => ({
    id: uid(34, i + 1),
    slug,
    titleAr,
    bodyAr,
    titleEn: titleEn || null,
    bodyEn: bodyEn || null,
    isPublished,
    updatedAt: daysAgo(3 + i * 6),
    slugLocked,
  }));
}

function templates(): AdminTemplateEvent[] {
  const reviewed = (days: number) => ({ reviewedAt: daysAgo(days), reviewedBy: 'هبة الخطيب', updatedAt: daysAgo(days + 1) });
  const fresh = (days: number) => ({ reviewedAt: null, reviewedBy: null, updatedAt: daysAgo(days) });
  return [
    {
      code: 'order_placed',
      labelAr: 'تأكيد الطلب للمشتري',
      labelEn: 'Order confirmation for the buyer',
      audience: 'customer',
      variables: ['name', 'order_number', 'amount', 'store_count', 'link'],
      sample: { name: 'سارة', order_number: 'BST-2026-001048', amount: '125.500 د.أ', store_count: '2', link: '/account/orders/BST-2026-001048' },
      sampleEn: { name: 'Sara', order_number: 'BST-2026-001048', amount: 'JOD 125.500', store_count: '2', link: '/account/orders/BST-2026-001048' },
      templates: [
        { channel: 'email', subject: 'وصلنا طلبك {{order_number}}', body: 'أهلاً {{name}}،\n\nوصلنا طلبك {{order_number}} بقيمة {{amount}} من {{store_count}} متجر. تابعه من هنا: {{link}}', isEnabled: true, ...reviewed(12) },
        { channel: 'sms', subject: null, body: 'بسطة: وصلنا طلبك {{order_number}} بقيمة {{amount}}.', isEnabled: true, ...reviewed(12) },
        { channel: 'in_app', subject: null, body: 'وصلنا طلبك {{order_number}} — نُعلمك بكل خطوة.', isEnabled: true, ...reviewed(12) },
      ],
      templatesEn: [
        { channel: 'email', subject: 'We received your order {{order_number}}', body: 'Hi {{name}},\n\nWe received your order {{order_number}} for {{amount}} from {{store_count}} shops. Track it here: {{link}}', ...reviewed(10) },
        { channel: 'sms', subject: null, body: 'Basta: we received your order {{order_number}} for {{amount}}.', ...fresh(10) },
        { channel: 'in_app', subject: null, body: 'We received your order {{order_number}} — we’ll keep you posted.', ...reviewed(10) },
      ],
    },
    {
      code: 'vendor_new_order',
      labelAr: 'طلب جديد للبائع',
      labelEn: 'New order for the seller',
      audience: 'vendor',
      variables: ['store_name', 'order_number', 'amount', 'deadline_hours', 'link'],
      sample: { store_name: 'بيت الفخار', order_number: 'BST-2026-001048-1', amount: '48.000 د.أ', deadline_hours: '48', link: '/vendor/orders' },
      sampleEn: { store_name: 'Pottery House', order_number: 'BST-2026-001048-1', amount: 'JOD 48.000', deadline_hours: '48', link: '/vendor/orders' },
      templates: [
        { channel: 'email', subject: 'طلب جديد لـ {{store_name}}', body: 'وصل طلب جديد {{order_number}} بقيمة {{amount}}. اقبله خلال {{deadline_hours}} ساعة: {{link}}', isEnabled: true, ...reviewed(20) },
        { channel: 'in_app', subject: null, body: 'طلب جديد {{order_number}} — اقبله خلال {{deadline_hours}} ساعة.', isEnabled: true, ...fresh(4) },
      ],
      templatesEn: [
        { channel: 'email', subject: 'New order for {{store_name}}', body: 'A new order {{order_number}} for {{amount}} arrived. Accept it within {{deadline_hours}} hours: {{link}}', ...reviewed(18) },
        { channel: 'in_app', subject: null, body: 'New order {{order_number}} — accept it within {{deadline_hours}} hours.', ...reviewed(18) },
      ],
    },
    {
      code: 'order_shipped',
      labelAr: 'شحن الطلب للمشتري',
      labelEn: 'Order shipped to the buyer',
      audience: 'customer',
      variables: ['name', 'order_number', 'store_name', 'tracking_label', 'tracking_number', 'link'],
      sample: { name: 'سارة', order_number: 'BST-2026-001046', store_name: 'بيت الفخار', tracking_label: 'رقم التتبّع', tracking_number: 'AWB1046077', link: '/account/orders/BST-2026-001046' },
      sampleEn: { name: 'Sara', order_number: 'BST-2026-001046', store_name: 'Pottery House', tracking_label: 'Tracking number', tracking_number: 'AWB1046077', link: '/account/orders/BST-2026-001046' },
      templates: [
        { channel: 'email', subject: 'شُحن طلبك من {{store_name}}', body: 'أهلاً {{name}}، شحن {{store_name}} طلبك {{order_number}}.\n{{tracking_label}}: {{tracking_number}}', isEnabled: true, ...reviewed(30) },
        { channel: 'sms', subject: null, body: 'شُحن طلبك {{order_number}} — {{tracking_label}} {{tracking_number}}', isEnabled: false, ...reviewed(30) },
        { channel: 'in_app', subject: null, body: 'شُحن طلبك {{order_number}} من {{store_name}}.', isEnabled: true, ...reviewed(30) },
      ],
      templatesEn: [
        { channel: 'email', subject: 'Your order from {{store_name}} has shipped', body: 'Hi {{name}}, {{store_name}} shipped your order {{order_number}}.\n{{tracking_label}}: {{tracking_number}}', ...reviewed(28) },
        { channel: 'sms', subject: null, body: 'Your order {{order_number}} shipped — {{tracking_label}} {{tracking_number}}', ...reviewed(28) },
        { channel: 'in_app', subject: null, body: 'Your order {{order_number}} from {{store_name}} has shipped.', ...reviewed(28) },
      ],
    },
    {
      code: 'refund_issued',
      labelAr: 'تنفيذ استرداد',
      labelEn: 'Refund issued',
      audience: 'customer',
      variables: ['name', 'order_number', 'amount', 'link'],
      sample: { name: 'سارة', order_number: 'BST-2026-001039', amount: '42.000 د.أ', link: '/account/orders/BST-2026-001039' },
      sampleEn: { name: 'Sara', order_number: 'BST-2026-001039', amount: 'JOD 42.000', link: '/account/orders/BST-2026-001039' },
      templates: [
        { channel: 'email', subject: 'رُدّ لك {{amount}}', body: 'أهلاً {{name}}، رددنا {{amount}} عن طلبك {{order_number}}.', isEnabled: true, ...fresh(2) },
        { channel: 'in_app', subject: null, body: 'رُدّ لك {{amount}} عن الطلب {{order_number}}.', isEnabled: true, ...reviewed(15) },
      ],
      templatesEn: [
        { channel: 'email', subject: 'You were refunded {{amount}}', body: 'Hi {{name}}, we refunded {{amount}} for your order {{order_number}}.', ...reviewed(15) },
        { channel: 'in_app', subject: null, body: 'You were refunded {{amount}} for order {{order_number}}.', ...reviewed(15) },
      ],
    },
    {
      code: 'vendor_payout_paid',
      labelAr: 'صرف سحب للبائع',
      labelEn: 'Payout paid to the seller',
      audience: 'vendor',
      variables: ['store_name', 'amount', 'reference'],
      sample: { store_name: 'بيت الفخار', amount: '310.000 د.أ', reference: 'TRX-55120' },
      sampleEn: { store_name: 'Pottery House', amount: 'JOD 310.000', reference: 'TRX-55120' },
      templates: [
        { channel: 'email', subject: 'صُرف سحبك {{amount}}', body: 'حوّلنا {{amount}} إلى حساب {{store_name}} — المرجع {{reference}}.', isEnabled: true, ...reviewed(40) },
        { channel: 'in_app', subject: null, body: 'صُرف سحبك {{amount}} — {{reference}}', isEnabled: true, ...reviewed(40) },
      ],
      templatesEn: [
        { channel: 'email', subject: 'Your payout of {{amount}} was paid', body: 'We transferred {{amount}} to {{store_name}}’s account — reference {{reference}}.', ...reviewed(38) },
        { channel: 'in_app', subject: null, body: 'Your payout of {{amount}} was paid — {{reference}}', ...reviewed(38) },
      ],
    },
    {
      code: 'admin_dispute_escalated',
      labelAr: 'نزاع مصعَّد ينتظر الحسم',
      labelEn: 'Escalated dispute awaiting a decision',
      audience: 'admin',
      variables: ['order_number', 'store_name', 'link'],
      sample: { order_number: 'BST-2026-001039', store_name: 'بيت الفخار', link: '/admin/disputes' },
      sampleEn: { order_number: 'BST-2026-001039', store_name: 'Pottery House', link: '/admin/disputes' },
      templates: [
        { channel: 'email', subject: 'نزاع مصعَّد: {{order_number}}', body: 'صُعّد نزاع على الطلب {{order_number}} مع {{store_name}}. احسمه من: {{link}}', isEnabled: true, ...reviewed(25) },
        { channel: 'in_app', subject: null, body: 'نزاع مصعَّد على {{order_number}} ينتظر الحسم.', isEnabled: true, ...reviewed(25) },
      ],
      templatesEn: [
        { channel: 'email', subject: 'Escalated dispute: {{order_number}}', body: 'A dispute on order {{order_number}} with {{store_name}} was escalated. Decide it at: {{link}}', ...fresh(25) },
        { channel: 'in_app', subject: null, body: 'Escalated dispute on {{order_number}} awaiting a decision.', ...fresh(25) },
      ],
    },
    {
      code: 'recovery_code_used',
      labelAr: 'استُعمل رمز استعادة',
      labelEn: 'Recovery code used',
      audience: 'customer',
      mandatory: true,
      variables: ['left'],
      sample: { left: '7' },
      sampleEn: { left: '7' },
      templates: [
        { channel: 'email', subject: 'دخلت برمز استعادة', body: 'دخل أحدهم حسابك برمز استعادة. بقي لك {{left}} رموز. إن لم تكن أنت فغيّر كلمة المرور فوراً.', isEnabled: true, ...reviewed(50) },
      ],
      templatesEn: [
        { channel: 'email', subject: 'You signed in with a recovery code', body: 'Someone signed in to your account with a recovery code. You have {{left}} codes left. If it wasn’t you, change your password now.', ...reviewed(50) },
      ],
    },
    {
      code: 'password_reset_code',
      labelAr: 'رمز استعادة كلمة المرور',
      labelEn: 'Password reset code',
      audience: 'customer',
      locked: true,
      variables: ['name', 'code', 'minutes'],
      sample: { name: 'سارة', code: '482913', minutes: '10' },
      sampleEn: { name: 'Sara', code: '482913', minutes: '10' },
      templates: [
        { channel: 'email', subject: 'رمز استعادة كلمة المرور', body: 'أهلاً {{name}}، رمزك {{code}} — صالح {{minutes}} دقائق.', isEnabled: true, ...reviewed(90) },
        { channel: 'sms', subject: null, body: 'رمز بسطة: {{code}} — صالح {{minutes}} دقائق.', isEnabled: true, ...reviewed(90) },
      ],
      templatesEn: [
        { channel: 'email', subject: 'Password reset code', body: 'Hi {{name}}, your code is {{code}} — valid for {{minutes}} minutes.', ...reviewed(90) },
        { channel: 'sms', subject: null, body: 'Basta code: {{code}} — valid for {{minutes}} minutes.', ...reviewed(90) },
      ],
    },
  ];
}

function commissionRules(): AdminCommissionRule[] {
  return [
    { id: uid(35, 1), scope: 'global', vendorId: null, rateBps: 1200, effectiveFrom: daysAgo(400), effectiveTo: daysAgo(180) },
    { id: uid(35, 2), scope: 'global', vendorId: null, rateBps: 1000, effectiveFrom: daysAgo(180), effectiveTo: null },
    { id: uid(35, 3), scope: 'vendor', vendorId: shop(2), rateBps: 800, effectiveFrom: daysAgo(90), effectiveTo: null },
    { id: uid(35, 4), scope: 'vendor', vendorId: shop(5), rateBps: 750, effectiveFrom: daysAgo(45), effectiveTo: null },
    { id: uid(35, 5), scope: 'vendor', vendorId: shop(3), rateBps: 900, effectiveFrom: daysAgo(30), effectiveTo: null },
    { id: uid(35, 6), scope: 'vendor', vendorId: shop(1), rateBps: 950, effectiveFrom: daysAgo(200), effectiveTo: daysAgo(60) },
  ];
}

function commissionCodes(): AdminCommissionCode[] {
  const r = (n: number, shopN: number, redeemed: number, days: number) => ({
    id: uid(37, n),
    vendorId: shop(shopN),
    redeemedAt: daysAgo(redeemed),
    expiresAt: daysAgo(redeemed - days),
  });
  return [
    { id: uid(36, 1), code: 'WELCOME3', pointsBps: 300, startsAt: daysAgo(60), endsAt: daysAgo(-60), durationDays: 90, maxRedemptions: 20, isActive: true, createdAt: daysAgo(60), redemptions: [r(1, 6, 50, 90), r(2, 3, 20, 90), r(3, 5, 4, 90)] },
    { id: uid(36, 2), code: 'EID2', pointsBps: 200, startsAt: daysAgo(120), endsAt: daysAgo(90), durationDays: 30, maxRedemptions: null, isActive: true, createdAt: daysAgo(121), redemptions: [r(4, 1, 110, 30), r(5, 2, 100, 30)] },
    { id: uid(36, 3), code: 'FIRST50', pointsBps: 500, startsAt: daysAgo(30), endsAt: null, durationDays: 30, maxRedemptions: 2, isActive: true, createdAt: daysAgo(30), redemptions: [r(6, 4, 25, 30), r(7, 1, 10, 30)] },
    { id: uid(36, 4), code: 'NEWYEAR', pointsBps: 250, startsAt: daysAgo(-30), endsAt: daysAgo(-60), durationDays: 60, maxRedemptions: 50, isActive: true, createdAt: daysAgo(2), redemptions: [] },
    { id: uid(36, 5), code: 'TEST-OLD', pointsBps: 100, startsAt: daysAgo(200), endsAt: null, durationDays: 14, maxRedemptions: null, isActive: false, createdAt: daysAgo(200), redemptions: [] },
  ];
}

function fxRates(): AdminFxRate[] {
  // دولار واحد = كم من العملة — الأحدث أولاً لكل عملة
  const rows: [string, string, string, number][] = [
    ['JOD', '0.7090', 'البنك المركزي الأردني', 1],
    ['SAR', '3.7500', 'مؤسسة النقد السعودي', 1],
    ['EGP', '48.9500', 'البنك المركزي المصري', 2],
    ['JOD', '0.7091', 'البنك المركزي الأردني', 15],
    ['EGP', '48.6200', 'البنك المركزي المصري', 16],
    ['SAR', '3.7502', 'مؤسسة النقد السعودي', 30],
    ['JOD', '0.7092', 'البنك المركزي الأردني', 31],
    ['EGP', '47.9800', 'البنك المركزي المصري', 33],
    ['EGP', '47.4000', 'البنك المركزي المصري', 60],
    ['JOD', '0.7090', 'البنك المركزي الأردني', 62],
    ['SAR', '3.7498', 'مؤسسة النقد السعودي', 64],
    ['EGP', '46.9000', 'البنك المركزي المصري', 90],
  ];
  return rows.map(([quoteCode, rate, source, days], i) => ({ id: uid(38, i + 1), quoteCode, rate, source, effectiveAt: daysAgo(days, 3) }));
}

function settings(): AdminSetting[] {
  const s = (key: string, value: string | number, days: number | null): AdminSetting => ({ key, value, updatedAt: days === null ? null : daysAgo(days) });
  return [
    s('transfer_beneficiary', 'شركة بسطة للتجارة الإلكترونية', 40),
    s('transfer_cliq_alias', 'BASTA', 40),
    s('transfer_iban', 'JO94 CBJO 0010 0000 0000 0131 0003 02', 40),
    s('transfer_bank', 'بنك القاهرة عمّان', 40),
    s('transfer_window_hours', 48, 22),
    s('hold_period_days', 14, 60),
    s('suspension_payout_hold_days', 90, 60),
    s('return_window_days', 14, 60),
    s('fx_spread_bps', 150, 35),
    s('default_display_currency', 'JOD', 18),
    s('reservation_ttl_minutes', 15, null),
    s('vendor_accept_timeout_hours', 48, 12),
    s('cart_expiry_hours', 168, null),
  ];
}

function taxes(): AdminTax[] {
  return [
    { id: uid(39, 1), country: 'JO', rateBps: 1600, isPriceInclusive: true, effectiveFrom: daysAgo(300) },
    { id: uid(39, 2), country: 'SA', rateBps: 1500, isPriceInclusive: true, effectiveFrom: daysAgo(300) },
    { id: uid(39, 3), country: 'AE', rateBps: 500, isPriceInclusive: false, effectiveFrom: daysAgo(150) },
    { id: uid(39, 4), country: 'EG', rateBps: 1400, isPriceInclusive: true, effectiveFrom: daysAgo(90) },
  ];
}

function users(): AdminUser[] {
  return [
    { id: DEMO_USER.id, email: DEMO_USER.email, fullName: DEMO_USER.nameAr, status: 'active', twoFactor: true, lastLoginAt: daysAgo(0, 1), permissions: [...ADMIN_PERMISSIONS], isOwner: true },
    { id: uid(40, 2), email: 'hiba@basta.demo', fullName: 'هبة الخطيب', status: 'active', twoFactor: true, lastLoginAt: daysAgo(0, 5), permissions: ['content.manage', 'coupons.manage', 'catalog.manage'], isOwner: false },
    { id: uid(40, 3), email: 'omar@basta.demo', fullName: 'عمر الزعبي', status: 'active', twoFactor: true, lastLoginAt: daysAgo(1, 2), permissions: ['payouts.approve', 'commissions.edit', 'reports.view', 'audit.view'], isOwner: false },
    { id: uid(40, 4), email: 'nour@basta.demo', fullName: 'نور الشريف', status: 'active', twoFactor: false, lastLoginAt: daysAgo(3, 7), permissions: ['vendors.review', 'orders.manage', 'disputes.resolve', 'customers.manage'], isOwner: false },
    { id: uid(40, 5), email: 'yazan@basta.demo', fullName: 'يزن عبيدات', status: 'active', twoFactor: false, lastLoginAt: null, permissions: ['reports.view'], isOwner: false },
  ];
}

function audit(): AdminAuditEntry[] {
  const owner = { email: DEMO_USER.email, fullName: DEMO_USER.nameAr };
  const hiba = { email: 'hiba@basta.demo', fullName: 'هبة الخطيب' };
  const omar = { email: 'omar@basta.demo', fullName: 'عمر الزعبي' };
  const nour = { email: 'nour@basta.demo', fullName: 'نور الشريف' };
  const layla = { email: 'layla@pottery.demo', fullName: 'ليلى حداد' };
  type Spec = [string, string, string | null, Record<string, unknown> | null, Record<string, unknown> | null, number, number, { email: string; fullName: string } | null, string | null];
  const specs: Spec[] = [
    ['auth.login', 'User', DEMO_USER.id, null, null, 0, 1, owner, 'admin'],
    ['setting.update', 'Setting', 'default_display_currency', { value: 'USD' }, { value: 'JOD' }, 0, 3, owner, 'admin'],
    ['banner.move', 'Banner', uid(33, 2), { sort: 2 }, { sort: 1 }, 0, 5, hiba, 'admin'],
    ['vendor.approve', 'Vendor', shop(6), { status: 'in_review' }, { status: 'approved' }, 1, 2, nour, 'admin'],
    ['vendor.submit', 'Vendor', shop(7), { status: 'pending' }, { status: 'in_review' }, 1, 6, null, 'vendor_owner'],
    ['campaign.create', 'Campaign', uid(31, 3), null, { nameAr: 'عيد الأم', placement: 'home_top' }, 1, 9, hiba, 'admin'],
    ['payout.approve', 'PayoutRequest', uid(42, 1), { status: 'requested' }, { status: 'approved' }, 2, 1, omar, 'admin'],
    ['commission.set', 'CommissionRule', uid(35, 5), null, { scope: 'vendor', rateBps: 900 }, 2, 4, omar, 'admin'],
    ['page.save', 'CmsPage', uid(34, 1), { isPublished: true }, { isPublished: true, titleAr: 'من نحن' }, 3, 2, hiba, 'admin'],
    ['notification_template.save', 'NotificationTemplate', 'refund_issued:email', null, { subject: 'رُدّ لك {{amount}}' }, 2, 6, hiba, 'admin'],
    ['coupon.deactivate', 'Coupon', uid(30, 7), { isActive: true }, { isActive: false }, 4, 3, hiba, 'admin'],
    ['fx.add', 'ExchangeRate', uid(38, 1), null, { quote: 'JOD', rate: '0.7090' }, 1, 8, omar, 'admin'],
    ['vendor.suspend', 'Vendor', shop(8), { status: 'approved' }, { status: 'suspended', reason: 'شكاوى متكرّرة من جودة المنتجات' }, 5, 1, nour, 'admin'],
    ['product.reject', 'Product', product(42), { status: 'active' }, { status: 'rejected', reason: 'وصف مضلّل' }, 5, 2, nour, 'admin'],
    ['dispute.resolve', 'Dispute', uid(43, 1), { status: 'escalated' }, { status: 'resolved', outcome: 'refund_partial' }, 6, 4, nour, 'admin'],
    ['admin.grant', 'User', uid(40, 5), { permissions: [] }, { permissions: ['reports.view'] }, 7, 2, owner, 'admin'],
    ['attribute.value_add', 'Attribute', uid(5, 1), null, { valueAr: 'زيتي' }, 8, 3, hiba, 'admin'],
    ['tax.set', 'TaxRate', uid(39, 4), { rateBps: 1400 }, { rateBps: 1400, isPriceInclusive: true }, 9, 1, owner, 'admin'],
    ['campaign.pause', 'Campaign', uid(31, 4), { isActive: true }, { isActive: false }, 6, 7, hiba, 'admin'],
    ['vendor.bank_account_add', 'VendorBankAccount', uid(44, 1), null, { bank: 'البنك العربي', iban: 'JO71 ARAB ••••' }, 10, 2, layla, 'vendor_owner'],
    ['vendor.bank_account_verify', 'VendorBankAccount', uid(44, 1), { verified: false }, { verified: true }, 9, 6, omar, 'admin'],
    ['vendor.approve', 'Vendor', shop(1), { status: 'in_review' }, { status: 'approved' }, 260, 0, owner, 'admin'],
    ['vendor.apply', 'Vendor', shop(1), null, { nameAr: 'بيت الفخار' }, 262, 0, layla, 'vendor_owner'],
    ['vendor.document.accept', 'VendorDocument', uid(45, 1), { status: 'pending' }, { status: 'accepted' }, 261, 0, owner, 'admin'],
    ['popup.create', 'Popup', uid(32, 1), null, { titleAr: 'حملة الشتاء بدأت — شارك بكوبون' }, 9, 0, hiba, 'admin'],
    ['popup.stop', 'Popup', uid(32, 6), { isActive: true }, { stopped: true }, 4, 9, hiba, 'admin'],
    ['commission.code_create', 'CommissionCoupon', uid(36, 1), null, { code: 'WELCOME3', pointsBps: 300 }, 60, 0, omar, 'admin'],
    ['commission.code_redeem', 'CommissionCoupon', uid(36, 1), null, { vendor: 'ورق وحبر' }, 50, 0, null, 'vendor_owner'],
    ['customer.suspend', 'User', uid(7, 10), { status: 'active' }, { status: 'suspended' }, 12, 3, nour, 'admin'],
    ['payment.transfer_confirmed', 'Order', uid(8, 1046), { paymentStatus: 'awaiting_transfer' }, { paymentStatus: 'captured' }, 2, 2, omar, 'admin'],
    ['payout.paid', 'PayoutRequest', uid(42, 2), { status: 'approved' }, { status: 'paid', reference: 'TRX-55120' }, 13, 1, omar, 'admin'],
    ['storefront.featured', 'Setting', 'featured_products', { count: 5 }, { count: 6 }, 14, 4, hiba, 'admin'],
    ['auth.login_failed', 'User', uid(40, 4), null, { reason: 'wrong_password' }, 3, 8, null, null],
    ['auth.totp_enabled', 'User', uid(40, 3), { twoFactor: false }, { twoFactor: true }, 20, 2, omar, 'admin'],
    ['admin.permissions', 'User', uid(40, 2), { permissions: ['content.manage'] }, { permissions: ['content.manage', 'coupons.manage', 'catalog.manage'] }, 21, 5, owner, 'admin'],
    ['review.rejected', 'Review', uid(11, 3), { status: 'published' }, { status: 'hidden', reason: 'ألفاظ مسيئة' }, 16, 2, hiba, 'admin'],
    ['vendor.reject', 'Vendor', shop(8), { status: 'in_review' }, { status: 'rejected' }, 120, 0, nour, 'admin'],
    ['vendor.reinstate', 'Vendor', shop(8), { status: 'rejected' }, { status: 'approved' }, 100, 0, owner, 'admin'],
  ];
  return specs
    .map(([action, entityType, entityId, beforeJson, afterJson, days, hours, actor, actorRole], i) => ({
      id: uid(41, i + 1),
      action,
      entityType,
      entityId,
      actorRole,
      beforeJson,
      afterJson,
      ip: actor ? `82.212.${70 + (i % 20)}.${10 + i}` : null,
      createdAt: daysAgo(days, hours),
      actor,
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function attrMeta(): Record<string, AdminAttrMeta> {
  return {
    [uid(5, 1)]: { inputType: 'select', unit: null, isFilterable: true, archivedAt: null, productValues: 0 },
    [uid(5, 2)]: { inputType: 'select', unit: null, isFilterable: true, archivedAt: null, productValues: 0 },
    [uid(5, 3)]: { inputType: 'select', unit: 'مل', isFilterable: false, archivedAt: null, productValues: 0 },
    [uid(5, 4)]: { inputType: 'text', unit: null, isFilterable: false, archivedAt: null, productValues: 14 },
    [uid(5, 5)]: { inputType: 'boolean', unit: null, isFilterable: true, archivedAt: null, productValues: 23 },
  };
}

export function seedAdminSystem(): AdminSystemSlice {
  return {
    adminAttrMeta: attrMeta(),
    adminCoupons: coupons(),
    adminCampaigns: campaigns(),
    adminPopups: popups(),
    adminBanners: banners(),
    adminFeatured: [1, 8, 15, 21, 28, 35].map(product),
    adminPages: pages(),
    adminTemplates: templates(),
    adminCommissionRules: commissionRules(),
    adminCommissionCodes: commissionCodes(),
    adminFxRates: fxRates(),
    adminSettings: settings(),
    adminTaxes: taxes(),
    adminUsers: users(),
    adminAudit: audit(),
  };
}
