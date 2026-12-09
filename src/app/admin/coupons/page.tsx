'use client';

import Link from 'next/link';
import { useState } from 'react';
import { DidYouMean } from '@/components/did-you-mean';
import { AdminHeader, Feedback, Loading, MoreButton } from '@/components/admin';
import { useConfirm } from '@/components/confirm';
import { Icon } from '@/components/icons';
import { useLocale, useT } from '@/components/locale';
import { EmptyState } from '@/components/ui';
import { api } from '@/lib/api';
import { pct, useAction, useAdminList } from '@/lib/admin';
import { localized, nameIn } from '@/lib/i18n';
import { money, when } from '@/lib/orders';

interface Coupon {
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
  vendor: { nameAr: string; nameEn?: string | null } | null;
  /** الحالة محسوبة في الخادم — بها يصفّي ويعدّ */
  state: State;
}

const TYPES = { percent: 'نسبة', fixed: 'مبلغ ثابت', free_shipping: 'شحن مجاني' };
const TYPES_EN: typeof TYPES = { percent: 'Percentage', fixed: 'Fixed amount', free_shipping: 'Free shipping' };

type State = 'active' | 'scheduled' | 'ending' | 'expired' | 'off';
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

/**
 * AD-16 — الكوبونات. منذ 19 نوفمبر 2026 (قرار صاحب المشروع) لا تُنشأ من هنا: كوبونات المنصة للمشترين
 * أُلغيت وأُوقف القائم منها، والمتاجر تنشئ كوبوناتها من لوحتها وعلى حسابها. الإدارة ترى الكل باسم المتجر
 * وتوقف أيّاً منها — الإيقاف نهائي. رموز خصم العمولة (بين المنصة والمتجر) في صفحة «العمولة».
 *
 * الحالة والبحث والصفحات من الخادم (3 نوفمبر 2026): كانت الكوبونات كلها — 1733 — تُجلب
 * وتُحسب حالتها وتُصفّى هنا، بلا «المزيد» ولا «السابق». الحالة نفسها تُحسب هناك الآن.
 */
