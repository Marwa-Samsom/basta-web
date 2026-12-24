'use client';

import { useEffect, useState } from 'react';
import { DidYouMean } from '@/components/did-you-mean';
import { AdminHeader, Feedback, FieldError, Loading, MoreButton, SearchBox, invalidProps, sendFile, sendForm } from '@/components/admin';
import { Icon } from '@/components/icons';
import { useLocale, useT } from '@/components/locale';
import { ClearableInput, EmptyState } from '@/components/ui';
import { DateField } from '@/components/date-field';
import { api } from '@/lib/api';
import { media, useAction, useAdminData, useAdminList } from '@/lib/admin';
import { formatDate, isoToZonedInput, localized, nameIn, zonedInputToIso, type Locale } from '@/lib/i18n';
import { when } from '@/lib/orders';
import { useFieldErrors } from '@/lib/field-errors';
import { englishProblem } from '@/lib/english-required';
import { useUnsavedCheck } from '@/lib/unsaved';

type FormKey = 'nameAr' | 'nameEn' | 'placement' | 'startsAt' | 'endsAt' | 'couponId' | 'visitorPlacement' | 'visitorImage';
const FORM_KEYS: readonly string[] = ['nameAr', 'nameEn', 'placement', 'startsAt', 'endsAt', 'couponId'];
/** مسار الخادم ← خانة النموذج: نافذة الزوّار متداخلة في visitorPopup */
const formKeyOf = (path: string): FormKey | null =>
  path === 'visitorPopup.placement' ? 'visitorPlacement' : path === 'visitorPopup.imageKey' ? 'visitorImage' : FORM_KEYS.includes(path) ? (path as FormKey) : null;

type Status = 'live' | 'scheduled' | 'ended' | 'paused';

interface Campaign {
  id: string;
  nameAr: string;
  /** الاسم بالإنجليزية — إلزامي من 19 ديسمبر 2026 (حملة قديمة بلاه يُطلب عند أول حفظ) */
  nameEn?: string | null;
  placement: 'home_top' | 'home_middle';
  startsAt: string;
  endsAt: string;
  isActive: boolean;
  status: Status;
  productCount: number;
  couponId: string | null;
  couponCode: string | null;
  /** المربوط مفعّل وغير منتهٍ — null بلا كوبون */
  couponUsable: boolean | null;
  scope: { shops: number };
  /** «أعلن عنها بنافذة للزوّار» — null بلاها (21 نوفمبر 2026) */
  visitorPopup: { placement: 'home' | 'storefront'; imageKey: string | null; imageUrl: string | null } | null;
  /** «ادعُ المتاجر للمشاركة» */
  inviteVendors: boolean;
  /** متاجر شاركت بكوبون */
  participants: number;
}

interface Participant {
  joinedAt: string;
  shop: { id: string; nameAr: string; nameEn?: string | null; slug: string; status: string };
  coupon: { id: string; code: string; type: string; valueBps: number | null; valueMinorUnits: string | null; currency: string | null; usedCount: number; isActive: boolean; startsAt: string | null; endsAt: string | null };
}

interface CampaignProduct {
  id: string;
  nameAr: string;
  nameEn?: string | null;
  slug: string;
  status: string;
  isDeleted: boolean;
  shop: { nameAr: string; nameEn?: string | null; status?: string };
  visible?: boolean;
  thumbnail: string | null;
}

interface Detail extends Omit<Campaign, 'productCount' | 'scope' | 'participants'> {
  products: CampaignProduct[];
}

interface SearchHit {
  id: string;
  nameAr: string;
  nameEn?: string | null;
  slug: string;
  shop: { nameAr: string; nameEn?: string | null };
  thumbnail: string | null;
}

interface CouponOption {
  id: string;
  code: string;
  endsAt: string | null;
}

const MAX = 24;
const PLACEMENTS: Record<Campaign['placement'], string> = { home_top: 'أعلى الرئيسية', home_middle: 'منتصف الرئيسية' };
const PLACEMENTS_EN: Record<Campaign['placement'], string> = { home_top: 'Top of home page', home_middle: 'Middle of home page' };
const STATUS: Record<Status, { label: string; en: string; tone: string }> = {
  live: { label: 'جارية', en: 'Live', tone: 'badge--success' },
  scheduled: { label: 'مجدولة', en: 'Scheduled', tone: 'badge--info' },
  ended: { label: 'منتهية', en: 'Ended', tone: 'badge--pending' },
  paused: { label: 'موقوفة', en: 'Paused', tone: 'badge--warning' },
};
const FILTERS: { key: 'all' | Status; label: string; en: string }[] = [
  { key: 'all', label: 'الكل', en: 'All' },
  { key: 'live', label: 'جارية', en: 'Live' },
  { key: 'scheduled', label: 'مجدولة', en: 'Scheduled' },
  { key: 'ended', label: 'منتهية', en: 'Ended' },
  { key: 'paused', label: 'موقوفة', en: 'Paused' },
];

/** العدد العربي مع معدوده: واحد، مثنّى، جمع قلّة (3–10)، تمييز مفرد (11+) */
const counted = (n: number, one: string, two: string, few: string, many: string) =>
  n === 1 ? one : n === 2 ? two : n >= 3 && n <= 10 ? `${n} ${few}` : `${n} ${many}`;

