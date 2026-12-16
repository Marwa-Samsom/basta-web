'use client';

import '@/styles/screens/vendor-coupons.css';
import { useSearchParams } from 'next/navigation';
import { Suspense, useRef, useState } from 'react';
import { Alert, ClearableInput, EmptyState, MoreButton, PageHead } from '@/components/ui';
import { useConfirm } from '@/components/confirm';
import { DateField } from '@/components/date-field';
import { Icon } from '@/components/icons';
import { useLocale, useT } from '@/components/locale';
import { api } from '@/lib/api';
import { useFieldErrors } from '@/lib/field-errors';
import { isoToZonedInput, nameIn, zonedInputToIso } from '@/lib/i18n';
import { pct, useAction, useAdminData, useAdminList } from '@/lib/admin';
import { minorUnitDigits, parseAmount, toMinor } from '@/lib/money';
import { money, when } from '@/lib/orders';
import { useOnboarding } from '@/lib/vendor';
import { useUnsavedCheck } from '@/lib/unsaved';

type State = 'active' | 'scheduled' | 'ending' | 'expired' | 'off';
type CouponType = 'percent' | 'fixed' | 'free_shipping';

interface VendorCoupon {
  id: string;
  code: string;
  type: CouponType;
  valueBps: number | null;
  valueMinorUnits: string | null;
  maxDiscountMinorUnits: string | null;
  minOrderMinorUnits: string | null;
  currency: string | null;
  usageLimitTotal: number | null;
  usageLimitPerUser: number | null;
  usedCount: number;
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
  editable: boolean;
  state: State;
  /** الحملة التي يشارك فيها الكوبون — من دعوتها (21 نوفمبر 2026) */
  campaign: { id: string; nameAr: string; nameEn?: string | null; startsAt: string; endsAt: string } | null;
}

/** حملة تدعو المتاجر الآن — joined: لمتجرك كوبون فيها */
interface OpenCampaign {
  id: string;
  nameAr: string;
  nameEn?: string | null;
  startsAt: string;
  endsAt: string;
  joined: boolean;
}

const STATE: Record<State, { label: string; en: string; tone: string }> = {
  active: { label: 'فعّال', en: 'Active', tone: 'badge--success' },
  scheduled: { label: 'مجدول', en: 'Scheduled', tone: 'badge--info' },
  ending: { label: 'قارب النفاد', en: 'Running out', tone: 'badge--warning' },
  expired: { label: 'منتهٍ', en: 'Expired', tone: 'badge--pending' },
  off: { label: 'موقوف', en: 'Deactivated', tone: 'badge--pending' },
};

const FILTERS: { key: 'all' | State; label: string; en: string }[] = [
  { key: 'all', label: 'الكل', en: 'All' },
  { key: 'active', label: 'فعّال', en: 'Active' },
  { key: 'scheduled', label: 'مجدول', en: 'Scheduled' },
  { key: 'ending', label: 'قارب النفاد', en: 'Running out' },
  { key: 'expired', label: 'منتهٍ', en: 'Expired' },
  { key: 'off', label: 'موقوف', en: 'Deactivated' },
];

const TYPES: Record<CouponType, { label: string; en: string }> = {
  percent: { label: 'نسبة', en: 'Percentage' },
  fixed: { label: 'مبلغ ثابت', en: 'Fixed amount' },
  free_shipping: { label: 'شحن مجاني', en: 'Free shipping' },
};

const EMPTY = { code: '', type: 'percent' as CouponType, percent: '10', amount: '', maxDiscount: '', minOrder: '', limitTotal: '', limitPerUser: '1', startsAt: '', endsAt: '', campaignId: '' };
type Form = typeof EMPTY;
type FormKey = keyof Form;

/** مسار حقل الخادم ← خانة النموذج: القيمة بالوحدات الصغرى أو بنقاط الأساس، والخانة بما يكتبه التاجر */
const SERVER_FIELD: Record<string, FormKey> = {
  code: 'code',
  type: 'type',
  valueBps: 'percent',
  valueMinorUnits: 'amount',
  maxDiscountMinorUnits: 'maxDiscount',
  minOrderMinorUnits: 'minOrder',
  usageLimitTotal: 'limitTotal',
  usageLimitPerUser: 'limitPerUser',
  startsAt: 'startsAt',
  endsAt: 'endsAt',
  campaignId: 'campaignId',
};

