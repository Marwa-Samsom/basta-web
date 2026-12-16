'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState, useSyncExternalStore } from 'react';
import { DidYouMean } from '@/components/did-you-mean';
import { Icon } from '@/components/icons';
import { useLocale, useT } from '@/components/locale';
import { Alert, EmptyState, MoreButton, PageHead } from '@/components/ui';
import { session } from '@/lib/api';
import { useAdminList, useDebounced } from '@/lib/admin';
import { localized, textIn, type Translate } from '@/lib/i18n';
import { itemName, labelOf, money, toneOf, when } from '@/lib/orders';
import { imageUrl } from '@/lib/storefront';

interface Row {
  number: string;
  status: string;
  currency: string;
  grandTotalMinorUnits: string;
  placedAt: string;
  payment?: { status: string; failureCode: string | null } | null;
  stores: {
    vendor: string;
    vendorEn?: string | null;
    status: string;
    items: { productNameSnapshotAr: string; productNameSnapshotEn?: string | null; imageKeySnapshot?: string | null; qty: number }[];
  }[];
}

const PARENT_LABEL: Record<string, string> = {
  processing: 'قيد التنفيذ',
  partially_completed: 'مكتمل جزئياً',
  completed: 'مكتمل',
  canceled: 'ملغى',
  refunded: 'مُسترَد',
};

const PARENT_LABEL_EN: Record<string, string> = {
  processing: 'Processing',
  partially_completed: 'Partially completed',
  completed: 'Completed',
  canceled: 'Canceled',
  refunded: 'Refunded',
};

const PARENT_TONE: Record<string, string> = {
  processing: 'badge--review',
  partially_completed: 'badge--warning',
  completed: 'badge--approved',
  canceled: 'badge--rejected',
  refunded: 'badge--pending',
};

const thumbOf = (key: string | null | undefined): string | null =>
  key ? imageUrl(`/uploads/${key}/thumb.webp`) : null;

/**
 * طلب لم يُدفع فلم يُقسَّم على المتاجر — حالته من الدفعة لا من المتاجر. أُلغي «بانتظار تحويلك»
 * ومهلته مع إلغاء الدفع بالتحويل (قرار صاحبة المشروع 10 ديسمبر 2026)
 */
function unpaidState(o: Row, t: Translate): { label: string; tone: string; note: string } | null {
  if (o.status !== 'payment_failed') return null;
  return {
    label: t('أُلغي', 'Canceled'),
    tone: 'badge--rejected',
    note: t('لم يُدفع، ولم يصل إلى المتاجر.', "It wasn't paid and didn't reach the shops."),
  };
}

/** تبويبات الحالة كما يصفّيها الخادم بحالة الأب (?status=) — «ملغى» يضمّ المُسترَد (BUY-006) */
const TABS: { key: '' | 'active' | 'completed' | 'canceled'; label: string; en: string }[] = [
  { key: '', label: 'الكل', en: 'All' },
  { key: 'active', label: 'قيد التنفيذ', en: 'In progress' },
  { key: 'completed', label: 'مكتمل', en: 'Completed' },
  { key: 'canceled', label: 'ملغى', en: 'Canceled' },
];
const tabOf = (status: string | null): string => TABS.find((tb) => tb.key && tb.key === status)?.key ?? '';

/**
 * ST-18 — طلباتي.
 *
 * طلب واحد من عدّة متاجر يظهر طلباً واحداً — بحالة كل متجر تحته، لأن كل
 * متجر يشحن وحده ويصل وحده.
 *
 * صفحات من الخادم بـ«المزيد» و«السابق» (3 نوفمبر 2026): كانت أول عشرين طلباً وحدها،
 * فما قبلها لا يُوصل إليه من «طلباتي».
 *
 * والتبويب بالحالة والبحث برقم الطلب (4 نوفمبر 2026): مشترٍ بأربعة وأربعين طلباً كان يكبس «المزيد»
 * ويقرأ الأرقام واحداً واحداً ليجد طلبه (BUY-006).
 */
// useSearchParams يحتاج حدّ Suspense في صفحة تُبنى مسبقاً
export default function MyOrdersPage() {
  return (
    <Suspense>
      <MyOrders />
    </Suspense>
  );
}

