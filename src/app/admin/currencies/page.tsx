'use client';

import { useState } from 'react';
import { AdminHeader, Feedback, FieldError, Loading, MoreButton, invalidProps, sendForm } from '@/components/admin';
import { Icon } from '@/components/icons';
import { useLocale, useT } from '@/components/locale';
import { api, ApiError } from '@/lib/api';
import { useConfirm } from '@/components/confirm';
import { pct, useAction, useAdminData, useAdminList } from '@/lib/admin';
import { counted, type Counted } from '@/lib/arabic-count';
import { money, when } from '@/lib/orders';
import { CURRENCIES } from '@/lib/vendor';
import { ClearableInput } from '@/components/ui';
import { useFieldErrors } from '@/lib/field-errors';

interface Data {
  spreadBps: number;
  currencies: { code: string; nameAr: string; symbol: string; minorUnitDigits: number; minPayoutMinorUnits: string; isActive: boolean; isBase: boolean; currentRate: string | null }[];
}

/** سطر في سجلّ الأسعار — «الساري» يعلّمه الخادم: الأحدث قبل اللحظة لكل عملة، كما يسعّر الدفع */
interface RateRow {
  id: string;
  quoteCode: string;
  rate: string;
  source: string;
  effectiveAt: string;
  current: boolean;
}

/**
 * علامة العملة بلغة الموقع: العربية كما في جدول العملات («ر.س»)، والإنجليزية كما تكتبها المبالغ في الموقع
 * كله («SAR 10.00»، «$10.00») — كانت العلامة العربية وحدها في الجدول الإنجليزي (9 ديسمبر 2026)
 */
function symbolIn(locale: 'ar' | 'en', c: { code: string; symbol: string }): string {
  if (locale !== 'en') return c.symbol;
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency: c.code }).formatToParts(0).find((p) => p.type === 'currency')?.value ?? c.code;
  } catch {
    return c.code;
  }
}

const ROWS: Counted = { one: 'سطر واحد', two: 'سطران', plural: '# أسطر', accusative: '# سطراً', genitive: '# سطر' };

/**
 * AD-11 — العملات وأسعار الصرف. السعر يُضاف ولا يُعدَّل ولا يُحذف: الجدول
 * للإضافة فقط، وكل طلب سابق على لقطته.
 */
