import { BANNERS, uid } from './catalog';
import { daysAgo, DEMO_USER } from './core';

/**
 * بذرة قسم «store» — ما يخصّ المتجر وحساب المشتري (فوق البذرة المشتركة في core.ts):
 * السلال، والعناوين، والملف، والمفضّلة، والإشعارات، والمحادثات، والنزاعات، وما تعرضه
 * الرئيسية (لافتات وحملات ونوافذ إعلانية وصفحات محتوى).
 *
 * Store/buyer slice. ID kinds used here (first UUID block): 12 address, 13 notification,
 * 14 conversation, 15 message, 16 dispute, 17 campaign, 18 banner, 19 popup, 20 session,
 * 21 return/refund.
 */

const HOUR = 3_600_000;
const inHours = (h: number): string => new Date(Date.now() + h * HOUR).toISOString();

export interface StoreCartLine {
  variantId: string;
  qty: number;
}

export interface StoreCart {
  token: string;
  currency: string;
  lines: StoreCartLine[];
  couponCode: string | null;
  /** حُسب الشحن لعنوان (POST /checkout/quote) */
  quoted: boolean;
}

export interface StoreAddress {
  id: string;
  label: string | null;
  recipientName: string;
  phone: string;
  country: string;
  region: string;
  city: string;
  area: string | null;
  street: string;
  building: string | null;
  floor: string | null;
  landmark: string | null;
  isDefault: boolean;
  deletedAt: string | null;
}

export interface StoreProfile {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  emailVerifiedAt: string | null;
  phoneVerifiedAt: string | null;
  totpEnabled: boolean;
  recoveryCodesLeft: number;
  createdAt: string;
  preferredCurrency: string | null;
  locale: 'ar' | 'en';
  /** رمز تأكيد البريد المُرسل — ينتهي في */
  verificationExpiresAt: string | null;
  /** تفضيلات البريد لكل نوع إشعار */
  emailPrefs: Record<string, boolean>;
}

export interface StoreSession {
  id: string;
  userAgent: string;
  ip: string;
  signedInAt: string;
  lastActiveAt: string;
  current: boolean;
}

export interface StoreWish {
  productId: string;
  /** السعر يوم الحفظ بأصغر وحدة من عملة المتجر */
  savedMinor: number;
  savedAt: string;
}

