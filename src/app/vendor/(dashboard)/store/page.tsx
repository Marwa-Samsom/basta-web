'use client';

import { useRef, useState } from 'react';
import { api, mediaUrl } from '@/lib/api';
import { useFieldErrors } from '@/lib/field-errors';
import { Alert, PageHead, Spinner, TextArea } from '@/components/ui';
import { Icon } from '@/components/icons';
import { useOnboarding, type Onboarding } from '@/lib/vendor';
import { useLocale, useT } from '@/components/locale';
import { ImageCropDialog, type CropKind } from '@/components/image-crop';
import { nameIn, textIn, type Translate } from '@/lib/i18n';
import { useUnsavedCheck } from '@/lib/unsaved';
import { englishPairError } from '@/lib/english-required';

const MAX = 2000;
/** حدود الخادم نفسها (vendors/infrastructure/store-images) — تُفحص هنا قبل القصّ لا بدلاً منه */
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];
const IMAGE_MAX_BYTES = 10 * 1024 * 1024;
const TEXT_KEYS = ['descriptionAr', 'descriptionEn', 'shippingPolicyAr', 'returnPolicyAr', 'shippingPolicyEn', 'returnPolicyEn'] as const;
type TextKey = (typeof TEXT_KEYS)[number];

/** كل خانة عربية وإنجليزيها ورسالة نقصه — رسائل الخادم نفسها (common/english-text.ts) */
const ENGLISH_PAIRS: readonly (readonly [TextKey, TextKey, readonly [string, string]])[] = [
  ['descriptionAr', 'descriptionEn', ['اكتب وصف المتجر بالإنجليزية.', 'Enter the shop description in English.']],
  ['shippingPolicyAr', 'shippingPolicyEn', ['اكتب سياسة الشحن بالإنجليزية.', 'Enter the shipping policy in English.']],
  ['returnPolicyAr', 'returnPolicyEn', ['اكتب سياسة الإرجاع بالإنجليزية.', 'Enter the return policy in English.']],
];

/**
 * VD-05 — ملف المتجر.
 *
 * الوصف والسياستان محتوى يقرؤه المشتري قبل أن يشتري، فالمعاينة بجانب الحقل
 * لا في صفحة أخرى: ما يُكتب هنا يظهر هناك.
 */