/**
 * «12.5» ← 12500 بخانات العملة، بلا عدد عشري في الطريق (ADR-001). القراءة بقاعدة الخادم من lib/money
 * (10 ديسمبر 2026): كانت «12,50» تُقرأ هنا كسراً و«1,250» تُرفض، والخادم والمحرّر بعكسها
 */
function minorOf(input: string, currency: string): string | null {
  const v = toMinor(input, currency);
  return v !== null && v > 0n ? v.toString() : null;
}

/** سبب رفض المبلغ تحت خانته قبل الإرسال — الفاصلة والخانات العشرية والحدّ بكلماتها */
function amountProblem(input: string, currency: string, t: (ar: string, en: string) => string): string | undefined {
  if (!input.trim()) return undefined;
  const parsed = parseAmount(input, currency);
  if (!parsed.ok) {
    if (parsed.error === 'comma') return t('الفاصلة تفصل الآلاف فقط — اكتب الكسر بنقطة، مثل 12.50.', 'Commas only separate thousands — write decimals with a dot, e.g. 12.50.');
    if (parsed.error === 'max') return t('أقصى مبلغ 9,999,999.', 'The maximum amount is 9,999,999.');
    if (parsed.error === 'decimals') {
      const d = minorUnitDigits(currency);
      return t(`${currency} يقبل ${d} خانة عشرية على الأكثر.`, `${currency} allows at most ${d} decimal places.`);
    }
    return t('اكتب مبلغاً صحيحاً، مثل 12.50.', 'Enter a valid amount, e.g. 12.50.');
  }
  return undefined;
}
const fromMinor = (minor: string | null, currency: string) => (minor ? (Number(minor) / 10 ** minorUnitDigits(currency)).toFixed(minorUnitDigits(currency)) : '');
/** ISO ← قيمة خانة التاريخ بالوقت المحلي `YYYY-MM-DDTHH:mm` */
const toLocalField = (iso: string | null) => isoToZonedInput(iso);

/**
 * «الكوبونات» في لوحة المتجر — قرار صاحب المشروع 19 نوفمبر 2026.
 *
 * المتجر ينشئ كوبونات لمشتريه، تنطبق على منتجاته وحدها، وخصمها كله على حسابه؛ وعمولة المنصة على
 * السعر الأصلي قبل الخصم. يتعدّل الكوبون حتى أول استعمال، وبعده يُوقف فقط. القائمة صفحات من الخادم
 * بـ«المزيد»، والحالة محسوبة هناك.
 */
export default function VendorCouponsPage() {
  // useSearchParams يحتاج حدّ Suspense في صفحة تُبنى مسبقاً
  return (
    <Suspense>
      <CouponsScreen />
    </Suspense>
  );
}

/**
 * «شارك» في دعوة الحملة يفتح هذه الصفحة بـ ?campaign=<الحملة>: نموذج كوبون جديد والحملة مختارة فيه.
 * صلاحية كوبون الحملة داخل موعدها — الفارغة تأخذ موعد الحملة (الخادم).
 */
