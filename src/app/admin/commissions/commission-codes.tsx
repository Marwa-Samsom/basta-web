'use client';

import { useState } from 'react';
import { Feedback, FieldError, MoreButton, invalidProps, sendForm } from '@/components/admin';
import { useConfirm } from '@/components/confirm';
import { DateField } from '@/components/date-field';
import { Icon } from '@/components/icons';
import { useLocale, useT } from '@/components/locale';
import { ClearableInput } from '@/components/ui';
import { api } from '@/lib/api';
import { useFieldErrors } from '@/lib/field-errors';
import { useAction, useAdminList } from '@/lib/admin';
import { when } from '@/lib/orders';

type CodeState = 'active' | 'scheduled' | 'expired' | 'exhausted' | 'off';

interface CommissionCode {
  id: string;
  code: string;
  pointsBps: number;
  startsAt: string | null;
  endsAt: string | null;
  durationDays: number;
  maxRedemptions: number | null;
  redeemedCount: number;
  isActive: boolean;
  state: CodeState;
}

interface Redemption {
  id: string;
  vendorId: string;
  redeemedAt: string;
  expiresAt: string;
  pointsBps: number;
  active: boolean;
  vendor: { nameAr: string; slug: string };
}

const STATE: Record<CodeState, { label: string; en: string; tone: string }> = {
  active: { label: 'فعّال', en: 'Active', tone: 'badge--success' },
  scheduled: { label: 'مجدول', en: 'Scheduled', tone: 'badge--info' },
  exhausted: { label: 'استُنفد', en: 'Used up', tone: 'badge--warning' },
  expired: { label: 'منتهٍ', en: 'Expired', tone: 'badge--pending' },
  off: { label: 'موقوف', en: 'Deactivated', tone: 'badge--pending' },
};

// «أعلن عنه للمتاجر» مؤشَّرة افتراضياً (27 نوفمبر 2026): إعلان في لوحات المتاجر المعتمدة وإشعار وبريد
const EMPTY = { code: '', points: '2', startsAt: '', endsAt: '', days: '30', max: '', announce: true };
const pad2 = (n: number) => String(n).padStart(2, '0');
const local = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
/**
 * «حتى» بعد أسبوع من «يُتاح من» — ومن الآن على رأس الساعة إن كانت البداية فارغة. يُغيَّر أو يُمحى، وما غيّره
 * المدير بيده لا تلحقه البداية بعدها. كان فارغاً فيُنشر الرمز بلا نهاية ويبقى إعلانه في لوحات المتاجر ما دام
 * الرمز شغّالاً (قرار صاحبة المشروع، 1–2 ديسمبر 2026)
 */
function weekAhead(start = ''): string {
  if (start) {
    const s = new Date(start);
    if (!Number.isNaN(s.getTime())) return local(new Date(s.getFullYear(), s.getMonth(), s.getDate() + 7, s.getHours(), s.getMinutes()));
  }
  const now = new Date();
  return local(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7, now.getHours(), 0));
}
/** «يُتاح من» الآن على رأس الساعة، و«حتى» بعد أسبوع منها — ظاهرتان فيُرى أن النهاية محسوبة من البداية (5 ديسمبر 2026) */
const fresh = () => {
  const n = new Date();
  const startsAt = local(new Date(n.getFullYear(), n.getMonth(), n.getDate(), n.getHours(), 0));
  return { ...EMPTY, startsAt, endsAt: weekAhead(startsAt) };
};
const points = (bps: number) => (bps / 100).toLocaleString('en', { maximumFractionDigits: 2 });

type CodeKey = 'code' | 'points' | 'days' | 'max' | 'startsAt' | 'endsAt';
/** مسار الخادم ← خانة النموذج: النقاط والمدة والحدّ بأسمائها في الطلب */
const CODE_FIELD: Record<string, CodeKey> = { code: 'code', pointsBps: 'points', durationDays: 'days', maxRedemptions: 'max', startsAt: 'startsAt', endsAt: 'endsAt' };