export default function StorePage() {
  const t = useT();
  const locale = useLocale();
  const { data, loading, missing, error, set } = useOnboarding();
  const [form, setForm] = useState<{
    descriptionAr: string;
    descriptionEn: string;
    shippingPolicyAr: string;
    returnPolicyAr: string;
    shippingPolicyEn: string;
    returnPolicyEn: string;
  } | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  /** الصورة المختارة في حوار القصّ، ونوعها */
  const [cropping, setCropping] = useState<{ kind: CropKind; file: File } | null>(null);
  const [imageBusy, setImageBusy] = useState<CropKind | null>(null);
  const [imageError, setImageError] = useState<{ kind: CropKind; message: string } | null>(null);
  // خطأ كل خانة تحتها بإطار أحمر، والشريط لما لا يخصّ خانة (1 ديسمبر 2026)
  const fe = useFieldErrors<TextKey>();

  /**
   * النموذج يُشتقّ من المحفوظ بلا تأثير ينسخه: النسخ داخل تأثير يعني تصييراً
   * ثانياً بعد كل تحميل، ويعني أيضاً أن أول تصيير يعرض حقولاً فارغة ثم تمتلئ.
   * `null` هنا تعني «لم يصل المحفوظ بعد»، وبوصوله يصير هو القيمة الأولى.
   */
  const values = form ?? {
    descriptionAr: data?.descriptionAr ?? '',
    descriptionEn: data?.descriptionEn ?? '',
    shippingPolicyAr: data?.shippingPolicyAr ?? '',
    returnPolicyAr: data?.returnPolicyAr ?? '',
    shippingPolicyEn: data?.shippingPolicyEn ?? '',
    returnPolicyEn: data?.returnPolicyEn ?? '',
  };
  // ما كُتب ولم يُحفظ يسأل عنه زرّا اللغة والعملة (10 ديسمبر 2026): النموذج مقابل آخر محفوظ — بعد الحفظ
  // يصير المحفوظ هو نفسه فلا يُسأل. والرجوع إلى الصفحة لا يمسّ form فلا يُكتب فوق ما يُكتب
  useUnsavedCheck(() => form !== null && TEXT_KEYS.some((k) => form[k] !== (data?.[k] ?? '')));

  // التحويل إلى التسجيل في useOnboarding نفسه، بعد الرسم
  if (missing) return null;
  if (loading && !data) {
    return (
      <div className="vo-store">
        <Spinner />
      </div>
    );
  }
  if (error || !data) {
    return (
      <div className="vo-store">
        <Alert tone="danger">{error ?? t('تعذّر تحميل ملف المتجر.', "Couldn't load the shop profile.")}</Alert>
      </div>
    );
  }

  async function save(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    setBusy(true);
    setFailure(null);
    fe.reset();
    // الفحص نفسه الذي في الخادم (common/english-text.ts) وبرسائله — يمنع الإرسال والخطأ تحت خانة الإنجليزي
    let blocked = false;
    for (const [ar, en, message] of ENGLISH_PAIRS) {
      const problem = englishPairError(values[ar], values[en], message);
      if (problem) {
        fe.set(en, t(...problem));
        blocked = true;
      }
    }
    if (blocked) {
      setBusy(false);
      fe.focusFirst();
      return;
    }
    try {
      set(await api<Onboarding>('/vendor/onboarding/profile', { method: 'PATCH', body: values }));
      setSaved(true);
    } catch (err) {
      setFailure(fe.fromApi(err, TEXT_KEYS, t('تعذّر حفظ ملف المتجر.', "Couldn't save the shop profile.")));
      fe.focusFirst();
    } finally {
      setBusy(false);
    }
  }

  const englishHint = t('إلزامي ما دام العربي مكتوباً — يراه الزائر بالإنجليزية.', 'Required whenever the Arabic is filled — visitors browsing in English see it.');
  const since = data.approvedAt ? new Date(data.approvedAt).getFullYear() : null;
  const logo = mediaUrl(data.logoUrl);
  const cover = mediaUrl(data.coverUrl);

  /** الملف المختار يُفحص بالحدود نفسها ثم يُفتح حوار القصّ؛ القبول النهائي للخادم */
  function pick(kind: CropKind, file: File | undefined): void {
    setImageError(null);
    if (!file) return;
    if (file.type && !IMAGE_TYPES.includes(file.type)) {
      setImageError({ kind, message: t('الصيغ المقبولة: JPEG و PNG و WebP و AVIF.', 'Accepted formats: JPEG, PNG, WebP and AVIF.') });
      return;
    }
    if (file.size > IMAGE_MAX_BYTES) {
      const size = (file.size / (1024 * 1024)).toFixed(1);
      setImageError({ kind, message: t(`الحجم ${size} م.ب والحد 10 م.ب.`, `The size is ${size} MB and the limit is 10 MB.`) });
      return;
    }
    setCropping({ kind, file });
  }

  async function uploadImage(kind: CropKind, file: File): Promise<void> {
    setCropping(null);
    setImageBusy(kind);
    setImageError(null);
    try {
      set(await api<Onboarding>(`/vendor/onboarding/images/${kind}`, { method: 'PUT', file }));
    } catch (err) {
      setImageError({ kind, message: err instanceof Error ? err.message : t('تعذّر رفع الصورة.', "Couldn't upload the image.") });
    } finally {
      setImageBusy(null);
    }
  }

  async function removeImage(kind: CropKind): Promise<void> {
    setImageBusy(kind);
    setImageError(null);
    try {
      set(await api<Onboarding>(`/vendor/onboarding/images/${kind}`, { method: 'DELETE' }));
    } catch (err) {
      setImageError({ kind, message: err instanceof Error ? err.message : t('تعذّرت إزالة الصورة.', "Couldn't remove the image.") });
    } finally {
      setImageBusy(null);
    }
  }

  return (
    <div className="vo-store">
      <PageHead
        title={t('ملف المتجر', 'Shop profile')}
        meta={<span className="num">basta.com/s/{data.slug}</span>}
        actions={
          <a className="btn btn--secondary" href={`/s/${data.slug}`} target="_blank" rel="noopener noreferrer">
            <Icon name="eye" size={16} />
            {t('عاين صفحة متجري', 'Preview my shop page')}
          </a>
        }
      />
      <p className="vo-store__lead">
        {t(
          'هذا ما يراه المشتري في صفحة متجرك، والمعاينة بجانب الحقول تتحدّث أثناء الكتابة.',
          'This is what buyers see on your shop page, and the preview next to the fields updates as you type.',
        )}
      </p>

      <div className="vo-store__grid">
        <form className="vo-col" onSubmit={save} noValidate>
          {failure ? <Alert tone="danger">{failure}</Alert> : null}
          {saved && !failure ? <Alert tone="success">{t('حُفظ ملف المتجر.', 'Shop profile saved.')}</Alert> : null}

          <section className="card" aria-labelledby="store-images">
            <h2 className="vo-side-title" id="store-images">
              {t('الشعار والغلاف', 'Logo and cover')}
            </h2>
            <div className="vo-brand">
              <BrandField
                kind="logo"
                t={t}
                url={logo}
                busy={imageBusy === 'logo'}
                error={imageError?.kind === 'logo' ? imageError.message : null}
                onPick={(file) => pick('logo', file)}
                onRemove={() => void removeImage('logo')}
              />
              <BrandField
                kind="cover"
                t={t}
                url={cover}
                busy={imageBusy === 'cover'}
                error={imageError?.kind === 'cover' ? imageError.message : null}
                onPick={(file) => pick('cover', file)}
                onRemove={() => void removeImage('cover')}
              />
            </div>
            <p className="card__hint">
              {t(
                'JPEG أو PNG أو WebP حتى 10 م.ب. تُحفظ الصورة فور تأكيد القصّ وتظهر في صفحة متجرك.',
                'JPEG, PNG or WebP up to 10 MB. The image is saved as soon as you confirm the crop and shows on your shop page.',
              )}
            </p>
          </section>

          <section className="card" aria-labelledby="store-texts">
            <h2 className="vo-side-title" id="store-texts">
              {t('الوصف والسياسات', 'Description and policies')}
            </h2>

            {/*
              كل خانة عربية وجنبها إنجليزيها في السطر نفسه (19 ديسمبر 2026): «كل خانة بدها كتابة عربي حط جنبها
              خانة اجبارية للانجليزي». الإنجليزي إلزامي ما دام العربي مكتوباً، ويراه زائر الموقع بالإنجليزية
            */}
            <div className="grid-2">
              <div className="vo-count" data-near={values.descriptionAr.length > MAX * 0.9}>
                <TextArea
                  label={t('الوصف بالعربية', 'Description in Arabic')}
                  dir="rtl"
                  lang="ar"
                  hint={`${values.descriptionAr.length} / ${MAX}`}
                  maxLength={MAX}
                  rows={3}
                  error={fe.of('descriptionAr')}
                  value={values.descriptionAr}
                  onChange={(e) => {
                    fe.clear('descriptionAr');
                    setForm({ ...values, descriptionAr: e.target.value });
                  }}
                />
              </div>
              <TextArea
                label={t('الوصف بالإنجليزية *', 'Description in English *')}
                hint={englishHint}
                aria-required={!!values.descriptionAr.trim()}
                dir="ltr"
                lang="en"
                maxLength={MAX}
                rows={3}
                error={fe.of('descriptionEn')}
                value={values.descriptionEn}
                onChange={(e) => {
                  fe.clear('descriptionEn');
                  setForm({ ...values, descriptionEn: e.target.value });
                }}
              />
            </div>

            <div className="grid-2">
              <TextArea
                label={t('سياسة الشحن', 'Shipping policy')}
                dir="rtl"
                lang="ar"
                maxLength={MAX}
                rows={2}
                error={fe.of('shippingPolicyAr')}
                value={values.shippingPolicyAr}
                onChange={(e) => {
                  fe.clear('shippingPolicyAr');
                  setForm({ ...values, shippingPolicyAr: e.target.value });
                }}
              />
              <TextArea
                label={t('سياسة الشحن بالإنجليزية *', 'Shipping policy in English *')}
                hint={englishHint}
                aria-required={!!values.shippingPolicyAr.trim()}
                dir="ltr"
                lang="en"
                maxLength={MAX}
                rows={2}
                error={fe.of('shippingPolicyEn')}
                value={values.shippingPolicyEn}
                onChange={(e) => {
                  fe.clear('shippingPolicyEn');
                  setForm({ ...values, shippingPolicyEn: e.target.value });
                }}
              />
            </div>

            <div className="grid-2">
              <TextArea
                label={t('سياسة الإرجاع', 'Return policy')}
                dir="rtl"
                lang="ar"
                maxLength={MAX}
                rows={2}
                error={fe.of('returnPolicyAr')}
                value={values.returnPolicyAr}
                onChange={(e) => {
                  fe.clear('returnPolicyAr');
                  setForm({ ...values, returnPolicyAr: e.target.value });
                }}
              />
              <TextArea
                label={t('سياسة الإرجاع بالإنجليزية *', 'Return policy in English *')}
                hint={englishHint}
                aria-required={!!values.returnPolicyAr.trim()}
                dir="ltr"
                lang="en"
                maxLength={MAX}
                rows={2}
                error={fe.of('returnPolicyEn')}
                value={values.returnPolicyEn}
                onChange={(e) => {
                  fe.clear('returnPolicyEn');
                  setForm({ ...values, returnPolicyEn: e.target.value });
                }}
              />
            </div>
            <p className="card__hint">
              {t(
                'تظهر السياستان للمشتري قبل الشراء وتقلّلان الأسئلة والنزاعات.',
                'Buyers see both policies before they buy, which cuts down on questions and disputes.',
              )}
            </p>

            <div className="vo-actions">
              <button className="btn btn--primary" type="submit" disabled={busy}>
                {busy ? <Icon name="spinner" size={16} className="vo-spin" /> : null}
                {busy ? t('جارٍ الحفظ…', 'Saving…') : t('حفظ الملف', 'Save profile')}
              </button>
            </div>
          </section>
        </form>

        <aside className="vo-preview" aria-label={t('معاينة صفحة المتجر', 'Shop page preview')}>
          <span className="vo-preview__eyebrow eyebrow">{t('معاينة حيّة', 'Live preview')}</span>
          <div className="vo-preview__card" data-density="comfortable">
            <div className="vo-preview__cover" aria-hidden data-filled={cover ? true : undefined}>
              {cover ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={cover} alt="" />
              ) : null}
            </div>
            <div className="vo-preview__body">
              <div className="vo-preview__ident">
                <span className="vo-preview__logo" aria-hidden data-filled={logo ? true : undefined}>
                  {logo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={logo} alt="" />
                  ) : (
                    <Icon name="store" size={26} />
                  )}
                </span>
                <div className="vo-preview__meta">
                  <span className="vo-preview__title">
                    <span className="vo-preview__name">{nameIn(locale, data)}</span>
                    {data.status === 'approved' ? (
                      <span className="badge badge--success">
                        <Icon name="shield" size={12} />
                        {t('موثّق', 'Verified')}
                      </span>
                    ) : null}
                  </span>
                  <span className="vo-preview__sub">
                    {data.nameEn ? <bdi lang={locale === 'en' ? 'ar' : 'en'}>{locale === 'en' ? data.nameAr : data.nameEn}</bdi> : null}
                    {data.nameEn ? ' · ' : ''}
                    {since ? (
                      <>
                        {t(`على بسطة منذ ${since}`, `On Basta since ${since}`)} ·{' '}
                      </>
                    ) : null}
                    {t('عملة المتجر', 'Shop currency')} <span className="num">{data.settlementCurrency}</span>
                  </span>
                </div>
              </div>

              <p className="vo-preview__desc" data-empty={!textIn(locale, values.descriptionAr, values.descriptionEn) || undefined}>
                {textIn(locale, values.descriptionAr, values.descriptionEn) ||
                  t(
                    'أضف وصفاً عربياً ليعرف المشتري ماذا تبيع ومن أين تشحن.',
                    'Add a description so buyers know what you sell and where you ship from.',
                  )}
              </p>

              <div className="vo-preview__policies">
                <p className="vo-preview__policy" data-empty={!textIn(locale, values.shippingPolicyAr, values.shippingPolicyEn) || undefined}>
                  <Icon name="package" size={14} />
                  <span>
                    <span className="visually-hidden">{t('الشحن: ', 'Shipping: ')}</span>
                    {textIn(locale, values.shippingPolicyAr, values.shippingPolicyEn) || t('لم تُكتب سياسة شحن.', 'No shipping policy written.')}
                  </span>
                </p>
                <p className="vo-preview__policy" data-empty={!textIn(locale, values.returnPolicyAr, values.returnPolicyEn) || undefined}>
                  <Icon name="refresh" size={14} />
                  <span>
                    <span className="visually-hidden">{t('الإرجاع: ', 'Returns: ')}</span>
                    {textIn(locale, values.returnPolicyAr, values.returnPolicyEn) || t('لم تُكتب سياسة إرجاع.', 'No return policy written.')}
                  </span>
                </p>
              </div>
            </div>
          </div>
          <p className="vo-preview__foot">{t('هكذا يظهر رأس صفحة متجرك للمشترين.', 'This is how the top of your shop page looks to buyers.')}</p>
        </aside>
      </div>

      <ImageCropDialog
        file={cropping?.file ?? null}
        kind={cropping?.kind ?? 'logo'}
        onCancel={() => setCropping(null)}
        onConfirm={(file) => {
          if (cropping) void uploadImage(cropping.kind, file);
        }}
      />
    </div>
  );
}