export interface StoreNotification {
  id: string;
  /** لمن يظهر: صندوق المشتري، أو لوحة التاجر، أو الإدارة */
  audience: 'buyer' | 'vendor' | 'admin';
  code: string;
  bodyAr: string;
  bodyEn: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface StoreMessage {
  id: string;
  side: 'customer' | 'vendor';
  body: string;
  createdAt: string;
}

export interface StoreConversation {
  id: string;
  shopId: string;
  context:
    | { kind: 'product'; productId: string }
    | { kind: 'order'; orderNumber: string; subOrderId: string }
    | { kind: 'general' };
  messages: StoreMessage[];
  /** آخر ما قرأه المشتري */
  customerReadAt: string | null;
}

export interface StoreDispute {
  id: string;
  subOrderId: string;
  reasonCode: string;
  status: 'open' | 'escalated' | 'withdrawn' | 'resolved_customer' | 'resolved_vendor';
  createdAt: string;
  resolution: string | null;
  messages: { id: string; senderRole: string; body: string; createdAt: string }[];
}

export interface StoreReturn {
  id: string;
  subOrderId: string;
  items: { orderItemId: string; qty: number }[];
  reasonCode: string;
  description: string | null;
  status: 'requested' | 'approved' | 'rejected' | 'received';
  requestedAt: string;
}

export interface StoreRefund {
  id: string;
  subOrderId: string;
  /** بعملة الطلب */
  amountMinor: number;
  reason: string;
  status: 'pending' | 'succeeded' | 'awaiting_transfer';
  createdAt: string;
}

export interface StoreBanner {
  id: string;
  placement: 'home_hero' | 'home_middle';
  titleAr: string;
  titleEn: string;
  linkUrl: string | null;
  imageKey: string;
}

export interface StoreCampaignCoupon {
  code: string;
  type: 'percent' | 'fixed' | 'free_shipping';
  valueBps: number | null;
  /** بعملة المتجر */
  valueMinor: number | null;
  minOrderMinor: number | null;
  shopId: string;
}

export interface StoreCampaign {
  id: string;
  nameAr: string;
  nameEn: string;
  placement: 'home_top' | 'home_middle';
  startsAt: string;
  endsAt: string;
  couponCode: string | null;
  productIds: string[];
  coupons: StoreCampaignCoupon[];
}

export interface StorePopup {
  id: string;
  kind: 'store_visitor' | 'campaign_visitor';
  /** home | store:<slug> */
  where: string;
  titleAr: string;
  titleEn: string;
  bodyAr: string | null;
  bodyEn: string | null;
  imageKey: string | null;
  cta: { kind: string; labelAr: string | null; labelEn: string | null; href: string | null; code: string | null } | null;
  campaignId: string | null;
  frequency: 'weekly' | 'once';
  views: number;
  clicks: number;
}

export interface StorePage {
  slug: string;
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
  updatedAt: string;
}

export interface StoreSlice {
  storeCarts: Record<string, StoreCart>;
  storeAddresses: StoreAddress[];
  storeProfile: StoreProfile;
  storeSessions: StoreSession[];
  storeWishlist: StoreWish[];
  storeNotifications: StoreNotification[];
  storeConversations: StoreConversation[];
  storeDisputes: StoreDispute[];
  storeReturns: StoreReturn[];
  storeRefunds: StoreRefund[];
  /** بند الطلب ← معرّف مراجعته */
  storeReviewLinks: Record<string, string>;
  /** رقم الطلب ← ما يخصّ دفعه بالتحويل */
  storeTransfers: Record<string, { reference: string; expiresAt: string; canceled: boolean }>;
  storeBanners: StoreBanner[];
  storeCampaigns: StoreCampaign[];
  storePopups: StorePopup[];
  storePages: StorePage[];
  /** منتجات «مختارات» في الرئيسية */
  storeFeatured: string[];
}

const P = (n: number) => uid(3, n);
const SHOP = (n: number) => uid(1, n);
const SUB = (order: number, i: number) => uid(9, order * 10 + i);
const ITEM = (order: number, i: number, line: number) => uid(10, order * 100 + i * 10 + line);

export const WINTER_CAMPAIGN_ID = uid(17, 1);

function notifications(): StoreNotification[] {
  type N = [StoreNotification['audience'], string, string, string, string | null, number, boolean];
  const rows: N[] = [
    // المشتري
    ['buyer', 'order_awaiting_transfer', 'طلبك BST-2026-001048 محجوز لك 48 ساعة — حوّل المبلغ واكتب رقم الطلب في الملاحظة.', 'Your order BST-2026-001048 is reserved for 48 hours — transfer the amount and write the order number in the note.', '/account/orders/BST-2026-001048', 0.05, false],
    ['buyer', 'message_to_customer', 'ردّ «بيت الفخار» على سؤالك عن طبق خليلي أزرق.', 'Pottery House replied to your question about the Hebron Blue Plate.', '/account/messages', 0.2, false],
    ['buyer', 'order_shipped', 'شُحن طلبك من «ركن الكتب» — رقم التتبّع AWB1046177.', 'Your order from Book Corner has shipped — tracking number AWB1046177.', '/account/orders/BST-2026-001046', 1.2, false],
    ['buyer', 'dispute_message', 'كتب «ركن الكتب» رسالة جديدة في نزاعك على الطلب BST-2026-001046.', 'Book Corner wrote a new message in your dispute on order BST-2026-001046.', '/account/disputes', 1.5, true],
    ['buyer', 'order_status_changed', 'بدأ «بيت الفخار» تجهيز طلبك BST-2026-001046.', 'Pottery House started preparing your order BST-2026-001046.', '/account/orders/BST-2026-001046', 2, true],
    ['buyer', 'order_placed', 'تأكّد طلبك BST-2026-001046 — نبلغك عند كل خطوة.', 'Your order BST-2026-001046 is confirmed — we’ll update you at every step.', '/account/orders/BST-2026-001046', 2.1, true],
    ['buyer', 'order_status_changed', 'سُلّم طلبك BST-2026-001043 من «خيوط». شاركنا رأيك بالقطعة.', 'Your order BST-2026-001043 from Threads was delivered. Tell us what you think.', '/account/orders/BST-2026-001043', 5, true],
    ['buyer', 'refund_issued', 'أُعيد إليك 18.000 د.أ عن الطلب BST-2026-001037.', '18.000 JOD was refunded to you for order BST-2026-001037.', '/account/orders/BST-2026-001037', 20, true],
    ['buyer', 'order_canceled', 'ألغيت طلبك من «ركن الكتب» في الطلب BST-2026-001037.', 'You canceled your order from Book Corner in order BST-2026-001037.', '/account/orders/BST-2026-001037', 21, true],
    ['buyer', 'order_status_changed', 'اكتمل طلبك BST-2026-001040. شكراً لتسوّقك من بسطة.', 'Your order BST-2026-001040 is complete. Thanks for shopping on Basta.', '/account/orders/BST-2026-001040', 11, true],
    // التاجر
    ['vendor', 'vendor_new_order', 'طلب جديد BST-2026-001048 لمتجرك — اقبله خلال 48 ساعة.', 'New order BST-2026-001048 for your shop — accept it within 48 hours.', '/vendor/orders', 0.05, false],
    ['vendor', 'message_to_vendor', 'سألت رنا سليمان عن مزهرية تيراكوتا.', 'Rana Suleiman asked about the Terracotta Vase.', '/vendor/messages', 0.4, false],
    ['vendor', 'low_stock', 'بقي 3 قطع من «مزهرية تيراكوتا — صغير».', 'Only 3 left of “Terracotta Vase — Small”.', '/vendor/products', 1, false],
    ['vendor', 'return_requested', 'طلب إرجاع جديد على الطلب BST-2026-001039.', 'New return request on order BST-2026-001039.', '/vendor/returns', 3, true],
    ['vendor', 'vendor_new_order', 'طلب جديد BST-2026-001047 لمتجرك.', 'New order BST-2026-001047 for your shop.', '/vendor/orders', 1, true],
    ['vendor', 'payout_paid', 'نُفّذ تحويل رصيدك 412.500 د.أ إلى حسابك البنكي.', 'Your payout of 412.500 JOD was sent to your bank account.', '/vendor/wallet', 6, true],
    ['vendor', 'vendor_dispute_opened', 'نزاع جديد على الطلب BST-2026-001034: لم يصل الطلب.', 'New dispute on order BST-2026-001034: order not received.', '/vendor/disputes', 9, true],
    // الإدارة
    ['admin', 'admin_transfer_awaiting', 'تحويل مشترٍ للطلب BST-2026-001048 ينتظر التأكيد.', 'A buyer transfer for order BST-2026-001048 is awaiting confirmation.', '/admin/transfers', 0.05, false],
    ['admin', 'admin_vendor_submitted', 'متجر «حلويات نور» ينتظر المراجعة.', 'The shop “Nour Sweets” is awaiting review.', '/admin/vendors', 0.6, false],
    ['admin', 'admin_payout_requested', 'طلب سحب من «زيتون وزعتر» بقيمة 820.000 د.أ.', 'Payout request from Olive & Thyme for 820.000 JOD.', '/admin/payouts', 1.1, false],
    ['admin', 'admin_dispute_escalated', 'نزاع مصعَّد على الطلب BST-2026-001039 ينتظر الحسم.', 'An escalated dispute on order BST-2026-001039 awaits a decision.', '/admin/disputes', 2.5, true],
    ['admin', 'admin_acceptance_due', 'الطلب BST-2026-001044 قارب مهلة القبول.', 'Order BST-2026-001044 is near its acceptance deadline.', '/admin/orders', 3, true],
    ['admin', 'admin_bank_account_added', 'حساب بنكي جديد لـ«ورق وحبر» ينتظر التوثيق.', 'A new bank account for Paper & Ink awaits verification.', '/admin/vendors', 4, true],
    ['admin', 'admin_refund_awaiting_transfer', 'ردّ 6.000 د.أ للطلب BST-2026-001037 ينتظر التحويل اليدوي.', 'A 6.000 JOD refund for order BST-2026-001037 awaits manual transfer.', '/admin/returns', 20, true],
  ];
  return rows.map(([audience, code, bodyAr, bodyEn, link, days, read], i) => ({
    id: uid(13, i + 1),
    audience,
    code,
    bodyAr,
    bodyEn,
    link,
    readAt: read ? daysAgo(Math.max(0, days - 0.1)) : null,
    createdAt: daysAgo(days),
  }));
}

const msg = (n: number, side: StoreMessage['side'], body: string, days: number): StoreMessage => ({
  id: uid(15, n),
  side,
  body,
  createdAt: daysAgo(days),
});

function conversations(): StoreConversation[] {
  return [
    {
      id: uid(14, 1),
      shopId: SHOP(1),
      context: { kind: 'product', productId: P(1) },
      messages: [
        msg(1, 'customer', 'مرحباً، هل الطبق آمن في الفرن أيضاً أم في غسّالة الصحون فقط؟', 0.5),
        msg(2, 'vendor', 'أهلاً سارة! الطبق آمن في غسّالة الصحون، ولا ننصح بالفرن لأن الرسم يدوي.', 0.2),
      ],
      customerReadAt: daysAgo(0.4),
    },
    {
      id: uid(14, 2),
      shopId: SHOP(4),
      context: { kind: 'order', orderNumber: 'BST-2026-001046', subOrderId: SUB(1046, 1) },
      messages: [
        msg(3, 'customer', 'شُحن الكتاب من يومين ولم يتحرّك التتبّع، هل من جديد؟', 1.4),
        msg(4, 'vendor', 'نعتذر عن التأخير، نتابع مع الناقل الآن ونعود إليك اليوم.', 1.3),
        msg(5, 'customer', 'شكراً، بانتظاركم.', 1.25),
      ],
      customerReadAt: daysAgo(1.2),
    },
    {
      id: uid(14, 3),
      shopId: SHOP(2),
      context: { kind: 'product', productId: P(8) },
      messages: [
        msg(6, 'customer', 'هل زيت 3 لتر من عصرة هذا الموسم؟', 6),
        msg(7, 'vendor', 'نعم، كل العبوات من موسم هذا العام، عصرة أولى على البارد.', 5.8),
      ],
      customerReadAt: daysAgo(5),
    },
    {
      id: uid(14, 4),
      shopId: SHOP(3),
      context: { kind: 'general' },
      messages: [
        msg(8, 'customer', 'هل تفصّلون الثوب على مقاس خاص؟', 12),
        msg(9, 'vendor', 'نعم، راسلينا بالمقاسات ونرسل لك السعر والمدة.', 11.5),
      ],
      customerReadAt: daysAgo(11),
    },
  ];
}

function pages(): StorePage[] {
  const p = (slug: string, titleAr: string, titleEn: string, bodyAr: string[], bodyEn: string[], days: number): StorePage => ({
    slug,
    titleAr,
    titleEn,
    bodyAr: bodyAr.join('\n\n'),
    bodyEn: bodyEn.join('\n\n'),
    updatedAt: daysAgo(days),
  });
  return [
    p(
      'about',
      'من نحن',
      'About us',
      [
        'بسطة سوق إلكتروني يجمع المتاجر المستقلة الصغيرة في مكان واحد: ورش الفخار، ومعاصر الزيت العائلية، ومشاغل التطريز، ومكتبات الأحياء.',
        'لكل متجر صفحته وفئاته وسياساته، وكل طلب يصل إلى صاحبه مباشرة. نحن نوفّر السوق والدفع والمتابعة، والبائع يصنع ويشحن.',
        'بدأنا في عمّان عام 2025، ونكبر متجراً متجراً.',
      ],
      [
        'Basta is an online marketplace that brings small independent shops together: pottery workshops, family olive presses, embroidery studios and neighbourhood bookshops.',
        'Every shop has its own page, categories and policies, and every order goes straight to its maker. We run the marketplace, payments and follow-up; the seller makes and ships.',
        'We started in Amman in 2025 and grow one shop at a time.',
      ],
      30,
    ),
    p(
      'faq',
      'الأسئلة الشائعة',
      'FAQ',
      [
        'كيف أدفع؟ بالتحويل البنكي أو عبر كليك. بعد تأكيد الطلب نحجز لك القطع 48 ساعة ونعرض لك بيانات الحساب.',
        'لماذا يصلني طلبي في أكثر من شحنة؟ لأن كل متجر يشحن من مكانه. تتابع كل شحنة وحدها من «طلباتي».',
        'هل أستطيع إلغاء طلبي؟ نعم، ما دام المتجر لم يشحنه بعد. يُردّ المبلغ إلى وسيلة دفعك.',
        'كيف أتواصل مع البائع؟ من زرّ «اسأل المتجر» في صفحة المنتج أو من تفاصيل طلبك.',
      ],
      [
        'How do I pay? By bank transfer or CliQ. Once you confirm the order we reserve the items for 48 hours and show you the account details.',
        'Why does my order arrive in more than one shipment? Each shop ships from its own location. You can follow each shipment separately from “My orders”.',
        'Can I cancel my order? Yes, as long as the shop hasn’t shipped it yet. The amount goes back to your payment method.',
        'How do I contact the seller? Use “Ask the shop” on the product page or from your order details.',
      ],
      12,
    ),
    p(
      'contact',
      'اتصل بنا',
      'Contact us',
      [
        'فريق بسطة يردّ من الأحد إلى الخميس، من التاسعة صباحاً حتى الخامسة مساءً بتوقيت عمّان.',
        'البريد: hello@basta.demo — الهاتف: 0790000000 (نسخة عرض).',
        'لمشكلة في طلب، افتح «لديّ مشكلة» من تفاصيل الطلب لنتابعها مع المتجر.',
      ],
      [
        'The Basta team replies Sunday to Thursday, 9 am to 5 pm Amman time.',
        'Email: hello@basta.demo — Phone: 0790000000 (demo).',
        'For a problem with an order, open “I have a problem” from the order details so we can follow up with the shop.',
      ],
      45,
    ),
    p(
      'returns',
      'سياسة الإرجاع',
      'Return policy',
      [
        'يمكنك طلب الإرجاع خلال 14 يوماً من التسليم إن كانت القطعة بحالتها الأصلية.',
        'اطلب الإرجاع من تفاصيل طلبك، واختر القطع والسبب. يُردّ المبلغ فور استلام المتجر للقطع.',
        'المنتجات الغذائية المفتوحة لا تُرجع إلا إن وصلت تالفة.',
      ],
      [
        'You can request a return within 14 days of delivery if the item is in its original condition.',
        'Request the return from your order details and choose the items and the reason. The amount is refunded as soon as the shop receives the items.',
        'Opened food products can only be returned if they arrived damaged.',
      ],
      20,
    ),
    p(
      'terms',
      'الشروط والأحكام',
      'Terms and conditions',
      [
        'باستعمالك بسطة توافق على هذه الشروط. بسطة وسيط بين المشتري والبائع، وكل بائع مسؤول عن منتجاته ووصفها وشحنها.',
        'الأسعار بعملة المتجر، وتُعرض بعملتك بسعر صرف تقريبي. المبلغ الذي تدفعه هو ما تراه عند الدفع.',
        'نحتفظ بحقّ تعليق أي متجر أو منتج يخالف سياسات السوق.',
      ],
      [
        'By using Basta you agree to these terms. Basta is an intermediary between buyer and seller, and each seller is responsible for their products, descriptions and shipping.',
        'Prices are in the shop’s currency and shown in yours at an approximate rate. The amount you pay is what you see at checkout.',
        'We reserve the right to suspend any shop or product that breaks marketplace policies.',
      ],
      60,
    ),
    p(
      'privacy',
      'سياسة الخصوصية',
      'Privacy policy',
      [
        'نجمع ما يلزم لإيصال طلبك فقط: اسمك وعنوانك وهاتفك وبريدك.',
        'يرى البائع اسمك وعنوان التوصيل لطلبه وحده، ولا نبيع بياناتك لأحد.',
      ],
      [
        'We collect only what’s needed to deliver your order: your name, address, phone and email.',
        'A seller sees your name and delivery address for their own order only, and we never sell your data.',
      ],
      60,
    ),
  ];
}

export function seedStore(): StoreSlice {
  const hero = BANNERS.filter((b) => b.key.startsWith('banners/hero'));
  const middle = BANNERS.find((b) => b.key === 'banners/middle-1')!;
  const heroLinks = [`/campaigns/${WINTER_CAMPAIGN_ID}`, '/s/olive-thyme', '/s/threads'];
  return {
    storeCarts: {},
    storeAddresses: [
      {
        id: uid(12, 1),
        label: 'البيت',
        recipientName: DEMO_USER.nameAr,
        phone: DEMO_USER.phone,
        country: 'JO',
        region: 'عمّان',
        city: 'عمّان',
        area: 'خلدا',
        street: 'شارع وصفي التل، عمارة 12',
        building: '12',
        floor: '3',
        landmark: 'قرب مخبز الأمل',
        isDefault: true,
        deletedAt: null,
      },
      {
        id: uid(12, 2),
        label: 'العمل',
        recipientName: DEMO_USER.nameAr,
        phone: DEMO_USER.phone,
        country: 'JO',
        region: 'عمّان',
        city: 'عمّان',
        area: 'الشميساني',
        street: 'شارع عبد الحميد شرف',
        building: '45',
        floor: '7',
        landmark: null,
        isDefault: false,
        deletedAt: null,
      },
      {
        id: uid(12, 3),
        label: 'بيت أهلي',
        recipientName: 'أحمد سليم',
        phone: '+962795551234',
        country: 'JO',
        region: 'إربد',
        city: 'إربد',
        area: 'الحي الشرقي',
        street: 'شارع الجامعة',
        building: '8',
        floor: null,
        landmark: null,
        isDefault: false,
        deletedAt: null,
      },
    ],
    storeProfile: {
      id: DEMO_USER.id,
      email: DEMO_USER.email,
      fullName: DEMO_USER.nameAr,
      phone: DEMO_USER.phone,
      emailVerifiedAt: null,
      phoneVerifiedAt: null,
      totpEnabled: false,
      recoveryCodesLeft: 0,
      createdAt: daysAgo(200),
      preferredCurrency: null,
      locale: 'ar',
      verificationExpiresAt: null,
      emailPrefs: { orders: true, messages: true, disputes: true, payouts: true, low_stock: false, marketing: false },
    },
    storeSessions: [
      {
        id: uid(20, 1),
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
        ip: '94.249.10.21',
        signedInAt: daysAgo(2),
        lastActiveAt: daysAgo(0),
        current: true,
      },
      {
        id: uid(20, 2),
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
        ip: '176.29.4.7',
        signedInAt: daysAgo(9),
        lastActiveAt: daysAgo(1, 5),
        current: false,
      },
      {
        id: uid(20, 3),
        userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36',
        ip: '37.220.118.40',
        signedInAt: daysAgo(30),
        lastActiveAt: daysAgo(12),
        current: false,
      },
    ],
    storeWishlist: [
      { productId: P(15), savedMinor: 155000, savedAt: daysAgo(14) },
      { productId: P(8), savedMinor: 9000, savedAt: daysAgo(9) },
      { productId: P(5), savedMinor: 12000, savedAt: daysAgo(20) },
      { productId: P(22), savedMinor: 7000, savedAt: daysAgo(4) },
      { productId: P(36), savedMinor: 11500, savedAt: daysAgo(2) },
    ],
    storeNotifications: notifications(),
    storeConversations: conversations(),
    storeDisputes: [
      {
        id: uid(16, 1),
        subOrderId: SUB(1046, 1),
        reasonCode: 'not_received',
        status: 'open',
        createdAt: daysAgo(1.6),
        resolution: null,
        messages: [
          { id: uid(15, 101), senderRole: 'customer', body: 'مرّ موعد التوصيل ولم يصلني الكتاب، والتتبّع متوقّف منذ يومين.', createdAt: daysAgo(1.6) },
          { id: uid(15, 102), senderRole: 'vendor_owner', body: 'نعتذر منك، راسلنا شركة الشحن وطلبنا تحديث الحالة. إن لم يصل خلال يومين نرسل نسخة جديدة.', createdAt: daysAgo(1.5) },
        ],
      },
      {
        id: uid(16, 2),
        subOrderId: SUB(1043, 1),
        reasonCode: 'damaged',
        status: 'resolved_customer',
        createdAt: daysAgo(5),
        resolution: 'حُسم للمشتري: يرسل المتجر عبوة بديلة على حسابه.',
        messages: [
          { id: uid(15, 103), senderRole: 'customer', body: 'وصلت إحدى عبوتي القهوة مفتوحة.', createdAt: daysAgo(5) },
          { id: uid(15, 104), senderRole: 'vendor_owner', body: 'آسفون جداً، نرسل لك عبوة بديلة اليوم.', createdAt: daysAgo(4.8) },
          { id: uid(15, 105), senderRole: 'admin', body: 'أكّد المتجر إرسال البديل. نغلق النزاع لصالحك.', createdAt: daysAgo(4) },
        ],
      },
    ],
    storeReturns: [],
    storeRefunds: [
      { id: uid(21, 1), subOrderId: SUB(1037, 0), amountMinor: 18000, reason: 'إلغاء قبل الشحن', status: 'succeeded', createdAt: daysAgo(20.5) },
    ],
    storeReviewLinks: { [ITEM(1040, 0, 0)]: uid(11, 1) },
    storeTransfers: {
      'BST-2026-001048': { reference: 'BST-2026-001048', expiresAt: inHours(44), canceled: false },
    },
    storeBanners: [
      ...hero.map((b, i) => ({
        id: uid(18, i + 1),
        placement: 'home_hero' as const,
        titleAr: b.titleAr,
        titleEn: b.titleEn,
        linkUrl: heroLinks[i] ?? null,
        imageKey: b.key,
      })),
      { id: uid(18, 9), placement: 'home_middle', titleAr: middle.titleAr, titleEn: middle.titleEn, linkUrl: '/shops', imageKey: middle.key },
    ],
    storeCampaigns: [
      {
        id: WINTER_CAMPAIGN_ID,
        nameAr: 'تخفيضات الشتاء',
        nameEn: 'Winter Sale',
        placement: 'home_top',
        startsAt: daysAgo(5),
        endsAt: inHours(24 * 12),
        couponCode: 'WINTER15',
        productIds: [P(1), P(7), P(10), P(15), P(22), P(28), P(36), P(2)],
        coupons: [
          { code: 'POTTERY10', type: 'percent', valueBps: 1000, valueMinor: null, minOrderMinor: 20000, shopId: SHOP(1) },
          { code: 'FREESHIP', type: 'free_shipping', valueBps: null, valueMinor: null, minOrderMinor: null, shopId: SHOP(2) },
          { code: 'BOOKS2', type: 'fixed', valueBps: null, valueMinor: 2000, minOrderMinor: 10000, shopId: SHOP(4) },
        ],
      },
      {
        id: uid(17, 2),
        nameAr: 'مؤونة البيت',
        nameEn: 'Pantry essentials',
        placement: 'home_middle',
        startsAt: daysAgo(2),
        endsAt: inHours(24 * 20),
        couponCode: null,
        productIds: [P(8), P(9), P(14), P(29), P(30), P(34)],
        coupons: [],
      },
    ],
    storePopups: [
      {
        id: uid(19, 1),
        kind: 'campaign_visitor',
        where: 'home',
        titleAr: 'تخفيضات الشتاء',
        titleEn: 'Winter Sale',
        bodyAr: null,
        bodyEn: null,
        imageKey: 'popups/winter',
        cta: { kind: 'campaign', labelAr: null, labelEn: null, href: `/campaigns/${WINTER_CAMPAIGN_ID}`, code: null },
        campaignId: WINTER_CAMPAIGN_ID,
        frequency: 'weekly',
        views: 1240,
        clicks: 186,
      },
      {
        id: uid(19, 2),
        kind: 'store_visitor',
        where: 'store:pottery-house',
        titleAr: 'خصم 10% على الفخار',
        titleEn: '10% off pottery',
        bodyAr: 'استعمل الرمز على طلب من 20 ديناراً فأكثر.',
        bodyEn: 'Use the code on orders of 20 JOD or more.',
        imageKey: null,
        cta: { kind: 'coupon', labelAr: null, labelEn: null, href: null, code: 'POTTERY10' },
        campaignId: null,
        frequency: 'weekly',
        views: 310,
        clicks: 41,
      },
    ],
    storePages: pages(),
    storeFeatured: [P(8), P(1), P(15), P(21), P(9), P(35), P(28), P(17)],
  };
}
