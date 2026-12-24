'use client';

import '@/styles/screens/vendor-coupons.css';
import { useState } from 'react';
import { Alert, ClearableInput, EmptyState, MoreButton, PageHead } from '@/components/ui';
import { useConfirm } from '@/components/confirm';
import { DateField } from '@/components/date-field';
import { Icon } from '@/components/icons';
import { useLocale, useT } from '@/components/locale';
import { api, mediaUrl } from '@/lib/api';
import { useFieldErrors } from '@/lib/field-errors';
import { englishProblem } from '@/lib/english-required';
import { useAction, useAdminData, useAdminList } from '@/lib/admin';
import { isoToZonedInput, nameIn, nowZonedInput, shiftZonedInput, zonedInputToIso } from '@/lib/i18n';
import { when } from '@/lib/orders';
import { useOnboarding } from '@/lib/vendor';
import { useUnsavedCheck } from '@/lib/unsaved';

type Status = 'live' | 'scheduled' | 'ended' | 'paused' | 'stopped';
type CtaKind = '' | 'product' | 'category' | 'coupon';

interface StorePopup {
  id: string;
  titleAr: string;
  bodyAr: string | null;
  titleEn: string | null;
  bodyEn: string | null;
  imageKey: string | null;
  imageUrl: string | null;
  thumbUrl: string | null;
  ctaKind: Exclude<CtaKind, ''> | null;
  ctaLabel: string | null;
  ctaLabelEn?: string | null;
  productId: string | null;
  vendorCategoryId: string | null;
  couponId: string | null;
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
  status: Status;
  stoppedByAdmin: boolean;
  views: number;
  clicks: number;
}

interface Options {
  products: { id: string; nameAr: string; nameEn: string | null; slug: string }[];
  categories: { id: string; nameAr: string; nameEn: string | null }[];
  coupons: { id: string; code: string; endsAt: string | null }[];
}

const STATUS: Record<Status, { label: string; en: string; tone: string }> = {
  live: { label: 'تظهر الآن', en: 'Showing now', tone: 'badge--success' },
  scheduled: { label: 'مجدولة', en: 'Scheduled', tone: 'badge--info' },
  ended: { label: 'منتهية', en: 'Ended', tone: 'badge--pending' },
  paused: { label: 'موقوفة', en: 'Stopped', tone: 'badge--warning' },
  stopped: { label: 'أوقفتها الإدارة', en: 'Stopped by admins', tone: 'badge--danger' },
};

const CTA: Record<Exclude<CtaKind, ''>, { label: string; en: string }> = {
  product: { label: 'يفتح منتجاً من متجرك', en: 'Opens one of your products' },
  category: { label: 'يفتح فئة من فئات متجرك', en: 'Opens one of your categories' },
  coupon: { label: 'يعرض رمز كوبون من كوبوناتك', en: 'Shows one of your coupon codes' },
};

const EMPTY = { titleAr: '', bodyAr: '', titleEn: '', bodyEn: '', imageKey: '', imageUrl: '', ctaKind: '' as CtaKind, ctaLabel: '', ctaLabelEn: '', productId: '', vendorCategoryId: '', couponId: '', startsAt: '', endsAt: '' };

/** قيمة الخانة من لحظة ISO — بتوقيت المنصّة لا الجهاز، كالعرض (10 ديسمبر 2026) */
const toLocalField = (iso: string | null) => isoToZonedInput(iso);

/** موعد بعد أسبوع من بداية بصيغة الخانة — كخانتي رمز خصم العمولة (5 ديسمبر 2026) */
const weekAfter = (start: string): string => shiftZonedInput(start, 7);
/** نافذة جديدة: «تبدأ» الآن على رأس الساعة و«تنتهي» بعد أسبوع منها */
const freshPopup = (): typeof EMPTY => {
  const startsAt = nowZonedInput({ roundHour: true });
  return { ...EMPTY, startsAt, endsAt: weekAfter(startsAt) };
};
/** نموذج نافذة جديدة ومعه ما فُتح عليه — «تبدأ» و«تنتهي» المملوءتان لا تُعدّان تغييراً */
const freshForm = (): { id: null; v: typeof EMPTY; base: typeof EMPTY } => {
  const v = freshPopup();
  return { id: null, v, base: v };
};