/** حقل الشعار (مربّع) أو الغلاف (عريض): المعاينة والرفع والاستبدال والإزالة */
function BrandField({
  kind,
  t,
  url,
  busy,
  error,
  onPick,
  onRemove,
}: {
  kind: CropKind;
  t: Translate;
  url: string | null;
  busy: boolean;
  error: string | null;
  onPick: (file: File | undefined) => void;
  onRemove: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const label = kind === 'logo' ? t('الشعار', 'Logo') : t('الغلاف', 'Cover');
  const id = `store-${kind}`;
  return (
    <div className="vo-brand__field" data-kind={kind}>
      <span className="vo-brand__label" id={`${id}-label`}>
        {label}
        <span className="vo-brand__ratio num" dir="ltr">
          {kind === 'logo' ? '1:1' : '16:5'}
        </span>
      </span>
      <div className={`vo-brand__box${error ? ' field-invalid' : ''}`} data-filled={url ? true : undefined}>
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt={kind === 'logo' ? t('شعار المتجر', 'Shop logo') : t('غلاف المتجر', 'Shop cover')} />
        ) : (
          <Icon name="image" size={kind === 'logo' ? 24 : 28} />
        )}
      </div>
      <div className="vo-brand__actions">
        <input
          ref={input}
          id={id}
          type="file"
          accept={IMAGE_TYPES.join(',')}
          className="visually-hidden"
          aria-labelledby={`${id}-label`}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          disabled={busy}
          onChange={(e) => {
            onPick(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <button type="button" className="btn btn--secondary btn--sm" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? <Icon name="spinner" size={14} className="vo-spin" /> : <Icon name="upload" size={14} />}
          {url
            ? kind === 'logo'
              ? t('استبدل الشعار', 'Replace logo')
              : t('استبدل الغلاف', 'Replace cover')
            : kind === 'logo'
              ? t('ارفع الشعار', 'Upload logo')
              : t('ارفع الغلاف', 'Upload cover')}
        </button>
        {url ? (
          <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={onRemove}>
            <Icon name="trash" size={14} />
            {kind === 'logo' ? t('أزل الشعار', 'Remove logo') : t('أزل الغلاف', 'Remove cover')}
          </button>
        ) : null}
      </div>
      {error ? (
        <p className="vo-brand__error" id={`${id}-error`} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