function CouponsScreen() {
  const t = useT();
  const invited = useSearchParams().get('campaign') ?? '';
  const locale = useLocale();
  const ask = useConfirm();
  const act = useAction();
  const { data: shop } = useOnboarding();
  const currency = shop?.settlementCurrency ?? 'JOD';
  const [filter, setFilter] = useState<'all' | State>('all');
  const [f, setF] = useState<Form>(() => (invited ? { ...EMPTY, campaignId: invited } : EMPTY));
  const [open, setOpen] = useState(!!invited);
  const campaigns = useAdminData<{ items: OpenCampaign[] }>('/vendor/coupons/campaigns');
  const [editing, setEditing] = useState<string | null>(null);
  // خطأ كل خانة تحتها بإطار أحمر، والشريط لما لا يخصّ خانة (1 ديسمبر 2026)
  const fe = useFieldErrors<FormKey>();
  /** يغيّر الخانة ويمحو خطأها */
  /** كُتب في النموذج المفتوح ما لم يُحفظ — زرّا اللغة والعملة يسألان قبل إعادة التحميل (10 ديسمبر 2026) */
  const touched = useRef(false);
  useUnsavedCheck(() => open && touched.current);
  const put = (k: FormKey, v: string) => {
    fe.clear(k);
    touched.current = true;
    setF((x) => ({ ...x, [k]: v }));
  };
  /** خصائص الخطأ على الخانة الخام، وسببه تحتها */
  const invalid = (k: FormKey) => ({ 'aria-invalid': fe.of(k) ? true : undefined, 'aria-describedby': fe.of(k) ? `vcp-${k}-error` : undefined });
  const errorOf = (k: FormKey) =>
    fe.of(k) ? (
      <p className="field__error" id={`vcp-${k}-error`} role="alert">
        {fe.of(k)}
      </p>
    ) : null;
  // حملة الرابط (أو المختارة) لم تعد مفتوحة — انتهت والصفحة مفتوحة. كانت تبقى مختارة وخانتها مخفية، فيرفضها
  // الخادم وخطؤه تحت خانة لا تظهر — «أنشئ الكوبون» لا يفعل شيئاً. الآن: تنبيه ظاهر، والإنشاء موقوف حتى تُمدَّد
  // الحملة أو يختار التاجر «أنشئه بلا حملة» بنفسه — لا يتحوّل كوبون الحملة عادياً بصمت (1 ديسمبر)
  const campaignGone =
    !editing && !!f.campaignId && !!campaigns.data && !campaigns.data.items.some((c) => c.id === f.campaignId && !c.joined);
  /** الحملة التي يُرسل بها الكوبون — لا شيء إن لم تعد مفتوحة */
  const campaignId = !editing && f.campaignId && !campaignGone ? f.campaignId : '';
  const query = new URLSearchParams(filter !== 'all' ? { state: filter } : {});
  const list = useAdminList<VendorCoupon, { counts: Record<'all' | State, number> }>(`/vendor/coupons?${query}`, (c) => c.id);
  const suspended = shop?.status === 'suspended' || shop?.status === 'banned';

  const body = () => ({
    code: f.code.trim().toUpperCase(),
    type: f.type,
    ...(f.type === 'percent' ? { valueBps: Math.round(Number(f.percent) * 100) } : {}),
    ...(f.type === 'fixed' ? { valueMinorUnits: minorOf(f.amount, currency) } : {}),
    ...(f.type === 'percent' && f.maxDiscount ? { maxDiscountMinorUnits: minorOf(f.maxDiscount, currency) } : {}),
    ...(f.minOrder ? { minOrderMinorUnits: minorOf(f.minOrder, currency) } : {}),
    ...(f.limitTotal ? { usageLimitTotal: Number(f.limitTotal) } : {}),
    ...(f.limitPerUser ? { usageLimitPerUser: Number(f.limitPerUser) } : {}),
    // الخانتان بتوقيت المنصّة لا الجهاز — ما يُكتب هو ما يُعرض (10 ديسمبر 2026)
    ...(f.startsAt ? { startsAt: zonedInputToIso(f.startsAt) } : {}),
    ...(f.endsAt ? { endsAt: zonedInputToIso(f.endsAt) } : {}),
    ...(campaignId ? { campaignId } : {}),
  });

  const close = () => {
    setOpen(false);
    setEditing(null);
    setF(EMPTY);
    fe.reset();
    touched.current = false;
  };

  const save = () =>
    act.run(
      async () => {
        fe.reset();
        // مبلغ لا تقبله العملة يُقال تحت خانته قبل الإرسال، لا يُرسل null بصمت (10 ديسمبر 2026)
        const amountErrors = {
          amount: f.type === 'fixed' ? amountProblem(f.amount, currency, t) : undefined,
          maxDiscount: f.type === 'percent' ? amountProblem(f.maxDiscount, currency, t) : undefined,
          minOrder: amountProblem(f.minOrder, currency, t),
        };
        if (fe.replace(amountErrors)) {
          fe.focusFirst();
          throw new Error('');
        }
        try {
          if (editing) await api(`/vendor/coupons/${editing}`, { method: 'PUT', body: body() });
          else await api('/vendor/coupons', { method: 'POST', body: body() });
        } catch (err) {
          // ما يخصّ خانة يظهر تحتها؛ والباقي للشريط. رسالة فارغة = كل شيء على خانته فلا شريط ولا «حُفظ»
          const banner = fe.fromApi(err, (path) => SERVER_FIELD[path] ?? null, t('تعذّر حفظ الكوبون.', "Couldn't save the coupon."));
          fe.focusFirst();
          throw new Error(banner ?? '');
        }
        close();
        list.reload();
        campaigns.reload();
      },
      editing ? t('حُفظ الكوبون.', 'Coupon saved.') : t(`أُنشئ الكوبون ${f.code.trim().toUpperCase()}.`, `Coupon ${f.code.trim().toUpperCase()} created.`),
    );

  const edit = (c: VendorCoupon) => {
    const cur = c.currency ?? currency;
    setF({
      code: c.code,
      type: c.type,
      percent: c.valueBps ? String(c.valueBps / 100) : '',
      amount: fromMinor(c.valueMinorUnits, cur),
      maxDiscount: fromMinor(c.maxDiscountMinorUnits, cur),
      minOrder: fromMinor(c.minOrderMinorUnits, cur),
      limitTotal: c.usageLimitTotal ? String(c.usageLimitTotal) : '',
      limitPerUser: c.usageLimitPerUser ? String(c.usageLimitPerUser) : '',
      startsAt: toLocalField(c.startsAt),
      endsAt: toLocalField(c.endsAt),
      campaignId: c.campaign?.id ?? '',
    });
    setEditing(c.id);
    setOpen(true);
    fe.reset();
    touched.current = false;
  };

  const deactivate = async (c: VendorCoupon) => {
    const sure = await ask({
      title: t(`توقف الكوبون ${c.code}؟`, `Deactivate coupon ${c.code}?`),
      body: t('لا يعود يعمل في أي سلة، ولا يُعاد تفعيله. الطلبات التي استعملته تبقى كما هي.', 'It stops working in every cart and cannot be reactivated. Orders that used it stay as they are.'),
      confirmLabel: t('أوقف الكوبون', 'Deactivate coupon'),
      danger: true,
    });
    if (!sure) return;
    void act.run(async () => {
      await api(`/vendor/coupons/${c.id}/deactivate`, { method: 'POST' });
      list.reload();
    }, t(`أُوقف الكوبون ${c.code}.`, `Coupon ${c.code} deactivated.`));
  };

  const value = (c: VendorCoupon) =>
    c.type === 'percent'
      ? `${pct(c.valueBps, locale)}${c.maxDiscountMinorUnits && c.currency ? t(` · حتى ${money(c.maxDiscountMinorUnits, c.currency, locale)}`, ` · up to ${money(c.maxDiscountMinorUnits, c.currency, locale)}`) : ''}`
      : c.type === 'fixed' && c.valueMinorUnits && c.currency
        ? money(c.valueMinorUnits, c.currency, locale)
        : t('شحنك مجاني', 'Your shipping free');

  const percent = Number(f.percent);
  const example =
    // المثال لنسبة مقبولة وحدها (0–90): بـ150 كان يكتب «يدفع المشتري -50» (1 ديسمبر 2026)
    f.type === 'percent' && percent > 0 && percent <= 90
      ? t(
          `مثال: سلعة بـ 100 وعمولة 10%: يدفع المشتري ${100 - percent}، وللمنصة 10 (على السعر الأصلي)، ولك ${Math.max(0, 90 - percent)}.`,
          `Example: a 100 item at 10% commission: the buyer pays ${100 - percent}, the platform takes 10 (on the original price), and you get ${Math.max(0, 90 - percent)}.`,
        )
      : f.type === 'free_shipping'
        ? t('شحن طلبات متجرك مجاني للمشتري، وكلفته عليك.', 'Shipping on your shop’s orders is free for the buyer, and its cost is on you.')
        : t('المبلغ يُخصم من منتجات متجرك في السلة، وعلى حسابك.', 'The amount comes off your shop’s products in the cart, at your expense.');

  return (
    <div className="vp-page vcp-page">
      <PageHead
        title={t('الكوبونات', 'Coupons')}
        meta={t('كوبونات لمشتريك — على منتجاتك وحدها، وعلى حسابك', 'Coupons for your buyers — on your products only, at your expense')}
        actions={
          <button
            type="button"
            className="btn btn--primary btn--sm"
            aria-expanded={open && !editing}
            disabled={suspended}
            onClick={() => (open && !editing ? close() : (setEditing(null), setF(EMPTY), fe.reset(), (touched.current = false), setOpen(true)))}
          >
            <Icon name="plus" size={15} />
            {t('كوبون جديد', 'New coupon')}
          </button>
        }
      />

      <div className="alert alert--info vcp-callout">
        <Icon name="info" size={16} />
        <span>
          {t(
            'الخصم على حسابك. عمولة بسطة تُحسب على السعر قبل الخصم، فلا يتجاوز الخصم ما يبقى لك بعد العمولة.',
            'The discount is on you. Basta’s commission is calculated on the price before the discount, so the discount never exceeds what’s left for you after the commission.',
          )}
        </span>
      </div>

      {suspended ? <Alert tone="danger">{t('متجرك موقوف — كوبوناتك لا تعمل حتى يُرفع الإيقاف.', 'Your shop is suspended — your coupons don’t work until the suspension is lifted.')}</Alert> : null}
      {act.error ? <Alert tone="danger">{act.error}</Alert> : null}
      {act.notice ? <Alert tone="success">{act.notice}</Alert> : null}

      {open ? (
        <section className="card" aria-label={editing ? t('تعديل الكوبون', 'Edit coupon') : t('كوبون جديد', 'New coupon')}>
          <h2 className="vm-card-title">{editing ? t(`تعديل ${f.code}`, `Edit ${f.code}`) : t('كوبون جديد', 'New coupon')}</h2>
          {!editing && (campaigns.data?.items.length ?? 0) > 0 ? (
            <label className="field vcp-campaign-field">
              <span className="field__label">{t('حملة تشارك فيها (اختياري)', 'Campaign to take part in (optional)')}</span>
              <select className="field__control" value={f.campaignId} {...invalid('campaignId')} onChange={(e) => put('campaignId', e.target.value)}>
                <option value="">{t('بلا حملة', 'No campaign')}</option>
                {campaigns.data!.items.map((c) => (
                  <option key={c.id} value={c.id} disabled={c.joined}>
                    {c.joined
                      ? t(`${c.nameAr} — شاركت فيها`, `${nameIn('en', c)} — already joined`)
                      : t(`${c.nameAr} (${when(c.startsAt, locale)} — ${when(c.endsAt, locale)})`, `${nameIn('en', c)} (${when(c.startsAt, locale)} — ${when(c.endsAt, locale)})`)}
                  </option>
                ))}
              </select>
              {errorOf('campaignId')}
            </label>
          ) : null}
          {!editing && campaignGone ? (
            <div className="alert alert--danger vcp-campaign-gone" role="alert">
              <span>
                {t(
                  'انتهت هذه الحملة أو شاركت فيها من قبل — لا يُربط بها كوبون. اطلب من الإدارة تمديدها، أو أنشئ الكوبون بلا حملة.',
                  'This campaign has ended or you already joined it — no coupon can join it. Ask the admins to extend it, or create the coupon without a campaign.',
                )}
              </span>
              <button type="button" className="btn btn--secondary btn--sm" onClick={() => put('campaignId', '')}>
                {t('أنشئه بلا حملة', 'Create without a campaign')}
              </button>
            </div>
          ) : null}
          {campaignId ? (
            <p className="vm-hint">
              {t(
                'كوبون الحملة يظهر في صفحتها للزوّار، وخصمه على حسابك. صلاحيته داخل موعد الحملة — اترك البداية والنهاية فارغتين لتأخذا موعدها.',
                'A campaign coupon shows on the campaign page for visitors, and its discount is at your expense. Its validity stays within the campaign dates — leave the start and end empty to use them.',
              )}
            </p>
          ) : null}
          {/* صفّان يملأ كلٌّ العرض كله بخانات متساوية: الخصم، ثم الحدود والمدّة (30 نوفمبر 2026) */}
          <div className="vcp-form">
            <div className="vcp-form__row">
            <label className="field">
              <span className="field__label">{t('الرمز', 'Code')}</span>
              <ClearableInput className="field__control num" dir="ltr" placeholder="SUMMER10" value={f.code} {...invalid('code')} onChange={(e) => put('code', e.target.value.toUpperCase())} />
              {errorOf('code')}
            </label>
            <label className="field">
              <span className="field__label">{t('النوع', 'Type')}</span>
              <select className="field__control" value={f.type} {...invalid('type')} onChange={(e) => put('type', e.target.value)}>
                {(Object.keys(TYPES) as CouponType[]).map((k) => (
                  <option key={k} value={k}>
                    {t(TYPES[k].label, TYPES[k].en)}
                  </option>
                ))}
              </select>
              {errorOf('type')}
            </label>
            {f.type === 'percent' ? (
              <>
                <label className="field">
                  <span className="field__label">{t('النسبة %', 'Percentage %')}</span>
                  <ClearableInput className="field__control num" dir="ltr" inputMode="decimal" value={f.percent} {...invalid('percent')} onChange={(e) => put('percent', e.target.value)} />
                  {errorOf('percent')}
                </label>
                <label className="field">
                  <span className="field__label">{t(`أقصى خصم (${currency})`, `Maximum discount (${currency})`)}</span>
                  <ClearableInput className="field__control num" dir="ltr" inputMode="decimal" value={f.maxDiscount} {...invalid('maxDiscount')} onChange={(e) => put('maxDiscount', e.target.value)} />
                  {errorOf('maxDiscount')}
                </label>
              </>
            ) : null}
            {f.type === 'fixed' ? (
              <label className="field">
                <span className="field__label">{t(`المبلغ (${currency})`, `Amount (${currency})`)}</span>
                <ClearableInput className="field__control num" dir="ltr" inputMode="decimal" value={f.amount} {...invalid('amount')} onChange={(e) => put('amount', e.target.value)} />
                {errorOf('amount')}
              </label>
            ) : null}
            <label className="field">
              <span className="field__label">{t(`حدّ أدنى للطلب (${currency})`, `Minimum order (${currency})`)}</span>
              <ClearableInput className="field__control num" dir="ltr" inputMode="decimal" value={f.minOrder} {...invalid('minOrder')} onChange={(e) => put('minOrder', e.target.value)} />
              {errorOf('minOrder')}
            </label>
            </div>
            <div className="vcp-form__row">
            <label className="field">
              <span className="field__label">{t('استعمالات كلية', 'Total uses')}</span>
              <ClearableInput className="field__control num" dir="ltr" inputMode="numeric" value={f.limitTotal} {...invalid('limitTotal')} onChange={(e) => put('limitTotal', e.target.value)} />
              {errorOf('limitTotal')}
            </label>
            <label className="field">
              <span className="field__label">{t('لكل مشترٍ', 'Per buyer')}</span>
              <ClearableInput className="field__control num" dir="ltr" inputMode="numeric" value={f.limitPerUser} {...invalid('limitPerUser')} onChange={(e) => put('limitPerUser', e.target.value)} />
              {errorOf('limitPerUser')}
            </label>
            <div className="field">
              <span className="field__label">{t('يبدأ', 'Starts')}</span>
              <DateField withTime clearable label={t('يبدأ', 'Starts')} value={f.startsAt} invalid={Boolean(fe.of('startsAt'))} describedBy={`vcp-startsAt-error`} onChange={(v) => put('startsAt', v)} />
              {errorOf('startsAt')}
            </div>
            <div className="field">
              <span className="field__label">{t('ينتهي', 'Ends')}</span>
              <DateField withTime clearable label={t('ينتهي', 'Ends')} value={f.endsAt} invalid={Boolean(fe.of('endsAt'))} describedBy={`vcp-endsAt-error`} onChange={(v) => put('endsAt', v)} />
              {errorOf('endsAt')}
            </div>
            </div>
          </div>
          <p className="vm-hint">{example}</p>
          <div className="vcp-actions">
            <button type="button" className="btn btn--primary" disabled={act.busy || f.code.trim().length < 3 || campaignGone} onClick={() => void save()}>
              {editing ? t('احفظ التعديل', 'Save changes') : t('أنشئ الكوبون', 'Create coupon')}
            </button>
            <button type="button" className="btn btn--ghost" onClick={close}>
              {t('إلغاء', 'Cancel')}
            </button>
          </div>
        </section>
      ) : null}

      {list.data ? (
        <div className="tabs vm-tabs" role="tablist" aria-label={t('تصفية الكوبونات', 'Filter coupons')}>
          {FILTERS.map((x) => (
            <button key={x.key} type="button" role="tab" className="tabs__tab" aria-selected={filter === x.key} onClick={() => setFilter(x.key)}>
              {t(x.label, x.en)}
              <span className="tabs__count">{list.data?.counts[x.key] ?? 0}</span>
            </button>
          ))}
        </div>
      ) : null}

      {list.error ? (
        <Alert tone="danger">{list.error}</Alert>
      ) : !list.data ? null : list.items.length === 0 ? (
        <EmptyState icon="star" title={list.data.counts.all === 0 ? t('لا كوبونات بعد', 'No coupons yet') : t('لا كوبونات بهذه التصفية', 'No coupons match this filter')}>
          {list.data.counts.all === 0
            ? t('أنشئ أول كوبون لمشتريك — يظهر هنا باستعماله وصلاحيته.', 'Create your first coupon for your buyers — it shows here with its usage and validity.')
            : t('جرّب تصفية أخرى.', 'Try another filter.')}
        </EmptyState>
      ) : (
        <section className="card card--flush">
          <div className="table-wrap" tabIndex={0} role="region" aria-label={t('كوبوناتك', 'Your coupons')}>
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">{t('الرمز', 'Code')}</th>
                  <th scope="col">{t('النوع', 'Type')}</th>
                  <th scope="col">{t('القيمة', 'Value')}</th>
                  <th scope="col">{t('الاستعمال', 'Usage')}</th>
                  <th scope="col">{t('الصلاحية', 'Validity')}</th>
                  <th scope="col">{t('الحالة', 'Status')}</th>
                  <th scope="col" className="end">
                    <span className="visually-hidden">{t('إجراءات', 'Actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.items.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <span className="num vcp-code">{c.code}</span>
                      {c.campaign ? <span className="vcp-campaign">{t(`حملة: ${c.campaign.nameAr}`, `Campaign: ${nameIn('en', c.campaign)}`)}</span> : null}
                    </td>
                    <td data-label={t('النوع', 'Type')}>{t(TYPES[c.type].label, TYPES[c.type].en)}</td>
                    <td data-label={t('القيمة', 'Value')}>
                      <span className="num">{value(c)}</span>
                    </td>
                    <td data-label={t('الاستعمال', 'Usage')}>
                      <span className="num vcp-usage">
                        {c.usedCount} / {c.usageLimitTotal ?? '∞'}
                      </span>
                    </td>
                    <td data-label={t('الصلاحية', 'Validity')} className="vcp-muted">
                      {c.startsAt ? when(c.startsAt, locale) : t('الآن', 'Now')} — {c.endsAt ? when(c.endsAt, locale) : t('مفتوح', 'Open-ended')}
                    </td>
                    <td data-label={t('الحالة', 'Status')}>
                      <span className={`badge ${STATE[c.state].tone}`}>{t(STATE[c.state].label, STATE[c.state].en)}</span>
                    </td>
                    <td className="end" data-label="">
                      <span className="vcp-row-actions">
                        {c.editable ? (
                          <button type="button" className="btn btn--secondary btn--sm" disabled={act.busy || suspended} onClick={() => edit(c)}>
                            {t('تعديل', 'Edit')}
                          </button>
                        ) : null}
                        {c.isActive ? (
                          <button type="button" className="btn btn--ghost btn--sm" disabled={act.busy} onClick={() => void deactivate(c)}>
                            {t('إيقاف', 'Deactivate')}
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
