'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { api, ApiError, mediaUrl } from '@/lib/api';
import { useReturnTick } from '@/lib/fresh';
import { useUnsavedCheck } from '@/lib/unsaved';
import { digitsOnly, toLatinDigits } from '@/lib/digits';
import { Alert, ClearableInput, EmptyState, Field, Spinner, TextArea, TextInput } from '@/components/ui';
import { Icon } from '@/components/icons';
import { useConfirm } from '@/components/confirm';
import { useLocale, useT } from '@/components/locale';
import { MAX_IMAGES, ProductImages } from '@/components/product-images';
import { useOnboarding } from '@/lib/vendor';
import { formatMoney, minorUnitDigits, readAmount } from '@/lib/money';
import { localized, nameIn, valueIn, type Locale } from '@/lib/i18n';
import { ENGLISH_NAME_LETTERS, notEnglishName } from '@/lib/english-name';
import { englishPairError } from '@/lib/english-required';
import { splitApiError, useFieldErrors, type FieldErrors } from '@/lib/field-errors';
import {
  PRODUCT_STATUS,
  PRODUCT_STATUS_EN,
  num,
  type Attribute,
  type ProductDetail,
  type VendorCategory,
} from '@/lib/catalog';

interface VariantDraft {
  id?: string;
  sku: string;
  price: string;
  stock: string;
  /**
   * الكمية كما قرأها المحرّر من الخادم — تُرسَل `stock` حين يغيّرها البائع وحدها.
   * الخادم يترجمها جرداً (setTo)، فكان كل حفظ لوصف أو سمة يعيد الرقم الذي فُتحت عليه
   * الصفحة: بيعٌ جرى أثناءها يرجع قطعاً وهمية تُباع ولا وجود لها (VCAT-018).
   */
  stockLoaded?: string;
  lowStockThreshold: string;
  /** السعر قبل الخصم — يظهر مشطوباً للمشتري إن كان أعلى من السعر؛ فارغ = بلا خصم */
  compareAtPrice: string;
  barcode: string;
  /** بالغرام — يدخل تسعير الشحن بالوزن */
  weightGrams: string;
  /** معرّف قيمة لكل محور — المفتاح معرّف السمة */
  options: Record<string, string>;
  isActive: boolean;
}

const emptyVariant = (): VariantDraft => ({
  sku: '',
  price: '',
  stock: '0',
  lowStockThreshold: '',
  compareAtPrice: '',
  barcode: '',
  weightGrams: '',
  options: {},
  isActive: true,
});

/** حدّ الوصف كما يفرضه الخادم (MaxLength في DTO المنتج) */
const DESCRIPTION_MAX = 5000;

/** قيمة الخيار الأخير في قائمة الفئات — يفتح حقل «فئة جديدة» ولا يُحفظ */
const NEW_CATEGORY = '__new__';
/** معرّف خانة الاسم الإنجليزي — يُركَّز فيها حين يمنع نقصُها الحفظ */
const NAME_EN_FIELD = 'vp-name-en';

type VariantCol = 'sku' | 'price' | 'compareAtPrice' | 'stock' | 'lowStockThreshold' | 'barcode' | 'weightGrams';
/**
 * مفاتيح خانات المحرّر لأخطائها: حقول المنتج، وكل خانة في صفّ متغيّر (`v-0-price`)، ومحور
 * الصفّ (`v-0-opt-<السمة>`)، وكل مواصفة (`attr-<السمة>`)
 */
type EditorField =
  | 'nameAr'
  | 'nameEn'
  | 'vendorCategoryId'
  | 'descriptionAr'
  | 'descriptionEn'
  | `v-${number}-${VariantCol}`
  | `v-${number}-opt-${string}`
  | `attr-${string}`;
const PRODUCT_FIELDS: readonly string[] = ['nameAr', 'nameEn', 'vendorCategoryId', 'descriptionAr', 'descriptionEn'];

/**
 * كل نصّ عربي يحمل إنجليزيه (قرار صاحبة المشروع 19 ديسمبر 2026): الوصف وقيمة المواصفة النصّية — بنصّ الخادم
 * نفسه (apps/api/src/common/english-text.ts)، فيُقال السبب تحت الخانة قبل الإرسال
 */
const DESCRIPTION_EN_REQUIRED = ['اكتب وصف المنتج بالإنجليزية.', 'Enter the product description in English.'] as const;
const SPEC_EN_REQUIRED = ['اكتب قيمة المواصفة بالإنجليزية.', 'Enter the specification value in English.'] as const;
const VARIANT_COLS: readonly string[] = ['sku', 'price', 'compareAtPrice', 'stock', 'lowStockThreshold', 'barcode', 'weightGrams'];

/**
 * مسار حقل في ردّ الخادم ← خانته في المحرّر. المتغيّرات بترتيبها في الطلب هو ترتيب صفوفها،
 * والمواصفات بترتيب إرسالها (`attrIds`) لأن الفارغة لا تُرسل
 */
function editorFieldOf(path: string, attrIds: readonly string[]): EditorField | null {
  if (PRODUCT_FIELDS.includes(path)) return path as EditorField;
  const variant = /^variants\.(\d+)\.(\w+)$/.exec(path);
  if (variant && VARIANT_COLS.includes(variant[2]!)) return `v-${Number(variant[1])}-${variant[2] as VariantCol}`;
  const attr = /^attributes\.(\d+)\.(\w+)/.exec(path);
  const id = attr ? attrIds[Number(attr[1])] : undefined;
  // نصّ المواصفة الإنجليزي خانة مستقلّة تحت العربية — خطؤه تحتها لا تحت العربي
  if (id && attr?.[2] === 'textEn') return `attr-en-${id}`;
  return id ? `attr-${id}` : null;
}

/**
 * المبلغ كما يقرؤه الخادم (parse في money.ts): «12.50» و«١٢٫٥» و«1,200» — أو null إن لم يكن مبلغاً.
 * الفاصلة للآلاف وحدها في مجموعات من ثلاث (`'comma'`): «12,50» كانت تُحفظ 1250 (9 ديسمبر 2026)،
 * وما فوق 9,999,999 `'max'` كما يرفضه الخادم
 */
function amountOf(raw: string): number | 'comma' | 'max' | null {
  // القاعدة نفسها في lib/money (readAmount) — مكان واحد للكوبونات والمحرّر والمحفظة (10 ديسمبر 2026)
  const read = readAmount(raw);
  if (!read.ok) return read.error === 'invalid' ? null : read.error;
  return Number(`${read.negative ? '-' : ''}${read.whole}.${read.frac || '0'}`);
}

const COMMA_PRICE = ['الفاصلة تفصل الآلاف فقط — اكتب الكسر بنقطة، مثل 12.50.', 'Commas only separate thousands — write decimals with a dot, e.g. 12.50.'] as const;
const MAX_PRICE = ['أقصى سعر 9,999,999.', 'The maximum price is 9,999,999.'] as const;

/** قائمة الخيارات تصير حبوباً ما دامت قصيرة؛ الطويلة تبقى قائمة منسدلة */
const PILL_LIMIT = 12;

/** نوع الخصيصة بجانب اسمها — كانت LIST و TEXT بالإنجليزية في محرّر عربي (ACFG-099) */
const KIND: Record<Attribute['inputType'], string> = {
  select: 'قائمة',
  text: 'نص',
  number: 'رقم',
  boolean: 'نعم/لا',
};

const KIND_EN: Record<Attribute['inputType'], string> = {
  select: 'List',
  text: 'Text',
  number: 'Number',
  boolean: 'Yes/No',
};

/**
 * VD-08 — محرّر المنتج.
 *
 * ثلاث قواعد تحكم الشاشة:
 * 1. **السمات مكتبة عامة** يختار البائع منها محاور متغيّراته (حتى ثلاثة)، والفئة من
 *    فئات متجره — يضيف الجديدة من القائمة نفسها بلا إدارة (14 أكتوبر 2026).
 * 2. **السعر والمخزون على المتغيّر** لا على المنتج (ADR-006) — حتى المنتج
 *    البسيط له متغيّر واحد، فالشكل واحد ولا فرعان في الكود.
 * 3. **«انشر» فوري بلا مراجعة** (15 أكتوبر 2026)، ويعرض الموانع مجتمعة كما ترسلها
 *    الخدمة ولا يخمّنها. متجر قيد المراجعة ينشر فيظهر منتجه لحظة اعتماده.
 */