const productsLabel = (n: number, locale: Locale = 'ar') =>
  locale === 'en'
    ? n === 0
      ? 'No products yet'
      : `${n} featured ${n === 1 ? 'product' : 'products'}`
    : n === 0
      ? 'بلا منتجات بعد'
      : counted(n, 'منتج مميّز واحد', 'منتجان مميّزان', 'منتجات مميّزة', 'منتجاً مميّزاً');

const scopeOf = (c: Campaign, locale: Locale = 'ar') => {
  if (c.productCount === 0) return '—';
  if (locale === 'en') return `${c.scope.shops} ${c.scope.shops === 1 ? 'shop' : 'shops'}`;
  return counted(c.scope.shops, 'متجر واحد', 'متجران', 'متاجر', 'متجراً');
};

const day = (iso: string, locale: Locale = 'ar') => formatDate(locale, iso, 'dayMonth');

/** قيمة خانة الوقت من لحظة ISO — بتوقيت المنصّة لا المتصفّح، كالعرض (10 ديسمبر 2026) */
const toLocalInput = (iso: string) => isoToZonedInput(iso);

const EMPTY = {
  nameAr: '',
  nameEn: '',
  placement: 'home_top' as Campaign['placement'],
  startsAt: '',
  endsAt: '',
  couponId: '',
  visitor: false,
  visitorPlacement: 'home' as 'home' | 'storefront',
  visitorImageKey: '',
  visitorImageUrl: '',
  invite: false,
};

/**
 * AD-17 — الحملات والمنتجات المميّزة. مدة وموضع في الرئيسية ومنتجات مرتّبة
 * يدوياً، وكوبون يُعلَن معها (يعمل بشروطه هو). الحملة لا تُحذف: تُوقف فتختفي
 * من الواجهة فوراً وتبقى في السجل.
 *
 * الحالة والبحث والصفحات من الخادم (3 نوفمبر 2026): كانت الحملات كلها تُجلب وتُصفّى هنا.
 */
