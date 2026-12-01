'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useT } from '@/components/locale';

export interface PromoItem {
  id: string;
  title: string | null;
  /** مسار داخلي فُحص على الخادم — null بلا رابط */
  href: string | null;
  src: string;
}

/**
 * شريط لافتات «عروض» في الرئيسية. لافتة صورتها لا تُحمَّل (رابط مكسور أو ملف حُذف) تختفي، وبلا لافتة
 * سليمة يختفي الشريط كله — كانت تظهر أيقونة صورة مكسورة واسمها (30 نوفمبر 2026)
 */
export function PromoStrip({ promos }: { promos: PromoItem[] }) {
  const [broken, setBroken] = useState<ReadonlySet<string>>(() => new Set());
  const markBroken = (id: string) => setBroken((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
  const shown = promos.filter((p) => !broken.has(p.id));
  const t = useT();
  if (shown.length === 0) return null;
  return (
    <section className="sd-section sd-promo" aria-label={t('عروض', 'Offers')}>
      {shown.map((p) => {
        const img = <PromoImage promo={p} alt={p.title ?? t('عرض', 'Offer')} onBroken={() => markBroken(p.id)} />;
        return p.href ? (
          <Link key={p.id} href={p.href} className="sd-promo__item">
            {img}
          </Link>
        ) : (
          <div key={p.id} className="sd-promo__item">
            {img}
          </div>
        );
      })}
    </section>
  );
}

function PromoImage({ promo, alt, onBroken }: { promo: PromoItem; alt: string; onBroken: () => void }) {
  const ref = useRef<HTMLImageElement>(null);
  // خطأ تحميل وقع قبل أن تعمل JavaScript لا يصل onError: يُفحص بعد الرسم
  useEffect(() => {
    const el = ref.current;
    if (el && el.complete && el.naturalWidth === 0) onBroken();
    // يُفحص مرة لكل صورة
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [promo.src]);
  // eslint-disable-next-line @next/next/no-img-element
  return <img ref={ref} src={promo.src} alt={alt} onError={onBroken} />;
}
