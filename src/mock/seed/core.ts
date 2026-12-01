import { ATTRIBUTE_VALUES, PRODUCTS, SHOPS, uid, type ShopStatus } from './catalog';

/**
 * البذرة المشتركة بين الأقسام الثلاثة: المتاجر والفئات والخصائص والمنتجات والعملاء
 * والطلبات والتقييمات. كل قسم يعرضها بشكل ردوده هو (handlers/*).
 *
 * Shared domain seed. Section handlers project these records into each endpoint's shape.
 * ID kinds (first block of the UUID): 1 shop, 2 category, 3 product, 4 variant, 5 attribute,
 * 6 attribute value, 7 customer, 8 order, 9 sub-order, 10 order item, 11 review.
 */

const DAY = 86_400_000;
/** «الآن» ثابت لكل تحميل — التواريخ نسبية إليه */
export const NOW = Date.now();
export const daysAgo = (d: number, hours = 0): string => new Date(NOW - d * DAY - hours * 3_600_000).toISOString();

export interface Shop {
  id: string;
  slug: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  currency: string;
  country: string;
  city: string;
  ratingAvg: number;
  ratingCount: number;
  since: string;
  status: ShopStatus;
  owner: { id: string; nameAr: string; nameEn: string; email: string; phone: string };
  logoUrl: string;
  coverUrl: string;
  shippingPolicyAr: string;
  shippingPolicyEn: string;
  returnPolicyAr: string;
  returnPolicyEn: string;
  /** نسبة العمولة بنقاط الأساس — للعرض وحده */
  commissionBps: number;
  businessType: string;
}

export interface Category {
  id: string;
  vendorId: string;
  nameAr: string;
  nameEn: string;
  position: number;
}

export interface AttributeValue {
  id: string;
  valueAr: string;
  valueEn: string;
  hexColor: string | null;
}

export interface Attribute {
  id: string;
  code: string;
  nameAr: string;
  nameEn: string;
  type: 'color' | 'select' | 'text' | 'number' | 'boolean';
  isVariantAxis: boolean;
  values: AttributeValue[];
}

export interface Variant {
  id: string;
  sku: string;
  priceMinor: number;
  compareAtMinor: number | null;
  stock: number;
  reserved: number;
  lowStockThreshold: number;
  /** معرّفات قيم الخصائص */
  optionValueIds: string[];
}

export interface Product {
  id: string;
  slug: string;
  vendorId: string;
  categoryId: string | null;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  /** مفتاح الصورة: products/<slug> ← /demo/products/<slug>.svg */
  imageKey: string;
  status: 'active' | 'draft' | 'archived';
  /** أوقفته الإدارة */
  blocked: boolean;
  createdAt: string;
  updatedAt: string;
  variants: Variant[];
  ratingAvg: number;
  ratingCount: number;
  sold: number;
}

export interface Customer {
  id: string;
  nameAr: string;
  nameEn: string;
  email: string;
  phone: string;
  createdAt: string;
  status: 'active' | 'suspended';
  country: string;
  city: string;
  lastLoginAt: string;
}

export interface OrderItem {
  id: string;
  productId: string;
  variantId: string;
  qty: number;
  unitMinor: number;
}

export type SubStatus =
  | 'awaiting_vendor'
  | 'accepted'
  | 'preparing'
  | 'ready_to_ship'
  | 'shipped'
  | 'delivery_failed'
  | 'delivered'
  | 'return_requested'
  | 'returned'
  | 'completed'
  | 'rejected_by_vendor'
  | 'canceled_by_customer'
  | 'canceled_by_admin'
  | 'refunded';

export interface SubOrder {
  id: string;
  vendorId: string;
  status: SubStatus;
  items: OrderItem[];
  shippingMinor: number;
  carrier: string | null;
  trackingNumber: string | null;
  /** تاريخ كل حالة مرّ بها */
  history: { status: SubStatus; at: string; actor: 'customer' | 'vendor' | 'admin' | 'system'; reason?: string }[];
}

