'use client';

import '@/styles/screens/vendor-coupons.css';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { Alert, ClearableInput } from '@/components/ui';
import { useFieldErrors } from '@/lib/field-errors';
import { useLocale, useT } from '@/components/locale';
import { api } from '@/lib/api';
import { pct } from '@/lib/admin';
import { formatDate } from '@/lib/i18n';
import { useReturnTick } from '@/lib/fresh';

interface CommissionStatus {
  baseBps: number;
  effectiveBps: number;
  discount: { code: string; pointsBps: number; expiresAt: string } | null;
}

/** شكل رمز خصم العمولة كما تنشره الإدارة — ما سواه في الرابط لا يُكتب في الخانة */
const CODE_SHAPE = /^[A-Z0-9_-]{3,30}$/;

/**
 * «عندك رمز خصم على العمولة؟» — رمز تنشره الإدارة للمتاجر (19 نوفمبر 2026). المشتري لا يراه: يُكتب هنا
 * لا في السلة. ما دام فعّالاً فعمولة المتجر = نسبته العادية ناقص النقاط حتى نهاية مدته، ثم تعود وحدها.
 *
 * زرّ «فعّل الآن» في إعلان الرمز وإشعاره (27 نوفمبر 2026) يفتح المحفظة بـ ?commissionCode=الرمز: يُكتب في
 * الخانة وينزل إليها التركيز، والتفعيل يبقى بضغطة صاحب المتجر. رابط بغير شكل الرمز لا يُكتب.
 */
export function CommissionCodeCard() {
  // useSearchParams يحتاج حدّ Suspense في صفحة تُبنى مسبقاً
  return (
    <Suspense>
      <Card />
    </Suspense>
  );
}

function Card() {
  const t = useT();
  const locale = useLocale();
  const raw = (useSearchParams().get('commissionCode') ?? '').trim().toUpperCase();
  const linked = CODE_SHAPE.test(raw) ? raw : '';
  const input = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<CommissionStatus | null>(null);
  const [code, setCode] = useState(linked);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /** رمز غير معروف أو لم يُتَح أو انتهى — سببه تحت الخانة لا في الشريط */
  const fe = useFieldErrors<'code'>();
  const returned = useReturnTick();

  useEffect(() => {
    let alive = true;
    api<CommissionStatus>('/vendor/finance/commission')
      .then((s) => alive && setStatus(s))
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [returned]);

  // الرابط تغيّر والصفحة مفتوحة (ضغط الزرّ من المحفظة نفسها): الرمز الجديد في الخانة — أثناء الرسم لا بعده
  const [prefilled, setPrefilled] = useState(linked);
  if (linked && linked !== prefilled) {
    setPrefilled(linked);
    setCode(linked);
  }
  // والتركيز إلى الخانة
  useEffect(() => {
    if (!linked) return;
    input.current?.focus();
    input.current?.scrollIntoView({ block: 'center' });
  }, [linked]);

  const day = (iso: string) => formatDate(locale, iso, 'date');
  const discounted = (s: CommissionStatus) =>
    s.discount
      ? t(
          `عمولتك ${pct(s.effectiveBps)} بدل ${pct(s.baseBps)} حتى ${day(s.discount.expiresAt)}`,
          `Your commission is ${pct(s.effectiveBps, locale)} instead of ${pct(s.baseBps, locale)} until ${day(s.discount.expiresAt)}`,
        )
      : null;

  const redeem = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const s = await api<CommissionStatus>('/vendor/finance/commission-code', { method: 'POST', body: { code: code.trim() } });
      setStatus(s);
      // سطر الحالة فوق يقول «عمولتك 8% بدل 10% حتى …» — التأكيد هنا قصير لا يكرّره (1 ديسمبر 2026)
      setNotice(t('فُعِّل الرمز.', 'Code activated.'));
      setCode('');
      fe.reset();
    } catch (e) {
      setError(fe.fromApi(e, ['code'], t('تعذّر تفعيل الرمز.', "Couldn't activate the code.")));
      fe.focusFirst();
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card vcp-commission" aria-label={t('عمولة المنصة', 'Platform commission')}>
      <h2 className="vm-card-title">{t('عمولة المنصة', 'Platform commission')}</h2>
      {status ? (
        <p className="vcp-commission__rate" role="status">
          {discounted(status) ?? t(`عمولتك ${pct(status.baseBps)} على كل منتج يُباع.`, `Your commission is ${pct(status.baseBps, locale)} on every product sold.`)}
        </p>
      ) : null}
      <form
        className="vcp-commission__row"
        onSubmit={(e) => {
          e.preventDefault();
          if (code.trim()) void redeem();
        }}
      >
        <label className="field">
          <span className="field__label">{t('عندك رمز خصم على العمولة؟', 'Have a commission discount code?')}</span>
          <ClearableInput
            ref={input}
            className="field__control num"
            dir="ltr"
            aria-invalid={Boolean(fe.of('code')) || undefined}
            aria-describedby={fe.of('code') ? 'vcp-commission-code-error' : undefined}
            value={code}
            onChange={(e) => {
              setCode(e.target.value.toUpperCase());
              fe.clear('code');
            }}
          />
          {fe.of('code') ? (
            <p className="field__error" id="vcp-commission-code-error" role="alert">
              {fe.of('code')}
            </p>
          ) : null}
        </label>
        <button type="submit" className="btn btn--primary" disabled={busy || !code.trim()}>
          {t('فعّل', 'Activate')}
        </button>
      </form>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}
      <p className="vm-hint">
        {t(
          'رمز من بسطة يخفّض عمولتك لمدة محدّدة. ليس كوبوناً للمشترين.',
          'A code from Basta that lowers your commission for a set period. It isn’t a coupon for buyers.',
        )}
      </p>
    </section>
  );
}