/**
 * «نافذة إعلانية» — 21 نوفمبر 2026. نافذة تظهر لزوّار صفحة متجره وحدها بعد ثانيتين، مرة في الأسبوع
 * لكل زائر. زرّها يفتح منتجاً أو فئة من متجره، أو يعرض رمز كوبون من كوبوناته. نافذة فعّالة واحدة
 * في الوقت نفسه؛ والإدارة توقف أيّاً منها. القائمة صفحات من الخادم بـ«المزيد».
 */
/** خانات النموذج بأسماء حقول الخادم نفسها */
const POPUP_KEYS = ['titleAr', 'bodyAr', 'titleEn', 'bodyEn', 'imageKey', 'ctaKind', 'ctaLabel', 'ctaLabelEn', 'productId', 'vendorCategoryId', 'couponId', 'startsAt', 'endsAt'] as const;
type PopupKey = (typeof POPUP_KEYS)[number];

export default function VendorPopupPage() {
  const t = useT();
  const locale = useLocale();
  const ask = useConfirm();
  const act = useAction();
  const { data: shop } = useOnboarding();
  const list = useAdminList<StorePopup>('/vendor/popups', (p) => p.id);
  /** base: النموذج كما فُتح — منه يُعرف ما لم يُحفظ (10 ديسمبر 2026) */
  const [form, setForm] = useState<{ id: string | null; v: typeof EMPTY; base: typeof EMPTY } | null>(null);
  // نموذج مفتوح تغيّر عمّا فُتح عليه يسأل عنه زرّا اللغة والعملة؛ الحفظ والإلغاء يغلقانه. تحديث القائمة
  // عند الرجوع إلى الصفحة لا يمسّ form
  useUnsavedCheck(() => form !== null && JSON.stringify(form.v) !== JSON.stringify(form.base));
  const [term, setTerm] = useState('');
  /** غيّر التاجر «تنتهي» بيده — فلا تلحق «تبدأ» بعدها */
  const [endTouched, setEndTouched] = useState(false);
  // خطأ كل خانة تحتها بإطار أحمر، والشريط لما لا يخصّ خانة (1 ديسمبر 2026)
  const fe = useFieldErrors<PopupKey>();
  /** خصائص الخطأ على الخانة الخام، وسببه تحتها */
  const invalid = (k: PopupKey) => ({ 'aria-invalid': fe.of(k) ? true : undefined, 'aria-describedby': fe.of(k) ? `vpp-${k}-error` : undefined });
  const errorOf = (k: PopupKey) =>
    fe.of(k) ? (
      <p className="field__error" id={`vpp-${k}-error`} role="alert">
        {fe.of(k)}
      </p>
    ) : null;
  const options = useAdminData<Options>(form ? `/vendor/popups/options${term.trim() ? `?q=${encodeURIComponent(term.trim())}` : ''}` : null);
  const suspended = shop?.status === 'suspended' || shop?.status === 'banned';
  const active = list.items.find((p) => p.isActive && (p.status === 'live' || p.status === 'scheduled'));

  const upload = (file: File) =>
    void act.run(async () => {
      fe.clear('imageKey');
      let r: { imageKey: string; imageUrl: string };
      try {
        r = await api<{ imageKey: string; imageUrl: string }>('/vendor/popups/image', { method: 'POST', file });
      } catch (err) {
        // رفض الصورة (صيغتها، أبعادها) سببه تحت خانتها لا في الشريط — رسالة فارغة = لا شريط ولا «رُفعت»
        fe.set('imageKey', err instanceof Error && err.message ? err.message : t('تعذّر رفع الصورة.', "Couldn't upload the image."));
        fe.focusFirst();
        throw new Error('');
      }
      setForm((f) => (f ? { ...f, v: { ...f.v, imageKey: r.imageKey, imageUrl: r.imageUrl } } : f));
    }, t('رُفعت الصورة.', 'Image uploaded.'));

  const edit = (p: StorePopup) => {
    setTerm('');
    fe.reset();
    const v: typeof EMPTY = {
      titleAr: p.titleAr,
      bodyAr: p.bodyAr ?? '',
      titleEn: p.titleEn ?? '',
      bodyEn: p.bodyEn ?? '',
      imageKey: p.imageKey ?? '',
      imageUrl: p.imageUrl ?? '',
      ctaKind: p.ctaKind ?? '',
      ctaLabel: p.ctaLabel ?? '',
      ctaLabelEn: p.ctaLabelEn ?? '',
      productId: p.productId ?? '',
      vendorCategoryId: p.vendorCategoryId ?? '',
      couponId: p.couponId ?? '',
      startsAt: toLocalField(p.startsAt),
      endsAt: toLocalField(p.endsAt),
    };
    setForm({ id: p.id, v, base: v });
  };

  const bodyOf = (v: typeof EMPTY, isActive?: boolean) => ({
    titleAr: v.titleAr.trim(),
    bodyAr: v.bodyAr.trim() || null,
    titleEn: v.titleEn.trim() || null,
    bodyEn: v.bodyEn.trim() || null,
    imageKey: v.imageKey || null,
    ctaKind: v.ctaKind || null,
    ctaLabel: v.ctaKind ? v.ctaLabel.trim() || null : null,
    ctaLabelEn: v.ctaKind ? v.ctaLabelEn.trim() || null : null,
    productId: v.ctaKind === 'product' ? v.productId || null : null,
    vendorCategoryId: v.ctaKind === 'category' ? v.vendorCategoryId || null : null,
    couponId: v.ctaKind === 'coupon' ? v.couponId || null : null,
    // بتوقيت المنصّة لا الجهاز — ما يُكتب هو ما يُعرض (10 ديسمبر 2026)
    startsAt: zonedInputToIso(v.startsAt),
    endsAt: zonedInputToIso(v.endsAt),
    ...(isActive !== undefined ? { isActive } : {}),
  });

  const save = () => {
    if (!form) return;
    void act.run(async () => {
      // كل خانة عربية مكتوبة لها إنجليزيها (19 ديسمبر 2026) — يُمنع هنا كما يرفضه الخادم، والخطأ تحت خانة الإنجليزي
      const v = form.v;
      const blocked = fe.replace({
        titleEn: englishProblem('popupTitle', v.titleAr, v.titleEn, t),
        bodyEn: englishProblem('popupBody', v.bodyAr, v.bodyEn, t),
        ctaLabelEn: v.ctaKind ? englishProblem('popupCta', v.ctaLabel, v.ctaLabelEn, t) : undefined,
      });
      if (blocked) {
        fe.focusFirst();
        throw new Error('');
      }
      try {
        if (form.id) await api(`/vendor/popups/${form.id}`, { method: 'PUT', body: bodyOf(form.v) });
        else await api('/vendor/popups', { method: 'POST', body: bodyOf(form.v) });
      } catch (err) {
        // ما يخصّ خانة يظهر تحتها؛ والباقي للشريط. رسالة فارغة = كل شيء على خانته فلا شريط ولا «حُفظت»
        const banner = fe.fromApi(err, POPUP_KEYS, t('تعذّر حفظ النافذة.', "Couldn't save the popup."));
        fe.focusFirst();
        throw new Error(banner ?? '');
      }
      setForm(null);
      list.reload();
    }, form.id ? t('حُفظت النافذة.', 'Popup saved.') : t('أُنشئت النافذة — تظهر لزوّار صفحة متجرك بموعدها.', 'Popup created — it shows to your shop page visitors on schedule.'));
  };

  const stop = async (p: StorePopup) => {
    const sure = await ask({
      title: t(`توقف «${p.titleAr}»؟`, `Stop “${p.titleEn || p.titleAr}”?`),
      body: t('تختفي عن زوّار صفحة متجرك فوراً. تستطيع تفعيلها بعدها ما لم تنتهِ.', 'It disappears from your shop page visitors at once. You can reactivate it while it hasn’t ended.'),
      confirmLabel: t('أوقف النافذة', 'Stop the popup'),
      danger: true,
    });
    if (!sure) return;
    void act.run(async () => {
      await api(`/vendor/popups/${p.id}/stop`, { method: 'POST' });
      list.reload();
    }, t('أُوقفت النافذة.', 'Popup stopped.'));
  };

  const resume = (p: StorePopup) =>
    void act.run(async () => {
      await api(`/vendor/popups/${p.id}`, {
        method: 'PUT',
        body: bodyOf(
          {
            ...EMPTY,
            titleAr: p.titleAr,
            bodyAr: p.bodyAr ?? '',
            titleEn: p.titleEn ?? '',
            bodyEn: p.bodyEn ?? '',
            imageKey: p.imageKey ?? '',
            ctaKind: p.ctaKind ?? '',
            ctaLabel: p.ctaLabel ?? '',
            ctaLabelEn: p.ctaLabelEn ?? '',
            productId: p.productId ?? '',
            vendorCategoryId: p.vendorCategoryId ?? '',
            couponId: p.couponId ?? '',
            startsAt: toLocalField(p.startsAt),
            endsAt: toLocalField(p.endsAt),
          },
          true,
        ),
      });
      list.reload();
    }, t('فُعِّلت النافذة.', 'Popup activated.'));

  const v = form?.v;
  const backwards = !!v?.startsAt && !!v.endsAt && new Date(v.endsAt) <= new Date(v.startsAt);
  const target = !v?.ctaKind || (v.ctaKind === 'product' ? !!v.productId : v.ctaKind === 'category' ? !!v.vendorCategoryId : !!v.couponId);
  const valid = !!v && v.titleAr.trim().length >= 3 && !!v.startsAt && !!v.endsAt && !backwards && target;
  const opts = options.data;

  return (
    <div className="vp-page vcp-page">
      <PageHead
        title={t('نافذة إعلانية', 'Promo popup')}
        meta={t('نافذة لزوّار صفحة متجرك — مرة في الأسبوع لكل زائر', 'A popup for your shop page visitors — once a week per visitor')}
        actions={
          <button
            type="button"
            className="btn btn--primary btn--sm"
            aria-expanded={!!form && !form.id}
            disabled={suspended}
            onClick={() => (form && !form.id ? setForm(null) : (setTerm(''), fe.reset(), setEndTouched(false), setForm(freshForm())))}
          >
            <Icon name="plus" size={15} />
            {t('نافذة جديدة', 'New popup')}
          </button>
        }
      />

      <div className="alert alert--info vcp-callout">
        <Icon name="info" size={16} />
        <span>
          {t(
            'تظهر على صفحة متجرك وحدها بعد ثانيتين من فتحها، ويغلقها الزائر بـ ✕ أو بالضغط خارجها أو بـ Esc. نافذة فعّالة واحدة في الوقت نفسه.',
            'It shows on your shop page only, two seconds after it opens, and visitors close it with ✕, by clicking outside it, or with Esc. One active popup at a time.',
          )}
        </span>
      </div>

      {suspended ? <Alert tone="danger">{t('متجرك موقوف — نافذته لا تظهر حتى يُرفع الإيقاف.', 'Your shop is suspended — its popup doesn’t show until the suspension is lifted.')}</Alert> : null}
      {act.error ? <Alert tone="danger">{act.error}</Alert> : null}
      {act.notice ? <Alert tone="success">{act.notice}</Alert> : null}

      {form && v ? (
        <section className="card" aria-label={form.id ? t('تعديل النافذة', 'Edit popup') : t('نافذة جديدة', 'New popup')}>
          <h2 className="vm-card-title">{form.id ? t('تعديل النافذة', 'Edit popup') : t('نافذة جديدة', 'New popup')}</h2>
          {!form.id && active ? (
            <Alert tone="warning">{t(`«${active.titleAr}» فعّالة الآن — أوقفها أولاً، فلمتجرك نافذة فعّالة واحدة.`, `“${active.titleEn || active.titleAr}” is active now — stop it first; your shop has one active popup.`)}</Alert>
          ) : null}
          <div className="vcp-form">
            <label className="field">
              <span className="field__label">{t('العنوان', 'Title')}</span>
              <ClearableInput
                className="field__control"
                maxLength={80}
                value={v.titleAr}
                {...invalid('titleAr')}
                onChange={(e) => {
                  fe.clear('titleAr');
                  setForm({ ...form, v: { ...v, titleAr: e.target.value } });
                }}
              />
              {errorOf('titleAr')}
            </label>
            <label className="field">
              <span className="field__label">{t('العنوان بالإنجليزية *', 'Title in English *')}</span>
              <ClearableInput
                className="field__control"
                dir="ltr"
                lang="en"
                maxLength={80}
                value={v.titleEn}
                aria-required
                {...invalid('titleEn')}
                onChange={(e) => {
                  fe.clear('titleEn');
                  setForm({ ...form, v: { ...v, titleEn: e.target.value } });
                }}
              />
              {errorOf('titleEn')}
            </label>
            <label className="field">
              <span className="field__label">{t('النصّ (اختياري)', 'Text (optional)')}</span>
              <textarea
                className="field__control"
                rows={3}
                maxLength={500}
                value={v.bodyAr}
                {...invalid('bodyAr')}
                onChange={(e) => {
                  fe.clear('bodyAr');
                  setForm({ ...form, v: { ...v, bodyAr: e.target.value } });
                }}
              />
              {errorOf('bodyAr')}
            </label>
            <label className="field">
              {/* إلزامي ما دام النصّ العربي مكتوباً (19 ديسمبر 2026) */}
              <span className="field__label">{v.bodyAr.trim() ? t('النصّ بالإنجليزية *', 'Text in English *') : t('النصّ بالإنجليزية', 'Text in English')}</span>
              <textarea
                className="field__control"
                dir="ltr"
                lang="en"
                rows={3}
                maxLength={500}
                value={v.bodyEn}
                aria-required={!!v.bodyAr.trim()}
                {...invalid('bodyEn')}
                onChange={(e) => {
                  fe.clear('bodyEn');
                  setForm({ ...form, v: { ...v, bodyEn: e.target.value } });
                }}
              />
              {errorOf('bodyEn')}
            </label>
            <label className="field">
              <span className="field__label">{t('صورة (اختيارية، 400×200 بكسل على الأقل)', 'Image (optional, at least 400×200 pixels)')}</span>
              <input type="file" accept="image/*" className="field__control" {...invalid('imageKey')} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
              {errorOf('imageKey')}
            </label>
            {v.imageUrl ? (
              <div className="field">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={mediaUrl(v.imageUrl) ?? ''} alt={t('معاينة الصورة', 'Image preview')} className="vpp-preview" />
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => {
                    fe.clear('imageKey');
                    setForm({ ...form, v: { ...v, imageKey: '', imageUrl: '' } });
                  }}>
                  {t('أزل الصورة', 'Remove image')}
                </button>
              </div>
            ) : null}
            <label className="field">
              <span className="field__label">{t('الزرّ', 'Button')}</span>
              <select
                className="field__control"
                value={v.ctaKind}
                {...invalid('ctaKind')}
                onChange={(e) => {
                  fe.clear('ctaKind');
                  setForm({ ...form, v: { ...v, ctaKind: e.target.value as CtaKind } });
                }}
              >
                <option value="">{t('بلا زرّ', 'No button')}</option>
                {(Object.keys(CTA) as Exclude<CtaKind, ''>[]).map((k) => (
                  <option key={k} value={k}>
                    {t(CTA[k].label, CTA[k].en)}
                  </option>
                ))}
              </select>
              {errorOf('ctaKind')}
            </label>
            {v.ctaKind === 'product' ? (
              <div className="field">
                <span className="field__label" id="popup-product">
                  {t('المنتج', 'Product')}
                </span>
                <input
                  type="search"
                  className="field__control"
                  placeholder={t('ابحث في منتجاتك المنشورة', 'Search your published products')}
                  aria-label={t('ابحث في منتجاتك المنشورة', 'Search your published products')}
                  value={term}
                  onChange={(e) => setTerm(e.target.value)}
                />
                <select
                  className="field__control" aria-labelledby="popup-product"
                  value={v.productId}
                  {...invalid('productId')}
                  onChange={(e) => {
                    fe.clear('productId');
                    setForm({ ...form, v: { ...v, productId: e.target.value } });
                  }}
                >
                  <option value="">{t('اختر منتجاً', 'Choose a product')}</option>
                  {(opts?.products ?? []).map((p) => (
                    <option key={p.id} value={p.id}>
                      {nameIn(locale, p)}
                    </option>
                  ))}
                </select>
                {errorOf('productId')}
              </div>
            ) : null}
            {v.ctaKind === 'category' ? (
              <label className="field">
                <span className="field__label">{t('الفئة', 'Category')}</span>
                <select
                  className="field__control"
                  value={v.vendorCategoryId}
                  {...invalid('vendorCategoryId')}
                  onChange={(e) => {
                    fe.clear('vendorCategoryId');
                    setForm({ ...form, v: { ...v, vendorCategoryId: e.target.value } });
                  }}
                >
                  <option value="">{t('اختر فئة', 'Choose a category')}</option>
                  {(opts?.categories ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {locale === 'en' && c.nameEn ? c.nameEn : c.nameAr}
                    </option>
                  ))}
                </select>
                {errorOf('vendorCategoryId')}
              </label>
            ) : null}
            {v.ctaKind === 'coupon' ? (
              <label className="field">
                <span className="field__label">{t('الكوبون', 'Coupon')}</span>
                <select
                  className="field__control num"
                  value={v.couponId}
                  {...invalid('couponId')}
                  onChange={(e) => {
                    fe.clear('couponId');
                    setForm({ ...form, v: { ...v, couponId: e.target.value } });
                  }}
                >
                  <option value="">{t('اختر كوبوناً', 'Choose a coupon')}</option>
                  {(opts?.coupons ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code}
                    </option>
                  ))}
                </select>
                {errorOf('couponId')}
              </label>
            ) : null}
            {v.ctaKind ? (
              <label className="field">
                <span className="field__label">{t('نصّ الزرّ (اختياري)', 'Button text (optional)')}</span>
                <ClearableInput
                  className="field__control"
                  maxLength={30}
                  placeholder={v.ctaKind === 'coupon' ? t('انسخ الرمز', 'Copy the code') : v.ctaKind === 'product' ? t('شوف المنتج', 'View the product') : t('تصفّح الفئة', 'Browse the category')}
                  value={v.ctaLabel}
                  {...invalid('ctaLabel')}
                  onChange={(e) => {
                    fe.clear('ctaLabel');
                    setForm({ ...form, v: { ...v, ctaLabel: e.target.value } });
                  }}
                />
                {errorOf('ctaLabel')}
              </label>
            ) : null}
            {v.ctaKind ? (
              <label className="field">
                {/* إلزامي ما دام نصّ الزرّ العربي مكتوباً (19 ديسمبر 2026) */}
                <span className="field__label">{v.ctaLabel.trim() ? t('نصّ الزرّ بالإنجليزية *', 'Button text in English *') : t('نصّ الزرّ بالإنجليزية', 'Button text in English')}</span>
                <ClearableInput
                  className="field__control"
                  dir="ltr"
                  lang="en"
                  maxLength={30}
                  placeholder={v.ctaKind === 'coupon' ? 'Copy the code' : v.ctaKind === 'product' ? 'View the product' : 'Browse the category'}
                  value={v.ctaLabelEn}
                  aria-required={!!v.ctaLabel.trim()}
                  {...invalid('ctaLabelEn')}
                  onChange={(e) => {
                    fe.clear('ctaLabelEn');
                    setForm({ ...form, v: { ...v, ctaLabelEn: e.target.value } });
                  }}
                />
                {errorOf('ctaLabelEn')}
              </label>
            ) : null}
            <div className="field">
              <span className="field__label">{t('تبدأ', 'Starts')}</span>
              <DateField
                withTime
                label={t('تبدأ', 'Starts')}
                value={v.startsAt}
                invalid={Boolean(fe.of('startsAt'))}
                describedBy="vpp-startsAt-error"
                onChange={(x) => {
                  fe.clear('startsAt');
                  // «تنتهي» تلحق «تبدأ» بأسبوع في النافذة الجديدة ما لم يغيّرها التاجر بيده
                  setForm({ ...form, v: { ...v, startsAt: x, ...(!form.id && !endTouched && x ? { endsAt: weekAfter(x) } : {}) } });
                }}
              />
              {errorOf('startsAt')}
            </div>
            <div className="field">
              <span className="field__label">{t('تنتهي', 'Ends')}</span>
              <DateField
                withTime
                label={t('تنتهي', 'Ends')}
                value={v.endsAt}
                invalid={backwards || Boolean(fe.of('endsAt'))}
                describedBy="vpp-endsAt-error"
                onChange={(x) => {
                  fe.clear('endsAt');
                  setEndTouched(true);
                  setForm({ ...form, v: { ...v, endsAt: x } });
                }}
              />
              {/* فحص الواجهة أثناء الاختيار تحت خانة النهاية نفسها، ثم خطأ الخادم */}
              {backwards ? (
                <p className="field__error" id="vpp-endsAt-error" role="alert">
                  {t('نهاية النافذة بعد بدايتها.', 'The popup must end after it starts.')}
                </p>
              ) : (
                errorOf('endsAt')
              )}
            </div>
          </div>
          <div className="vcp-actions">
            <button type="button" className="btn btn--primary" disabled={act.busy || !valid} onClick={save}>
              {form.id ? t('احفظ التعديل', 'Save changes') : t('أنشئ النافذة', 'Create popup')}
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => {
                setForm(null);
                fe.reset();
              }}
            >
              {t('إلغاء', 'Cancel')}
            </button>
          </div>
        </section>
      ) : null}

      {list.error ? (
        <Alert tone="danger">{list.error}</Alert>
      ) : !list.data ? null : list.items.length === 0 ? (
        <EmptyState icon="image" title={t('لا نوافذ بعد', 'No popups yet')}>
          {t('أنشئ نافذة لزوّار صفحة متجرك — عرض أو كوبون أو منتج جديد.', 'Create a popup for your shop page visitors — an offer, a coupon or a new product.')}
        </EmptyState>
      ) : (
        <section className="card card--flush">
          <div className="table-wrap" tabIndex={0} role="region" aria-label={t('نوافذ متجرك', 'Your popups')}>
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">{t('النافذة', 'Popup')}</th>
                  <th scope="col">{t('المدة', 'Period')}</th>
                  <th scope="col">{t('المشاهدات', 'Views')}</th>
                  <th scope="col">{t('الضغطات', 'Clicks')}</th>
                  <th scope="col">{t('الحالة', 'Status')}</th>
                  <th scope="col" className="end">
                    <span className="visually-hidden">{t('إجراءات', 'Actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.items.map((p) => (
                  <tr key={p.id}>
                    <td>{locale === 'en' && p.titleEn ? p.titleEn : p.titleAr}</td>
                    <td data-label={t('المدة', 'Period')} className="vcp-muted">
                      {p.startsAt ? when(p.startsAt, locale) : '—'} — {p.endsAt ? when(p.endsAt, locale) : '—'}
                    </td>
                    <td data-label={t('المشاهدات', 'Views')}>
                      <span className="num">{p.views}</span>
                    </td>
                    <td data-label={t('الضغطات', 'Clicks')}>
                      <span className="num">{p.clicks}</span>
                    </td>
                    <td data-label={t('الحالة', 'Status')}>
                      <span className={`badge ${STATUS[p.status].tone}`}>{t(STATUS[p.status].label, STATUS[p.status].en)}</span>
                    </td>
                    <td className="end" data-label="">
                      <span className="vcp-row-actions">
                        {!p.stoppedByAdmin && p.status !== 'ended' ? (
                          <button type="button" className="btn btn--secondary btn--sm" disabled={act.busy || suspended} onClick={() => edit(p)}>
                            {t('تعديل', 'Edit')}
                          </button>
                        ) : null}
                        {p.isActive && p.status !== 'ended' ? (
                          <button type="button" className="btn btn--ghost btn--sm" disabled={act.busy} onClick={() => void stop(p)}>
                            {t('إيقاف', 'Stop')}
                          </button>
                        ) : p.status === 'paused' ? (
                          <button type="button" className="btn btn--ghost btn--sm" disabled={act.busy || suspended} onClick={() => resume(p)}>
                            {t('تفعيل', 'Activate')}
                          </button>
                        ) : null}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <MoreButton list={list} />
        </section>
      )}
    </div>
  );
}