export interface Address {
  fullName: string;
  phone: string;
  country: string;
  region: string;
  city: string;
  line1: string;
  line2: string | null;
}

export interface Order {
  id: string;
  number: string;
  customerId: string;
  createdAt: string;
  /** عملة الدفع */
  currency: string;
  paymentMethod: 'bank_transfer' | 'cod';
  paymentStatus: 'awaiting_transfer' | 'captured' | 'pending' | 'refunded' | 'partially_refunded';
  couponCode: string | null;
  discountMinor: number;
  address: Address;
  subOrders: SubOrder[];
}

export interface Review {
  id: string;
  productId: string;
  customerId: string;
  orderId: string | null;
  rating: number;
  title: string | null;
  body: string | null;
  createdAt: string;
  status: 'published' | 'hidden' | 'pending';
}

export interface CoreState {
  shops: Shop[];
  categories: Category[];
  attributes: Attribute[];
  products: Product[];
  customers: Customer[];
  orders: Order[];
  reviews: Review[];
}

/** حساب العرض الذي «يدخل» به الزائر — مشترٍ، وهو نفسه صاحب «بيت الفخار» والمدير العام */
export const DEMO_USER = {
  id: uid(7, 1),
  nameAr: 'سارة أحمد',
  nameEn: 'Sara Ahmad',
  email: 'demo@basta.demo',
  phone: '+962791234567',
};

/** متجر لوحة التاجر في العرض */
export const DEMO_SHOP_ID = uid(1, 1);

const POLICY = {
  shippingAr: 'نشحن خلال يومي عمل داخل الأردن، ويصل الطلب خلال 2–4 أيام.',
  shippingEn: 'We ship within two working days inside Jordan; delivery takes 2–4 days.',
  returnAr: 'الإرجاع مقبول خلال 14 يوماً إن كانت القطعة بحالتها الأصلية.',
  returnEn: 'Returns accepted within 14 days if the item is in its original condition.',
};

function buildAttributes(): Attribute[] {
  const make = (n: number, code: keyof typeof ATTRIBUTE_VALUES, nameAr: string, nameEn: string, type: Attribute['type']): Attribute => ({
    id: uid(5, n),
    code,
    nameAr,
    nameEn,
    type,
    isVariantAxis: true,
    values: ATTRIBUTE_VALUES[code].map((v, i) => ({
      id: uid(6, n * 100 + i),
      valueAr: v.ar,
      valueEn: v.en,
      hexColor: 'hex' in v ? v.hex : null,
    })),
  });
  return [
    make(1, 'color', 'اللون', 'Colour', 'color'),
    make(2, 'size', 'المقاس', 'Size', 'select'),
    make(3, 'volume', 'الحجم', 'Volume', 'select'),
    { id: uid(5, 4), code: 'material', nameAr: 'الخامة', nameEn: 'Material', type: 'text', isVariantAxis: false, values: [] },
    { id: uid(5, 5), code: 'handmade', nameAr: 'صناعة يدوية', nameEn: 'Handmade', type: 'boolean', isVariantAxis: false, values: [] },
  ];
}

const AXIS_INDEX = { color: 1, size: 2, volume: 3 } as const;