export function ProductEditor({ productId }: { productId?: string }) {
  const t = useT();
  const locale = useLocale();
  const statusOf = localized(locale, PRODUCT_STATUS, PRODUCT_STATUS_EN);
  const router = useRouter();
  const ask = useConfirm();
  const isNew = !productId;

  const [loading, setLoading] = useState(true);
  /** تعذّر فتح المحرّر: لا نموذج يُرسم، بل الخطأ و«أعد المحاولة» — أو «غير موجود» لمنتج غائب أو لمتجر آخر */
  const [loadError, setLoadError] = useState<{ message: string; notFound: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [failure, setFailure] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** حفظ جارٍ — كبستان متتاليتان قبل أن يُرسم `busy` لا تُرسلان طلبين (10 ديسمبر 2026) */
  const saving = useRef(false);
  const [blockers, setBlockers] = useState<string[]>([]);
  // حالة المتجر — المنشور قبل اعتماده يُقال له متى يظهر
  const { data: store } = useOnboarding();
  const storeInReview = store?.status === 'in_review';

  const [categories, setCategories] = useState<VendorCategory[]>([]);
  const [attributes, setAttributes] = useState<Attribute[]>([]);
  /** محاور المتغيّرات المختارة لهذا المنتج — بترتيب اختيارها */
  const [axisIds, setAxisIds] = useState<string[]>([]);
  /** null = الحقل مغلق؛ نصّ = البائع يكتب اسم فئة جديدة */
  const [newCat, setNewCat] = useState<string | null>(null);
  /** الاسم الإنجليزي للفئة الجديدة — إلزامي كالعربي (27 نوفمبر 2026) */
  const [newCatEn, setNewCatEn] = useState('');
  /** خطأ كل خانة تحتها (1 ديسمبر 2026) — الاسمان والفئة والوصف وكل خانة في صفوف المتغيّرات والمواصفات */
  const fe = useFieldErrors<EditorField>();
  /** اسما الفئة الجديدة — خطأ كلٍّ على خانته، وما لا يخصّ أحدهما (حدّ الفئات، الشبكة) في newCatError */
  const catFe = useFieldErrors<'nameAr' | 'nameEn'>();
  const [newCatError, setNewCatError] = useState<string | null>(null);
  const [newCatBusy, setNewCatBusy] = useState(false);
  const [product, setProduct] = useState<ProductDetail | null>(null);

  const [form, setForm] = useState({
    nameAr: '',
    nameEn: '',
    descriptionAr: '',
    descriptionEn: '',
    vendorCategoryId: '',
  });
  const [attrValues, setAttrValues] = useState<Record<string, string>>({});
  /** نصّ المواصفة بالإنجليزية (valueTextEn) — للمواصفات النصّية وحدها، اختياري (PARITY-V2) */
  const [attrValuesEn, setAttrValuesEn] = useState<Record<string, string>>({});
  const [variants, setVariants] = useState<VariantDraft[]>([emptyVariant()]);

  // ------------------------------------------------------------ التحميل

  /**
   * الرجوع إلى المحرّر يجلبه من جديد ما دام البائع لم يعدّل فيه شيئاً منذ آخر تحميل — المخزون أو
   * السعر تغيّرا من نافذة أخرى فيظهران. والمعدَّل لا يُمسّ: ما على الشاشة غير ما حُمّل، فلا جلب
   * يكتب فوق ما كُتب. `onScreen` ما على الشاشة الآن، و`asLoaded` ما كان عليها بعد آخر تحميل.
   */
  const returned = useReturnTick();
  const [fresh, setFresh] = useState(0);
  const onScreen = useRef('');
  const asLoaded = useRef<string | null>(null);
  const seeding = useRef(false);
  const quiet = useRef(false);
  useEffect(() => {
    onScreen.current = JSON.stringify({ form, attrValues, attrValuesEn, variants, axisIds });
    if (seeding.current) {
      asLoaded.current = onScreen.current;
      seeding.current = false;
    }
  });
  // ما على الشاشة غير ما حُمّل: زرّا اللغة والعملة يسألان قبل إعادة تحميل تمحوه (10 ديسمبر 2026)
  useUnsavedCheck(() => asLoaded.current !== null && asLoaded.current !== onScreen.current);
  useEffect(() => {
    if (!returned || asLoaded.current === null || asLoaded.current !== onScreen.current) return;
    quiet.current = true;
    setFresh((n) => n + 1);
  }, [returned]);

  useEffect(() => {
    let alive = true;
    // جلب الرجوع صامت: فشله لا يستبدل المحرّر برسالة — الرجوع التالي يعيد المحاولة
    const silent = quiet.current;
    quiet.current = false;
    void (async () => {
      try {
        const [library, own, detail] = await Promise.all([
          api<Attribute[]>('/attributes', { auth: false }),
          api<VendorCategory[]>('/vendor/categories'),
          productId ? api<ProductDetail>(`/vendor/products/${productId}`) : Promise.resolve(null),
        ]);
        if (!alive) return;

        // المؤرشفة لا تُعرض لمنتج لا يستعملها، وتبقى في منتج يستعملها فلا تضيع قيمته (ACFG-099)
        const used = new Set([
          ...(detail?.attributes.map((a) => a.attributeId) ?? []),
          ...(detail?.variants[0]?.options.map((o) => o.attributeId) ?? []),
        ]);
        setAttributes(library.filter((a) => !a.archived || used.has(a.attributeId)));
        setCategories(own);
        seeding.current = true;
        if (detail) {
          setProduct(detail);
          setForm({
            nameAr: detail.nameAr,
            nameEn: detail.nameEn ?? '',
            descriptionAr: detail.descriptionAr ?? '',
            descriptionEn: detail.descriptionEn ?? '',
            vendorCategoryId: detail.vendorCategory?.id ?? '',
          });
          setAttrValuesEn(
            Object.fromEntries(
              detail.attributes.filter((a) => a.valueId === null && a.valueEn).map((a) => [a.attributeId, a.valueEn ?? '']),
            ),
          );
          setAxisIds(detail.variants[0]?.options.map((o) => o.attributeId) ?? []);
          setAttrValues(
            Object.fromEntries(
              // كل نوع يُقرأ من حقله: «نعم/لا» كانت تعود غير مختارة فيحذفها أول حفظ بصمت (VCAT-015)
              detail.attributes.map((a) => [
                a.attributeId,
                a.valueId ?? (a.boolean !== null ? String(a.boolean) : null) ?? a.number ?? a.valueAr ?? '',
              ]),
            ),
          );
          setVariants(
            detail.variants.map((v) => ({
              id: v.id,
              sku: v.sku,
              price: (Number(v.price.minorUnits) / 10 ** decimalsOf(v.price.currency)).toString(),
              stock: String(v.stock.onHand),
              stockLoaded: String(v.stock.onHand),
              lowStockThreshold: v.stock.lowStockThreshold ? String(v.stock.lowStockThreshold) : '',
              compareAtPrice: v.compareAtPrice
                ? (Number(v.compareAtPrice.minorUnits) / 10 ** decimalsOf(v.compareAtPrice.currency)).toString()
                : '',
              barcode: v.barcode ?? '',
              weightGrams: v.weightGrams !== null ? String(v.weightGrams) : '',
              options: Object.fromEntries(v.options.map((o) => [o.attributeId, o.valueId])),
              isActive: v.isActive,
            })),
          );
        }
      } catch (err) {
        if (alive && !silent) {
          setLoadError({
            message: err instanceof Error ? err.message : t('تعذّر تحميل المحرّر.', "Couldn't load the editor."),
            notFound: err instanceof ApiError && err.status === 404,
          });
        }
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [productId, attempt, t, fresh]);

  if (loading) {
    return <Spinner label={t('جارٍ فتح المحرّر…', 'Opening the editor…')} />;
  }

  // ما لم يُحمَّل لا يُرسم نموذجه: كان المحرّر يرسمه فارغاً تحت التنبيه و«احفظ» فعّال، فحفظٌ منه
  // بعد عودة الشبكة يكتب الفراغ فوق المنتج ويؤرشف متغيّراته الغائبة عنه (VCAT-019 و VCAT-100، 30 أكتوبر 2026)
  if (loadError) {
    return (
      <div className="vp-page">
        <div className="page-head">
          <Link className="btn btn--secondary btn--sm vp-back" href="/vendor/products">
            <Icon name="back" size={14} mirror />
            {t('المنتجات', 'Products')}
          </Link>
        </div>
        {loadError.notFound ? (
          <EmptyState
            title={t('المنتج غير موجود.', "This product doesn't exist.")}
            actions={
              <Link className="btn btn--secondary" href="/vendor/products">
                {t('العودة إلى المنتجات', 'Back to products')}
              </Link>
            }
          >
            {t('ربما الرابط قديم، أو لمنتج متجر آخر.', "The link may be old, or it's for another shop's product.")}
          </EmptyState>
        ) : (
          <div className="alert alert--danger" role="alert">
            <p>{loadError.message}</p>
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() => {
                setLoadError(null);
                setLoading(true);
                setAttempt((n) => n + 1);
              }}
            >
              <Icon name="refresh" size={15} />
              {t('أعد المحاولة', 'Try again')}
            </button>
          </div>
        )}
      </div>
    );
  }

  const axisChoices = attributes.filter((a) => a.isVariantAxis && a.values.length > 0);
  const axes = axisIds.flatMap((id) => axisChoices.filter((a) => a.attributeId === id));
  const plain = attributes.filter((a) => !a.isVariantAxis);
  const chosenCategory = categories.find((c) => c.id === form.vendorCategoryId);
  const categoryName = chosenCategory ? nameIn(locale, chosenCategory) : null;
  const canPublish = product && product.status !== 'active';

  // ------------------------------------------------------------- الحفظ

  /** المواصفات المملوءة بترتيب إرسالها — منه يُعرف `attributes.N` في خطأ الخادم */
  const filledAttrs = (): [string, string][] => Object.entries(attrValues).filter(([, v]) => v !== '' && v !== undefined);

  function payload(): Record<string, unknown> {
    const attrs = filledAttrs()
      .map(([attributeId, value]) => {
        const attr = attributes.find((a) => a.attributeId === attributeId);
        if (attr?.inputType === 'select') return { attributeId, valueId: value };
        if (attr?.inputType === 'number') return { attributeId, number: Number(value) };
        if (attr?.inputType === 'boolean') return { attributeId, boolean: value === 'true' };
        // النصّ الإنجليزي يُرسل مع العربي، والممسوح يمحو — ما يراه البائع هو ما يُحفظ (PARITY-V2)
        const textEn = attrValuesEn[attributeId]?.trim();
        return { attributeId, text: value, ...(textEn ? { textEn } : {}) };
      });

    return {
      nameAr: form.nameAr,
      // إلزامي منذ 27 نوفمبر 2026 — blockedByFields يمنع الحفظ بلاه، فيُرسل دائماً
      nameEn: form.nameEn.trim(),
      ...(form.descriptionAr.trim() ? { descriptionAr: form.descriptionAr } : isNew ? {} : { descriptionAr: null }),
      ...(form.descriptionEn.trim() ? { descriptionEn: form.descriptionEn } : isNew ? {} : { descriptionEn: null }),
      ...(form.vendorCategoryId ? { vendorCategoryId: form.vendorCategoryId } : {}),
      attributes: attrs,
      variants: variants.map((v) => ({
        ...(v.id ? { id: v.id } : {}),
        sku: v.sku.trim(),
        price: v.price.trim(),
        // الجديد يحتاج كميته؛ القائم تُرسَل كميته إن غيّرها البائع وحدها — وإلا يبقى مخزونه كما هو
        ...(v.id === undefined || v.stock !== v.stockLoaded ? { stock: Number(v.stock || 0) } : {}),
        ...(v.lowStockThreshold ? { lowStockThreshold: Number(v.lowStockThreshold) } : {}),
        // خانات ظاهرة: الفارغة تمحو صراحةً (null)، والمكتوبة تُحفظ — ما يراه البائع هو ما يُحفظ
        compareAtPrice: v.compareAtPrice.trim() || null,
        barcode: v.barcode.trim() || null,
        weightGrams: v.weightGrams ? Number(v.weightGrams) : null,
        ...(axes.length > 0
          ? {
              options: axes.flatMap((a) => {
                const valueId = v.options[a.attributeId];
                return valueId ? [{ attributeId: a.attributeId, valueId }] : [];
              }),
            }
          : {}),
      })),
    };
  }

  /** محور يُضاف إلى المصفوفة أو يُرفع منها — والمرفوع تُمحى قيمه من كل الصفوف */
  function toggleAxis(id: string): void {
    if (axisIds.includes(id)) {
      dropErrors((k) => k.endsWith(`-opt-${id}`));
      setAxisIds(axisIds.filter((a) => a !== id));
      setVariants(
        variants.map((v) => ({ ...v, options: Object.fromEntries(Object.entries(v.options).filter(([k]) => k !== id)) })),
      );
    } else if (axisIds.length < 3) {
      setAxisIds([...axisIds, id]);
    }
  }

  /** فئة جديدة في متجر البائع من مكانها — تُضاف إلى القائمة وتُختار */
  async function addCategory(): Promise<void> {
    const name = (newCat ?? '').trim();
    if (!name) return;
    const nameEn = newCatEn.trim();
    setNewCatError(null);
    if (!nameEn) {
      catFe.replace({ nameEn: t('اكتب اسم الفئة بالإنجليزية.', 'Enter the category name in English.') });
      return catFe.focusFirst(document.querySelector('.vp-newcat'));
    }
    if (notEnglishName(nameEn)) {
      catFe.replace({ nameEn: t(...ENGLISH_NAME_LETTERS) });
      return catFe.focusFirst(document.querySelector('.vp-newcat'));
    }
    setNewCatBusy(true);
    catFe.reset();
    try {
      const created = await api<VendorCategory>('/vendor/categories', { method: 'POST', body: { nameAr: name, nameEn } });
      setCategories([...categories, created]);
      setForm({ ...form, vendorCategoryId: created.id });
      fe.clear('vendorCategoryId');
      setNewCat(null);
      setNewCatEn('');
    } catch (err) {
      setNewCatError(catFe.fromApi(err, ['nameAr', 'nameEn'], t('تعذّرت إضافة الفئة.', "Couldn't add the category.")));
      catFe.focusFirst(document.querySelector('.vp-newcat'));
    } finally {
      setNewCatBusy(false);
    }
  }

  /**
   * ما يمنع الحفظ قبل إرساله، كلٌّ على خانته: إطار أحمر وسببه تحتها والتركيز في أولاها — لا شريط
   * أحمر أعلى الصفحة (29 نوفمبر و1 ديسمبر 2026). يُرجع هل منع الحفظ.
   */
  function blockedByFields(): boolean {
    const found: FieldErrors<EditorField> = {};
    // الاسم الإنجليزي إلزامي منذ 27 نوفمبر 2026 (والقديم بلاه يأخذه عند أوّل حفظ) — بحدّ الخادم نفسه
    const en = form.nameEn.trim();
    if (!en) found.nameEn = t('اكتب اسم المنتج بالإنجليزية.', 'Enter the product name in English.');
    else if (en.length < 2) found.nameEn = t('الاسم بالإنجليزية: حرفان على الأقل.', 'English name: at least 2 characters.');
    else if (notEnglishName(en)) found.nameEn = t(...ENGLISH_NAME_LETTERS);
    // الوصف العربي المكتوب يحمل إنجليزيه (19 ديسمبر 2026)، وكذلك كل مواصفة نصّية مملوءة
    const descEn = englishPairError(form.descriptionAr, form.descriptionEn, DESCRIPTION_EN_REQUIRED);
    if (descEn) found.descriptionEn = t(...descEn);
    for (const attr of attributes) {
      if (attr.inputType !== 'text' || attr.isVariantAxis) continue;
      const specEn = englishPairError(attrValues[attr.attributeId] ?? '', attrValuesEn[attr.attributeId] ?? '', SPEC_EN_REQUIRED);
      if (specEn) found[`attr-en-${attr.attributeId}`] = t(...specEn);
    }
    // لا منتج بلا فئة (18 أكتوبر 2026) — والقديم بلا فئة يُصنَّف عند أوّل حفظ
    if (!form.vendorCategoryId) {
      found.vendorCategoryId = t(
        'اختر فئة للمنتج من «الفئة في متجرك»، أو أضف فئة جديدة.',
        'Choose a category for the product under “Category in your shop”, or add a new one.',
      );
    }
    // محور مختار بلا قيمة في صفّ — على خانة كل صفّ ينقصه
    for (const a of axes) {
      const message = t(
        `اختر «${a.nameAr}» لكل متغيّر، أو أزله من «ما يميّز متغيّراتك».`,
        `Choose “${nameIn(locale, a)}” for every variant, or remove it from “What sets your variants apart”.`,
      );
      variants.forEach((v, i) => {
        if (!v.options[a.attributeId]) found[`v-${i}-opt-${a.attributeId}`] = message;
      });
    }
    // السعر بقراءة الخادم نفسها — السالب والصفر والنصّ يُقال سببها تحت خانتها قبل الإرسال
    variants.forEach((v, i) => {
      const price = amountOf(v.price);
      if (!v.price.trim()) found[`v-${i}-price`] = t('اكتب سعر المتغيّر.', 'Enter the variant price.');
      else if (price === 'comma') found[`v-${i}-price`] = t(...COMMA_PRICE);
      else if (price === 'max') found[`v-${i}-price`] = t(...MAX_PRICE);
      else if (price === null || price <= 0) {
        found[`v-${i}-price`] = t('السعر رقم أكبر من صفر، مثل 12.50.', 'The price is a number above zero, e.g. 12.50.');
      }
      if (!v.compareAtPrice.trim()) return;
      const before = amountOf(v.compareAtPrice);
      if (before === 'comma') found[`v-${i}-compareAtPrice`] = t(...COMMA_PRICE);
      else if (before === 'max') found[`v-${i}-compareAtPrice`] = t(...MAX_PRICE);
      else if (before === null || before <= 0) {
        found[`v-${i}-compareAtPrice`] = t(
          'السعر قبل الخصم رقم أكبر من صفر، أو اتركه فارغاً.',
          'The price before discount is a number above zero, or leave it empty.',
        );
      } else if (typeof price === 'number' && price > 0 && before <= price) {
        found[`v-${i}-compareAtPrice`] = t(
          'السعر قبل الخصم أعلى من السعر، أو اتركه فارغاً.',
          'The price before discount must be higher than the price, or leave it empty.',
        );
      }
    });
    if (!fe.replace(found)) return false;
    setFailure(null);
    setNotice(null);
    fe.focusFirst();
    return true;
  }

  /**
   * خطأ الحفظ: ما يسمّي حقلاً على خانته، والباقي للشريط (يُرجَع). خطأ SKU من الخادم لا يسمّي
   * حقلاً بل الرمز نفسه (`details.sku`: غير صالح، أو مكرّر بين صفّين) — فيُوضع على خانة صفّه
   */
  function placeError(err: unknown, fallback: string): string | null {
    const attrIds = filledAttrs().map(([id]) => id);
    const { fields, banner } = splitApiError(err, (path) => editorFieldOf(path, attrIds), fallback);
    let skuPlaced = false;
    if (Object.keys(fields).length === 0 && err instanceof ApiError && err.details) {
      const details = err.details;
      const sku = Object.keys(details).length === 1 && typeof details['sku'] === 'string' ? details['sku'] : null;
      variants.forEach((v, i) => {
        if (sku === null || v.sku.trim() !== sku) return;
        fields[`v-${i}-sku`] = err.message;
        skuPlaced = true;
      });
    }
    fe.replace(fields);
    fe.focusFirst();
    return skuPlaced ? null : banner;
  }

  /** يمحو أخطاء الخانات التي تطابق `drop` — صفّ حُذف (فتتزحزح أرقام ما بعده) أو محور أُزيل */
  function dropErrors(drop: (key: string) => boolean): void {
    fe.replace(Object.fromEntries(Object.entries(fe.errors).filter(([k]) => !drop(k))) as FieldErrors<EditorField>);
  }

  /** يكتب ما في النموذج: منتج جديد بلا معرّف، أو تعديل المنتج ذي المعرّف */
  function write(id: string | null | undefined): Promise<ProductDetail> {
    return id
      ? api<ProductDetail>(`/vendor/products/${id}`, { method: 'PATCH', body: payload() })
      : api<ProductDetail>('/vendor/products', { method: 'POST', body: payload() });
  }

  /**
   * المنتج كما حفظه الخادم صار أساس المقارنة: كمية كل متغيّر قائم تُعرض كما في القاعدة
   * الآن، فحفظ تالٍ لا يعيد رقماً كتبه البائع قبل بيعٍ جرى بعده.
   */
  function settle(saved: ProductDetail): void {
    setProduct(saved);
    // ما على الشاشة بعد الحفظ هو المحفوظ: الرجوع التالي يجلبه من جديد كما بعد التحميل
    seeding.current = true;
    const onHand = new Map(saved.variants.map((v) => [v.id, String(v.stock.onHand)]));
    setVariants((rows) =>
      rows.map((v) => {
        const now = v.id ? onHand.get(v.id) : undefined;
        return now === undefined ? v : { ...v, stock: now, stockLoaded: now };
      }),
    );
  }

  async function save(): Promise<void> {
    if (saving.current || blockedByFields()) return;
    saving.current = true;
    setBusy(true);
    setFailure(null);
    setNotice(null);
    setBlockers([]);
    /**
     * منتج جديد حُفظ مرة لا يُنشأ ثانية (10 ديسمبر 2026): كان الزرّ يرجع فعّالاً قبل أن ينتقل
     * router.replace إلى صفحة المنتج، و`isNew` ما زال صحيحاً، فكبسة ثانية تُنشئ منتجاً آخر.
     * الآن: معرّف المنتج المحفوظ أولاً، والزرّ يبقى مشغولاً بعد الإنشاء حتى الانتقال.
     */
    let created = false;
    try {
      const saved = await write(product?.id ?? productId ?? null);
      settle(saved);
      setNotice(t('حُفظ المنتج.', 'Product saved.'));
      if (isNew) {
        created = true;
        router.replace(`/vendor/products/${saved.id}`);
      }
    } catch (err) {
      setFailure(placeError(err, t('تعذّر حفظ المنتج.', "Couldn't save the product.")));
    } finally {
      if (!created) {
        saving.current = false;
        setBusy(false);
      }
    }
  }

  /**
   * بعد عملية على الصور: المنتج يُقرأ من جديد بصوره. الحقول لا تُمسّ: ما كتبه البائع
   * ولم يحفظه يبقى كما هو.
   */
  async function refreshProduct(): Promise<void> {
    if (!product) return;
    const fresh = await api<ProductDetail>(`/vendor/products/${product.id}`);
    setProduct(fresh);
    setBlockers([]);
  }

  async function publish(): Promise<void> {
    if (!product) return;
    // يُنشر ما على الشاشة لا آخر حفظ: فئة اختيرت ولم تُحفظ كان النشر يُرفض بـ«اختر فئة»
    // وهي ظاهرة في الحقل والملخّص (J-05، 19 أكتوبر 2026). فالنشر يحفظ أولاً
    if (blockedByFields()) return;
    setBusy(true);
    setFailure(null);
    setNotice(null);
    setBlockers([]);
    try {
      settle(await write(product.id));
      const next = await api<ProductDetail>(`/vendor/products/${product.id}/publish`, {
        method: 'POST',
      });
      setProduct(next);
      setNotice(
        storeInReview
          ? t('نُشر المنتج — يظهر للمشترين لحظة اعتماد متجرك.', 'Product published — buyers will see it the moment your shop is approved.')
          : t('نُشر المنتج — يراه المشترون الآن.', 'Product published — buyers can see it now.'),
      );
    } catch (err) {
      // الموانع تأتي من الخدمة مجتمعة — تُعرض كما هي لا تُختصر
      if (err instanceof ApiError && Array.isArray(err.details?.['reasons'])) {
        setBlockers(err.details['reasons'] as string[]);
      } else {
        // الحفظ قبل النشر قد يُرفض بخانة — على خانتها كالحفظ
        setFailure(placeError(err, t('تعذّر نشر المنتج.', "Couldn't publish the product.")));
      }
    } finally {
      setBusy(false);
    }
  }

  /**
   * «أوقف النشر» (VCAT-056): يعود المنتج مسوّدة ويختفي من المتجر فوراً. لا يحفظ ما على الشاشة —
   * ما لم يُحفظ يبقى في الحقول كما هو، و«احفظ» بعدها يحفظه في المسوّدة.
   */
  async function unpublish(): Promise<void> {
    if (!product) return;
    const name = (locale === 'en' && form.nameEn) || form.nameAr;
    const sure = await ask({
      title: t(`توقف نشر «${name}»؟`, `Unpublish “${name}”?`),
      body: t(
        'يختفي من متجرك ومن نتائج البحث فوراً ويعود مسوّدة. صوره ومتغيّراته ومخزونه محفوظة، وتنشره من جديد متى شئت.',
        'It disappears from your shop and from search results right away and goes back to draft. Its images, variants and stock are kept, and you can publish it again any time.',
      ),
      confirmLabel: t('أوقف النشر', 'Unpublish'),
      danger: true,
    });
    if (!sure) return;
    setBusy(true);
    setFailure(null);
    setNotice(null);
    setBlockers([]);
    try {
      setProduct(await api<ProductDetail>(`/vendor/products/${product.id}/unpublish`, { method: 'POST' }));
      setNotice(t('أُوقف نشر المنتج — صار مسوّدة لا يراها المشترون.', 'Product unpublished — it is now a draft buyers can’t see.'));
    } catch (err) {
      setFailure(err instanceof Error ? err.message : t('تعذّر إيقاف النشر.', "Couldn't unpublish the product."));
    } finally {
      setBusy(false);
    }
  }

  /**
   * «أرشف» (VCAT-057): المنتج لا يُحذف حذفاً — يُؤرشف بمخزونه وسجلّ حركاته وطلباته، ويختفي من
   * المتجر ومن القائمة، ويتحرّر رمز SKU. بعدها لا يُعدَّل، فالمحرّر يعود إلى تبويب «مؤرشف».
   */
  async function archive(): Promise<void> {
    if (!product) return;
    const name = (locale === 'en' && form.nameEn) || form.nameAr;
    const sure = await ask({
      title: t(`تؤرشف «${name}»؟`, `Archive “${name}”?`),
      body: archiveBody(t),
      confirmLabel: t('أرشف المنتج', 'Archive product'),
      danger: true,
    });
    if (!sure) return;
    setBusy(true);
    setFailure(null);
    setNotice(null);
    try {
      await api(`/vendor/products/${product.id}`, { method: 'DELETE' });
      router.push('/vendor/products?status=archived');
    } catch (err) {
      setFailure(err instanceof Error ? err.message : t('تعذّرت أرشفة المنتج.', "Couldn't archive the product."));
      setBusy(false);
    }
  }

  // ------------------------------------------------------------ الملخّص

  const prices = variants
    .map((v) => v.price.trim())
    .filter((p) => p !== '' && Number.isFinite(Number(p)))
    .map(Number)
    .sort((a, b) => a - b);
  // بتنسيق المال كبقية الموقع «12.500 د.أ.» — كان النصّ كما كُتب في الخانة وبعده رمز العملة «12.5 JOD»،
  // والسعران «12.5» و«12.50» نطاقاً لأنهما نصّان (VON-055، 28 أكتوبر 2026)
  const priceCurrency = product?.currency ?? store?.settlementCurrency ?? null;
  const shown = (p: number): string =>
    priceCurrency ? formatMoney(BigInt(Math.round(p * 10 ** decimalsOf(priceCurrency))), priceCurrency, locale) : String(p);
  const priceRange =
    prices.length === 0
      ? null
      : prices[0] === prices[prices.length - 1]
        ? shown(prices[0]!)
        : `${shown(prices[0]!)} – ${shown(prices[prices.length - 1]!)}`;
  const totalStock = variants.reduce((sum, v) => sum + Number(v.stock || 0), 0);
  const descLength = form.descriptionAr.length;

  /**
   * خطأ خانة في جدول المتغيّرات: إطار أحمر وسببه تحتها. السبب الواحد لعدّة خانات (`shared`: محور
   * ينقص صفوفاً، SKU مكرّر بين صفّين) يُكتب تحت أولاها، والبقية بإطار أحمر تشير إليه
   */
  const firstNote = new Map<string, string>();
  const cell = (key: EditorField, shared = false): { props: { 'aria-invalid'?: true; 'aria-describedby'?: string }; note: ReactNode } => {
    const message = fe.of(key);
    if (!message) return { props: {}, note: null };
    const id = `vp-${key}-error`;
    const earlier = shared ? firstNote.get(message) : undefined;
    if (earlier && earlier !== id) return { props: { 'aria-invalid': true, 'aria-describedby': earlier }, note: null };
    if (shared) firstNote.set(message, id);
    return {
      props: { 'aria-invalid': true, 'aria-describedby': id },
      note: (
        <p className="field__error" id={id} role="alert">
          {message}
        </p>
      ),
    };
  };

  return (
    <div className="vp-page">
      <div className="page-head">
        <Link className="btn btn--secondary btn--sm vp-back" href="/vendor/products">
          <Icon name="back" size={14} mirror />
          {t('المنتجات', 'Products')}
        </Link>
        <h1 className="vp-editor__title">
          {isNew ? t('منتج جديد', 'New product') : (locale === 'en' && form.nameEn ? form.nameEn : form.nameAr) || t('تحرير المنتج', 'Edit product')}
        </h1>
        {product ? (
          <span className={`badge ${statusOf[product.status].tone}`}>
            {statusOf[product.status].label}
          </span>
        ) : null}
        <span className="page-head__actions">
          {/* صفحة المنتج للمشتري: منتج متجر غير معتمد مخفي عنه فتُعطي 404 — «عاين» للمعتمد وحده */}
          {product?.status === 'active' && store?.status === 'approved' ? (
            <Link className="btn btn--secondary" href={`/p/${product.slug}`}>
              <Icon name="eye" size={16} />
              {t('عاين', 'Preview')}
            </Link>
          ) : null}
          <button className="btn btn--secondary" type="button" disabled={busy} onClick={() => void save()}>
            {busy
              ? t('جارٍ الحفظ…', 'Saving…')
              : !product || product.status === 'draft'
                ? t('احفظ كمسودة', 'Save as draft')
                : t('احفظ', 'Save')}
          </button>
          {product?.status === 'active' ? (
            <button className="btn btn--secondary" type="button" disabled={busy} onClick={() => void unpublish()}>
              <Icon name="eye-off" size={16} />
              {t('أوقف النشر', 'Unpublish')}
            </button>
          ) : null}
          {product ? (
            <button className="btn btn--secondary" type="button" disabled={busy} onClick={() => void archive()}>
              <Icon name="boxes" size={16} />
              {t('أرشف', 'Archive')}
            </button>
          ) : null}
          {canPublish ? (
            <button className="btn btn--primary" type="button" disabled={busy} onClick={() => void publish()}>
              <Icon name="send" size={16} />
              {t('انشر', 'Publish')}
            </button>
          ) : null}
        </span>
      </div>

      {failure ? <Alert tone="danger">{failure}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}

      {product?.status === 'rejected' && product.rejectReason ? (
        <div className="vp-banner vp-banner--danger">
          <span className="vp-banner__icon" aria-hidden>
            <Icon name="alert" size={17} />
          </span>
          <div className="vp-banner__text">
            <p className="vp-banner__title">{t('أوقفت الإدارة هذا المنتج — السبب', 'The admin took down this product — reason')}</p>
            <p>{product.rejectReason}</p>
            <p>{t('عدّله ثم اضغط «انشر» ليظهر للمشترين من جديد.', 'Edit it, then press “Publish” so buyers can see it again.')}</p>
          </div>
        </div>
      ) : null}

      {product?.status === 'active' ? (
        <div className="vp-banner vp-banner--info">
          <Icon name="info" size={16} className="vp-banner__glyph" />
          <p>
            {storeInReview
              ? t(
                  'منشور — يظهر للمشترين لحظة اعتماد متجرك، وتعديلاتك محفوظة معه.',
                  'Published — buyers will see it the moment your shop is approved, and your edits are saved with it.',
                )
              : t('منشور ويراه المشترون — تعديلاتك تظهر لهم فور الحفظ.', 'Published and visible to buyers — your edits show up as soon as you save.')}
          </p>
        </div>
      ) : null}

      <div className="vp-editor">
        <div className="vp-editor__main">
          <Section n={1} title={t('الأساسيات', 'Basics')}>
            <div className="vp-grid-2">
              <TextInput
                label={t('الاسم بالعربية *', 'Name in Arabic *')}
                required
                error={fe.of('nameAr')}
                value={form.nameAr}
                onChange={(e) => {
                  setForm({ ...form, nameAr: e.target.value });
                  fe.clear('nameAr');
                }}
              />
              <TextInput
                label={t('الاسم بالإنجليزية *', 'Name in English *')}
                id={NAME_EN_FIELD}
                required
                dir="ltr"
                maxLength={200}
                hint={t('إلزامي — يراه المشتري حين يتصفّح الموقع بالإنجليزية.', 'Required — buyers see it when browsing the site in English.')}
                error={fe.of('nameEn')}
                value={form.nameEn}
                onChange={(e) => {
                  setForm({ ...form, nameEn: e.target.value });
                  fe.clear('nameEn');
                }}
              />
            </div>
            <div className="vp-grid-2">
              <Field
                label={t('الفئة في متجرك', 'Category in your shop')}
                hint={t(
                  'إلزامية — تظهر للمشترين أزراراً في صفحة متجرك. أدرها كلها من «الفئات» في القائمة.',
                  'Required — buyers see categories as buttons on your shop page. Manage them all from “Categories” in the menu.',
                )}
                error={fe.of('vendorCategoryId')}
              >
                {(props) => (
                  <select
                    className="field__control"
                    {...props}
                    value={form.vendorCategoryId}
                    onChange={(e) => {
                      if (e.target.value === NEW_CATEGORY) {
                        setNewCat('');
                        setNewCatEn('');
                        setNewCatError(null);
                        catFe.reset();
                      } else {
                        setForm({ ...form, vendorCategoryId: e.target.value });
                        fe.clear('vendorCategoryId');
                      }
                    }}
                  >
                    <option value="" disabled>
                      {t('اختر فئة', 'Choose a category')}
                    </option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {nameIn(locale, c)}
                      </option>
                    ))}
                    <option value={NEW_CATEGORY}>{t('+ إضافة فئة جديدة…', '+ Add a new category…')}</option>
                  </select>
                )}
              </Field>
              {newCat !== null ? (
                <div className="field">
                  <label className="field__label" htmlFor="vp-new-category">
                    {t('اسم الفئة الجديدة', 'New category name')}
                  </label>
                  <p className="field__hint">
                    {t('بالعربية والإنجليزية — الاسمان إلزاميان.', 'In Arabic and English — both names are required.')}
                  </p>
                  <div className="vp-newcat">
                    <ClearableInput
                      id="vp-new-category"
                      className="field__control"
                      // يظهر الحقل بطلب البائع نفسه من القائمة — فالتركيز فيه متوقَّع لا مفاجئ
                      autoFocus
                      maxLength={80}
                      dir="rtl"
                      placeholder={t('بالعربية، مثل: قمصان صيفية', 'Arabic name, e.g. قمصان صيفية')}
                      value={newCat}
                      aria-invalid={Boolean(catFe.of('nameAr')) || undefined}
                      aria-describedby={catFe.of('nameAr') || newCatError ? 'vp-new-category-error' : undefined}
                      onChange={(e) => {
                        setNewCat(e.target.value);
                        catFe.clear('nameAr');
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void addCategory();
                        } else if (e.key === 'Escape') {
                          setNewCat(null);
                        }
                      }}
                    />
                    <ClearableInput
                      className="field__control"
                      dir="ltr"
                      maxLength={80}
                      aria-label={t('الفئة الجديدة بالإنجليزية — إلزامي', 'English name of the new category — required')}
                      aria-required
                      placeholder={t('بالإنجليزية، مثل: Summer shirts', 'English name, e.g. Summer shirts')}
                      value={newCatEn}
                      aria-invalid={Boolean(catFe.of('nameEn')) || undefined}
                      aria-describedby={catFe.of('nameEn') || newCatError ? 'vp-new-category-error' : undefined}
                      onChange={(e) => {
                        setNewCatEn(e.target.value);
                        catFe.clear('nameEn');
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void addCategory();
                        } else if (e.key === 'Escape') {
                          setNewCat(null);
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="btn btn--primary btn--sm"
                      disabled={newCatBusy || !newCat.trim()}
                      onClick={() => void addCategory()}
                    >
                      <Icon name="plus" size={14} />
                      {t('أضف', 'Add')}
                    </button>
                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => setNewCat(null)}>
                      {t('إلغاء', 'Cancel')}
                    </button>
                  </div>
                  {/* الخانتان متجاورتان: سبب كلٍّ منهما (وما لا يخصّ إحداهما) في السطر الذي تحتهما */}
                  {catFe.has() || newCatError ? (
                    <p className="field__error" id="vp-new-category-error" role="alert">
                      {[catFe.of('nameAr'), catFe.of('nameEn'), newCatError].filter(Boolean).join(' · ')}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          </Section>

          <Section
            n={2}
            title={t('الوصف', 'Description')}
            meta={
              <span className="vp-sec__count num" data-over={descLength > DESCRIPTION_MAX}>
                {num(descLength, locale)} / {num(DESCRIPTION_MAX, locale)}
              </span>
            }
          >
            <TextArea
              label={t('الوصف بالعربية', 'Description in Arabic')}
              dir="rtl"
              lang="ar"
              optional
              rows={5}
              placeholder={t(
                'اكتب وصفاً عربياً — المادة، المقاسات، العناية، ومن أين تشحن.',
                'Write an Arabic description — material, sizes, care, and where you ship from.',
              )}
              error={fe.of('descriptionAr')}
              value={form.descriptionAr}
              onChange={(e) => {
                setForm({ ...form, descriptionAr: e.target.value });
                fe.clear('descriptionAr');
                // العربي الممسوح لا يطلب إنجليزياً
                if (!e.target.value.trim()) fe.clear('descriptionEn');
              }}
            />
            {/* يراه المشتري حين يكون الموقع بالإنجليزية — إلزامي ما دام العربي مكتوباً (19 ديسمبر 2026) */}
            <TextArea
              label={form.descriptionAr.trim() ? t('الوصف بالإنجليزية *', 'Description in English *') : t('الوصف بالإنجليزية', 'Description in English')}
              optional={!form.descriptionAr.trim()}
              rows={5}
              dir="ltr"
              maxLength={DESCRIPTION_MAX}
              placeholder={t(
                'يراه المشتري حين يكون الموقع بالإنجليزية — مطلوب ما دام الوصف العربي مكتوباً.',
                'Buyers see it when the site is in English — required whenever the Arabic description is filled in.',
              )}
              error={fe.of('descriptionEn')}
              value={form.descriptionEn}
              onChange={(e) => {
                setForm({ ...form, descriptionEn: e.target.value });
                fe.clear('descriptionEn');
              }}
            />
          </Section>

          <Section
            n={3}
            title={t('الصور', 'Images')}
            meta={
              <>
                <span className="vp-sec__count num">
                  {num(product?.images.length ?? 0, locale)} / {num(MAX_IMAGES, locale)}
                </span>
                <span className="vp-sec__meta">
                  {t('JPEG أو PNG أو WebP · حتى 10 م.ب · أقصر ضلع 300 بكسل', 'JPEG, PNG or WebP · up to 10 MB · shortest side 300 px')}
                </span>
              </>
            }
          >
            <ProductImages
              productId={product?.id ?? null}
              images={product?.images ?? []}
              variants={product?.variants ?? []}
              onChanged={refreshProduct}
            />
          </Section>

          {plain.length > 0 ? (
            <Section
              n={4}
              title={t('المواصفات', 'Specifications')}
              meta={<span className="vp-sec__meta">{t('اختيارية — تظهر للمشتري في صفحة المنتج', 'Optional — shown to buyers on the product page')}</span>}
            >
              <div className="vp-grid-2">
                {plain.map((attr) => (
                  <AttrField
                    key={attr.attributeId}
                    attr={attr}
                    value={attrValues[attr.attributeId] ?? ''}
                    error={fe.of(`attr-${attr.attributeId}`)}
                    onChange={(value) => {
                      setAttrValues({ ...attrValues, [attr.attributeId]: value });
                      fe.clear(`attr-${attr.attributeId}`);
                      // العربي الممسوح لا يطلب إنجليزياً — خطأ الإنجليزي يُمحى معه
                      if (!value.trim()) fe.clear(`attr-en-${attr.attributeId}`);
                    }}
                    valueEn={attrValuesEn[attr.attributeId] ?? ''}
                    errorEn={fe.of(`attr-en-${attr.attributeId}`)}
                    onChangeEn={(value) => {
                      setAttrValuesEn({ ...attrValuesEn, [attr.attributeId]: value });
                      fe.clear(`attr-en-${attr.attributeId}`);
                    }}
                  />
                ))}
              </div>
            </Section>
          ) : null}

          <Section
            n={plain.length > 0 ? 5 : 4}
            title={t('المتغيّرات', 'Variants')}
            meta={
              <span className="vp-sec__count num">
                {t(
                  `${num(variants.length)} صفّ · حتى 3 محاور`,
                  `${num(variants.length, locale)} ${variants.length === 1 ? 'row' : 'rows'} · up to 3 axes`,
                )}
              </span>
            }
          >
            <p className="card__hint">
              {t('السعر والمخزون على المتغيّر. المنتج البسيط متغيّر واحد بلا خيارات.', 'Price and stock are set per variant. A simple product is one variant with no options.')}
            </p>

            {axisChoices.length > 0 ? (
              <div className="vp-axes" role="group" aria-label={t('محاور المتغيّرات', 'Variant axes')}>
                <span className="vp-axes__label">{t('ما يميّز متغيّراتك', 'What sets your variants apart')}</span>
                {axisChoices.map((a) => {
                  const on = axisIds.includes(a.attributeId);
                  return (
                    <button
                      key={a.attributeId}
                      type="button"
                      className="vp-axis"
                      aria-pressed={on}
                      disabled={!on && axisIds.length >= 3}
                      onClick={() => toggleAxis(a.attributeId)}
                    >
                      <Icon name={on ? 'check' : 'plus'} size={12} />
                      {nameIn(locale, a)}
                      <span className="num">{num(a.values.length, locale)}</span>
                    </button>
                  );
                })}
              </div>
            ) : null}

            <div className="table-wrap vp-matrix-wrap">
              <table className="table vp-matrix">
                <thead>
                  <tr>
                    {axes.map((a) => (
                      <th key={a.attributeId} scope="col">
                        {nameIn(locale, a)}
                      </th>
                    ))}
                    <th scope="col">SKU</th>
                    <th scope="col">
                      {t('السعر', 'Price')}
                      {product ? ` · ${product.currency}` : ''}
                    </th>
                    <th scope="col">{t('قبل الخصم', 'Before discount')}</th>
                    <th scope="col">{t('الكمية', 'Quantity')}</th>
                    <th scope="col">{t('حدّ التنبيه', 'Alert threshold')}</th>
                    <th scope="col">{t('الباركود', 'Barcode')}</th>
                    <th scope="col">{t('الوزن · غ', 'Weight · g')}</th>
                    <th scope="col">
                      <span className="visually-hidden">{t('إجراءات', 'Actions')}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {variants.map((v, i) => (
                    <tr key={v.id ?? `new-${i}`}>
                      {axes.map((a) => (
                        <td key={a.attributeId} data-label={nameIn(locale, a)}>
                          <select
                            className="field__control vp-cell"
                            aria-label={t(`${a.nameAr} للمتغيّر ${num(i + 1)}`, `${nameIn(locale, a)} for variant ${num(i + 1, locale)}`)}
                            {...cell(`v-${i}-opt-${a.attributeId}`, true).props}
                            value={v.options[a.attributeId] ?? ''}
                            onChange={(e) =>
                              update(i, { options: { ...v.options, [a.attributeId]: e.target.value } })
                            }
                          >
                            <option value="">—</option>
                            {a.values.map((val) => (
                              <option key={val.id} value={val.id}>
                                {valueIn(locale, val)}
                              </option>
                            ))}
                          </select>
                          {cell(`v-${i}-opt-${a.attributeId}`, true).note}
                        </td>
                      ))}
                      <td data-label="SKU">
                        <ClearableInput
                          className="field__control num vp-cell vp-cell--sku"
                          dir="ltr"
                          aria-label={t(`SKU للمتغيّر ${num(i + 1)}`, `SKU for variant ${num(i + 1, locale)}`)}
                          {...cell(`v-${i}-sku`, true).props}
                          value={v.sku}
                          onChange={(e) => update(i, { sku: e.target.value.toUpperCase() })}
                        />
                        {cell(`v-${i}-sku`, true).note}
                      </td>
                      <td data-label={t('السعر', 'Price')}>
                        <ClearableInput
                          className="field__control money num vp-cell vp-cell--price"
                          dir="ltr"
                          inputMode="decimal"
                          aria-label={t(`السعر للمتغيّر ${num(i + 1)}`, `Price for variant ${num(i + 1, locale)}`)}
                          {...cell(`v-${i}-price`).props}
                          value={v.price}
                          onChange={(e) => update(i, { price: toLatinDigits(e.target.value) })}
                        />
                        {cell(`v-${i}-price`).note}
                      </td>
                      <td data-label={t('قبل الخصم', 'Before discount')}>
                        <ClearableInput
                          className="field__control num vp-cell vp-cell--price"
                          dir="ltr"
                          inputMode="decimal"
                          placeholder="—"
                          aria-label={t(`السعر قبل الخصم للمتغيّر ${num(i + 1)}`, `Price before discount for variant ${num(i + 1, locale)}`)}
                          {...cell(`v-${i}-compareAtPrice`).props}
                          value={v.compareAtPrice}
                          onChange={(e) => update(i, { compareAtPrice: toLatinDigits(e.target.value) })}
                        />
                        {cell(`v-${i}-compareAtPrice`).note}
                      </td>
                      <td data-label={t('الكمية', 'Quantity')}>
                        <ClearableInput
                          className="field__control num vp-cell vp-cell--qty"
                          dir="ltr"
                          inputMode="numeric"
                          aria-label={t(`الكمية للمتغيّر ${num(i + 1)}`, `Quantity for variant ${num(i + 1, locale)}`)}
                          {...cell(`v-${i}-stock`).props}
                          value={v.stock}
                          onChange={(e) => update(i, { stock: digitsOnly(e.target.value) })}
                        />
                        {cell(`v-${i}-stock`).note}
                      </td>
                      <td data-label={t('حدّ التنبيه', 'Alert threshold')}>
                        <ClearableInput
                          className="field__control num vp-cell vp-cell--qty"
                          dir="ltr"
                          inputMode="numeric"
                          aria-label={t(`حدّ التنبيه للمتغيّر ${num(i + 1)}`, `Alert threshold for variant ${num(i + 1, locale)}`)}
                          {...cell(`v-${i}-lowStockThreshold`).props}
                          value={v.lowStockThreshold}
                          onChange={(e) =>
                            update(i, { lowStockThreshold: digitsOnly(e.target.value) })
                          }
                        />
                        {cell(`v-${i}-lowStockThreshold`).note}
                      </td>
                      <td data-label={t('الباركود', 'Barcode')}>
                        <ClearableInput
                          className="field__control num vp-cell vp-cell--sku"
                          dir="ltr"
                          maxLength={64}
                          placeholder="—"
                          aria-label={t(`الباركود للمتغيّر ${num(i + 1)}`, `Barcode for variant ${num(i + 1, locale)}`)}
                          {...cell(`v-${i}-barcode`).props}
                          value={v.barcode}
                          onChange={(e) => update(i, { barcode: e.target.value })}
                        />
                        {cell(`v-${i}-barcode`).note}
                      </td>
                      <td data-label={t('الوزن · غ', 'Weight · g')}>
                        <ClearableInput
                          className="field__control num vp-cell vp-cell--qty"
                          dir="ltr"
                          inputMode="numeric"
                          placeholder="—"
                          aria-label={t(`الوزن بالغرام للمتغيّر ${num(i + 1)}`, `Weight in grams for variant ${num(i + 1, locale)}`)}
                          {...cell(`v-${i}-weightGrams`).props}
                          value={v.weightGrams}
                          onChange={(e) => update(i, { weightGrams: digitsOnly(e.target.value) })}
                        />
                        {cell(`v-${i}-weightGrams`).note}
                      </td>
                      <td data-label="" className="end">
                        {variants.length > 1 ? (
                          <button
                            type="button"
                            className="btn btn--danger btn--sm"
                            onClick={() => {
                              // أرقام الصفوف بعده تتزحزح — أخطاء خانات الصفوف تُمحى بدل أن تقع على صفّ آخر
                              dropErrors((k) => k.startsWith('v-'));
                              setVariants(variants.filter((_, j) => j !== i));
                            }}
                          >
                            <Icon name="trash" size={14} />
                            {t('حذف', 'Delete')}
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="row">
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() => setVariants([...variants, emptyVariant()])}
              >
                <Icon name="plus" size={14} />
                {t('أضف متغيّراً', 'Add a variant')}
              </button>
              <span className="vp-faint">{t('بلا محاور يصبح المنتج صفاً واحداً.', 'With no axes, the product becomes a single row.')}</span>
            </div>
            {product ? (
              <p className="small muted">
                {t('السعر بعملة متجرك (', "Prices are in your shop's currency (")}
                <span className="num">{product.currency}</span>
                {t(
                  '). المحجوز للمشترين في الدفع لا يُحسب متاحاً.',
                  '). Stock reserved for buyers at checkout is not counted as available.',
                )}
              </p>
            ) : null}
          </Section>
        </div>

        <aside className="vp-editor__side" aria-label={t('حالة النشر والملخّص', 'Publishing status and summary')}>
          {blockers.length > 0 ? (
            <section className="vp-blockers" role="alert">
              <header className="vp-blockers__head">
                <Icon name="alert" size={17} />
                <h2>{t(`لا يمكن النشر: ${obstacles(blockers.length)}`, `Can't publish: ${obstacles(blockers.length, locale)}`)}</h2>
              </header>
              <ul className="vp-blockers__list">
                {blockers.map((message, i) => (
                  <li key={`r${i}`}>
                    <span className="vp-alert-dot" aria-hidden>
                      <Icon name="alert" size={12} />
                    </span>
                    {message}
                  </li>
                ))}
              </ul>
              <p className="vp-blockers__hint">{t('كل العوائق تُعرض معاً — أصلحها كلها ثم انشر.', 'All issues are shown together — fix them all, then publish.')}</p>
            </section>
          ) : null}

          <section className="card vp-summary">
            <h2 className="eyebrow">{t('الملخّص', 'Summary')}</h2>
            <dl className="vp-summary__rows">
              {product ? (
                <div>
                  <dt>{t('الحالة', 'Status')}</dt>
                  <dd>{statusOf[product.status].label}</dd>
                </div>
              ) : null}
              <div>
                <dt>{t('الفئة', 'Category')}</dt>
                <dd>{categoryName ?? t('لم تُختر — مطلوبة', 'Not chosen — required')}</dd>
              </div>
              <div>
                <dt>{t('المتغيّرات', 'Variants')}</dt>
                <dd className="num">{num(variants.length, locale)}</dd>
              </div>
              <div>
                <dt>{t('نطاق السعر', 'Price range')}</dt>
                <dd>
                  {priceRange ? (
                    <span className="money num">{priceRange}</span>
                  ) : (
                    '—'
                  )}
                </dd>
              </div>
              <div>
                <dt>{t('المخزون الكلي', 'Total stock')}</dt>
                <dd className="num">{num(totalStock, locale)}</dd>
              </div>
            </dl>
          </section>
        </aside>
      </div>
    </div>
  );

  function update(index: number, patch: Partial<VariantDraft>): void {
    // التعديل يمحو خطأ الخانة المعدَّلة وحدها — ومحور الصفّ حين تُختار له قيمة
    for (const key of Object.keys(patch)) {
      if (VARIANT_COLS.includes(key)) fe.clear(`v-${index}-${key as VariantCol}`);
    }
    for (const [attributeId, valueId] of Object.entries(patch.options ?? {})) {
      if (valueId) fe.clear(`v-${index}-opt-${attributeId}`);
    }
    setVariants(variants.map((v, i) => (i === index ? { ...v, ...patch } : v)));
  }
}

/** قسم مرقّم من أقسام المحرّر — «1 · الأساسيات» */
function Section({
  n,
  title,
  meta,
  children,
}: {
  n: number;
  title: string;
  meta?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section className="card vp-sec" aria-labelledby={id}>
      <header className="vp-sec__head">
        <h2 id={id}>
          <span className="num">{n}</span> · {title}
        </h2>
        {meta}
      </header>
      {children}
    </section>
  );
}

/**
 * سمة واحدة من المواصفات. القائمة القصيرة حبوب تُضغط، والنعم/لا مفتاح مقسّم —
 * والضغط على المختار يلغيه، فتبقى السمة الاختيارية قابلة للتفريغ.
 */
function AttrField({
  attr,
  value,
  onChange,
  valueEn,
  onChangeEn,
  error,
  errorEn,
}: {
  attr: Attribute;
  value: string;
  onChange: (value: string) => void;
  /** سبب رفض القيمة — إطار أحمر على الخانة (أو مجموعة أزرارها) وسببه تحتها */
  error?: string | undefined;
  /** نصّ المواصفة بالإنجليزية — للنصّية وحدها، وإلزامي ما دام العربي مكتوباً (19 ديسمبر 2026) */
  valueEn: string;
  onChangeEn: (value: string) => void;
  /** سبب رفض الإنجليزي — تحت خانته */
  errorEn?: string | undefined;
}) {
  const t = useT();
  const locale = useLocale();
  const id = useId();
  const labelId = `${id}-label`;
  const label = nameIn(locale, attr);
  const pills = attr.inputType === 'select' && attr.values.length <= PILL_LIMIT;
  const grouped = pills || attr.inputType === 'boolean';
  const invalid = error ? ({ 'aria-invalid': true, 'aria-describedby': `${id}-error` } as const) : {};

  return (
    <div className="field vp-attr">
      <div className="vp-attr__head">
        {grouped ? (
          <span className="field__label" id={labelId}>
            {label}
          </span>
        ) : (
          <label className="field__label" htmlFor={id}>
            {label}
          </label>
        )}
        <span className="vp-attr__kind">{localized(locale, KIND, KIND_EN)[attr.inputType]}</span>
      </div>

      {pills ? (
        <div className="vp-pills" role="group" aria-labelledby={labelId} {...invalid}>
          {attr.values.map((v) => (
            <button
              key={v.id}
              type="button"
              className="vp-pill"
              aria-pressed={value === v.id}
              onClick={() => onChange(value === v.id ? '' : v.id)}
            >
              {valueIn(locale, v)}
            </button>
          ))}
        </div>
      ) : attr.inputType === 'boolean' ? (
        <div className="seg vp-seg" role="group" aria-labelledby={labelId} {...invalid}>
          {(
            [
              ['true', t('نعم', 'Yes')],
              ['false', t('لا', 'No')],
            ] as const
          ).map(([v, text]) => (
            <button
              key={v}
              type="button"
              className="seg__opt"
              aria-pressed={value === v}
              onClick={() => onChange(value === v ? '' : v)}
            >
              {text}
            </button>
          ))}
        </div>
      ) : attr.inputType === 'select' ? (
        <select
          id={id}
          className="field__control"
          {...invalid}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">—</option>
          {attr.values.map((v) => (
            <option key={v.id} value={v.id}>
              {valueIn(locale, v)}
            </option>
          ))}
        </select>
      ) : attr.inputType === 'text' ? (
        <>
          <ClearableInput id={id} className="field__control" inputMode="text" {...invalid} value={value} onChange={(e) => onChange(e.target.value)} />
          {/* القيمة الإنجليزية تظهر للمشتري حين يكون الموقع بالإنجليزية — إلزامية ما دام العربي مكتوباً (19 ديسمبر 2026) */}
          <ClearableInput
            className="field__control vp-attr__en"
            dir="ltr"
            inputMode="text"
            aria-label={t(`${attr.nameAr} بالإنجليزية`, `${label} in English`)}
            placeholder={t('بالإنجليزية · مطلوبة مع العربية', 'In English · required with the Arabic')}
            {...(errorEn ? { 'aria-invalid': true, 'aria-describedby': `${id}-en-error` } : {})}
            value={valueEn}
            onChange={(e) => onChangeEn(e.target.value)}
          />
          {errorEn ? (
            <p className="field__error" id={`${id}-en-error`} role="alert">
              {errorEn}
            </p>
          ) : null}
        </>
      ) : (
        <ClearableInput
          id={id}
          className={attr.inputType === 'number' ? 'field__control num' : 'field__control'}
          {...(attr.inputType === 'number' ? { dir: 'ltr' } : {})}
          inputMode={attr.inputType === 'number' ? 'numeric' : 'text'}
          {...invalid}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      {error ? (
        <p className="field__error" id={`${id}-error`} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** «عائق واحد · عائقان · 3 عوائق · 11 عائقاً» — التمييز يتغيّر بالعدد */
/** ما يترتّب على الأرشفة — نصّ نافذة التأكيد في المحرّر وقائمة المنتجات معاً */
export function archiveBody(t: (ar: string, en: string) => string): string {
  return t(
    'يختفي من متجرك ومن قائمة منتجاتك وينتقل إلى تبويب «مؤرشف»، ويتحرّر رمز SKU لمنتج آخر. مخزونه وسجلّ حركاته وطلباته السابقة محفوظة، لكنه لا يُعدَّل ولا يُنشر بعدها.',
    'It disappears from your shop and your product list and moves to the “Archived” tab, and its SKU is freed for another product. Its stock, movement history and past orders are kept, but it can no longer be edited or published.',
  );
}

function obstacles(n: number, locale: Locale = 'ar'): string {
  if (locale === 'en') return `${num(n, locale)} ${n === 1 ? 'issue' : 'issues'}`;
  if (n === 1) return 'عائق واحد';
  if (n === 2) return 'عائقان';
  if (n <= 10) return `${num(n)} عوائق`;
  return `${num(n)} عائقاً`;
}

/**
 * خانات العملة — الدينار ثلاث والريال اثنتان والين صفر (ADR-001). من جدول lib/money لا قائمة هنا:
 * القائمة القديمة كانت تعطي الين والوون خانتين (10 ديسمبر 2026)
 */
function decimalsOf(currency: string): number {
  return minorUnitDigits(currency);
}

/**
 * مربّع الصورة المصغّرة لمنتج في قوائم البائع — الصورة الحقيقية إن وُجدت،
 * وإلا أيقونة: لا صورة بديلة تتظاهر بأنها صورة المنتج.
 */
export function ProductThumb({ src, size = 'md' }: { src: string | null; size?: 'sm' | 'md' }) {
  const url = mediaUrl(src);
  return (
    <span className={`vp-thumb vp-thumb--${size}`} aria-hidden>
      {url ? (
        // مصغّرة من خادم الرفع مباشرةً؛ next/image يحتاج إعداد مضيف بعيد لا يلزم محلياً
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" loading="lazy" />
      ) : (
        <Icon name="image" size={size === 'sm' ? 15 : 17} />
      )}
    </span>
  );
}
