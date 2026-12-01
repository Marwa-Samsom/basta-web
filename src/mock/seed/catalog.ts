/**
 * الكتالوج الوهمي: المتاجر وفئاتها ومنتجاتها. بيانات خام بلا استيراد — يقرؤها أيضاً
 * سكربت توليد الصور (scripts/demo-images.mjs) مباشرةً بـ Node.
 *
 * Demo catalog — raw data only (no imports) so the image generator can read it too.
 */

/** معرّف ثابت بشكل UUID v4: `uid(1, 7)` → 00000001-0000-4000-8000-000000000007 */
export const uid = (kind: number, n: number): string =>
  `${kind.toString(16).padStart(8, '0')}-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;

export type ShopStatus = 'pending' | 'in_review' | 'approved' | 'rejected' | 'suspended' | 'banned';

export interface ShopSeed {
  n: number;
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
  owner: { nameAr: string; nameEn: string; email: string; phone: string };
  /** لون الصور المولّدة */
  color: string;
  categories: { ar: string; en: string }[];
}

export const SHOPS: ShopSeed[] = [
  {
    n: 1,
    slug: 'pottery-house',
    nameAr: 'بيت الفخار',
    nameEn: 'Pottery House',
    descriptionAr: 'فخار يدوي من ورشة صغيرة في عمّان — أطباق وأكواب ومزهريات تُشكَّل وتُلوَّن باليد.',
    descriptionEn: 'Handmade pottery from a small Amman workshop — plates, mugs and vases shaped and glazed by hand.',
    currency: 'JOD',
    country: 'JO',
    city: 'عمّان',
    ratingAvg: 4.8,
    ratingCount: 126,
    since: '2025-03-14T09:00:00.000Z',
    status: 'approved',
    owner: { nameAr: 'ليلى حداد', nameEn: 'Layla Haddad', email: 'layla@pottery.demo', phone: '+962790000001' },
    color: '#8C2F46',
    categories: [
      { ar: 'أطباق', en: 'Plates' },
      { ar: 'أكواب', en: 'Mugs' },
      { ar: 'مزهريات', en: 'Vases' },
    ],
  },
  {
    n: 2,
    slug: 'olive-thyme',
    nameAr: 'زيتون وزعتر',
    nameEn: 'Olive & Thyme',
    descriptionAr: 'مؤونة البيت: زيت زيتون بكر، زعتر بلدي، وصابون نابلسي من معاصر عائلية.',
    descriptionEn: 'Pantry staples: extra-virgin olive oil, wild thyme and Nablus soap from family presses.',
    currency: 'JOD',
    country: 'JO',
    city: 'إربد',
    ratingAvg: 4.9,
    ratingCount: 311,
    since: '2024-11-02T09:00:00.000Z',
    status: 'approved',
    owner: { nameAr: 'سامي العلي', nameEn: 'Sami Al-Ali', email: 'sami@olive.demo', phone: '+962790000002' },
    color: '#4E6B2F',
    categories: [
      { ar: 'زيوت', en: 'Oils' },
      { ar: 'زعتر وتوابل', en: 'Thyme & spices' },
      { ar: 'صابون', en: 'Soap' },
    ],
  },
  {
    n: 3,
    slug: 'threads',
    nameAr: 'خيوط',
    nameEn: 'Threads',
    descriptionAr: 'تطريز فلسطيني بغرزة الفلاحي على أثواب وشالات وحقائب — كل قطعة تأخذ أسابيع.',
    descriptionEn: 'Palestinian cross-stitch on dresses, shawls and bags — every piece takes weeks.',
    currency: 'JOD',
    country: 'JO',
    city: 'الزرقاء',
    ratingAvg: 4.7,
    ratingCount: 88,
    since: '2025-01-20T09:00:00.000Z',
    status: 'approved',
    owner: { nameAr: 'مريم خليل', nameEn: 'Mariam Khalil', email: 'mariam@threads.demo', phone: '+962790000003' },
    color: '#0E6B66',
    categories: [
      { ar: 'أثواب', en: 'Dresses' },
      { ar: 'شالات', en: 'Shawls' },
      { ar: 'حقائب', en: 'Bags' },
    ],
  },
  {
    n: 4,
    slug: 'book-corner',
    nameAr: 'ركن الكتب',
    nameEn: 'Book Corner',
    descriptionAr: 'روايات عربية ومترجمة وكتب أطفال مختارة بعناية، تُغلَّف وتُشحن خلال يومين.',
    descriptionEn: 'Carefully picked Arabic and translated novels and children’s books, wrapped and shipped in two days.',
    currency: 'JOD',
    country: 'JO',
    city: 'عمّان',
    ratingAvg: 4.6,
    ratingCount: 204,
    since: '2025-05-08T09:00:00.000Z',
    status: 'approved',
    owner: { nameAr: 'يوسف ناصر', nameEn: 'Yousef Nasser', email: 'yousef@books.demo', phone: '+962790000004' },
    color: '#2D5F8B',
    categories: [
      { ar: 'روايات', en: 'Novels' },
      { ar: 'كتب أطفال', en: 'Children’s books' },
      { ar: 'فكر وتاريخ', en: 'Ideas & history' },
    ],
  },
  {
    n: 5,
    slug: 'levant-spices',
    nameAr: 'عطارة الشام',
    nameEn: 'Levant Spices',
    descriptionAr: 'بهارات مطحونة طازجة، قهوة عربية بالهيل، وخلطات بيتية بأوزان صغيرة.',
    descriptionEn: 'Freshly ground spices, Arabic coffee with cardamom and home blends in small packs.',
    currency: 'USD',
    country: 'JO',
    city: 'عمّان',
    ratingAvg: 4.5,
    ratingCount: 97,
    since: '2025-07-01T09:00:00.000Z',
    status: 'approved',
    owner: { nameAr: 'عمر الشامي', nameEn: 'Omar Al-Shami', email: 'omar@spices.demo', phone: '+962790000005' },
    color: '#9A4F0B',
    categories: [
      { ar: 'بهارات', en: 'Spices' },
      { ar: 'قهوة', en: 'Coffee' },
      { ar: 'خلطات', en: 'Blends' },
    ],
  },
  {
    n: 6,
    slug: 'paper-ink',
    nameAr: 'ورق وحبر',
    nameEn: 'Paper & Ink',
    descriptionAr: 'دفاتر مخيطة باليد، أقلام خط عربي، وبطاقات مطبوعة بالحروف العربية.',
    descriptionEn: 'Hand-bound notebooks, Arabic calligraphy pens and letterpress cards.',
    currency: 'JOD',
    country: 'JO',
    city: 'السلط',
    ratingAvg: 4.4,
    ratingCount: 53,
    since: '2025-09-12T09:00:00.000Z',
    status: 'approved',
    owner: { nameAr: 'هبة سعيد', nameEn: 'Hiba Saeed', email: 'hiba@paper.demo', phone: '+962790000006' },
    color: '#5C1B2E',
    categories: [
      { ar: 'دفاتر', en: 'Notebooks' },
      { ar: 'أقلام', en: 'Pens' },
      { ar: 'بطاقات', en: 'Cards' },
    ],
  },
  {
    n: 7,
    slug: 'nour-sweets',
    nameAr: 'حلويات نور',
    nameEn: 'Nour Sweets',
    descriptionAr: 'معمول وكعك العيد بالسمن البلدي — متجر جديد قيد المراجعة.',
    descriptionEn: 'Ma’amoul and Eid cookies with local ghee — a new shop under review.',
    currency: 'JOD',
    country: 'JO',
    city: 'مادبا',
    ratingAvg: 0,
    ratingCount: 0,
    since: '2026-11-25T09:00:00.000Z',
    status: 'in_review',
    owner: { nameAr: 'نور الهدى', nameEn: 'Nour Al-Huda', email: 'nour@sweets.demo', phone: '+962790000007' },
    color: '#B05A70',
    categories: [{ ar: 'معمول', en: 'Ma’amoul' }],
  },
  {
    n: 8,
    slug: 'tech-plus',
    nameAr: 'تقنية بلس',
    nameEn: 'Tech Plus',
    descriptionAr: 'ملحقات هواتف وشواحن — المتجر معلَّق مؤقتاً.',
    descriptionEn: 'Phone accessories and chargers — temporarily suspended.',
    currency: 'JOD',
    country: 'JO',
    city: 'العقبة',
    ratingAvg: 3.9,
    ratingCount: 41,
    since: '2025-04-03T09:00:00.000Z',
    status: 'suspended',
    owner: { nameAr: 'خالد منصور', nameEn: 'Khaled Mansour', email: 'khaled@tech.demo', phone: '+962790000008' },
    color: '#4A3F35',
    categories: [{ ar: 'شواحن', en: 'Chargers' }],
  },
];

/** خيار متغيّر: [رمز الخاصية، رقم القيمة] — اللون c والمقاس s والحجم v */
export type OptionRef = ['color' | 'size' | 'volume', number];

export interface ProductSeed {
  n: number;
  shop: number;
  /** رقم الفئة داخل المتجر (من 0) */
  cat: number;
  slug: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  /** السعر بأصغر وحدة بعملة المتجر */
  price: number;
  compareAt?: number;
  stock: number;
  /** متغيّرات: خيارات كل واحد وفرق سعره ومخزونه */
  variants?: { options: OptionRef[]; delta?: number; stock: number }[];
  status?: 'active' | 'draft' | 'archived';
  ratingAvg: number;
  ratingCount: number;
  daysAgo: number;
  /** رمز صغير يُرسم في الصورة المولّدة */
  glyph: string;
}

export const ATTRIBUTE_VALUES = {
  color: [
    { ar: 'أزرق', en: 'Blue', hex: '#2D5F8B' },
    { ar: 'أخضر', en: 'Green', hex: '#2F7A3E' },
    { ar: 'عنّابي', en: 'Burgundy', hex: '#8C2F46' },
    { ar: 'بيج', en: 'Beige', hex: '#E3D7C7' },
    { ar: 'أسود', en: 'Black', hex: '#1E1814' },
  ],
  size: [
    { ar: 'صغير', en: 'S' },
    { ar: 'وسط', en: 'M' },
    { ar: 'كبير', en: 'L' },
  ],
  volume: [
    { ar: '500 مل', en: '500 ml' },
    { ar: '1 لتر', en: '1 L' },
    { ar: '3 لتر', en: '3 L' },
  ],
} as const;

export const PRODUCTS: ProductSeed[] = [
  // بيت الفخار
  { n: 1, shop: 1, cat: 0, slug: 'hebron-blue-plate', nameAr: 'طبق خليلي أزرق', nameEn: 'Hebron Blue Plate', descriptionAr: 'طبق تقديم مرسوم باليد بنقشة الخليل الزرقاء، قطر 28 سم، آمن في غسّالة الصحون.', descriptionEn: 'Hand-painted serving plate in the classic Hebron blue pattern, 28 cm, dishwasher safe.', price: 18500, compareAt: 22000, stock: 14, ratingAvg: 4.9, ratingCount: 32, daysAgo: 3, glyph: '◎' },
  { n: 2, shop: 1, cat: 1, slug: 'clay-coffee-mug', nameAr: 'كوب قهوة فخاري', nameEn: 'Clay Coffee Mug', descriptionAr: 'كوب بسعة 300 مل بطلاء لامع، يحفظ حرارة القهوة.', descriptionEn: 'A 300 ml mug with a glossy glaze that keeps your coffee warm.', price: 6500, stock: 40, variants: [{ options: [['color', 0]], stock: 12 }, { options: [['color', 1]], stock: 15 }, { options: [['color', 2]], stock: 13 }], ratingAvg: 4.8, ratingCount: 51, daysAgo: 10, glyph: '☕' },
  { n: 3, shop: 1, cat: 2, slug: 'terracotta-vase', nameAr: 'مزهرية تيراكوتا', nameEn: 'Terracotta Vase', descriptionAr: 'مزهرية طويلة بلون الطين الطبيعي، ارتفاع 35 سم.', descriptionEn: 'A tall natural-clay vase, 35 cm high.', price: 24000, stock: 6, variants: [{ options: [['size', 0]], delta: -6000, stock: 3 }, { options: [['size', 2]], stock: 3 }], ratingAvg: 4.7, ratingCount: 12, daysAgo: 21, glyph: '⚱' },
  { n: 4, shop: 1, cat: 0, slug: 'olive-bowl-set', nameAr: 'طقم زبديات للزيتون', nameEn: 'Olive Bowl Set', descriptionAr: 'أربع زبديات صغيرة للمقبلات والزيتون بألوان ترابية.', descriptionEn: 'Four small bowls for mezze and olives in earthy tones.', price: 15000, stock: 9, ratingAvg: 4.6, ratingCount: 18, daysAgo: 35, glyph: '◡' },
  { n: 5, shop: 1, cat: 1, slug: 'glazed-tea-cups', nameAr: 'فناجين شاي مزججة', nameEn: 'Glazed Tea Cups', descriptionAr: 'ستة فناجين صغيرة للشاي بالنعناع.', descriptionEn: 'Six small cups for mint tea.', price: 12000, stock: 0, ratingAvg: 4.5, ratingCount: 9, daysAgo: 50, glyph: '◠' },
  { n: 6, shop: 1, cat: 2, slug: 'mini-cactus-pot', nameAr: 'أصيص صبّار صغير', nameEn: 'Mini Cactus Pot', descriptionAr: 'أصيص فخاري بفتحة تصريف للنباتات الصغيرة.', descriptionEn: 'A small clay pot with drainage for little plants.', price: 4000, stock: 25, status: 'draft', ratingAvg: 0, ratingCount: 0, daysAgo: 1, glyph: '✿' },
  { n: 7, shop: 1, cat: 0, slug: 'large-serving-tray', nameAr: 'صينية تقديم كبيرة', nameEn: 'Large Serving Tray', descriptionAr: 'صينية فخارية مستطيلة للمناسبات، 45 سم.', descriptionEn: 'A rectangular clay tray for gatherings, 45 cm.', price: 32000, compareAt: 36000, stock: 4, ratingAvg: 5, ratingCount: 7, daysAgo: 64, glyph: '▭' },

  // زيتون وزعتر
  { n: 8, shop: 2, cat: 0, slug: 'extra-virgin-olive-oil', nameAr: 'زيت زيتون بكر ممتاز', nameEn: 'Extra Virgin Olive Oil', descriptionAr: 'عصرة أولى على البارد من موسم هذا العام، حموضة أقل من 0.5%.', descriptionEn: 'First cold press from this season, acidity below 0.5%.', price: 9000, stock: 120, variants: [{ options: [['volume', 0]], delta: -4500, stock: 50 }, { options: [['volume', 1]], stock: 40 }, { options: [['volume', 2]], delta: 15000, stock: 30 }], ratingAvg: 4.9, ratingCount: 140, daysAgo: 2, glyph: '◉' },
  { n: 9, shop: 2, cat: 1, slug: 'wild-zaatar', nameAr: 'زعتر بلدي مخلوط', nameEn: 'Wild Za’atar Blend', descriptionAr: 'زعتر بري مع سمّاق وسمسم محمّص، كيس 500 غرام.', descriptionEn: 'Wild thyme with sumac and toasted sesame, 500 g bag.', price: 5500, stock: 80, ratingAvg: 4.9, ratingCount: 96, daysAgo: 6, glyph: '❦' },
  { n: 10, shop: 2, cat: 2, slug: 'nablus-olive-soap', nameAr: 'صابون نابلسي بزيت الزيتون', nameEn: 'Nablus Olive Oil Soap', descriptionAr: 'ستة ألواح صابون تقليدي مجفّف ستة أشهر.', descriptionEn: 'Six bars of traditional soap cured for six months.', price: 4500, compareAt: 6000, stock: 200, ratingAvg: 4.8, ratingCount: 61, daysAgo: 12, glyph: '▢' },
  { n: 11, shop: 2, cat: 1, slug: 'sumac-pack', nameAr: 'سمّاق مطحون', nameEn: 'Ground Sumac', descriptionAr: 'سمّاق أحمر حامض، 250 غرام.', descriptionEn: 'Tangy red sumac, 250 g.', price: 2500, stock: 60, ratingAvg: 4.7, ratingCount: 22, daysAgo: 18, glyph: '✺' },
  { n: 12, shop: 2, cat: 0, slug: 'pickled-olives-jar', nameAr: 'مرطبان زيتون مكبوس', nameEn: 'Pickled Olives Jar', descriptionAr: 'زيتون أخضر مرصوص بالليمون والفلفل، 1 كغ.', descriptionEn: 'Cracked green olives with lemon and chili, 1 kg.', price: 6000, stock: 3, ratingAvg: 4.6, ratingCount: 30, daysAgo: 25, glyph: '●' },
  { n: 13, shop: 2, cat: 2, slug: 'laurel-soap', nameAr: 'صابون الغار', nameEn: 'Laurel Soap', descriptionAr: 'صابون بزيت الغار للبشرة الحساسة.', descriptionEn: 'Laurel-oil soap for sensitive skin.', price: 3500, stock: 45, ratingAvg: 4.5, ratingCount: 14, daysAgo: 40, glyph: '◇' },
  { n: 14, shop: 2, cat: 1, slug: 'dukkah-mix', nameAr: 'دقّة غزّاوية', nameEn: 'Gaza Dukkah', descriptionAr: 'قمح محمّص مع شبث وفلفل، تُؤكل مع زيت الزيتون.', descriptionEn: 'Toasted wheat with dill and chili, eaten with olive oil.', price: 4000, stock: 35, ratingAvg: 4.8, ratingCount: 19, daysAgo: 8, glyph: '✦' },

  // خيوط
  { n: 15, shop: 3, cat: 0, slug: 'embroidered-thobe', nameAr: 'ثوب مطرّز بغرزة الفلاحي', nameEn: 'Cross-Stitch Embroidered Thobe', descriptionAr: 'ثوب أسود بتطريز أحمر على الصدر والأكمام، قماش قطني.', descriptionEn: 'A black thobe with red embroidery on the chest and sleeves, cotton.', price: 145000, compareAt: 165000, stock: 5, variants: [{ options: [['size', 0]], stock: 1 }, { options: [['size', 1]], stock: 2 }, { options: [['size', 2]], stock: 2 }], ratingAvg: 4.9, ratingCount: 21, daysAgo: 4, glyph: '✚' },
  { n: 16, shop: 3, cat: 1, slug: 'tatreez-shawl', nameAr: 'شال مطرّز', nameEn: 'Tatreez Shawl', descriptionAr: 'شال صوف خفيف بحافة مطرّزة.', descriptionEn: 'A light wool shawl with an embroidered border.', price: 38000, stock: 12, variants: [{ options: [['color', 3]], stock: 6 }, { options: [['color', 4]], stock: 6 }], ratingAvg: 4.7, ratingCount: 15, daysAgo: 14, glyph: '❖' },
  { n: 17, shop: 3, cat: 2, slug: 'embroidered-tote', nameAr: 'حقيبة قماش مطرّزة', nameEn: 'Embroidered Tote Bag', descriptionAr: 'حقيبة يومية بتطريز شجرة الحياة.', descriptionEn: 'An everyday tote with a tree-of-life motif.', price: 22000, stock: 18, ratingAvg: 4.6, ratingCount: 26, daysAgo: 9, glyph: '◈' },
  { n: 18, shop: 3, cat: 2, slug: 'coin-purse', nameAr: 'محفظة نقود صغيرة', nameEn: 'Small Coin Purse', descriptionAr: 'محفظة بسحّاب وتطريز ملوّن.', descriptionEn: 'A zipped purse with colourful stitching.', price: 8500, stock: 30, ratingAvg: 4.4, ratingCount: 11, daysAgo: 30, glyph: '◆' },
  { n: 19, shop: 3, cat: 1, slug: 'cushion-cover', nameAr: 'غطاء وسادة مطرّز', nameEn: 'Embroidered Cushion Cover', descriptionAr: 'غطاء 45×45 سم بنقشة السرو.', descriptionEn: 'A 45×45 cm cover with a cypress pattern.', price: 19000, stock: 2, ratingAvg: 4.8, ratingCount: 8, daysAgo: 55, glyph: '▣' },
  { n: 20, shop: 3, cat: 0, slug: 'kids-thobe', nameAr: 'ثوب أطفال مطرّز', nameEn: 'Kids’ Embroidered Thobe', descriptionAr: 'ثوب للبنات من 4 إلى 8 سنوات.', descriptionEn: 'A thobe for girls aged 4 to 8.', price: 52000, stock: 7, status: 'archived', ratingAvg: 4.9, ratingCount: 6, daysAgo: 120, glyph: '✧' },

  // ركن الكتب
  { n: 21, shop: 4, cat: 0, slug: 'novel-men-in-the-sun', nameAr: 'رواية رجال في الشمس', nameEn: 'Men in the Sun (novel)', descriptionAr: 'طبعة جديدة بغلاف ورقي، 120 صفحة.', descriptionEn: 'A new paperback edition, 120 pages.', price: 6000, stock: 50, ratingAvg: 4.9, ratingCount: 77, daysAgo: 5, glyph: '❡' },
  { n: 22, shop: 4, cat: 1, slug: 'kids-alphabet-book', nameAr: 'كتاب الحروف للأطفال', nameEn: 'Kids’ Alphabet Book', descriptionAr: 'كتاب مصوّر بالحروف العربية مع أنشطة تلوين.', descriptionEn: 'An illustrated Arabic alphabet book with colouring activities.', price: 7500, compareAt: 9000, stock: 34, ratingAvg: 4.8, ratingCount: 40, daysAgo: 7, glyph: 'أ' },
  { n: 23, shop: 4, cat: 2, slug: 'history-of-the-levant', nameAr: 'تاريخ بلاد الشام', nameEn: 'A History of the Levant', descriptionAr: 'مجلّد مصوّر من 400 صفحة.', descriptionEn: 'An illustrated 400-page volume.', price: 18000, stock: 10, ratingAvg: 4.5, ratingCount: 13, daysAgo: 28, glyph: '⌘' },
  { n: 24, shop: 4, cat: 0, slug: 'poetry-collection', nameAr: 'ديوان شعر مختار', nameEn: 'Selected Poetry Collection', descriptionAr: 'قصائد مختارة بغلاف مقوّى.', descriptionEn: 'Selected poems, hardcover.', price: 9500, stock: 22, ratingAvg: 4.7, ratingCount: 19, daysAgo: 16, glyph: '✒' },
  { n: 25, shop: 4, cat: 1, slug: 'bedtime-stories', nameAr: 'حكايات قبل النوم', nameEn: 'Bedtime Stories', descriptionAr: 'عشرون حكاية قصيرة للأطفال.', descriptionEn: 'Twenty short stories for children.', price: 8000, stock: 0, ratingAvg: 4.6, ratingCount: 25, daysAgo: 44, glyph: '☾' },
  { n: 26, shop: 4, cat: 2, slug: 'arabic-calligraphy-guide', nameAr: 'دليل الخط العربي', nameEn: 'Arabic Calligraphy Guide', descriptionAr: 'تمارين خط الرقعة والنسخ خطوة بخطوة.', descriptionEn: 'Step-by-step Ruq’ah and Naskh exercises.', price: 11000, stock: 15, ratingAvg: 4.8, ratingCount: 17, daysAgo: 11, glyph: 'خ' },
  { n: 27, shop: 4, cat: 0, slug: 'translated-novel', nameAr: 'رواية مترجمة', nameEn: 'Translated Novel', descriptionAr: 'رواية عالمية مترجمة إلى العربية.', descriptionEn: 'A world novel translated into Arabic.', price: 10500, stock: 9, ratingAvg: 4.3, ratingCount: 8, daysAgo: 70, glyph: '❧' },

  // عطارة الشام (USD)
  { n: 28, shop: 5, cat: 1, slug: 'cardamom-coffee', nameAr: 'قهوة عربية بالهيل', nameEn: 'Arabic Coffee with Cardamom', descriptionAr: 'بن محمّص وسط مع هيل مطحون، 250 غرام.', descriptionEn: 'Medium-roast coffee with ground cardamom, 250 g.', price: 1200, compareAt: 1500, stock: 70, ratingAvg: 4.8, ratingCount: 44, daysAgo: 3, glyph: '☕' },
  { n: 29, shop: 5, cat: 0, slug: 'seven-spices', nameAr: 'بهارات سبعة', nameEn: 'Seven Spices', descriptionAr: 'خلطة البهارات السبعة الشامية، 200 غرام.', descriptionEn: 'The Levantine seven-spice blend, 200 g.', price: 650, stock: 90, ratingAvg: 4.7, ratingCount: 31, daysAgo: 9, glyph: '✷' },
  { n: 30, shop: 5, cat: 0, slug: 'saffron-threads', nameAr: 'زعفران شعر', nameEn: 'Saffron Threads', descriptionAr: 'زعفران أصلي، 2 غرام في علبة زجاج.', descriptionEn: 'Genuine saffron, 2 g in a glass tin.', price: 1800, stock: 20, ratingAvg: 4.9, ratingCount: 12, daysAgo: 15, glyph: '❋' },
  { n: 31, shop: 5, cat: 2, slug: 'maqluba-blend', nameAr: 'خلطة المقلوبة', nameEn: 'Maqluba Spice Blend', descriptionAr: 'خلطة جاهزة لطبق المقلوبة.', descriptionEn: 'A ready blend for maqluba.', price: 550, stock: 40, ratingAvg: 4.6, ratingCount: 10, daysAgo: 20, glyph: '✹' },
  { n: 32, shop: 5, cat: 1, slug: 'turkish-coffee', nameAr: 'قهوة تركية ناعمة', nameEn: 'Fine Turkish Coffee', descriptionAr: 'بن مطحون ناعم جداً، 500 غرام.', descriptionEn: 'Extra-fine ground coffee, 500 g.', price: 1600, stock: 4, ratingAvg: 4.4, ratingCount: 9, daysAgo: 33, glyph: '◐' },
  { n: 33, shop: 5, cat: 2, slug: 'shawarma-mix', nameAr: 'بهار الشاورما', nameEn: 'Shawarma Spice Mix', descriptionAr: 'خلطة للدجاج واللحم.', descriptionEn: 'A blend for chicken and meat.', price: 500, stock: 55, ratingAvg: 4.5, ratingCount: 16, daysAgo: 48, glyph: '✶' },
  { n: 34, shop: 5, cat: 0, slug: 'dried-mint', nameAr: 'نعناع مجفّف', nameEn: 'Dried Mint', descriptionAr: 'نعناع بلدي مجفّف بالظل، 100 غرام.', descriptionEn: 'Shade-dried local mint, 100 g.', price: 400, stock: 65, ratingAvg: 4.7, ratingCount: 21, daysAgo: 13, glyph: '❀' },

  // ورق وحبر
  { n: 35, shop: 6, cat: 0, slug: 'hand-bound-notebook', nameAr: 'دفتر مخيط باليد', nameEn: 'Hand-Bound Notebook', descriptionAr: 'دفتر A5 بغلاف جلد طبيعي و120 ورقة.', descriptionEn: 'An A5 notebook with a natural leather cover, 120 sheets.', price: 14000, stock: 16, variants: [{ options: [['color', 2]], stock: 8 }, { options: [['color', 4]], stock: 8 }], ratingAvg: 4.6, ratingCount: 14, daysAgo: 6, glyph: '▤' },
  { n: 36, shop: 6, cat: 1, slug: 'calligraphy-pen-set', nameAr: 'طقم أقلام خط', nameEn: 'Calligraphy Pen Set', descriptionAr: 'خمسة أقلام بأعراض مختلفة مع حبر أسود.', descriptionEn: 'Five pens of different widths with black ink.', price: 11500, compareAt: 13500, stock: 11, ratingAvg: 4.5, ratingCount: 10, daysAgo: 12, glyph: '✎' },
  { n: 37, shop: 6, cat: 2, slug: 'eid-cards', nameAr: 'بطاقات معايدة', nameEn: 'Eid Greeting Cards', descriptionAr: 'عشر بطاقات مطبوعة بالحروف مع أظرف.', descriptionEn: 'Ten letterpress cards with envelopes.', price: 6000, stock: 40, ratingAvg: 4.3, ratingCount: 7, daysAgo: 19, glyph: '✉' },
  { n: 38, shop: 6, cat: 0, slug: 'pocket-journal', nameAr: 'مفكّرة جيب', nameEn: 'Pocket Journal', descriptionAr: 'مفكّرة صغيرة بخطوط منقّطة.', descriptionEn: 'A small dotted pocket journal.', price: 4500, stock: 28, ratingAvg: 4.4, ratingCount: 6, daysAgo: 27, glyph: '▥' },
  { n: 39, shop: 6, cat: 1, slug: 'bamboo-qalam', nameAr: 'قلم قصب', nameEn: 'Bamboo Qalam', descriptionAr: 'قلم قصب مبري للخط العربي.', descriptionEn: 'A cut bamboo qalam for Arabic calligraphy.', price: 2500, stock: 1, ratingAvg: 4.8, ratingCount: 5, daysAgo: 38, glyph: '╱' },
  { n: 40, shop: 6, cat: 2, slug: 'gift-wrap-set', nameAr: 'طقم ورق تغليف', nameEn: 'Gift Wrap Set', descriptionAr: 'ثلاث لفّات بنقوش عربية.', descriptionEn: 'Three rolls with Arabic patterns.', price: 5000, stock: 20, ratingAvg: 4.2, ratingCount: 4, daysAgo: 58, glyph: '❒' },

  // حلويات نور (قيد المراجعة) وتقنية بلس (معلَّق)
  { n: 41, shop: 7, cat: 0, slug: 'date-maamoul', nameAr: 'معمول بالتمر', nameEn: 'Date Ma’amoul', descriptionAr: 'علبة كيلو معمول بالتمر.', descriptionEn: 'A one-kilo box of date ma’amoul.', price: 12000, stock: 15, ratingAvg: 0, ratingCount: 0, daysAgo: 2, glyph: '❂' },
  { n: 42, shop: 8, cat: 0, slug: 'fast-charger', nameAr: 'شاحن سريع', nameEn: 'Fast Charger', descriptionAr: 'شاحن 30 واط بمنفذين.', descriptionEn: 'A 30 W dual-port charger.', price: 15000, stock: 30, ratingAvg: 3.9, ratingCount: 41, daysAgo: 90, glyph: '⚡' },
];

/** صور اللافتات والحملات المولّدة */
export const BANNERS = [
  { key: 'banners/hero-1', titleAr: 'صُنع باليد، من بيوتنا إلى بيتك', titleEn: 'Handmade, from our homes to yours', color: '#8C2F46' },
  { key: 'banners/hero-2', titleAr: 'موسم الزيتون: زيت هذا العام وصل', titleEn: 'Olive season: this year’s oil is here', color: '#4E6B2F' },
  { key: 'banners/hero-3', titleAr: 'تطريز يحكي حكاية', titleEn: 'Embroidery that tells a story', color: '#0E6B66' },
  { key: 'banners/middle-1', titleAr: 'شحن مجاني فوق 40 دينار', titleEn: 'Free shipping over 40 JOD', color: '#2D5F8B' },
  { key: 'popups/winter', titleAr: 'خصم الشتاء 15%', titleEn: 'Winter sale 15% off', color: '#5C1B2E' },
] as const;
