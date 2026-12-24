'use client';

import { useState } from 'react';
import { DidYouMean } from '@/components/did-you-mean';
import { AdminHeader, Feedback, FieldError, Loading, MoreButton, SearchBox, invalidProps, sendFile, sendForm } from '@/components/admin';
import { useConfirm } from '@/components/confirm';
import { DateField } from '@/components/date-field';
import { Icon } from '@/components/icons';
import { useLocale, useT } from '@/components/locale';
import { ClearableInput, EmptyState } from '@/components/ui';
import { api } from '@/lib/api';
import { media, useAction, useAdminList } from '@/lib/admin';
import { isoToZonedInput, nameIn, textIn, zonedInputToIso } from '@/lib/i18n';
import { when } from '@/lib/orders';
import { useFieldErrors } from '@/lib/field-errors';
import { englishProblem } from '@/lib/english-required';

type FormKey = 'titleAr' | 'bodyAr' | 'titleEn' | 'bodyEn' | 'imageKey' | 'ctaLabel' | 'ctaLabelEn' | 'ctaPath' | 'audience' | 'startsAt' | 'endsAt';
const FORM_KEYS: readonly FormKey[] = ['titleAr', 'bodyAr', 'titleEn', 'bodyEn', 'imageKey', 'ctaLabel', 'ctaLabelEn', 'ctaPath', 'audience', 'startsAt', 'endsAt'];

type Status = 'live' | 'scheduled' | 'ended' | 'paused' | 'stopped';
type Kind = 'admin_vendor' | 'store_visitor';

interface PopupRow {
  id: string;
  kind: Kind;
  titleAr: string;
  bodyAr: string | null;
  /**
   * بالإنجليزية — العنوان إلزامي، والنصّ والزرّ إن كُتبا بالعربية (19 ديسمبر 2026). إعلان رمز خصم العمولة
   * يكتبه الخادم من الرمز (3 ديسمبر 2026)
   */
  titleEn: string | null;
  bodyEn: string | null;
  imageKey: string | null;
  imageUrl: string | null;
  thumbUrl: string | null;
  ctaLabel: string | null;
  ctaLabelEn?: string | null;
  ctaPath: string | null;
  ctaKind: string | null;
  audience: 'approved' | 'approved_review' | null;
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
  status: Status;
  views: number;
  clicks: number;
  createdAt: string;
  shop: { id: string; nameAr: string; nameEn?: string | null; slug: string; status: string } | null;
  /** إعلان رمز خصم عمولة («أعلن عنه للمتاجر» في «العمولة») — يتوقف بإيقاف الرمز أو استنفاده */
  commissionCode?: { id: string; code: string } | null;
}

const STATUS: Record<Status, { label: string; en: string; tone: string }> = {
  live: { label: 'تظهر الآن', en: 'Showing now', tone: 'badge--success' },
  scheduled: { label: 'مجدولة', en: 'Scheduled', tone: 'badge--info' },
  ended: { label: 'منتهية', en: 'Ended', tone: 'badge--pending' },
  paused: { label: 'موقوفة', en: 'Stopped', tone: 'badge--warning' },
  stopped: { label: 'أوقفتها الإدارة', en: 'Stopped by admins', tone: 'badge--danger' },
};

const AUDIENCE = {
  approved: { label: 'المتاجر المعتمدة', en: 'Approved shops' },
  approved_review: { label: 'المعتمدة وقيد المراجعة', en: 'Approved and under-review shops' },
} as const;

/** روابط داخلية جاهزة للوحة المتجر — يكتب غيرها من شاء */
const QUICK_LINKS = [
  { path: '/vendor/finance', label: 'المحفظة', en: 'Wallet' },
  { path: '/vendor/coupons', label: 'الكوبونات', en: 'Coupons' },
  { path: '/vendor/products', label: 'المنتجات', en: 'Products' },
  { path: '/vendor/store', label: 'ملف المتجر', en: 'Shop profile' },
];

const EMPTY = { titleAr: '', bodyAr: '', titleEn: '', bodyEn: '', imageKey: '', imageUrl: '', ctaLabel: '', ctaLabelEn: '', ctaPath: '', audience: 'approved' as 'approved' | 'approved_review', startsAt: '', endsAt: '' };

