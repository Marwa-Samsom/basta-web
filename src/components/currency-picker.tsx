'use client';

import { useState } from 'react';
import { Icon } from '@/components/icons';
import { useLocale, useT } from '@/components/locale';
import { chooseCurrency } from '@/lib/currency';
import { useConfirm } from '@/components/confirm';
import type { CurrencyOption } from '@/lib/storefront';

/**
 * عملة العرض في رأس المتجر — قرار 18 أكتوبر 2026. يظهر الرمز وحده (JOD) كي
 * لا يزاحم البحث، وفوقه قائمة أصلية شفّافة بأسماء العملات كاملة: لوحة المفاتيح
 * وقارئ الشاشة وقائمة الجوال الأصلية تعمل كما هي بلا قائمة مصنوعة.
 */
export function CurrencyPicker({ current, options }: { current: string; options: CurrencyOption[] }) {
  const t = useT();
  const locale = useLocale();
  const [busy, setBusy] = useState(false);
  const ask = useConfirm();
  if (options.length < 2) return null;
  const label = t('عملة العرض والدفع', 'Display and payment currency');
  return (
    <label className="cur-pick" data-busy={busy || undefined} title={label}>
      <span className="cur-pick__code num" aria-hidden="true">
        {current}
      </span>
      <Icon name="chev-down" size={14} />
      <select
        className="cur-pick__select"
        aria-label={label}
        value={current}
        disabled={busy}
        onChange={(e) => {
          setBusy(true);
          // «تراجع» عن ترك تغييرات لم تُحفظ: القائمة تعود إلى العملة الحالية وتُفتح (10 ديسمبر 2026)
          void chooseCurrency(e.target.value, ask).then((moved) => {
            if (!moved) setBusy(false);
          });
        }}
      >
        {options.map((c) => (
          <option key={c.code} value={c.code}>
            {locale === 'en' ? c.nameEn : c.nameAr} ({c.code})
          </option>
        ))}
      </select>
    </label>
  );
}