function buildProducts(): Product[] {
  return PRODUCTS.map((p) => {
    const shop = SHOPS.find((s) => s.n === p.shop)!;
    const specs = p.variants ?? [{ options: [], stock: p.stock }];
    const variants: Variant[] = specs.map((v, i) => ({
      id: uid(4, p.n * 10 + i),
      sku: `${shop.slug.slice(0, 3).toUpperCase()}-${String(p.n).padStart(3, '0')}${specs.length > 1 ? `-${i + 1}` : ''}`,
      priceMinor: p.price + (('delta' in v ? v.delta : 0) ?? 0),
      compareAtMinor: p.compareAt ? p.compareAt + (('delta' in v ? v.delta : 0) ?? 0) : null,
      stock: v.stock,
      reserved: i === 0 && v.stock > 3 ? 1 : 0,
      lowStockThreshold: 3,
      optionValueIds: v.options.map(([code, idx]) => uid(6, AXIS_INDEX[code] * 100 + idx)),
    }));
    return {
      id: uid(3, p.n),
      slug: p.slug,
      vendorId: uid(1, p.shop),
      categoryId: uid(2, p.shop * 10 + p.cat),
      nameAr: p.nameAr,
      nameEn: p.nameEn,
      descriptionAr: p.descriptionAr,
      descriptionEn: p.descriptionEn,
      imageKey: `products/${p.slug}`,
      status: p.status ?? 'active',
      blocked: false,
      createdAt: daysAgo(p.daysAgo, 3),
      updatedAt: daysAgo(Math.max(0, p.daysAgo - 1)),
      variants,
      ratingAvg: p.ratingAvg,
      ratingCount: p.ratingCount,
      sold: Math.round(p.ratingCount * 2.5),
    };
  });
}

const CUSTOMERS: [string, string, string, string][] = [
  ['سارة أحمد', 'Sara Ahmad', 'demo@basta.demo', 'عمّان'],
  ['محمد يوسف', 'Mohammad Yousef', 'mohammad@mail.demo', 'إربد'],
  ['رنا سليمان', 'Rana Suleiman', 'rana@mail.demo', 'عمّان'],
  ['أحمد قاسم', 'Ahmad Qasem', 'ahmad@mail.demo', 'الزرقاء'],
  ['دينا فارس', 'Dina Fares', 'dina@mail.demo', 'العقبة'],
  ['طارق حمدان', 'Tareq Hamdan', 'tareq@mail.demo', 'السلط'],
  ['لينا عيسى', 'Lina Issa', 'lina@mail.demo', 'مادبا'],
  ['باسل نجّار', 'Basel Najjar', 'basel@mail.demo', 'عمّان'],
  ['هالة مصطفى', 'Hala Mustafa', 'hala@mail.demo', 'جرش'],
  ['كريم عوض', 'Karim Awad', 'karim@mail.demo', 'الكرك'],
];

function buildCustomers(): Customer[] {
  return CUSTOMERS.map(([ar, en, email, city], i) => ({
    id: uid(7, i + 1),
    nameAr: ar,
    nameEn: en,
    email,
    phone: `+96279${String(1234567 + i * 1111).slice(0, 7)}`,
    createdAt: daysAgo(200 - i * 15),
    status: i === 9 ? 'suspended' : 'active',
    country: 'JO',
    city,
    lastLoginAt: daysAgo(i, 2),
  }));
}

/** [رقم الطلب، العميل، قبل كم يوم، طريقة الدفع، حال الدفع، [[المتجر، الحالة، [[المنتج، رقم المتغيّر، الكمية]]]]] */
type OrderSpec = [number, number, number, Order['paymentMethod'], Order['paymentStatus'], [number, SubStatus, [number, number, number][]][]];