export default function AdminCampaignsPage() {
  const t = useT();
  const locale = useLocale();
  const placements = localized(locale, PLACEMENTS, PLACEMENTS_EN);
  const [filter, setFilter] = useState<'all' | Status>('all');
  const [q, setQ] = useState('');
  const query = new URLSearchParams({ ...(filter !== 'all' ? { status: filter } : {}), ...(q.trim() ? { search: q.trim() } : {}) });
  const list = useAdminList<Campaign, { counts: Record<'all' | Status, number> }>(`/admin/campaigns?${query}`, (c) => c.id);
  const { data, error, forbidden, reload } = list;
  const act = useAction();
  // picked: رمز المختار ليبقى ظاهراً ولو خرج من نتائج البحث، وusable=false إن لم يعد صالحاً
  const [form, setFormState] = useState<{ id: string | null; couponId: string | null; picked: { code: string; usable: boolean } | null; v: typeof EMPTY } | null>(null);
  const fe = useFieldErrors<FormKey>();
  // كل تعديل يمرّ من هنا: يمحو خطأ الخانة التي تغيّرت، وفتح النموذج أو إغلاقه يبدأ بلا أخطاء
  const setForm = (next: typeof form) => {
    if (!next || !form || next.id !== form.id) fe.reset();
    else for (const k of Object.keys(next.v) as (keyof typeof EMPTY)[]) if (next.v[k] !== form.v[k]) fe.clear(k === 'visitorImageKey' || k === 'visitorImageUrl' ? 'visitorImage' : (k as FormKey));
    setFormState(next);
  };
  // «كوبون يُعلَن» بحثاً برمزه وأوّل عشرين — كانت كل الكوبونات المفعّلة قائمة واحدة (ACFG-039، 31 أكتوبر 2026)
  const [couponSearch, setCouponSearch] = useState('');
  const cq = new URLSearchParams(couponSearch.trim() ? { q: couponSearch.trim() } : {});
  const coupons = useAdminData<{ items: CouponOption[]; total: number; didYouMean?: string[] }>(form ? `/admin/campaigns/coupon-options?${cq}` : null);
  const [ordering, setOrdering] = useState<string | null>(null);
  const [joined, setJoined] = useState<string | null>(null);

  if (!data) return <Loading error={error} forbidden={forbidden} onRetry={reload} />;

  const shown = list.items;
  const none = data.counts.all === 0;

  const openNew = () => (setOrdering(null), setCouponSearch(''), setForm({ id: null, couponId: null, picked: null, v: EMPTY }));
  const openEdit = (c: Campaign) => (
    setOrdering(null),
    setCouponSearch(''),
    setForm({
      id: c.id,
      couponId: c.couponId,
      picked: c.couponId && c.couponCode ? { code: c.couponCode, usable: c.couponUsable !== false } : null,
      v: {
        nameAr: c.nameAr,
        nameEn: c.nameEn ?? '',
        placement: c.placement,
        startsAt: toLocalInput(c.startsAt),
        endsAt: toLocalInput(c.endsAt),
        couponId: c.couponId ?? '',
        visitor: !!c.visitorPopup,
        visitorPlacement: c.visitorPopup?.placement ?? 'home',
        visitorImageKey: c.visitorPopup?.imageKey ?? '',
        visitorImageUrl: c.visitorPopup?.imageUrl ?? '',
        invite: c.inviteVendors,
      },
    })
  );

  const save = () => {
    if (!form) return;
    const v = form.v;
    const body: Record<string, unknown> = {
      nameAr: v.nameAr.trim(),
      nameEn: v.nameEn.trim(),
      placement: v.placement,
      // بتوقيت المنصّة لا الجهاز — ما يُكتب هو ما يُعرض (10 ديسمبر 2026)
      startsAt: zonedInputToIso(v.startsAt),
      endsAt: zonedInputToIso(v.endsAt),
      // النافذتان بحالتهما في النموذج — الإزالة null والإيقاف false
      visitorPopup: v.visitor ? { placement: v.visitorPlacement, imageKey: v.visitorImageKey || null } : null,
      inviteVendors: v.invite,
    };
    // الكوبون يُرسل حين يتغيّر وحده — كوبون أُوقف بعد ربطه لا يمنع تعديل الاسم
    if (!form.id || (v.couponId || null) !== form.couponId) body['couponId'] = v.couponId || null;
    void act.run(async () => {
      // الاسم بالإنجليزية إلزامي (19 ديسمبر 2026) — يُمنع هنا كما يرفضه الخادم، والخطأ تحت خانته
      const problem = englishProblem('campaignName', v.nameAr, v.nameEn, t);
      if (problem) {
        fe.set('nameEn', problem);
        fe.focusFirst();
        throw new Error('');
      }
      await sendForm(fe, formKeyOf, t('تعذّر حفظ الحملة.', "Couldn't save the campaign."), () =>
        form.id ? api(`/admin/campaigns/${form.id}`, { method: 'PATCH', body }) : api('/admin/campaigns', { method: 'POST', body }),
      );
      setForm(null);
      reload();
    }, form.id ? t('حُفظت الحملة.', 'Campaign saved.') : t('أُنشئت الحملة — رتّب منتجاتها الآن.', 'Campaign created — now arrange its products.'));
  };

  const toggle = (c: Campaign) =>
    void act.run(
      async () => {
        await api(`/admin/campaigns/${c.id}`, { method: 'PATCH', body: { isActive: !c.isActive } });
        reload();
      },
      c.isActive
        ? t(`أُوقفت «${c.nameAr}» واختفت من الرئيسية.`, `“${nameIn('en', c)}” paused and removed from the home page.`)
        : t(`فُعِّلت «${c.nameAr}».`, `“${nameIn('en', c)}” activated.`),
    );

  const uploadPopupImage = (file: File) =>
    void act.run(async () => {
      const r = await sendFile(fe, 'visitorImage', () => api<{ imageKey: string; imageUrl: string }>('/admin/popups/image', { method: 'POST', file }));
      setFormState((f) => (f ? { ...f, v: { ...f.v, visitorImageKey: r.imageKey, visitorImageUrl: r.imageUrl } } : f));
    }, t('رُفعت صورة النافذة.', 'Popup image uploaded.'));

  const formValid = form && form.v.nameAr.trim().length >= 3 && form.v.startsAt && form.v.endsAt && new Date(form.v.endsAt) > new Date(form.v.startsAt);
  const current = ordering ? list.items.find((c) => c.id === ordering) : null;
  // النهاية قبل البداية: فحص حيّ تحت «تنتهي»
  const backwards = !!form && !!form.v.startsAt && !!form.v.endsAt && new Date(form.v.endsAt) <= new Date(form.v.startsAt);
  const err = (k: FormKey) => (k === 'endsAt' && backwards ? t('نهاية الحملة بعد بدايتها.', 'The campaign must end after it starts.') : fe.of(k));

  return (
    <div className="ac2-page">
      <AdminHeader
        title={t('الحملات والمنتجات المميّزة', 'Campaigns and featured products')}
        hint={t('مدة وموضع في الرئيسية ومنتجات مرتّبة يدوياً، وكوبون يُعلَن معها.', 'A period and a spot on the home page, hand-ordered products, and a coupon announced with them.')}
      />

      <div className="toolbar">
        <div className="tabs" role="tablist" aria-label={t('تصفية الحملات', 'Filter campaigns')}>
          {FILTERS.map((x) => (
            <button key={x.key} type="button" role="tab" className="tabs__tab" aria-selected={filter === x.key} onClick={() => setFilter(x.key)}>
              {t(x.label, x.en)}
              <span className="tabs__count">{data.counts[x.key]}</span>
            </button>
          ))}
        </div>
        <div className="toolbar__end">
          <label className="input-icon ac2-search">
            <Icon name="search" size={15} />
            <input
              type="search"
              className="field__control"
              placeholder={t('ابحث باسم الحملة', 'Search by campaign name')}
              aria-label={t('ابحث باسم الحملة', 'Search by campaign name')}
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
          <button type="button" className="btn btn--primary" aria-expanded={!!form && !form.id} onClick={() => (form && !form.id ? setForm(null) : openNew())}>
            <Icon name="plus" size={15} />
            {t('حملة جديدة', 'New campaign')}
          </button>
        </div>
      </div>

      <div className="alert alert--info ac2-callout">
        <Icon name="info" size={16} />
        <span>
          {t(
            'المنتجات المميّزة داخل كل حملة تُرتَّب يدوياً — افتح «رتّب المنتجات» لترتيبها بالأسهم أو بالسحب. الحملة الجارية تظهر في موضعها من الرئيسية حتى موعد انتهائها.',
            'Featured products in each campaign are ordered by hand — open “Arrange products” to order them with the arrows or by dragging. A live campaign shows in its spot on the home page until it ends.',
          )}
        </span>
      </div>

      <Feedback error={act.error} notice={act.notice} />

      {form ? (
        <section className="card" aria-label={form.id ? t('تحرير الحملة', 'Edit campaign') : t('حملة جديدة', 'New campaign')}>
          <h2 className="ac2-title">{form.id ? t('تحرير الحملة', 'Edit campaign') : t('حملة جديدة', 'New campaign')}</h2>
          <p className="ac2-hint">
            {t(
              'المدة والموضع والكوبون المُعلَن. المنتجات تُضاف وتُرتَّب بعد الحفظ من «رتّب المنتجات».',
              'The period, spot and announced coupon. Products are added and ordered after saving, from “Arrange products”.',
            )}
          </p>
          <div className="ac2-form">
            <label className="field ac2-form__wide">
              <span className="field__label">{t('اسم الحملة', 'Campaign name')}</span>
              <ClearableInput
                className="field__control"
                dir="rtl"
                lang="ar"
                maxLength={80}
                value={form.v.nameAr}
                onChange={(e) => setForm({ ...form, v: { ...form.v, nameAr: e.target.value } })}
                {...invalidProps('camp-name', err('nameAr'))}
              />
              <FieldError id="camp-name" message={err('nameAr')} />
            </label>
            <label className="field ac2-form__wide">
              <span className="field__label">
                {t('اسم الحملة بالإنجليزية *', 'Campaign name in English *')}
              </span>
              <ClearableInput
                className="field__control"
                dir="ltr"
                lang="en"
                maxLength={80}
                value={form.v.nameEn}
                onChange={(e) => {
                  fe.clear('nameEn');
                  setForm({ ...form, v: { ...form.v, nameEn: e.target.value } });
                }}
                aria-required
                {...invalidProps('camp-name-en', err('nameEn'))}
              />
              <FieldError id="camp-name-en" message={err('nameEn')} />
            </label>
            <label className="field">
              <span className="field__label">{t('الموضع', 'Spot')}</span>
              <select
                className="field__control"
                value={form.v.placement}
                onChange={(e) => setForm({ ...form, v: { ...form.v, placement: e.target.value as Campaign['placement'] } })}
                {...invalidProps('camp-placement', err('placement'))}
              >
                {Object.entries(placements).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <FieldError id="camp-placement" message={err('placement')} />
            </label>
            <div className="field">
              <span className="field__label">{t('تبدأ', 'Starts')}</span>
              <DateField
                withTime
                label={t('تبدأ', 'Starts')}
                value={form.v.startsAt}
                onChange={(v) => setForm({ ...form, v: { ...form.v, startsAt: v } })}
                invalid={Boolean(err('startsAt'))}
                describedBy="camp-starts-error"
              />
              <FieldError id="camp-starts" message={err('startsAt')} />
            </div>
            <div className="field">
              <span className="field__label">{t('تنتهي', 'Ends')}</span>
              <DateField
                withTime
                label={t('تنتهي', 'Ends')}
                value={form.v.endsAt}
                onChange={(v) => setForm({ ...form, v: { ...form.v, endsAt: v } })}
                invalid={Boolean(err('endsAt'))}
                describedBy="camp-ends-error"
              />
              <FieldError id="camp-ends" message={err('endsAt')} />
            </div>
            <div className="field ac2-form__wide">
              <span className="field__label" id="campaign-coupon">
                {t('كوبون يُعلَن (اختياري)', 'Announced coupon (optional)')}
              </span>
              <div className="ac2-pick">
                <SearchBox
                  value={couponSearch}
                  onChange={setCouponSearch}
                  placeholder={t('ابحث برمز الكوبون', 'Search by coupon code')}
                  label={t('ابحث عن كوبون', 'Search for a coupon')}
                  className="ac2-search"
                />
                <select
                  className="field__control"
                  aria-labelledby="campaign-coupon"
                  {...invalidProps('camp-coupon', err('couponId'))}
                  value={form.v.couponId}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      picked: e.target.value ? { code: e.target.selectedOptions[0]?.text ?? '', usable: true } : null,
                      v: { ...form.v, couponId: e.target.value },
                    })
                  }
                >
                  <option value="">{t('بلا كوبون', 'No coupon')}</option>
                  {/* المختار يبقى ظاهراً ولو خرج من نتائج البحث — وكوبون أُوقف بعد ربطه يُعلَّم ليُفهم الاختيار — قبل سطر النتائج كي لا يُقرأ «لا كوبون» فوقه */}
                  {form.v.couponId && form.picked && !(coupons.data?.items ?? []).some((c) => c.id === form.v.couponId) ? (
                    <option value={form.v.couponId}>{form.picked.usable ? form.picked.code : t(`${form.picked.code} (غير صالح الآن)`, `${form.picked.code} (not valid now)`)}</option>
                  ) : null}
                  {!coupons.data ? null : coupons.data.total === 0 ? (
                    <option disabled>{t('لا كوبون مفعّل بهذا الرمز', 'No active coupon with this code')}</option>
                  ) : coupons.data.total > coupons.data.items.length ? (
                    <option disabled>
                      {t(
                        `أوّل ${coupons.data.items.length} من ${coupons.data.total} — ضيّق بالبحث`,
                        `First ${coupons.data.items.length} of ${coupons.data.total} — search to narrow down`,
                      )}
                    </option>
                  ) : null}
                  {(coupons.data?.items ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code}
                    </option>
                  ))}
                </select>
              </div>
              {/* «هل تقصد…؟» حين لا كوبون مفعّل بالرمز (1 ديسمبر 2026) */}
              <DidYouMean names={coupons.data?.didYouMean} locale={locale} onPick={setCouponSearch} />
              <FieldError id="camp-coupon" message={err('couponId')} />
            </div>
          </div>
          <fieldset className="ac2-popups">
            <legend className="field__label">{t('النوافذ الإعلانية', 'Promotional popups')}</legend>
            <label className="ac2-check">
              <input type="checkbox" checked={form.v.visitor} onChange={(e) => setForm({ ...form, v: { ...form.v, visitor: e.target.checked } })} />
              <span>{t('أعلن عنها بنافذة للزوّار', 'Announce it with a popup for visitors')}</span>
            </label>
            {form.v.visitor ? (
              <div className="ac2-form">
                <label className="field">
                  <span className="field__label">{t('أين تظهر', 'Where it shows')}</span>
                  <select
                    className="field__control"
                    value={form.v.visitorPlacement}
                    onChange={(e) => setForm({ ...form, v: { ...form.v, visitorPlacement: e.target.value as 'home' | 'storefront' } })}
                    {...invalidProps('camp-visitor-placement', err('visitorPlacement'))}
                  >
                    <option value="home">{t('الرئيسية وحدها', 'Home page only')}</option>
                    <option value="storefront">{t('كل صفحات المتجر العامة', 'Every public storefront page')}</option>
                  </select>
                  <FieldError id="camp-visitor-placement" message={err('visitorPlacement')} />
                </label>
                <label className="field">
                  <span className="field__label">{t('صورة النافذة (اختيارية)', 'Popup image (optional)')}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="field__control"
                    onChange={(e) => e.target.files?.[0] && uploadPopupImage(e.target.files[0])}
                    {...invalidProps('camp-visitor-image', err('visitorImage'))}
                  />
                  <FieldError id="camp-visitor-image" message={err('visitorImage')} />
                </label>
                {form.v.visitorImageUrl ? (
                  <div className="field ac2-form__wide">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={media(form.v.visitorImageUrl) ?? ''} alt={t('معاينة صورة النافذة', 'Popup image preview')} className="ac2-preview-img" />
                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => setForm({ ...form, v: { ...form.v, visitorImageKey: '', visitorImageUrl: '' } })}>
                      {t('أزل الصورة', 'Remove image')}
                    </button>
                  </div>
                ) : null}
                <p className="ac2-hint ac2-form__wide">
                  {t(
                    'باسم الحملة وزرّ «شوف العروض» إلى صفحتها، بموعد الحملة نفسه، ومرة واحدة لكل زائر.',
                    'With the campaign name and a “See the offers” button to its page, on the campaign’s own dates, once per visitor.',
                  )}
                </p>
              </div>
            ) : null}
            <label className="ac2-check">
              <input type="checkbox" checked={form.v.invite} onChange={(e) => setForm({ ...form, v: { ...form.v, invite: e.target.checked } })} />
              <span>{t('ادعُ المتاجر للمشاركة', 'Invite shops to take part')}</span>
            </label>
            {form.v.invite ? (
              <p className="ac2-hint">
                {t(
                  'نافذة في لوحة كل متجر معتمد: «شارك بكوبون لمتجرك» — الكوبون على حساب المتجر، ويظهر في صفحة الحملة ما دامت جارية.',
                  'A popup in every approved shop’s dashboard: “Take part with a coupon for your shop” — the coupon is at the shop’s expense and shows on the campaign page while it runs.',
                )}
              </p>
            ) : null}
          </fieldset>
          <div className="ac2-form__actions">
            <button type="button" className="btn btn--primary" disabled={act.busy || !formValid} onClick={save}>
              {form.id ? t('احفظ التعديل', 'Save changes') : t('أنشئ الحملة', 'Create campaign')}
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => setForm(null)}>
              {t('إلغاء', 'Cancel')}
            </button>
          </div>
        </section>
      ) : null}

      {current ? <OrderPanel key={current.id} campaign={current} onClose={() => setOrdering(null)} onSaved={reload} /> : null}
      {joined ? <ParticipantsPanel key={joined} id={joined} campaign={list.items.find((c) => c.id === joined) ?? null} onClose={() => setJoined(null)} /> : null}

      {shown.length === 0 ? (
        <EmptyState suggest={<DidYouMean names={list.data?.didYouMean} locale={locale} onPick={setQ} />}
          icon="chart"
          title={none ? t('لا حملات بعد', 'No campaigns yet') : t('لا حملات بهذه التصفية', 'No campaigns match this filter')}
          actions={
            none ? (
              <button type="button" className="btn btn--primary btn--sm" onClick={openNew}>
                <Icon name="plus" size={14} />
                {t('حملة جديدة', 'New campaign')}
              </button>
            ) : (
              <button type="button" className="btn btn--secondary btn--sm" onClick={() => (setFilter('all'), setQ(''))}>
                {t('أزل التصفية', 'Clear filter')}
              </button>
            )
          }
        >
          {none
            ? t('أنشئ أول حملة: مدتها وموضعها في الرئيسية، ثم رتّب منتجاتها.', 'Create the first campaign: its period and spot on the home page, then arrange its products.')
            : t('جرّب تصفية أخرى أو أنشئ حملة.', 'Try another filter or create a campaign.')}
        </EmptyState>
      ) : (
        <div className="ac2-col">
          <div className="table-wrap" tabIndex={0} role="region" aria-label={t('الحملات', 'Campaigns')}>
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">{t('الحملة', 'Campaign')}</th>
                  <th scope="col">{t('المدة', 'Period')}</th>
                  <th scope="col">{t('النطاق', 'Reach')}</th>
                  <th scope="col">{t('الكوبون', 'Coupon')}</th>
                  <th scope="col">{t('الموضع', 'Spot')}</th>
                  <th scope="col">{t('الحالة', 'Status')}</th>
                  <th scope="col" className="end">
                    <span className="visually-hidden">{t('إجراء', 'Action')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((c) => (
                  <tr key={c.id} data-tone={ordering === c.id ? 'selected' : c.status === 'ended' ? 'muted' : undefined}>
                    <td>
                      <span className="ac2-cell">
                        <span className="ac2-cell__main">{nameIn(locale, c)}</span>
                        <span className="ac2-cell__sub">{productsLabel(c.productCount, locale)}</span>
                        {c.visitorPopup || c.inviteVendors ? (
                          <span className="ac2-cell__sub">
                            {[
                              c.visitorPopup ? (c.visitorPopup.placement === 'home' ? t('نافذة في الرئيسية', 'Home page popup') : t('نافذة في كل الصفحات', 'Popup on every page')) : null,
                              c.inviteVendors ? t('دعوة المتاجر', 'Shops invited') : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        ) : null}
                      </span>
                    </td>
                    <td className="ac2-muted-cell" data-label={t('المدة', 'Period')}>
                      <span title={`${when(c.startsAt, locale)} — ${when(c.endsAt, locale)}`}>
                        {day(c.startsAt, locale)} – {day(c.endsAt, locale)}
                      </span>
                    </td>
                    <td className="ac2-muted-cell" data-label={t('النطاق', 'Reach')}>
                      {scopeOf(c, locale)}
                    </td>
                    <td data-label={t('الكوبون', 'Coupon')}>{c.couponCode ? <span className="num ac2-campaign-code">{c.couponCode}</span> : <span className="ac2-faint">—</span>}</td>
                    <td className="ac2-muted-cell" data-label={t('الموضع', 'Spot')}>
                      {placements[c.placement] ?? c.placement}
                    </td>
                    <td data-label={t('الحالة', 'Status')}>
                      <span className={`badge ${STATUS[c.status].tone}`}>{t(STATUS[c.status].label, STATUS[c.status].en)}</span>
                    </td>
                    <td className="end" data-label="">
                      <span className="ac2-actions">
                        <button type="button" className="btn btn--secondary btn--sm" disabled={act.busy} onClick={() => openEdit(c)} aria-label={t(`حرّر ${c.nameAr}`, `Edit ${nameIn('en', c)}`)}>
                          {t('حرّر', 'Edit')}
                        </button>
                        {c.status !== 'ended' ? (
                          <button
                            type="button"
                            className="btn btn--secondary btn--sm"
                            disabled={act.busy}
                            onClick={() => toggle(c)}
                            aria-label={t(`${c.isActive ? 'أوقف' : 'فعّل'} ${c.nameAr}`, `${c.isActive ? 'Pause' : 'Activate'} ${nameIn('en', c)}`)}
                          >
                            {c.isActive ? t('أوقف', 'Pause') : t('فعّل', 'Activate')}
                          </button>
                        ) : null}
                        {c.inviteVendors || c.participants > 0 ? (
                          <button
                            type="button"
                            className="btn btn--secondary btn--sm"
                            aria-expanded={joined === c.id}
                            onClick={() => (setForm(null), setOrdering(null), setJoined(joined === c.id ? null : c.id))}
                            aria-label={t(`المتاجر المشاركة في ${c.nameAr}`, `Shops taking part in ${nameIn('en', c)}`)}
                          >
                            {t(`المشاركون (${c.participants})`, `Participants (${c.participants})`)}
                          </button>
                        ) : null}
                        <button
                          type="button"
                          className="btn btn--primary btn--sm"
                          aria-expanded={ordering === c.id}
                          onClick={() => (setForm(null), setJoined(null), setOrdering(ordering === c.id ? null : c.id))}
                          aria-label={t(`رتّب منتجات ${c.nameAr}`, `Arrange products of ${nameIn('en', c)}`)}
                        >
                          {t('رتّب المنتجات', 'Arrange products')}
                        </button>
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

/**
 * ترتيب منتجات الحملة: الأسهم للوحة المفاتيح وقارئ الشاشة، والسحب للفأرة.
 * التعديل محلي حتى «احفظ الترتيب» — يُستبدل كله في معاملة واحدة في الخادم.
 */
function OrderPanel({ campaign, onClose, onSaved }: { campaign: Campaign; onClose: () => void; onSaved: () => void }) {
  const t = useT();
  const locale = useLocale();
  const detail = useAdminData<Detail>(`/admin/campaigns/${campaign.id}`);
  const act = useAction();
  // المسوّدة المحلية؛ قبل أول تعديل هي ما في الخادم
  const [draft, setItems] = useState<CampaignProduct[] | null>(null);
  const [dirty, setDirty] = useState(false);
  // زرّا اللغة والعملة يسألان قبل إعادة تحميل تمحو ما لم يُحفظ (10 ديسمبر 2026)
  useUnsavedCheck(() => dirty);
  const [term, setTerm] = useState('');
  const [results, setResults] = useState<SearchHit[]>([]);
  const [drag, setDrag] = useState<number | null>(null);
  const [announce, setAnnounce] = useState('');

  // البحث بعد توقّف الكتابة — المنشور وحده، بالاسم أو المتجر
  useEffect(() => {
    let alive = true;
    const timer = window.setTimeout(() => {
      void api<SearchHit[]>(`/admin/campaigns/product-search${term.trim() ? `?q=${encodeURIComponent(term.trim())}` : ''}`)
        .then((r) => alive && setResults(r))
        .catch(() => alive && setResults([]));
    }, 250);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [term]);

  const items = draft ?? detail.data?.products ?? null;
  if (!items) return <Loading error={detail.error} forbidden={detail.forbidden} inline />;

  const update = (next: CampaignProduct[], message: string) => {
    setItems(next);
    setDirty(true);
    setAnnounce(message);
  };
  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length || from === to) return;
    const next = [...items];
    const [x] = next.splice(from, 1);
    next.splice(to, 0, x!);
    update(next, t(`${x!.nameAr}: الموضع ${to + 1} من ${next.length}`, `${nameIn(locale, x!)}: position ${to + 1} of ${next.length}`));
  };
  const ids = new Set(items.map((p) => p.id));
  const full = items.length >= MAX;

  const save = () =>
    void act.run(async () => {
      await api(`/admin/campaigns/${campaign.id}/products`, { method: 'PUT', body: { productIds: items.map((p) => p.id) } });
      setDirty(false);
      onSaved();
    }, t('حُفظ ترتيب المنتجات.', 'Product order saved.'));

  return (
    <section className="card card--flush" aria-labelledby="ac2-order-title">
      <header className="card__head ac2-order__head">
        <h2 id="ac2-order-title" className="ac2-title">
          {t(`منتجات «${campaign.nameAr}»`, `Products in “${nameIn('en', campaign)}”`)}
        </h2>
        <span className="ac2-hint">
          {t(`بالترتيب الظاهر في الرئيسية — حتى ${MAX} منتجاً منشوراً.`, `In the order shown on the home page — up to ${MAX} published products.`)}
        </span>
        <span className="ac2-end">
          <span className="num ac2-hint">
            {items.length} / {MAX}
          </span>
          <button type="button" className="icon-btn icon-btn--sm" onClick={onClose} aria-label={t('أغلق الترتيب', 'Close arranging')}>
            <Icon name="x" size={15} />
          </button>
        </span>
      </header>

      <span className="visually-hidden" role="status" aria-live="polite">
        {announce}
      </span>

      {items.length === 0 ? (
        <p className="ac2-section-empty">{t('لا منتجات في الحملة بعد — ابحث عن منتج منشور أدناه وأضفه.', 'No products in the campaign yet — search for a published product below and add it.')}</p>
      ) : (
        <ol className="ac2-rank">
          {items.map((p, i) => (
            <li
              key={p.id}
              className="ac2-rank__item ac2-order__item"
              draggable
              data-dragging={drag === i || undefined}
              onDragStart={() => setDrag(i)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (drag !== null) move(drag, i);
                setDrag(null);
              }}
              onDragEnd={() => setDrag(null)}
            >
              <Icon name="grip" size={15} className="ac2-order__grip" />
              <span className="ac2-rank__num">{i + 1}</span>
              {p.thumbnail ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={media(p.thumbnail) ?? ''} alt="" className="ac2-order__thumb" />
              ) : (
                <span className="ac2-order__thumb" aria-hidden />
              )}
              <span className="ac2-cell ac2-order__name">
                <span className="ac2-cell__main">{nameIn(locale, p)}</span>
                <span className="ac2-cell__sub">{nameIn(locale, p.shop)}</span>
              </span>
              {p.visible === false ? <span className="badge badge--warning">{t('مخفي من الواجهة', 'Hidden from the storefront')}</span> : null}
              <span className="ac2-order__btns">
                <button type="button" className="icon-btn icon-btn--sm" disabled={i === 0} onClick={() => move(i, i - 1)} aria-label={t(`انقل ${p.nameAr} أعلى`, `Move ${nameIn(locale, p)} up`)}>
                  <Icon name="chev-down" size={14} className="ac2-flip" />
                </button>
                <button type="button" className="icon-btn icon-btn--sm" disabled={i === items.length - 1} onClick={() => move(i, i + 1)} aria-label={t(`انقل ${p.nameAr} أسفل`, `Move ${nameIn(locale, p)} down`)}>
                  <Icon name="chev-down" size={14} />
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => update(items.filter((x) => x.id !== p.id), t(`أُزيل ${p.nameAr}`, `Removed ${nameIn(locale, p)}`))}
                  aria-label={t(`أزل ${p.nameAr}`, `Remove ${nameIn(locale, p)}`)}
                >
                  {t('إزالة', 'Remove')}
                </button>
              </span>
            </li>
          ))}
        </ol>
      )}

      <div className="card__body ac2-order__add">
        <label className="input-icon ac2-order__search">
          <Icon name="search" size={15} />
          <input
            type="search"
            className="field__control"
            placeholder={t('ابحث عن منتج منشور بالاسم أو المتجر', 'Search published products by name or shop')}
            aria-label={t('ابحث عن منتج منشور لإضافته', 'Search for a published product to add')}
            value={term}
            onChange={(e) => setTerm(e.target.value)}
          />
        </label>
        {results.filter((r) => !ids.has(r.id)).length === 0 ? (
          <p className="ac2-fine">
            {term.trim() ? t('لا منتجات منشورة مطابقة خارج الحملة.', 'No matching published products outside the campaign.') : t('لا منتجات منشورة أخرى.', 'No other published products.')}
          </p>
        ) : (
          <ul className="ac2-order__results" aria-label={t('نتائج البحث', 'Search results')}>
            {results
              .filter((r) => !ids.has(r.id))
              .map((r) => (
                <li key={r.id} className="ac2-order__result">
                  <span className="ac2-cell ac2-order__name">
                    <span className="ac2-cell__main">{nameIn(locale, r)}</span>
                    <span className="ac2-cell__sub">{nameIn(locale, r.shop)}</span>
                  </span>
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    disabled={full}
                    onClick={() =>
                      update(
                        [...items, { ...r, status: 'active', isDeleted: false, visible: true }],
                        t(`أُضيف ${r.nameAr} في الموضع ${items.length + 1}`, `Added ${nameIn(locale, r)} at position ${items.length + 1}`),
                      )
                    }
                    aria-label={t(`أضف ${r.nameAr}`, `Add ${nameIn(locale, r)}`)}
                  >
                    <Icon name="plus" size={14} />
                    {t('أضف', 'Add')}
                  </button>
                </li>
              ))}
          </ul>
        )}
        {full ? <p className="ac2-fine">{t(`بلغت الحملة ${MAX} منتجاً — أزل منتجاً لتضيف غيره.`, `The campaign has reached ${MAX} products — remove one to add another.`)}</p> : null}

        <Feedback error={act.error} notice={act.notice} />
        <div className="ac2-form__actions">
          <button type="button" className="btn btn--primary" disabled={act.busy || !dirty} onClick={save}>
            {t('احفظ الترتيب', 'Save order')}
          </button>
          {dirty ? <span className="ac2-hint">{t('تغييرات لم تُحفظ.', 'Unsaved changes.')}</span> : null}
        </div>
      </div>
    </section>
  );
}

/**
 * «المتاجر المشاركة» — كوبون كل متجر شارك من دعوة الحملة، بالأحدث وعشرين عشرين من الخادم
 * (21 نوفمبر 2026). خصم الكوبون على حساب متجره.
 */
function ParticipantsPanel({ id, campaign, onClose }: { id: string; campaign: Campaign | null; onClose: () => void }) {
  const t = useT();
  const locale = useLocale();
  const list = useAdminList<Participant>(`/admin/campaigns/${id}/participants`, (p) => p.coupon.id);
  const name = campaign ? nameIn(locale, campaign) : '';
  return (
    <section className="card card--flush" aria-labelledby="ac2-joined-title">
      <header className="card__head ac2-order__head">
        <h2 id="ac2-joined-title" className="ac2-title">
          {t(`المتاجر المشاركة في «${name}»`, `Shops taking part in “${name}”`)}
        </h2>
        <span className="ac2-hint">{t('كوبونات المتاجر من دعوة الحملة — على حساب كل متجر.', 'Shop coupons from the campaign invitation — each at its shop’s expense.')}</span>
        <span className="ac2-end">
          <button type="button" className="icon-btn icon-btn--sm" onClick={onClose} aria-label={t('أغلق المشاركين', 'Close participants')}>
            <Icon name="x" size={15} />
          </button>
        </span>
      </header>
      {!list.data ? (
        <Loading error={list.error} forbidden={list.forbidden} inline />
      ) : list.items.length === 0 ? (
        <p className="ac2-section-empty">{t('لم يشارك متجر بعد.', 'No shop has taken part yet.')}</p>
      ) : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('المتاجر المشاركة', 'Participating shops')}>
          <table className="table">
            <thead>
              <tr>
                <th scope="col">{t('المتجر', 'Shop')}</th>
                <th scope="col">{t('الكوبون', 'Coupon')}</th>
                <th scope="col">{t('الاستعمال', 'Usage')}</th>
                <th scope="col">{t('الصلاحية', 'Validity')}</th>
                <th scope="col">{t('شارك في', 'Joined')}</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((p) => (
                <tr key={p.coupon.id}>
                  <td>{nameIn(locale, p.shop)}</td>
                  <td data-label={t('الكوبون', 'Coupon')}>
                    <span className="num ac2-campaign-code">{p.coupon.code}</span>{' '}
                    {!p.coupon.isActive ? <span className="badge badge--pending">{t('موقوف', 'Deactivated')}</span> : null}
                  </td>
                  <td data-label={t('الاستعمال', 'Usage')}>
                    <span className="num">{p.coupon.usedCount}</span>
                  </td>
                  <td className="ac2-muted-cell" data-label={t('الصلاحية', 'Validity')}>
                    {p.coupon.startsAt ? when(p.coupon.startsAt, locale) : '—'} — {p.coupon.endsAt ? when(p.coupon.endsAt, locale) : '—'}
                  </td>
                  <td className="ac2-muted-cell" data-label={t('شارك في', 'Joined')}>
                    {when(p.joinedAt, locale)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <MoreButton list={list} />
    </section>
  );
}