/** قيمة خانة الوقت من لحظة ISO — بتوقيت المنصّة لا المتصفّح، كالعرض (10 ديسمبر 2026) */
const toLocalInput = (iso: string | null) => isoToZonedInput(iso);

/**
 * «الإعلانات» — 21 نوفمبر 2026. إعلان الإدارة يظهر نافذةً في لوحة كل متجر من جمهوره، مرة لكل
 * متجر (بعد الإغلاق أو الضغط لا يعود)، والإدارة ترى مشاهداته وضغطاته. و«نوافذ المتاجر» قائمة
 * نوافذ المتاجر لزوّارها باسم المتجر — الإدارة توقف أيّاً منها. القائمتان صفحات من الخادم.
 */
export default function AdminAnnouncementsPage() {
  const t = useT();
  const locale = useLocale();
  const ask = useConfirm();
  const [kind, setKind] = useState<Kind>('admin_vendor');
  const [q, setQ] = useState('');
  const query = new URLSearchParams({ kind, ...(q.trim() ? { search: q.trim() } : {}) });
  const list = useAdminList<PopupRow>(`/admin/popups?${query}`, (p) => p.id);
  const act = useAction();
  const [form, setFormState] = useState<{ id: string | null; v: typeof EMPTY } | null>(null);
  const fe = useFieldErrors<FormKey>();
  // فتح النموذج أو إغلاقه أو تبديله يبدأ بلا أخطاء خانات قديمة
  const setForm = (next: typeof form) => {
    fe.reset();
    setFormState(next);
  };
  /** تعديل خانة يمحو خطأها */
  const editField = (key: FormKey, patch: Partial<typeof EMPTY>) => {
    if (!form) return;
    fe.clear(key);
    setFormState({ ...form, v: { ...form.v, ...patch } });
  };

  if (!list.data) return <Loading error={list.error} forbidden={list.forbidden} onRetry={list.reload} />;

  const upload = (file: File) =>
    void act.run(async () => {
      const r = await sendFile(fe, 'imageKey', () => api<{ imageKey: string; imageUrl: string }>('/admin/popups/image', { method: 'POST', file }));
      setFormState((f) => (f ? { ...f, v: { ...f.v, imageKey: r.imageKey, imageUrl: r.imageUrl } } : f));
    }, t('رُفعت الصورة.', 'Image uploaded.'));

  const openNew = () => setForm({ id: null, v: EMPTY });
  const openEdit = (p: PopupRow) =>
    setForm({
      id: p.id,
      v: {
        titleAr: p.titleAr,
        bodyAr: p.bodyAr ?? '',
        titleEn: p.titleEn ?? '',
        bodyEn: p.bodyEn ?? '',
        imageKey: p.imageKey ?? '',
        imageUrl: p.imageUrl ?? '',
        ctaLabel: p.ctaLabel ?? '',
        ctaLabelEn: p.ctaLabelEn ?? '',
        ctaPath: p.ctaPath ?? '',
        audience: p.audience ?? 'approved',
        startsAt: toLocalInput(p.startsAt),
        endsAt: toLocalInput(p.endsAt),
      },
    });

  const save = () => {
    if (!form) return;
    const v = form.v;
    const body = {
      titleAr: v.titleAr.trim(),
      bodyAr: v.bodyAr.trim() || null,
      titleEn: v.titleEn.trim() || null,
      bodyEn: v.bodyEn.trim() || null,
      imageKey: v.imageKey || null,
      ctaLabel: v.ctaLabel.trim() || null,
      ctaLabelEn: v.ctaLabelEn.trim() || null,
      ctaPath: v.ctaPath.trim() || null,
      audience: v.audience,
      // بتوقيت المنصّة لا الجهاز — ما يُكتب هو ما يُعرض (10 ديسمبر 2026)
      startsAt: zonedInputToIso(v.startsAt),
      endsAt: zonedInputToIso(v.endsAt),
    };
    void act.run(async () => {
      // كل خانة عربية مكتوبة لها إنجليزيها (19 ديسمبر 2026) — يُمنع هنا كما يرفضه الخادم، والخطأ تحت خانة الإنجليزي
      const blocked = fe.replace({
        titleEn: englishProblem('popupTitle', v.titleAr, v.titleEn, t),
        bodyEn: englishProblem('popupBody', v.bodyAr, v.bodyEn, t),
        ctaLabelEn: englishProblem('popupCta', v.ctaLabel, v.ctaLabelEn, t),
      });
      if (blocked) {
        fe.focusFirst();
        throw new Error('');
      }
      await sendForm(fe, FORM_KEYS, t('تعذّر حفظ الإعلان.', "Couldn't save the announcement."), () =>
        form.id ? api(`/admin/popups/${form.id}`, { method: 'PATCH', body }) : api('/admin/popups', { method: 'POST', body }),
      );
      setForm(null);
      list.reload();
    }, form.id ? t('حُفظ الإعلان.', 'Announcement saved.') : t('نُشر الإعلان — يظهر في لوحات المتاجر بموعده.', 'Announcement published — it shows in shop dashboards on schedule.'));
  };

  const resume = (p: PopupRow) =>
    void act.run(async () => {
      await api(`/admin/popups/${p.id}`, { method: 'PATCH', body: { isActive: true } });
      list.reload();
    }, t(`فُعِّل «${p.titleAr}».`, `“${p.titleEn || p.titleAr}” activated.`));

  const stop = async (p: PopupRow) => {
    const sure = await ask({
      title: p.kind === 'store_visitor' ? t(`توقف نافذة ${p.shop?.nameAr ?? ''}؟`, `Stop ${p.shop ? nameIn('en', p.shop) : ''}’s popup?`) : t(`توقف «${p.titleAr}»؟`, `Stop “${p.titleEn || p.titleAr}”?`),
      body:
        p.kind === 'store_visitor'
          ? t('تختفي عن زوّار المتجر فوراً، ولا يعيدها المتجر — ينشئ غيرها إن شاء.', 'It disappears from the shop’s visitors at once, and the shop can’t bring it back — it can create another.')
          : t('لا يظهر الإعلان بعدها لمتجر لم يره بعد.', 'Shops that haven’t seen it yet won’t see it.'),
      confirmLabel: t('أوقف النافذة', 'Stop the popup'),
      danger: true,
    });
    if (!sure) return;
    void act.run(async () => {
      await api(`/admin/popups/${p.id}/stop`, { method: 'POST' });
      list.reload();
    }, t('أُوقفت النافذة.', 'Popup stopped.'));
  };

  const v = form?.v;
  const backwards = !!v?.startsAt && !!v.endsAt && new Date(v.endsAt) <= new Date(v.startsAt);
  const halfButton = !!v && !!v.ctaLabel.trim() !== !!v.ctaPath.trim();
  const valid = !!v && v.titleAr.trim().length >= 3 && !!v.startsAt && !!v.endsAt && !backwards && !halfButton;
  // فحص الواجهة الحيّ على خانته: النهاية قبل البداية تحت «ينتهي»، والزرّ الناقص تحت الخانة الفارغة
  const halfKey: FormKey | null = halfButton && v ? (v.ctaLabel.trim() ? 'ctaPath' : 'ctaLabel') : null;
  const err = (key: FormKey): string | undefined =>
    key === 'endsAt' && backwards
      ? t('نهاية النافذة بعد بدايتها.', 'The popup must end after it starts.')
      : key === halfKey
        ? t('للزرّ نصّ ورابط معاً — أو اتركهما فارغين.', 'The button needs both a text and a link — or leave both empty.')
        : fe.of(key);

  return (
    <div className="ac2-page">
      <AdminHeader
        title={t('الإعلانات', 'Announcements')}
        hint={t(
          'إعلان يظهر نافذةً في لوحة كل متجر مرة واحدة، ونوافذ المتاجر لزوّار صفحاتها.',
          'An announcement shown once as a popup in every shop’s dashboard, and the shops’ popups for their page visitors.',
        )}
      />

      <div className="toolbar">
        <div className="tabs" role="tablist" aria-label={t('نوع النوافذ', 'Popup type')}>
          <button type="button" role="tab" className="tabs__tab" aria-selected={kind === 'admin_vendor'} onClick={() => (setKind('admin_vendor'), setForm(null))}>
            {t('إعلانات للمتاجر', 'Announcements to shops')}
          </button>
          <button type="button" role="tab" className="tabs__tab" aria-selected={kind === 'store_visitor'} onClick={() => (setKind('store_visitor'), setForm(null))}>
            {t('نوافذ المتاجر', 'Shop popups')}
          </button>
        </div>
        <div className="toolbar__end">
          <SearchBox
            value={q}
            onChange={setQ}
            className="ac2-search"
            placeholder={kind === 'store_visitor' ? t('ابحث بالعنوان أو المتجر', 'Search by title or shop') : t('ابحث بعنوان الإعلان', 'Search by announcement title')}
            label={t('ابحث في النوافذ', 'Search popups')}
          />
          {kind === 'admin_vendor' ? (
            <button type="button" className="btn btn--primary" aria-expanded={!!form && !form.id} onClick={() => (form && !form.id ? setForm(null) : openNew())}>
              <Icon name="plus" size={15} />
              {t('إعلان جديد', 'New announcement')}
            </button>
          ) : null}
        </div>
      </div>

      <Feedback error={act.error} notice={act.notice} />

      {form && v ? (
        <section className="card" aria-label={form.id ? t('تحرير الإعلان', 'Edit announcement') : t('إعلان جديد', 'New announcement')}>
          <h2 className="ac2-title">{form.id ? t('تحرير الإعلان', 'Edit announcement') : t('إعلان جديد', 'New announcement')}</h2>
          <p className="ac2-hint">
            {t(
              'يظهر نافذةً في لوحة المتجر بعد ثانيتين من فتحها، مرة واحدة لكل متجر: بعد إغلاقه أو الضغط على زرّه لا يعود.',
              'It shows as a popup two seconds after a shop opens its dashboard, once per shop: after it’s closed or its button is pressed, it doesn’t come back.',
            )}
          </p>
          <div className="ac2-form">
            <label className="field ac2-form__wide">
              <span className="field__label">{t('العنوان', 'Title')}</span>
              <ClearableInput
                className="field__control"
                maxLength={80}
                value={v.titleAr}
                onChange={(e) => editField('titleAr', { titleAr: e.target.value })}
                {...invalidProps('ann-title', err('titleAr'))}
              />
              <FieldError id="ann-title" message={err('titleAr')} />
            </label>
            <label className="field ac2-form__wide">
              <span className="field__label">{t('العنوان بالإنجليزية *', 'Title in English *')}</span>
              <ClearableInput
                className="field__control"
                dir="ltr"
                lang="en"
                maxLength={80}
                value={v.titleEn}
                onChange={(e) => editField('titleEn', { titleEn: e.target.value })}
                aria-required
                {...invalidProps('ann-title-en', err('titleEn'))}
              />
              <FieldError id="ann-title-en" message={err('titleEn')} />
            </label>
            <label className="field ac2-form__wide">
              <span className="field__label">{t('النصّ (اختياري)', 'Text (optional)')}</span>
              <textarea
                className="field__control"
                rows={3}
                maxLength={500}
                value={v.bodyAr}
                onChange={(e) => editField('bodyAr', { bodyAr: e.target.value })}
                {...invalidProps('ann-body', err('bodyAr'))}
              />
              <FieldError id="ann-body" message={err('bodyAr')} />
            </label>
            <label className="field ac2-form__wide">
              {/* إلزامي ما دام النصّ العربي مكتوباً (19 ديسمبر 2026) */}
              <span className="field__label">{v.bodyAr.trim() ? t('النصّ بالإنجليزية *', 'Text in English *') : t('النصّ بالإنجليزية', 'Text in English')}</span>
              <textarea
                className="field__control"
                dir="ltr"
                lang="en"
                rows={3}
                maxLength={500}
                value={v.bodyEn}
                onChange={(e) => editField('bodyEn', { bodyEn: e.target.value })}
                aria-required={!!v.bodyAr.trim()}
                {...invalidProps('ann-body-en', err('bodyEn'))}
              />
              <FieldError id="ann-body-en" message={err('bodyEn')} />
            </label>
            <label className="field ac2-form__wide">
              <span className="field__label">{t('صورة (اختيارية، 400×200 بكسل على الأقل)', 'Image (optional, at least 400×200 pixels)')}</span>
              <input
                type="file"
                accept="image/*"
                className="field__control"
                onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
                {...invalidProps('ann-image', err('imageKey'))}
              />
              <FieldError id="ann-image" message={err('imageKey')} />
            </label>
            {v.imageUrl ? (
              <div className="field ac2-form__wide">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={media(v.imageUrl) ?? ''} alt={t('معاينة الصورة', 'Image preview')} className="ac2-preview-img" />
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => editField('imageKey', { imageKey: '', imageUrl: '' })}>
                  {t('أزل الصورة', 'Remove image')}
                </button>
              </div>
            ) : null}
            <label className="field">
              <span className="field__label">{t('نصّ الزرّ (اختياري)', 'Button text (optional)')}</span>
              <ClearableInput
                className="field__control"
                maxLength={30}
                value={v.ctaLabel}
                placeholder={t('افتح المحفظة', 'Open the wallet')}
                onChange={(e) => editField('ctaLabel', { ctaLabel: e.target.value })}
                {...invalidProps('ann-cta-label', err('ctaLabel'))}
              />
              <FieldError id="ann-cta-label" message={err('ctaLabel')} />
            </label>
            <label className="field">
              {/* إلزامي ما دام نصّ الزرّ العربي مكتوباً (19 ديسمبر 2026) */}
              <span className="field__label">{v.ctaLabel.trim() ? t('نصّ الزرّ بالإنجليزية *', 'Button text in English *') : t('نصّ الزرّ بالإنجليزية', 'Button text in English')}</span>
              <ClearableInput
                className="field__control"
                dir="ltr"
                lang="en"
                maxLength={30}
                value={v.ctaLabelEn}
                placeholder="Open the wallet"
                onChange={(e) => editField('ctaLabelEn', { ctaLabelEn: e.target.value })}
                aria-required={!!v.ctaLabel.trim()}
                {...invalidProps('ann-cta-label-en', err('ctaLabelEn'))}
              />
              <FieldError id="ann-cta-label-en" message={err('ctaLabelEn')} />
            </label>
            <label className="field">
              <span className="field__label">{t('رابط الزرّ (مسار داخلي)', 'Button link (internal path)')}</span>
              <input
                className="field__control num"
                dir="ltr"
                list="announcement-links"
                placeholder="/vendor/finance"
                value={v.ctaPath}
                onChange={(e) => editField('ctaPath', { ctaPath: e.target.value })}
                {...invalidProps('ann-cta-path', err('ctaPath'))}
              />
              <FieldError id="ann-cta-path" message={err('ctaPath')} />
              <datalist id="announcement-links">
                {QUICK_LINKS.map((l) => (
                  <option key={l.path} value={l.path}>
                    {t(l.label, l.en)}
                  </option>
                ))}
              </datalist>
            </label>
            <label className="field">
              <span className="field__label">{t('الجمهور', 'Audience')}</span>
              <select
                className="field__control"
                value={v.audience}
                onChange={(e) => editField('audience', { audience: e.target.value as typeof v.audience })}
                {...invalidProps('ann-audience', err('audience'))}
              >
                {(Object.keys(AUDIENCE) as (keyof typeof AUDIENCE)[]).map((k) => (
                  <option key={k} value={k}>
                    {t(AUDIENCE[k].label, AUDIENCE[k].en)}
                  </option>
                ))}
              </select>
              <FieldError id="ann-audience" message={err('audience')} />
            </label>
            <div className="field">
              <span className="field__label">{t('يبدأ', 'Starts')}</span>
              <DateField
                withTime
                label={t('يبدأ', 'Starts')}
                value={v.startsAt}
                onChange={(x) => editField('startsAt', { startsAt: x })}
                invalid={Boolean(err('startsAt'))}
                describedBy="ann-starts-error"
              />
              <FieldError id="ann-starts" message={err('startsAt')} />
            </div>
            <div className="field">
              <span className="field__label">{t('ينتهي', 'Ends')}</span>
              <DateField
                withTime
                label={t('ينتهي', 'Ends')}
                value={v.endsAt}
                onChange={(x) => editField('endsAt', { endsAt: x })}
                invalid={Boolean(err('endsAt'))}
                describedBy="ann-ends-error"
              />
              <FieldError id="ann-ends" message={err('endsAt')} />
            </div>
          </div>
          <div className="ac2-form__actions">
            <button type="button" className="btn btn--primary" disabled={act.busy || !valid} onClick={save}>
              {form.id ? t('احفظ التعديل', 'Save changes') : t('انشر الإعلان', 'Publish announcement')}
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => setForm(null)}>
              {t('إلغاء', 'Cancel')}
            </button>
          </div>
        </section>
      ) : null}

      {list.items.length === 0 ? (
        <EmptyState suggest={<DidYouMean names={list.data?.didYouMean} locale={locale} onPick={setQ} />}
          icon="bell"
          title={kind === 'admin_vendor' ? t('لا إعلانات بعد', 'No announcements yet') : t('لا نوافذ للمتاجر', 'No shop popups')}
        >
          {kind === 'admin_vendor'
            ? t('أنشئ إعلاناً يظهر في لوحات المتاجر — رابط المحفظة مثلاً.', 'Create an announcement for shop dashboards — a link to the wallet, for example.')
            : t('حين ينشئ متجر نافذة لزوّاره تظهر هنا، وتستطيع إيقافها.', 'When a shop creates a popup for its visitors it shows here, and you can stop it.')}
        </EmptyState>
      ) : (
        <div className="ac2-col">
          <div className="table-wrap" tabIndex={0} role="region" aria-label={kind === 'admin_vendor' ? t('الإعلانات', 'Announcements') : t('نوافذ المتاجر', 'Shop popups')}>
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">{t('النافذة', 'Popup')}</th>
                  {kind === 'store_visitor' ? <th scope="col">{t('المتجر', 'Shop')}</th> : <th scope="col">{t('الجمهور', 'Audience')}</th>}
                  <th scope="col">{t('المدة', 'Period')}</th>
                  <th scope="col">{t('المشاهدات', 'Views')}</th>
                  <th scope="col">{t('الضغطات', 'Clicks')}</th>
                  <th scope="col">{t('الحالة', 'Status')}</th>
                  <th scope="col" className="end">
                    <span className="visually-hidden">{t('إجراء', 'Action')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.items.map((p) => (
                  <tr key={p.id} data-tone={p.status === 'ended' || p.status === 'stopped' ? 'muted' : undefined}>
                    <td>
                      <span className="ac2-cell">
                        <span className="ac2-cell__main">{textIn(locale, p.titleAr, p.titleEn)}</span>
                        {p.commissionCode ? (
                          <span className="ac2-cell__sub">
                            <span className="badge badge--info">{t('مرتبط برمز خصم العمولة', 'Linked to a commission code')}</span>{' '}
                            <span className="num" dir="ltr">
                              {p.commissionCode.code}
                            </span>
                          </span>
                        ) : null}
                        <span className="ac2-cell__sub">{p.ctaLabel ? (
                            <>
                              <span data-ugc>{textIn(locale, p.ctaLabel, p.ctaLabelEn)}</span>
                              {p.ctaPath ? ` ${t('←', '→')} ${p.ctaPath}` : ''}
                            </>
                          ) : (
                            t('بلا زرّ', 'No button')
                          )}</span>
                      </span>
                    </td>
                    {kind === 'store_visitor' ? (
                      <td data-label={t('المتجر', 'Shop')}>{p.shop ? nameIn(locale, p.shop) : '—'}</td>
                    ) : (
                      <td className="ac2-muted-cell" data-label={t('الجمهور', 'Audience')}>
                        {p.audience ? t(AUDIENCE[p.audience].label, AUDIENCE[p.audience].en) : '—'}
                      </td>
                    )}
                    <td className="ac2-muted-cell" data-label={t('المدة', 'Period')}>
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
                      <span className="ac2-actions">
                        {kind === 'admin_vendor' ? (
                          <button type="button" className="btn btn--secondary btn--sm" disabled={act.busy} onClick={() => openEdit(p)} aria-label={t(`حرّر ${p.titleAr}`, `Edit ${p.titleEn || p.titleAr}`)}>
                            {t('حرّر', 'Edit')}
                          </button>
                        ) : null}
                        {p.isActive && p.status !== 'ended' ? (
                          <button type="button" className="btn btn--secondary btn--sm" disabled={act.busy} onClick={() => void stop(p)} aria-label={t(`أوقف ${p.titleAr}`, `Stop ${p.titleEn || p.titleAr}`)}>
                            {t('أوقف', 'Stop')}
                          </button>
                        ) : kind === 'admin_vendor' && p.status === 'paused' ? (
                          <button type="button" className="btn btn--secondary btn--sm" disabled={act.busy} onClick={() => resume(p)} aria-label={t(`فعّل ${p.titleAr}`, `Activate ${p.titleEn || p.titleAr}`)}>
                            {t('فعّل', 'Activate')}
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
        </div>
      )}
    </div>
  );
}