function MyOrders() {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  // بلا جلسة يُحوَّل إلى الدخول، ولا يُجلب شيء قبل أن تُعرف (كـ«نزاعاتي»)
  const signedIn = useSyncExternalStore(
    () => () => undefined,
    () => session.read() !== null,
    () => false,
  );
  useEffect(() => {
    if (!session.read()) router.replace('/login?next=/account/orders');
  }, [router]);
  const pathname = usePathname();
  const params = useSearchParams();
  // التبويب من العنوان: يُرسل رابطه، والتحديث يعيد المعروض نفسه
  const tab = tabOf(params.get('status'));
  const setTab = (next: string): void => {
    const query = new URLSearchParams(params.toString());
    if (next) query.set('status', next);
    else query.delete('status');
    const s = query.toString();
    router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
  };
  const [search, setSearch] = useState('');
  // الطلب للخادم بعد 300 مللي ثانية من آخر حرف لا مع كل حرف (10 ديسمبر 2026)
  const term = useDebounced(search);
  const query = new URLSearchParams();
  if (tab) query.set('status', tab);
  if (term.trim()) query.set('search', term.trim());
  const qs = query.toString();
  const list = useAdminList<Row, { counts: { all: number; active: number; completed: number; canceled: number } }>(
    signedIn ? `/me/orders${qs ? `?${qs}` : ''}` : null,
    (o) => o.number,
  );
  const counts = list.data?.counts;
  const filtered = Boolean(tab || search.trim());
  const rows = list.data ? list.items : null;
  const error = list.error;

  return (
    <div className="sp-page">
      <PageHead
        title={t('طلباتي', 'My orders')}
        {...(counts && counts.all ? { count: counts.all } : {})}
        actions={
          <Link href="/account/disputes" className="btn btn--secondary btn--sm">
            <Icon name="msg" size={15} />
            {t('النزاعات', 'Disputes')}
          </Link>
        }
      />
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {counts && (counts.all > 0 || filtered) ? (
        <div className="sp-orders-bar">
          <div className="tabs" role="tablist" aria-label={t('حالة الطلب', 'Order status')}>
            {TABS.map((tb) => (
              <button
                key={tb.key || 'all'}
                type="button"
                role="tab"
                className="tabs__tab"
                aria-selected={tab === tb.key}
                onClick={() => setTab(tb.key)}
              >
                {t(tb.label, tb.en)}
                <span className="tabs__count">{tb.key ? counts[tb.key] : counts.all}</span>
              </button>
            ))}
          </div>
          <span className="input-icon sp-orders-search">
            <Icon name="search" size={16} />
            <input
              className="field__control"
              type="search"
              placeholder={t('ابحث برقم الطلب', 'Search by order number')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label={t('ابحث برقم الطلب', 'Search by order number')}
            />
          </span>
        </div>
      ) : null}
      {!rows && !error ? (
        <div className="sp-skel" role="status">
          <span className="visually-hidden">{t('جارٍ جلب طلباتك…', 'Loading your orders…')}</span>
          <span className="skeleton sp-skel__row" aria-hidden />
          <span className="skeleton sp-skel__row" aria-hidden />
          <span className="skeleton sp-skel__row" aria-hidden />
        </div>
      ) : null}
      {rows && rows.length === 0 && filtered ? (
        <EmptyState suggest={<DidYouMean names={list.data?.didYouMean} locale={locale} onPick={setSearch} />}
          icon="search"
          title={t('لا طلب يطابق', 'No matching orders')}
          actions={
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => {
                setSearch('');
                setTab('');
              }}
            >
              {t('امسح البحث والتصفية', 'Clear search and filters')}
            </button>
          }
        >
          {t(
            'لا طلب في هذه الحالة أو بهذا الرقم. جرّب تبويباً آخر، أو جزءاً أقصر من رقم الطلب كما في رسالة التأكيد.',
            'No order in this status or with this number. Try another tab, or a shorter part of the order number as in the confirmation message.',
          )}
        </EmptyState>
      ) : null}
      {rows && rows.length === 0 && !filtered ? (
        <EmptyState
          icon="package"
          title={t('لا طلبات بعد', 'No orders yet')}
          actions={
            <Link href="/" className="btn btn--primary">
              {t('تسوّق الآن', 'Shop now')}
            </Link>
          }
        >
          {t('طلباتك تظهر هنا بعد أول عملية شراء.', 'Your orders will show up here after your first purchase.')}
        </EmptyState>
      ) : null}
      {rows && rows.length > 0 ? (
        <ul className="sp-orders">
          {rows.map((o) => {
            const unpaid = unpaidState(o, t);
            return (
            <li key={o.number}>
              <Link href={`/account/orders/${o.number}`} className="sp-order">
                <span className="sp-order__head">
                  <span className="tile-icon sp-tile" aria-hidden>
                    <Icon name="package" size={15} />
                  </span>
                  <span className="sp-order__no num">{o.number}</span>
                  <span className="sp-order__date">{when(o.placedAt, locale)}</span>
                  <span className={`badge ${unpaid?.tone ?? PARENT_TONE[o.status] ?? 'badge--pending'}`}>
                    {unpaid?.label ?? localized(locale, PARENT_LABEL, PARENT_LABEL_EN)[o.status] ?? o.status}
                  </span>
                  <span className="sp-order__total money num">{money(o.grandTotalMinorUnits, o.currency, locale)}</span>
                </span>
                {unpaid ? <span className="sp-order__note" data-ugc>
                    {unpaid.note}
                  </span> : null}
                <span className="sp-order__stores">
                  {o.stores.map((s, i) => (
                    <span key={i} className="sp-order__store">
                      <span className="tile-icon sp-tile--sm" aria-hidden>
                        <Icon name="store" size={14} />
                      </span>
                      <span className="sp-order__vendor">
                        <span className="sp-order__vendor-name">{textIn(locale, s.vendor, s.vendorEn)}</span>
                        <span className="sp-order__items">
                          {s.items.map((it) => itemName(locale, it)).join(t('، ', ', '))}
                        </span>
                      </span>
                      <span className="sp-order__thumbs" aria-hidden>
                        {s.items.map((it, k) => {
                          const src = thumbOf(it.imageKeySnapshot);
                          return (
                            <span key={k} className="sp-thumb sp-thumb--sm">
                              {src ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={src} alt="" loading="lazy" width={34} height={34} />
                              ) : (
                                <Icon name="image" size={16} />
                              )}
                            </span>
                          );
                        })}
                      </span>
                      <span className={`badge ${toneOf(s.status)}`}>{labelOf(s.status, locale)}</span>
                    </span>
                  ))}
                </span>
                <span className="sp-order__foot">
                  {t('التفاصيل والتتبّع', 'Details and tracking')}
                  <Icon name="chev-end" size={14} mirror />
                </span>
              </Link>
            </li>
            );
          })}
        </ul>
      ) : null}
      <MoreButton list={list} />
    </div>
  );
}
