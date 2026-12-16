'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Alert, ClearableInput, EmptyState, Field, MoreButton, PageHead } from '@/components/ui';
import { Icon } from '@/components/icons';
import { api } from '@/lib/api';
import { useFieldErrors } from '@/lib/field-errors';
import { useAdminList } from '@/lib/admin';
import { minorUnitDigits, parseAmount } from '@/lib/money';
import { money, when } from '@/lib/orders';
import { useLocale, useT } from '@/components/locale';
import { useReturnTick } from '@/lib/fresh';
import { CommissionCodeCard } from './commission-code';

interface WalletView {
  currency: string;
  pendingMinorUnits: string;
  availableMinorUnits: string;
  withdrawnMinorUnits: string;
  reservedPayoutMinorUnits: string;
  bankStatus: 'ready' | 'missing' | 'pending_verification' | 'needs_default';
  nextReleaseAt: string | null;
  canWithdraw: boolean;
  /** حدّ السحب الأدنى بعملة المحفظة — ما تحته يتراكم حتى يتجاوزه */
  minPayoutMinorUnits: string;
}

interface Payout {
  id: string;
  currency: string;
  amountMinorUnits: string;
  status: string;
  requestedAt: string;
  paidAt: string | null;
  transferReference: string | null;
  rejectReason: string | null;
  bank: { bankName: string; ibanLast4: string };
}

const PAYOUT_STATUS: Record<string, { label: string; en: string; tone: string }> = {
  requested: { label: 'بانتظار المراجعة', en: 'Awaiting review', tone: 'badge--warning' },
  approved: { label: 'موافَق — قيد التحويل', en: 'Approved — transfer in progress', tone: 'badge--warning' },
  processing: { label: 'قيد التحويل', en: 'Transfer in progress', tone: 'badge--warning' },
  paid: { label: 'حُوِّل', en: 'Transferred', tone: 'badge--approved' },
  rejected: { label: 'مرفوض', en: 'Rejected', tone: 'badge--rejected' },
};

/**
 * خطوات السحب الجاري — VD-18. تُرسم للطلب الذي لم يُحسم بعد وحده: المحوَّل
 * والمرفوض تكفيهما الشارة والملاحظة. والخطوة الأخيرة «تمّ التحويل» لا «حُوِّل»
 * كي لا تتكرّر كلمة الشارة في الصفحة.
 */
const STEPS: { key: string; label: string; en: string }[] = [
  { key: 'requested', label: 'طُلب', en: 'Requested' },
  { key: 'approved', label: 'وُوفق', en: 'Approved' },
  { key: 'processing', label: 'قيد التحويل', en: 'Transferring' },
  { key: 'paid', label: 'تمّ التحويل', en: 'Transfer complete' },
];

/**
 * المبلغ بالوحدات الصغرى أو سبب رفضه تحت خانته — بقاعدة الخادم نفسها (parseAmount في lib/money)،
 * 10 ديسمبر 2026: كانت الفاصلة هنا كسراً فـ«1,500» تُقرأ 1.500 والمحرّر والخادم يقرآنها ألفاً وخمسمئة.
 * الفاصلة للآلاف وحدها، و«٫» العربية كسر، والأرقام الهندية تُقبل.
 */
function withdrawAmount(input: string, currency: string, t: (ar: string, en: string) => string): { minor: string } | { error: string } {
  const parsed = parseAmount(input, currency);
  if (!parsed.ok) {
    if (parsed.error === 'comma') return { error: t('الفاصلة تفصل الآلاف فقط — اكتب الكسر بنقطة، مثل 12.50.', 'Commas only separate thousands — write decimals with a dot, e.g. 12.50.') };
    if (parsed.error === 'max') return { error: t('أقصى مبلغ 9,999,999.', 'The maximum amount is 9,999,999.') };
    if (parsed.error === 'decimals') {
      const d = minorUnitDigits(currency);
      return { error: t(`${currency} يقبل ${d} خانة عشرية على الأكثر.`, `${currency} allows at most ${d} decimal places.`) };
    }
    return { error: t('اكتب مبلغاً صحيحاً.', 'Enter a valid amount.') };
  }
  if (parsed.minor <= 0n) return { error: t('اكتب مبلغاً صحيحاً.', 'Enter a valid amount.') };
  return { minor: parsed.minor.toString() };
}