const ORDER_SPECS: OrderSpec[] = [
  [1048, 1, 0, 'bank_transfer', 'awaiting_transfer', [[1, 'awaiting_vendor', [[1, 0, 1], [2, 1, 2]]], [2, 'awaiting_vendor', [[8, 1, 1]]]]],
  [1047, 2, 1, 'cod', 'pending', [[1, 'accepted', [[3, 1, 1]]]]],
  [1046, 1, 2, 'bank_transfer', 'captured', [[1, 'preparing', [[4, 0, 1]]], [4, 'shipped', [[21, 0, 2]]]]],
  [1045, 3, 3, 'bank_transfer', 'captured', [[1, 'shipped', [[7, 0, 1]]]]],
  [1044, 4, 4, 'cod', 'pending', [[1, 'awaiting_vendor', [[2, 0, 4]]], [3, 'accepted', [[17, 0, 1]]]]],
  [1043, 1, 6, 'bank_transfer', 'captured', [[3, 'delivered', [[15, 1, 1]]], [5, 'delivered', [[28, 0, 2]]]]],
  [1042, 5, 8, 'bank_transfer', 'captured', [[1, 'delivered', [[1, 0, 2]]]]],
  [1041, 6, 10, 'cod', 'captured', [[2, 'completed', [[9, 0, 3], [10, 0, 1]]]]],
  [1040, 1, 13, 'bank_transfer', 'captured', [[1, 'completed', [[2, 2, 1]]], [6, 'completed', [[35, 0, 1]]]]],
  [1039, 7, 15, 'bank_transfer', 'partially_refunded', [[1, 'return_requested', [[3, 0, 1]]]]],
  [1038, 8, 18, 'cod', 'pending', [[1, 'rejected_by_vendor', [[5, 0, 2]]]]],
  [1037, 1, 21, 'bank_transfer', 'refunded', [[4, 'canceled_by_customer', [[23, 0, 1]]]]],
  [1036, 9, 25, 'bank_transfer', 'captured', [[1, 'completed', [[4, 0, 1], [1, 0, 1]]]]],
  [1035, 2, 30, 'cod', 'captured', [[1, 'completed', [[7, 0, 1]]], [2, 'completed', [[8, 2, 1]]]]],
  [1034, 3, 40, 'bank_transfer', 'captured', [[1, 'delivery_failed', [[2, 1, 1]]]]],
];

const FLOW: SubStatus[] = ['awaiting_vendor', 'accepted', 'preparing', 'ready_to_ship', 'shipped', 'delivered', 'completed'];

function historyFor(status: SubStatus, createdDays: number): SubOrder['history'] {
  const at = (step: number) => daysAgo(Math.max(0, createdDays - step * 0.6), 0);
  const path: SubStatus[] = (() => {
    switch (status) {
      case 'rejected_by_vendor':
      case 'canceled_by_customer':
        return ['awaiting_vendor', status];
      case 'delivery_failed':
        return ['awaiting_vendor', 'accepted', 'preparing', 'shipped', 'delivery_failed'];
      case 'return_requested':
        return ['awaiting_vendor', 'accepted', 'shipped', 'delivered', 'return_requested'];
      default:
        return FLOW.slice(0, FLOW.indexOf(status) + 1);
    }
  })();
  return path.map((s, i) => ({
    status: s,
    at: at(i),
    actor: i === 0 ? 'customer' : s === 'canceled_by_customer' || s === 'return_requested' ? 'customer' : 'vendor',
    ...(s === 'rejected_by_vendor' ? { reason: 'نفدت الكمية من المستودع' } : {}),
    ...(s === 'return_requested' ? { reason: 'وصلت القطعة مكسورة الحافة' } : {}),
  }));
}

function buildOrders(products: Product[], customers: Customer[]): Order[] {
  return ORDER_SPECS.map(([num, cust, days, method, pay, subs]) => {
    const customer = customers[cust - 1]!;
    const subOrders: SubOrder[] = subs.map(([shopN, status, lines], si) => {
      const shipped = ['shipped', 'delivered', 'completed', 'delivery_failed', 'return_requested'].includes(status);
      return {
        id: uid(9, num * 10 + si),
        vendorId: uid(1, shopN),
        status,
        items: lines.map(([pn, vi, qty], li) => {
          const product = products.find((p) => p.id === uid(3, pn))!;
          const variant = product.variants[vi] ?? product.variants[0]!;
          return { id: uid(10, num * 100 + si * 10 + li), productId: product.id, variantId: variant.id, qty, unitMinor: variant.priceMinor };
        }),
        shippingMinor: SHOPS.find((s) => s.n === shopN)!.currency === 'USD' ? 400 : 2500,
        carrier: shipped ? 'أرامكس' : null,
        trackingNumber: shipped ? `AWB${num}${si}77` : null,
        history: historyFor(status, days),
      };
    });
    return {
      id: uid(8, num),
      number: `BST-2026-${String(num).padStart(6, '0')}`,
      customerId: customer.id,
      createdAt: daysAgo(days, 4),
      currency: 'JOD',
      paymentMethod: method,
      paymentStatus: pay,
      couponCode: num === 1046 ? 'WINTER15' : null,
      discountMinor: num === 1046 ? 2000 : 0,
      address: {
        fullName: customer.nameAr,
        phone: customer.phone,
        country: 'JO',
        region: 'عمّان',
        city: customer.city,
        line1: 'شارع الجامعة، عمارة 12',
        line2: 'الطابق الثالث',
      },
      subOrders,
    };
  });
}