/** المتاجر التي فعّلت رمزاً وحتى متى — تُجلب حين تُفتح */
function Redemptions({ id }: { id: string }) {
  const t = useT();
  const locale = useLocale();
  const list = useAdminList<Redemption>(`/admin/finance/commission-codes/${id}/redemptions`, (r) => r.id);
  if (list.error) return <p className="ac2-section-empty">{list.error}</p>;
  if (!list.data) return <p className="ac2-section-empty">…</p>;
  if (list.items.length === 0) return <p className="ac2-section-empty">{t('لم يفعّله متجر بعد.', 'No shop has redeemed it yet.')}</p>;
  return (
    <>
      <ul className="ac2-redemptions">
        {list.items.map((r) => (
          <li key={r.id}>
            <strong>{r.vendor.nameAr}</strong>{' '}
            <span className="ac2-muted-cell">
              {t(`فعّله ${when(r.redeemedAt, locale)} — حتى ${when(r.expiresAt, locale)}`, `Redeemed ${when(r.redeemedAt, locale)} — until ${when(r.expiresAt, locale)}`)}
            </span>{' '}
            <span className={`badge ${r.active ? 'badge--success' : 'badge--pending'}`}>{r.active ? t('سارٍ', 'Running') : t('انتهى', 'Ended')}</span>
          </li>
        ))}
      </ul>
      <MoreButton list={list} />
    </>
  );
}

/**
 * رموز خصم العمولة — بين المنصة والمتاجر وحدها، لا يراها المشتري (قرار صاحب المشروع 19 نوفمبر 2026).
 * الرمز ينقص نسبة المتجر (متجره أو العامة) بنقاط مدةً من لحظة تفعيله في «المحفظة»، لا تحت الصفر، ثم
 * تعود وحدها. والإيقاف يمنع تفعيلات جديدة ولا يسحب خصماً بدأ.
 */
