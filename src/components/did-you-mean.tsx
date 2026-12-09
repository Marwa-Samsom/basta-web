import Link from 'next/link';
import { Fragment } from 'react';
import { LtrCodes } from '@/components/ltr-codes';
import { translator, type Locale } from '@/lib/i18n';

/**
 * «هل تقصد: X، Y؟» تحت رسالة «لا نتائج» — في كل صندوق بحث (طلب صاحبة المشروع، 1 ديسمبر 2026: كتبت
 * «munier» في «كل المتاجر» فلم تجد شيئاً ولا دلالة). الأسماء من الخادم (didYouMean): أقرب ثلاثة من
 * القائمة نفسها وبصلاحية صاحبها. كل اسم يعيد البحث نفسه به وتبقى تصفيات الصفحة كما هي:
 * · `onPick` في صفحات اللوحات (حالة في الصفحة) — زرّ يضع الاسم في خانة البحث؛
 * · `hrefFor` في صفحات الخادم (البحث في الرابط) — رابط يعمل بلا JavaScript.
 * بلا هوكات: يعمل في مكوّنات الخادم والعميل معاً.
 */
export function DidYouMean({
  names,
  locale,
  onPick,
  hrefFor,
}: {
  names?: readonly string[] | null | undefined;
  locale: Locale;
  onPick?: (name: string) => void;
  hrefFor?: (name: string) => string;
}) {
  if (!names?.length) return null;
  const t = translator(locale);
  return (
    <p className="dym" data-testid="did-you-mean">
      {t('هل تقصد: ', 'Did you mean: ')}
      {names.map((name, i) => (
        <Fragment key={name}>
          {i > 0 ? t('، ', ', ') : null}
          {hrefFor ? (
            <Link href={hrefFor(name)} className="dym__name">
              <LtrCodes text={name} />
            </Link>
          ) : (
            <button type="button" className="dym__name" onClick={() => onPick?.(name)}>
              <LtrCodes text={name} />
            </button>
          )}
        </Fragment>
      ))}
      {t('؟', '?')}
    </p>
  );
}