const REVIEW_TEXTS: [number, string, string][] = [
  [5, 'جودة رائعة', 'القطعة أجمل من الصور، والتغليف ممتاز.'],
  [5, 'وصل بسرعة', 'وصل خلال يومين وكل شيء سليم.'],
  [4, 'جيد جداً', 'المنتج جميل لكن اللون أغمق قليلاً من الصورة.'],
  [5, 'سأطلب مرة أخرى', 'ثاني مرة أطلب من المتجر وما خيّب ظني.'],
  [3, 'مقبول', 'جيد لكن السعر مرتفع قليلاً.'],
  [5, null as unknown as string, 'ممتاز!'],
];

function buildReviews(products: Product[], customers: Customer[]): Review[] {
  const out: Review[] = [];
  products
    .filter((p) => p.ratingCount > 0)
    .slice(0, 30)
    .forEach((p, pi) => {
      for (let k = 0; k < 3; k++) {
        const [rating, title, body] = REVIEW_TEXTS[(pi + k) % REVIEW_TEXTS.length]!;
        out.push({
          id: uid(11, pi * 10 + k),
          productId: p.id,
          customerId: customers[(pi + k + 1) % customers.length]!.id,
          orderId: null,
          rating,
          title: title ?? null,
          body,
          createdAt: daysAgo(pi + k * 3 + 1),
          status: pi === 4 && k === 2 ? 'hidden' : 'published',
        });
      }
    });
  return out;
}

export function seedCore(): CoreState {
  const shops: Shop[] = SHOPS.map((s) => ({
    id: uid(1, s.n),
    slug: s.slug,
    nameAr: s.nameAr,
    nameEn: s.nameEn,
    descriptionAr: s.descriptionAr,
    descriptionEn: s.descriptionEn,
    currency: s.currency,
    country: s.country,
    city: s.city,
    ratingAvg: s.ratingAvg,
    ratingCount: s.ratingCount,
    since: s.since,
    status: s.status,
    owner: { id: uid(7, 100 + s.n), ...s.owner },
    logoUrl: `/uploads/stores/${s.slug}/logo/thumb.webp`,
    coverUrl: `/uploads/stores/${s.slug}/cover/full.webp`,
    shippingPolicyAr: POLICY.shippingAr,
    shippingPolicyEn: POLICY.shippingEn,
    returnPolicyAr: POLICY.returnAr,
    returnPolicyEn: POLICY.returnEn,
    commissionBps: s.n === 2 ? 800 : 1000,
    businessType: 'individual',
  }));
  const categories: Category[] = SHOPS.flatMap((s) =>
    s.categories.map((c, i) => ({ id: uid(2, s.n * 10 + i), vendorId: uid(1, s.n), nameAr: c.ar, nameEn: c.en, position: i })),
  );
  const products = buildProducts();
  const customers = buildCustomers();
  return {
    shops,
    categories,
    attributes: buildAttributes(),
    products,
    customers,
    orders: buildOrders(products, customers),
    reviews: buildReviews(products, customers),
  };
}