export function CommissionCodes() {
  const t = useT();
  const locale = useLocale();
  const ask = useConfirm();
  const act = useAction();
  const [f, setF] = useState(fresh);
  /** غيّر المدير «حتى» بيده — فلا تلحق «يُتاح من» بعدها */
  const [endTouched, setEndTouched] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const list = useAdminList<CommissionCode>('/admin/finance/commission-codes', (c) => c.id);
  const fe = useFieldErrors<CodeKey>();
  const edit = (key: CodeKey, patch: Partial<typeof EMPTY>) => {
    fe.clear(key);
    setF({ ...f, ...patch });
  };

  const create = () =>
    act.run(async () => {
      await sendForm(
        fe,
        (path) => CODE_FIELD[path] ?? null,
        t('تعذّر نشر الرمز.', "Couldn't publish the code."),
        () =>
          api('/admin/finance/commission-codes', {
            method: 'POST',
            body: {
              code: f.code.trim().toUpperCase(),
              pointsBps: Math.round(Number(f.points) * 100),
              durationDays: Number(f.days),
              ...(f.max ? { maxRedemptions: Number(f.max) } : {}),
              ...(f.startsAt ? { startsAt: new Date(f.startsAt).toISOString() } : {}),
              ...(f.endsAt ? { endsAt: new Date(f.endsAt).toISOString() } : {}),
              announce: f.announce,
            },
          }),
      );
      setF(fresh());
      setEndTouched(false);
      list.reload();
    }, f.announce
      ? t(`نُشر الرمز ${f.code.trim().toUpperCase()} وأُعلن عنه للمتاجر — تجده في «الإعلانات».`, `Code ${f.code.trim().toUpperCase()} published and announced to shops — find it in “Announcements”.`)
      : t(`نُشر الرمز ${f.code.trim().toUpperCase()} — أرسله للمتاجر.`, `Code ${f.code.trim().toUpperCase()} published — send it to shops.`));

  const deactivate = async (c: CommissionCode) => {
    const sure = await ask({
      title: t(`توقف الرمز ${c.code}؟`, `Deactivate code ${c.code}?`),
      body: t('لا يفعّله متجر بعد الآن، وإعلانه للمتاجر يتوقف. المتاجر التي فعّلته تبقى على خصمها حتى نهاية مدتها.', 'No shop can redeem it from now on, and its announcement to shops stops. Shops that already redeemed it keep their discount until it ends.'),
      confirmLabel: t('أوقف الرمز', 'Deactivate code'),
      danger: true,
    });
    if (!sure) return;
    void act.run(async () => {
      await api(`/admin/finance/commission-codes/${c.id}/deactivate`, { method: 'POST' });
      list.reload();
    }, t('أُوقف الرمز.', 'Code deactivated.'));
  };

  const valid = /^[A-Za-z0-9_-]{3,30}$/.test(f.code.trim()) && Number(f.points) > 0 && Number(f.points) <= 50 && Number(f.days) >= 1 && Number(f.days) <= 365;

  return (
    <section id="commission-codes" className="card card--flush" aria-label={t('رموز خصم العمولة', 'Commission discount codes')}>
      <header className="card__head">
        <h2 className="ac2-title">{t('رموز خصم العمولة', 'Commission discount codes')}</h2>
        <span className="ac2-hint">{t('بين المنصة والمتاجر — المتجر يكتبه في «المحفظة»، والمشتري لا يراه', 'Between the platform and shops — a shop types it in “Wallet”; buyers never see it')}</span>
      </header>

      <div className="ac2-pad">
        <Feedback error={act.error} notice={act.notice} />
        <div className="ac2-form">
          <label className="field">
            <span className="field__label">{t('الرمز', 'Code')}</span>
            <ClearableInput
              className="field__control num"
              dir="ltr"
              placeholder="WELCOME2"
              value={f.code}
              onChange={(e) => edit('code', { code: e.target.value.toUpperCase() })}
              {...invalidProps('cc-code', fe.of('code'))}
            />
            <FieldError id="cc-code" message={fe.of('code')} />
          </label>
          <label className="field">
            <span className="field__label">{t('نقاط من العمولة', 'Commission points off')}</span>
            <ClearableInput
              className="field__control num"
              dir="ltr"
              inputMode="decimal"
              value={f.points}
              onChange={(e) => edit('points', { points: e.target.value })}
              {...invalidProps('cc-points', fe.of('points'))}
            />
            <FieldError id="cc-points" message={fe.of('points')} />
          </label>
          <label className="field">
            <span className="field__label">{t('مدة الخصم (أيام)', 'Discount duration (days)')}</span>
            <ClearableInput
              className="field__control num"
              dir="ltr"
              inputMode="numeric"
              value={f.days}
              onChange={(e) => edit('days', { days: e.target.value })}
              {...invalidProps('cc-days', fe.of('days'))}
            />
            <FieldError id="cc-days" message={fe.of('days')} />
          </label>
          <label className="field">
            <span className="field__label">{t('أقصى عدد متاجر', 'Maximum shops')}</span>
            <ClearableInput
              className="field__control num"
              dir="ltr"
              inputMode="numeric"
              placeholder="∞"
              value={f.max}
              onChange={(e) => edit('max', { max: e.target.value })}
              {...invalidProps('cc-max', fe.of('max'))}
            />
            <FieldError id="cc-max" message={fe.of('max')} />
          </label>
          <div className="field ac2-form__date">
            <span className="field__label">{t('يُتاح من', 'Available from')}</span>
            <DateField
              withTime
              clearable
              label={t('يُتاح من', 'Available from')}
              value={f.startsAt}
              onChange={(v) => {
                fe.clear('endsAt');
                edit('startsAt', endTouched ? { startsAt: v } : { startsAt: v, endsAt: weekAhead(v) });
              }}
              invalid={fe.has('startsAt')}
              describedBy="cc-starts-error"
            />
            <FieldError id="cc-starts" message={fe.of('startsAt')} />
          </div>
          <div className="field ac2-form__date">
            <span className="field__label">{t('حتى', 'Until')}</span>
            <DateField
              withTime
              clearable
              label={t('حتى', 'Until')}
              value={f.endsAt}
              onChange={(v) => {
                setEndTouched(true);
                edit('endsAt', { endsAt: v });
              }}
              invalid={fe.has('endsAt')}
              describedBy="cc-ends-error"
            />
            <FieldError id="cc-ends" message={fe.of('endsAt')} />
          </div>
          <label className="ac2-check">
            <input type="checkbox" checked={f.announce} onChange={(e) => setF({ ...f, announce: e.target.checked })} />
            <span>{t('أعلن عنه للمتاجر', 'Announce it to shops')}</span>
          </label>
          <div className="ac2-form__actions">
            <button type="button" className="btn btn--primary" disabled={act.busy || !valid} onClick={() => void create()}>
              {t('انشر الرمز', 'Publish code')}
            </button>
          </div>
        </div>
        {Number(f.points) > 0 ? (
          <p className="ac2-hint">
            {t(
              `مثال: نسبة عامة 10% تصير ${Math.max(0, 10 - Number(f.points))}%، ونسبة متجر خاصة 5% تصير ${Math.max(0, 5 - Number(f.points))}% — لمدة ${f.days || '…'} يوماً من تفعيل كل متجر، ومرة واحدة لكل متجر.`,
              `Example: a 10% general rate becomes ${Math.max(0, 10 - Number(f.points))}%, and a 5% shop rate becomes ${Math.max(0, 5 - Number(f.points))}% — for ${f.days || '…'} days from each shop’s redemption, once per shop.`,
            )}
          </p>
        ) : null}
        {f.announce ? (
          <p className="ac2-hint">
            {t(
              'نافذة في لوحة كل متجر معتمد في نافذة تفعيل الرمز، وإشعار وبريد لأصحابها، وزرّ «فعّل الآن» إلى المحفظة والرمز مكتوب. لا يراها متجر فعّله، وتتوقف حين يُوقف الرمز أو يُستنفد.',
              'A popup in every approved shop’s dashboard during the code’s window, plus a notification and email to the owners, with an “Activate now” button to the wallet with the code filled in. Shops that redeemed it don’t see it, and it stops when the code is deactivated or used up.',
            )}
          </p>
        ) : null}
      </div>

      {list.error ? (
        <p className="ac2-section-empty">{list.error}</p>
      ) : !list.data ? null : list.items.length === 0 ? (
        <p className="ac2-section-empty">{t('لا رموز بعد.', 'No codes yet.')}</p>
      ) : (
        <>
          <div className="table-wrap" tabIndex={0} role="region" aria-label={t('رموز خصم العمولة', 'Commission discount codes')}>
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">{t('الرمز', 'Code')}</th>
                  <th scope="col">{t('النقاط', 'Points')}</th>
                  <th scope="col">{t('المدة', 'Duration')}</th>
                  <th scope="col">{t('المتاجر', 'Shops')}</th>
                  <th scope="col">{t('نافذة التفعيل', 'Redemption window')}</th>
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
                      <span className="num ac2-code">{c.code}</span>
                    </td>
                    <td className="num" data-label={t('النقاط', 'Points')}>
                      −{points(c.pointsBps)}
                    </td>
                    <td data-label={t('المدة', 'Duration')}>{t(`${c.durationDays} يوماً`, `${c.durationDays} days`)}</td>
                    <td data-label={t('المتاجر', 'Shops')}>
                      <button type="button" className="btn btn--ghost btn--sm" aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)}>
                        <span className="num">
                          {c.redeemedCount} / {c.maxRedemptions ?? '∞'}
                        </span>
                        <Icon name="chev-down" size={13} />
                      </button>
                      {open === c.id ? <Redemptions id={c.id} /> : null}
                    </td>
                    <td className="ac2-muted-cell" data-label={t('نافذة التفعيل', 'Redemption window')}>
                      {c.startsAt ? when(c.startsAt, locale) : t('الآن', 'Now')} — {c.endsAt ? when(c.endsAt, locale) : t('مفتوحة', 'Open-ended')}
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
                ))}
              </tbody>
            </table>
          </div>
          <MoreButton list={list} />
        </>
      )}
    </section>
  );
}