export default function AdminCurrenciesPage() {
  const t = useT();
  const locale = useLocale();
  const { data, error, forbidden, reload } = useAdminData<Data>('/admin/currencies');
  // السجلّ بصفحات من الخادم — كانت الصفحة تقصّه على أحدث 50 بلا «المزيد» ولا عدّ (ACFG-016، 2 نوفمبر 2026)
  const history = useAdminList<RateRow>('/admin/fx-rates', (h) => h.id);
  const ask = useConfirm();
  const act = useAction();
  const [quote, setQuote] = useState('');
  const [rate, setRate] = useState('');
  const [source, setSource] = useState('');
  const fe = useFieldErrors<'quote' | 'rate' | 'source'>();
  if (!data) return <Loading error={error} forbidden={forbidden} />;

  const base = data.currencies.find((c) => c.isBase)?.code ?? 'USD';
  const rateOk = /^\d+(\.\d{1,10})?$/.test(rate);
  // السعر المكتوب بصيغة خاطئة: سببه تحته من أول حرف — كان إطاراً أحمر بلا سبب
  const rateError = rate !== '' && !rateOk ? t('السعر عدد موجب حتى عشر خانات.', 'The rate is a positive number with up to ten decimal places.') : fe.of('rate');
  const nameOf = (c: Data['currencies'][number]) => (locale === 'en' ? (CURRENCIES.find((x) => x.code === c.code)?.nameEn ?? c.nameAr) : c.nameAr);

  return (
    <div className="ac2-page">
      <AdminHeader
        title={t('العملات وأسعار الصرف', 'Currencies and exchange rates')}
        hint={t(`هامش فرق الصرف ${pct(data.spreadBps)} — يُحرَّر من الإعدادات.`, `Exchange spread ${pct(data.spreadBps, locale)} — edited in Settings.`)}
      />
      <div className="alert alert--warning ac2-callout">
        <Icon name="alert" size={16} />
        <span>
          {t(
            'تحديث سعر الصرف لا يغيّر أرباح أي طلب سابق — الطلب يحمل سعره الملقوط لحظة الشراء. الأسعار تُضاف ولا تُعدَّل ولا تُحذف.',
            'Updating an exchange rate does not change the earnings of any past order — each order keeps the rate captured at the moment of purchase. Rates are only added, never edited or deleted.',
          )}
        </span>
      </div>
      <Feedback error={act.error} notice={act.notice} />

      <section className="card card--flush" aria-label={t('العملات', 'Currencies')}>
        <header className="card__head">
          <h2 className="ac2-title">{t('العملات', 'Currencies')}</h2>
          <span className="ac2-end ac2-hint">
            {t('عملة المحاسبة:', 'Accounting currency:')} <span className="num ac2-code">{base}</span>
          </span>
        </header>
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('العملات', 'Currencies')}>
          <table className="table">
            <thead>
              <tr>
                <th scope="col">{t('الرمز', 'Code')}</th>
                <th scope="col">{t('الاسم', 'Name')}</th>
                <th scope="col">{t('العلامة', 'Symbol')}</th>
                <th scope="col">{t('الخانات', 'Decimals')}</th>
                <th scope="col">{t('حدّ السحب الأدنى', 'Minimum payout')}</th>
                <th scope="col">{t('الحالة', 'Status')}</th>
                <th scope="col" className="end">
                  {t('السعر مقابل الدولار', 'Rate against USD')}
                </th>
              </tr>
            </thead>
            <tbody>
              {data.currencies.map((c) => (
                <tr key={c.code}>
                  <td>
                    <span className="num ac2-code">{c.code}</span>
                  </td>
                  <td data-label={t('الاسم', 'Name')}>
                    {nameOf(c)} {c.isBase ? <span className="badge badge--info">{t('المحاسبة', 'Accounting')}</span> : null}
                  </td>
                  <td className="ac2-symbol" data-label={t('العلامة', 'Symbol')}>
                    {symbolIn(locale, c)}
                  </td>
                  <td className="num ac2-dec" data-three={c.minorUnitDigits === 3} data-label={t('الخانات', 'Decimals')}>
                    {c.minorUnitDigits}
                  </td>
                  <td className="money num" data-label={t('حدّ السحب الأدنى', 'Minimum payout')}>
                    {money(c.minPayoutMinorUnits, c.code, locale)}
                  </td>
                  <td data-label={t('الحالة', 'Status')}>
                    {c.isActive ? <span className="badge badge--success">{t('مفعّلة', 'Active')}</span> : <span className="badge badge--pending">{t('موقوفة', 'Inactive')}</span>}
                  </td>
                  <td className="num end" data-label={t('السعر مقابل الدولار', 'Rate against USD')}>
                    {c.currentRate ?? '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="ac2-split ac2-split--narrow">
        <section className="card card--flush" aria-label={t('سجلّ أسعار الصرف', 'Exchange rate history')}>
          <header className="card__head">
            <h2 className="ac2-title">{t('سجلّ أسعار الصرف', 'Exchange rate history')}</h2>
            <span className="badge badge--info">{t('إضافة فقط', 'Add-only')}</span>
            {history.data ? (
              <span className="ac2-hint">{t(counted(history.total, ROWS), `${history.total} ${history.total === 1 ? 'row' : 'rows'}`)}</span>
            ) : null}
            <span className="ac2-end ac2-hint">
              {t('هامش فرق الصرف', 'Exchange spread')} <span className="num ac2-code">{pct(data.spreadBps, locale)}</span>
            </span>
          </header>
          {!history.data ? (
            <Loading error={history.error} forbidden={history.forbidden} />
          ) : history.items.length === 0 ? (
            <p className="ac2-section-empty">{t('لم يُسجَّل أي سعر بعد.', 'No rate has been recorded yet.')}</p>
          ) : (
            <div className="table-wrap" tabIndex={0} role="region" aria-label={t('أسعار الصرف', 'Exchange rates')}>
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">{t('الزوج', 'Pair')}</th>
                    <th scope="col">{t('السعر', 'Rate')}</th>
                    <th scope="col">{t('المصدر', 'Source')}</th>
                    <th scope="col" className="end">
                      {t('السريان', 'Effective')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {history.items.map((h) => (
                    <tr key={h.id} data-tone={h.current ? 'success' : undefined}>
                      <td className="num">USD → {h.quoteCode}</td>
                      <td className="num ac2-rate" data-label={t('السعر', 'Rate')}>
                        {h.rate}
                      </td>
                      <td className="ac2-muted-cell" data-label={t('المصدر', 'Source')} data-ugc>
                        {h.source}
                      </td>
                      <td className="end" data-label={t('السريان', 'Effective')}>
                        <span className="ac2-muted-cell">{when(h.effectiveAt, locale)}</span> {h.current ? <span className="badge badge--success">{t('الساري', 'Current')}</span> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <MoreButton list={history} />
            </div>
          )}
        </section>

        <section className="card ac2-sticky" aria-label={t('أضف سعراً', 'Add a rate')}>
          <h2 className="ac2-title">{t('أضف سعراً', 'Add a rate')}</h2>
          <label className="field">
            <span className="field__label">{t('الزوج', 'Pair')}</span>
            <select className="field__control num" value={quote} onChange={(e) => (fe.clear('quote'), setQuote(e.target.value))} {...invalidProps('fx-quote', fe.of('quote'))}>
              <option value="">{t('اختر العملة', 'Choose currency')}</option>
              {data.currencies.filter((c) => c.code !== 'USD').map((c) => (
                <option key={c.code} value={c.code}>
                  USD → {c.code}
                </option>
              ))}
            </select>
            <FieldError id="fx-quote" message={fe.of('quote')} />
          </label>
          <label className="field">
            <span className="field__label">{t('السعر — وحدات لكل دولار', 'Rate — units per US dollar')}</span>
            <ClearableInput
              className="field__control num"
              dir="ltr"
              inputMode="decimal"
              placeholder="3.7503"
              value={rate}
              onChange={(e) => (fe.clear('rate'), setRate(e.target.value))}
              {...invalidProps('fx-rate', rateError)}
            />
            <FieldError id="fx-rate" message={rateError} />
          </label>
          <label className="field">
            <span className="field__label">{t('المصدر', 'Source')}</span>
            <ClearableInput
              className="field__control"
              value={source}
              onChange={(e) => (fe.clear('source'), setSource(e.target.value))}
              placeholder={t('البنك المركزي', 'Central bank')}
              {...invalidProps('fx-source', fe.of('source'))}
            />
            <FieldError id="fx-source" message={fe.of('source')} />
          </label>
          <button
            type="button"
            className="btn btn--primary"
            disabled={act.busy || !quote || !rateOk || source.trim().length < 2}
            onClick={() =>
              void act.run(async () => {
                const fallback = t('تعذّر إضافة السعر.', "Couldn't add the rate.");
                /**
                 * سعر يبعد عن الساري أكثر من 20% يردّه الخادم بـ needsConfirm (10 ديسمبر 2026): خانة زائدة كانت
                 * تسعّر كل الطلبات الجديدة بعشرة أضعاف. يُسأل المدير برسالة الخادم ثم يُعاد الإرسال بالتأكيد.
                 */
                const post = (confirm: boolean) =>
                  sendForm(fe, ['quote', 'rate', 'source'], fallback, () =>
                    api('/admin/fx-rates', { method: 'POST', body: { quote, rate, source, ...(confirm ? { confirm: true } : {}) } }).catch(async (err: unknown) => {
                      if (confirm || !(err instanceof ApiError) || !err.details?.['needsConfirm']) throw err;
                      return 'ask' as const;
                    }),
                  );
                if ((await post(false)) === 'ask') {
                  const sure = await ask({
                    title: t('السعر بعيد عن الساري — تحفظه؟', 'This rate is far from the current one — save it?'),
                    body: (
                      <p>
                        {t('الساري', 'Current')} <bdi className="num">{quote}</bdi>: <bdi className="num">{data.currencies.find((c) => c.code === quote)?.currentRate ?? '—'}</bdi> ← <bdi className="num">{rate}</bdi>.{' '}
                        {t('يسري فوراً على كل طلب جديد. تأكّد من الخانات قبل الحفظ.', 'It applies to every new order immediately. Check the digits before saving.')}
                      </p>
                    ),
                    confirmLabel: t('احفظ هذا السعر', 'Save this rate'),
                    danger: true,
                  });
                  // التراجع لا يرسم شريط خطأ
                  if (!sure) throw new Error('');
                  await post(true);
                }
                setRate('');
                reload();
                history.reload();
              }, t('أُضيف السعر. يسري على الطلبات من الآن.', 'Rate added. It applies to orders from now on.'))
            }
          >
            {t('أضف السعر', 'Add rate')}
          </button>
          <p className="ac2-fine">{t('يُضاف السعر بتاريخ اليوم ويصبح الساري. الأسعار السابقة تبقى في السجلّ.', 'The rate is added with today’s date and becomes current. Earlier rates stay in the history.')}</p>
        </section>
      </div>
    </div>
  );
}