/** مفتاح عدم التكرار لطلب سحب — صيغة الخادم [A-Za-z0-9_-]{16,80} */
const newPayoutKey = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `p${Date.now().toString(36)}${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;

/**
 * VD-18 المحفظة · VD-20 طلب السحب · VD-21 سجل السحوبات.
 *
 * ثلاثة جيوب لكل عملة، ولا تُجمع عملتان في رقم واحد (ADR-013). «المعلّق»
 * ليس مالاً ضائعاً: يُحرَّر بعد فترة الإرجاع من التسليم، وأقرب موعد ظاهر.
 *
 * سجلّ السحوبات صفحات من الخادم بـ«المزيد» و«السابق» (3 نوفمبر 2026): كان أول مئتين بلا ما بعدها.
 */
export default function FinancePage() {
  const t = useT();
  const locale = useLocale();
  const [wallets, setWallets] = useState<WalletView[] | null>(null);
  const payouts = useAdminList<Payout>('/vendor/finance/payouts', (p) => p.id);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [amount, setAmount] = useState<Record<string, string>>({});
  /** خطأ خانة المبلغ تحتها — خانة لكل عملة */
  const fe = useFieldErrors<`amount-${string}`>();
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  /**
   * مفتاح عدم التكرار لكل عملة ومبلغ (10 ديسمبر 2026): إعادة الطلب نفسه بعد خطأ شبكة أو 502 ترسل
   * المفتاح نفسه فيعيد الخادم الطلب الأول بدل أن يُنشئ ثانياً ويخصم مرتين. مبلغ آخر = طلب آخر بمفتاح جديد
   */
  const payoutKeys = useRef<Record<string, { minor: string; key: string }>>({});

  /**
   * تحديث المحافظ في الخلفية (الرجوع، أو بعد طلب سحب) والمحافظ على الشاشة — 10 ديسمبر 2026: فشله
   * تنبيه صغير يزول بأول نجاح، لا شريط `error` يبقى؛ وخانة المبلغ تبقى بما كُتب فيها.
   */
  const [stale, setStale] = useState<string | null>(null);
  const shown = useRef(false);
  useEffect(() => {
    shown.current = wallets !== null;
  }, [wallets]);

  const returned = useReturnTick();
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const w = await api<WalletView[]>('/vendor/finance/wallets');
        if (!alive) return;
        setWallets(w);
        setStale(null);
      } catch (e) {
        if (!alive) return;
        if (shown.current) setStale((e as Error).message);
        else setError((e as Error).message);
      }
    })();
    return () => {
      alive = false;
    };
  }, [version, returned]);

  const withdraw = async (w: WalletView) => {
    const read = withdrawAmount(amount[w.currency] ?? '', w.currency, t);
    if ('error' in read) {
      setError(null);
      fe.replace({ [`amount-${w.currency}`]: read.error });
      fe.focusFirst();
      return;
    }
    const minor = read.minor;
    const prior = payoutKeys.current[w.currency];
    const key = prior && prior.minor === minor ? prior.key : newPayoutKey();
    payoutKeys.current[w.currency] = { minor, key };
    fe.reset();
    setBusy(true);
    try {
      await api('/vendor/finance/payouts', {
        method: 'POST',
        body: { currency: w.currency, amountMinorUnits: minor },
        headers: { 'idempotency-key': key },
      });
      delete payoutKeys.current[w.currency];
      // «ر.س.» و«د.أ.» تنتهيان بنقطتهما (وبعدها علامة اتجاه): نقطة الجملة بعدها كانت «ر.س..» (VOPS-079)
      const asked = money(minor, w.currency, locale);
      const stop = /\.[\u200e\u200f\u061c]*$/.test(asked) ? '' : '.';
      setNotice(
        t(
          `أُرسل طلب سحب ${asked}${stop} يُخصم من المتاح الآن، ويعود إليه إن رُفض.`,
          `Payout request for ${asked} sent. It is deducted from your available balance now, and returned to it if rejected.`,
        ),
      );
      setError(null);
      setAmount({ ...amount, [w.currency]: '' });
      setVersion((v) => v + 1);
      payouts.reload();
    } catch (e) {
      setError(
        fe.fromApi(e, (path) => (path === 'amountMinorUnits' ? `amount-${w.currency}` : null), t('تعذّر طلب السحب.', "Couldn't request the payout.")),
      );
      fe.focusFirst();
    } finally {
      setBusy(false);
    }
  };

  if (!wallets) {
    return error ? (
      <div className="vm-page">
        <PageHead title={t('المحفظة', 'Wallet')} />
        <div className="empty">
          <span className="empty__icon vm-error-icon" aria-hidden>
            <Icon name="alert" size={26} />
          </span>
          <p className="empty__title">{t('تعذّر فتح المحفظة', 'Could not open the wallet')}</p>
          <Alert tone="danger">{error}</Alert>
        </div>
      </div>
    ) : (
      <div className="vm-loading vm-loading--page" role="status">
        <span className="visually-hidden">{t('جارٍ فتح المحفظة…', 'Opening the wallet…')}</span>
        <span className="skeleton vm-loading__title" />
        <span className="skeleton vm-loading__block" />
        <span className="skeleton vm-loading__panel" />
      </div>
    );
  }

  const multi = wallets.length > 1;
  const withdrawable = wallets.filter((w) => w.canWithdraw && w.bankStatus === 'ready');
  const bankStatus = wallets[0]?.bankStatus;
  const bankMessages = {
    missing: t('أضف حساباً بنكياً قبل السحب.', 'Add a bank account before requesting a payout.'),
    pending_verification: t('حسابك البنكي بانتظار توثيق فريق بسطة.', 'Your bank account is awaiting verification by Basta.'),
    needs_default: t('عيّن حساباً بنكياً موثّقاً كافتراضي قبل السحب.', 'Set a verified bank account as the default before requesting a payout.'),
  };

  return (
    <div className="vm-page">
      <PageHead
        title={t('المحفظة', 'Wallet')}
        meta={
          wallets.length
            ? t(
                `عملة التسوية: ${wallets.map((w) => w.currency).join(' · ')}`,
                `Settlement currency: ${wallets.map((w) => w.currency).join(' · ')}`,
              )
            : undefined
        }
        actions={
          <Link href="/vendor/finance/statement" className="btn btn--secondary btn--sm">
            <Icon name="file" size={15} />
            {t('كشف الحساب', 'Statement')}
          </Link>
        }
      />

      {error ? <Alert tone="danger">{error}</Alert> : null}
      {stale && !error ? (
        <Alert tone="warning">{t(`تعذّر تحديث الأرصدة — المعروض آخر ما وصل. ${stale}`, `Couldn't refresh your balances — showing the last loaded figures. ${stale}`)}</Alert>
      ) : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}

      {wallets.length === 0 ? (
        <EmptyState icon="wallet" title={t('لا رصيد بعد', 'No balance yet')}>
          {t(
            'أول طلب مدفوع يفتح محفظتك بعملة متجرك، وتظهر أرباحك هنا بعد أول بيع.',
            'Your first paid order opens your wallet in your shop’s currency, and your earnings show here after your first sale.',
          )}
        </EmptyState>
      ) : null}

      {bankStatus && bankStatus !== 'ready' ? (
        <Alert tone="warning">
          {bankMessages[bankStatus]}{' '}
          <Link href="/vendor/settings?tab=banks">{t('الحسابات البنكية', 'Bank accounts')}</Link>
        </Alert>
      ) : null}

      {wallets.map((w) => {
        const negative = BigInt(w.availableMinorUnits) < 0n;
        return (
          <section key={w.currency} className="vm-wallet" aria-label={t(`محفظة ${w.currency}`, `${w.currency} wallet`)}>
            {multi ? <h2 className="vm-wallet__title">{t(`محفظة ${w.currency}`, `${w.currency} wallet`)}</h2> : null}

            {negative ? (
              <div className="vm-neg" role="status">
                <span className="vm-neg__icon" aria-hidden>
                  <Icon name="alert" size={18} />
                </span>
                <div className="vm-neg__text">
                  <p className="vm-neg__title">
                    {t('رصيدك المتاح سالب بسبب ردّ مبلغ بعد التحرير', 'Your available balance is negative because of a refund after release')}
                  </p>
                  <p className="vm-neg__body">
                    {t(
                      'استردّ مشترٍ مبلغاً بعد تحرير رصيد طلبه. يُغطّى تلقائياً من مبيعاتك القادمة، والسحب موقوف حتى ذلك.',
                      'A buyer was refunded after their order’s balance was released. It is covered automatically from your upcoming sales, and payouts are paused until then.',
                    )}{' '}
                    {t('التفاصيل في', 'Details are in the')} <Link href="/vendor/finance/statement">{t('كشف الحساب', 'statement')}</Link>.
                  </p>
                </div>
              </div>
            ) : null}

            <div className="vm-balances">
              <div className="stat stat--money">
                <span className="stat__label">
                  <Icon name="clock" size={15} />
                  {t('قيد التحرير', 'Pending release')}
                </span>
                <span className="stat__value money">{money(w.pendingMinorUnits, w.currency, locale)}</span>
                <span className="stat__note">
                  {w.nextReleaseAt
                    ? t(`أقرب تحرير ${when(w.nextReleaseAt)}`, `Next release ${when(w.nextReleaseAt, locale)}`)
                    : t('يُحرَّر بعد فترة الإرجاع من التسليم', 'Released after the return period from delivery')}
                </span>
              </div>
              <div className="stat stat--money vm-balances__main">
                <span className="stat__label">
                  <Icon name="wallet" size={15} />
                  {t('متاح للسحب', 'Available to withdraw')}
                </span>
                <span className="stat__value money vm-big">{money(w.availableMinorUnits, w.currency, locale)}</span>
                <span className="stat__note">
                  {negative ? t('سالب بسبب استرداد بعد التحرير', 'Negative due to a refund after release') : t('جاهز للتحويل', 'Ready for transfer')}
                </span>
              </div>
              <div className="stat stat--money">
                <span className="stat__label">
                  <Icon name="check-circle" size={15} />
                  {t('مسحوب', 'Withdrawn')}
                </span>
                <span className="stat__value money">{money(BigInt(w.withdrawnMinorUnits) - BigInt(w.reservedPayoutMinorUnits), w.currency, locale)}</span>
                <span className="stat__note">{t('التحويلات المكتملة', 'Completed transfers')}</span>
              </div>
              <div className="stat stat--money">
                <span className="stat__label">
                  <Icon name="clock" size={15} />
                  {t('محجوز لطلبات السحب', 'Reserved for payouts')}
                </span>
                <span className="stat__value money">{money(w.reservedPayoutMinorUnits, w.currency, locale)}</span>
                <span className="stat__note">{t('بانتظار المراجعة أو التحويل', 'Awaiting review or transfer')}</span>
              </div>
            </div>
          </section>
        );
      })}

      {/* رمز خصم العمولة — من الإدارة للمتجر، لا يراه المشتري (19 نوفمبر 2026) */}
      <CommissionCodeCard />

      {wallets.length > 0 ? (
        <div className={`vm-split${withdrawable.length ? '' : ' vm-split--single'}`}>
          {withdrawable.length ? (
            <div className="vm-split__col">
              {withdrawable.map((w) => {
                const digits = minorUnitDigits(w.currency);
                // الحدّ الأدنى ظاهر قبل الطلب: المتاح تحته لا يُطلب، والمكتوب تحته يُقال بجانبه
                const minimum = BigInt(w.minPayoutMinorUnits);
                const read = withdrawAmount(amount[w.currency] ?? '', w.currency, t);
                const short = BigInt(w.availableMinorUnits) < minimum;
                const below = 'minor' in read && BigInt(read.minor) < minimum;
                return (
                  <section key={w.currency} className="card vm-withdraw">
                    <h2 className="vm-card-title">
                      {t('طلب سحب', 'Payout request')}
                      {multi ? ` — ${w.currency}` : ''}
                    </h2>
                    <div className="vm-withdraw__avail">
                      <span className="vm-withdraw__avail-label">{t('المتاح الآن', 'Available now')}</span>
                      <span className="money num vm-withdraw__avail-value">{money(w.availableMinorUnits, w.currency, locale)}</span>
                    </div>
                    <Field
                      label={t(`المبلغ المطلوب (${w.currency})`, `Amount (${w.currency})`)}
                      hint={t(
                        `الحد الأدنى للسحب ${money(w.minPayoutMinorUnits, w.currency)}`,
                        `Minimum payout ${money(w.minPayoutMinorUnits, w.currency, locale)}`,
                      )}
                      error={
                        below
                          ? t(
                              `أقل من الحد الأدنى للسحب ${money(w.minPayoutMinorUnits, w.currency)}`,
                              `Below the minimum payout of ${money(w.minPayoutMinorUnits, w.currency, locale)}`,
                            )
                          : fe.of(`amount-${w.currency}`)
                      }
                    >
                      {(props) => (
                        // الإطار على الغلاف (الخانة بوحدتها و«الكل») لا على الخانة وحدها
                        <span className={props['aria-invalid'] ? 'vm-amount field-invalid' : 'vm-amount'}>
                          <ClearableInput
                            {...props}
                            className="vm-amount__input"
                            inputMode="decimal"
                            dir="ltr"
                            placeholder={(0).toFixed(digits)}
                            value={amount[w.currency] ?? ''}
                            onChange={(e) => {
                              setAmount({ ...amount, [w.currency]: e.target.value });
                              fe.clear(`amount-${w.currency}`);
                            }}
                          />
                          <span className="vm-amount__unit num" aria-hidden>
                            {w.currency}
                          </span>
                          <button
                            type="button"
                            className="vm-amount__all"
                            onClick={() => {
                              setAmount({
                                ...amount,
                                [w.currency]: (Number(w.availableMinorUnits) / 10 ** digits).toFixed(digits),
                              });
                              fe.clear(`amount-${w.currency}`);
                            }}
                          >
                            {t('الكل', 'All')}
                          </button>
                        </span>
                      )}
                    </Field>
                    {short ? (
                      <p className="vm-hint" role="status">
                        {t(
                          'متاحك أقل من الحد الأدنى للسحب. يتراكم حتى يتجاوزه، ولا يضيع منه شيء.',
                          'Your available balance is below the minimum payout. It builds up until it passes it, and nothing is lost.',
                        )}
                      </p>
                    ) : null}
                    <button
                      type="button"
                      className="btn btn--primary btn--block vm-withdraw__submit"
                      disabled={busy || short || below}
                      onClick={() => void withdraw(w)}
                    >
                      {t('اطلب السحب', 'Request payout')}
                    </button>
                    <p className="vm-hint">
                      {t(
                        'تُراجع الإدارة الطلب ثم يُحوَّل إلى حسابك البنكي. يُخصم المبلغ من المتاح فور الطلب، ويعود إليه إن رُفض.',
                        'Admin reviews the request, then it is transferred to your bank account. The amount is deducted from your available balance as soon as you request it, and returned to it if rejected.',
                      )}
                    </p>
                  </section>
                );
              })}
            </div>
          ) : null}

          <section className="card card--flush">
            <header className="card__head">
              <h2>{t('سجلّ السحوبات', 'Payout history')}</h2>
              {payouts.total ? <span className="num vm-count">{payouts.total}</span> : null}
            </header>
            {payouts.error ? (
              <Alert tone="danger">{payouts.error}</Alert>
            ) : !payouts.data ? null : payouts.items.length === 0 ? (
              <p className="vm-list-empty">
                {t(
                  'لا سحوبات بعد. طلبات السحب تظهر هنا بحالتها ومرجع تحويلها.',
                  'No payouts yet. Payout requests show here with their status and transfer reference.',
                )}
              </p>
            ) : (
              <ul className="vm-payouts">
                {payouts.items.map((p) => {
                  const st = PAYOUT_STATUS[p.status];
                  const step = STEPS.findIndex((s) => s.key === p.status);
                  const inFlight = p.status === 'requested' || p.status === 'approved' || p.status === 'processing';
                  return (
                    <li key={p.id} className="vm-payout">
                      <div className="vm-payout__top">
                        <span className="money num vm-payout__amount">{money(p.amountMinorUnits, p.currency, locale)}</span>
                        <span className={`badge ${st?.tone ?? ''}`}>{st ? t(st.label, st.en) : p.status}</span>
                        <span className="vm-payout__date">{when(p.requestedAt, locale)}</span>
                      </div>
                      <span className="vm-payout__bank">
                        {t('إلى', 'To')} {p.bank.bankName} <span className="num">••{p.bank.ibanLast4}</span>
                      </span>
                      {inFlight ? (
                        <ol className="vm-steps" aria-label={t('مراحل السحب', 'Payout stages')}>
                          {STEPS.map((s, i) => (
                            <li key={s.key} className="vm-step" data-done={i <= step}>
                              <span className="vm-step__dot" aria-hidden>
                                <Icon name={i <= step ? 'check' : 'minus'} size={11} />
                              </span>
                              <span className="vm-step__label">{t(s.label, s.en)}</span>
                              {i < STEPS.length - 1 ? <span className="vm-step__line" data-done={i < step} aria-hidden /> : null}
                            </li>
                          ))}
                        </ol>
                      ) : null}
                      {p.rejectReason ? (
                        <p className="vm-payout__note vm-payout__note--danger">
                          <Icon name="alert" size={13} />
                          <span>{t('«', '“')}{p.rejectReason}{t('»', '”')}</span>
                        </p>
                      ) : null}
                      {p.transferReference ? (
                        <p className="vm-payout__note">
                          <Icon name="info" size={13} />
                          <span>
                            {t('مرجع التحويل', 'Transfer reference')} <span className="num">{p.transferReference}</span>
                          </span>
                        </p>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
            <MoreButton list={payouts} />
          </section>
        </div>
      ) : null}
    </div>
  );
}