export default function AdminCouponsPage() {
  const t = useT();
  const locale = useLocale();
  const types = localized(locale, TYPES, TYPES_EN);
  const act = useAction();
  const ask = useConfirm();
  const [filter, setFilter] = useState<'all' | State>('all');
  const [q, setQ] = useState('');
  const query = new URLSearchParams({ ...(filter !== 'all' ? { state: filter } : {}), ...(q.trim() ? { search: q.trim() } : {}) });
  const list = useAdminList<Coupon, { counts: Record<'all' | State, number> }>(`/admin/coupons?${query}`, (c) => c.id);
  const { data, error, forbidden, reload } = list;
  if (!data) return <Loading error={error} forbidden={forbidden} onRetry={reload} />;

  const deactivate = async (c: Coupon) => {
    const sure = await ask({
      title: t(`توقف الكوبون ${c.code}؟`, `Deactivate coupon ${c.code}?`),
      body: t('لا يعود يعمل في أي سلة، ولا يُعاد تفعيله. الطلبات التي استعملته تبقى كما هي.', 'It stops working in every cart and cannot be reactivated. Orders that used it stay as they are.'),
      confirmLabel: t('أوقف الكوبون', 'Deactivate coupon'),
      danger: true,
    });
    if (!sure) return;
    void act.run(async () => {
      await api(`/admin/coupons/${c.id}/deactivate`, { method: 'POST' });
      reload();
    }, t(`أُوقف الكوبون ${c.code}.`, `Coupon ${c.code} deactivated.`));
  };

  const none = data.counts.all === 0;

  return (
    <div className="ac2-page">
      <AdminHeader
        title={t('الكوبونات', 'Coupons')}
        hint={t(
          'كوبونات المتاجر لمشتريها — ينشئها كل متجر من لوحته وعلى حسابه. من هنا تُرى وتُوقف.',
          'Shops’ coupons for their buyers — each shop creates them from its dashboard at its own expense. Here you can view and deactivate them.',
        )}
      />

      <div className="toolbar">
        <div className="tabs" role="tablist" aria-label={t('تصفية الكوبونات', 'Filter coupons')}>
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
              placeholder={t('ابحث بالرمز أو اسم المتجر', 'Search by code or shop name')}
              aria-label={t('ابحث بالرمز أو اسم المتجر', 'Search by code or shop name')}
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
          <Link href="/admin/commissions#commission-codes" className="btn btn--secondary">
            <Icon name="scale" size={15} />
            {t('رموز خصم العمولة', 'Commission discount codes')}
          </Link>
        </div>
      </div>

      <div className="alert alert--info ac2-callout">
        <Icon name="info" size={16} />
        <span>
          {t(
            'كوبونات المنصة للمشترين أُلغيت وأُوقفت كلها، والسلة ترفضها. خصم كوبون المتجر كله من حصّته، وعمولة المنصة على السعر الأصلي قبل الخصم.',
            'Platform coupons for buyers were discontinued and all deactivated, and the cart rejects them. A shop coupon’s discount comes entirely out of the shop’s share, and the platform’s commission is on the original price before the discount.',
          )}
        </span>
      </div>

      <Feedback error={act.error} notice={act.notice} />

      {list.items.length === 0 ? (
        <EmptyState suggest={<DidYouMean names={list.data?.didYouMean} locale={locale} onPick={setQ} />}
          icon="star"
          title={none ? t('لا كوبونات بعد', 'No coupons yet') : t('لا كوبونات بهذه التصفية', 'No coupons match this filter')}
          actions={
            none ? null : (
              <button type="button" className="btn btn--secondary btn--sm" onClick={() => (setFilter('all'), setQ(''))}>
                {t('أزل التصفية', 'Clear filter')}
              </button>
            )
          }
        >
          {none
            ? t('حين تنشئ المتاجر كوبوناتها تظهر هنا باستعمالها وصلاحيتها.', 'When shops create their coupons they show here with their usage and validity.')
            : t('جرّب تصفية أخرى.', 'Try another filter.')}
        </EmptyState>
      ) : (
        <div className="ac2-col">
          <div className="table-wrap" tabIndex={0} role="region" aria-label={t('الكوبونات', 'Coupons')}>
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">{t('الرمز', 'Code')}</th>
                  <th scope="col">{t('المتجر', 'Shop')}</th>
                  <th scope="col">{t('النوع', 'Type')}</th>
                  <th scope="col">{t('القيمة', 'Value')}</th>
                  <th scope="col">{t('الاستعمال', 'Usage')}</th>
                  <th scope="col">{t('الصلاحية', 'Validity')}</th>
                  <th scope="col">{t('التمويل', 'Funded by')}</th>
                  <th scope="col">{t('الحالة', 'Status')}</th>
                  <th scope="col" className="end">
                    <span className="visually-hidden">{t('إجراء', 'Action')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.items.map((c) => {
                  const ratio = c.usageLimitTotal ? Math.min(1, c.usedCount / c.usageLimitTotal) : null;
                  return (
                    <tr key={c.id}>
                      <td>
                        <span className="num ac2-code">{c.code}</span>
                      </td>
                      <td className="ac2-muted-cell" data-label={t('المتجر', 'Shop')}>
                        {c.scope === 'platform' ? t('المنصّة (ملغى)', 'Platform (discontinued)') : (c.vendor ? nameIn(locale, c.vendor) : t('متجر', 'Shop'))}
                      </td>
                      <td className="ac2-muted-cell" data-label={t('النوع', 'Type')}>
                        {types[c.type]}
                      </td>
                      <td data-label={t('القيمة', 'Value')}>
                        {c.type === 'percent' ? (
                          <span className="num ac2-code">{pct(c.valueBps, locale)}</span>
                        ) : c.type === 'fixed' && c.valueMinorUnits && c.currency ? (
                          <span className="money num">{money(c.valueMinorUnits, c.currency, locale)}</span>
                        ) : (
                          <span className="ac2-muted-cell">—</span>
                        )}
                      </td>
                      <td data-label={t('الاستعمال', 'Usage')}>
                        <span className="ac2-usage">
                          <span className="num">
                            {c.usedCount} / {c.usageLimitTotal ?? '∞'}
                          </span>
                          {ratio !== null ? (
                            <span className="ac2-bar" aria-hidden>
                              <span className="ac2-bar__fill" data-tone={ratio > 0.9 ? 'warning' : undefined} style={{ inlineSize: `${ratio * 100}%` }} />
                            </span>
                          ) : null}
                        </span>
                      </td>
                      <td className="ac2-muted-cell" data-label={t('الصلاحية', 'Validity')}>
                        {c.startsAt ? when(c.startsAt, locale) : t('الآن', 'Now')} — {c.endsAt ? when(c.endsAt, locale) : t('مفتوح', 'Open-ended')}
                      </td>
                      <td data-label={t('التمويل', 'Funded by')}>
                        <span className={`badge ${c.fundedBy === 'platform' ? 'badge--info' : 'badge--pending'}`}>{c.fundedBy === 'platform' ? t('المنصّة', 'Platform') : t('المتجر', 'Shop')}</span>
                      </td>
                      <td data-label={t('الحالة', 'Status')}>
                        <span className={`badge ${STATE[c.state].tone}`}>{t(STATE[c.state].label, STATE[c.state].en)}</span>
                      </td>
                      <td className="end" data-label="">
                        {c.isActive ? (
                          <button type="button" className="btn btn--secondary btn--sm" disabled={act.busy} onClick={() => void deactivate(c)}>
                            {t('إيقاف', 'Deactivate')}
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <MoreButton list={list} />
        </div>
      )}
    </div>
  );
}
