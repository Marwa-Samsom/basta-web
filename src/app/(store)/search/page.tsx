import type { Metadata } from 'next';
import Link from 'next/link';
import { Icon } from '@/components/icons';
import { Crumbs, Listing, hasFilters } from '@/components/listing';
import { EmptyState } from '@/components/ui';
import { pageCurrency } from '@/lib/currency-server';
import { nameIn } from '@/lib/i18n';
import { pageLocale, serverT } from '@/lib/i18n-server';
import { getShops, imageUrl, listParams, listProducts, type ShopCard } from '@/lib/storefront';

type Props = { searchParams: Promise<Record<string, string | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { q } = listParams(await searchParams);
  const t = await serverT();
  // نتائج البحث لا تُفهرس: كل كلمة صفحة، والصفحات الرقيقة تضرّ بترتيب الموقع
  return { title: q ? t(`بحث: ${q}`, `Search: ${q}`) : t('بحث', 'Search'), robots: { index: false, follow: true } };
}

/**
 * ST-04 نتائج البحث، و ST-05 بلا نتائج.
 *
 * «بلا نتائج» ليست طريقاً مسدوداً: تقترح المتاجر وتقول ما يمكن تجربته،
 * لأن المشتري الذي يُترك أمام صفحة فارغة يغادر.
 */
/**
 * متاجر يطابق اسمها البحث، أو ما بعد «متجر/محل/shop/store» في أوله — أربعة على الأكثر، ولا شيء عند الخطأ.
 * وإن لم يطابق اسمٌ فأقرب الأسماء بغلطة حرف («متجر بنت» ← «منت»)، و near: true ليُسأل «هل تقصد…؟»
 */
async function matchingShops(q: string): Promise<{ shops: ShopCard[]; near: boolean }> {
  const term = q.trim();
  if (term.length < 2) return { shops: [], near: false };
  const bare = term.replace(/^(?:متجر|محل|shop|store)\s+/i, '').trim();
  try {
    const first = await getShops({ q: term });
    if (first.items.length) return { shops: first.items.slice(0, 4), near: false };
    const second = bare && bare !== term ? await getShops({ q: bare }) : first;
    if (second.items.length) return { shops: second.items.slice(0, 4), near: false };
    const names = (second.didYouMean ?? first.didYouMean ?? []).slice(0, 2);
    const near = (await Promise.all(names.map((n) => getShops({ q: n }).then((r) => r.items[0])))).filter((c): c is ShopCard => !!c);
    return { shops: near, near: near.length > 0 };
  } catch {
    return { shops: [], near: false };
  }
}

export default async function SearchPage({ searchParams }: Props) {
  const locale = await pageLocale();
  // ما يعرفه الخادم بقيمته الصالحة وحده — روابط الإعلانات (utm_*) والمعطوب لا تُسقط الصفحة (DISC-033)،
  // ولا تُحمل في روابط الترتيب والتصفية والصفحات
  const query = listParams(await searchParams);
  const q = query['q'] ?? '';
  const t = await serverT();

  if (!q) {
    return (
      <EmptyState icon="search" title={t('ابحث في بسطة', 'Search Basta')}>
        {t('اكتب ما تبحث عنه في الأعلى — اسم منتج، أو ماركة، أو متجر.', "Type what you're looking for above — a product name, a brand, or a shop.")}
      </EmptyState>
    );
  }

  const [result, shops] = await Promise.all([
    listProducts(query, await pageCurrency(), locale),
    getShops().then((r) => r.items.slice(0, 6)).catch(() => []),
  ]);
  const filtered = hasFilters(query);
  // اسم متجر في البحث: «منت» أو «متجر منت» — المتجر نفسه فوق النتائج أو مكان «لا نتائج»، لا منتجاته وحدها (5 ديسمبر 2026)
  const { shops: named, near: namedNear } = (query['page'] ?? '1') === '1' && !filtered ? await matchingShops(q) : { shops: [], near: false };
  const namedShops =
    named.length > 0 ? (
      <section className="sd-section sd-named-shops" aria-labelledby="sd-named-shops">
        <h2 id="sd-named-shops" className="sd-section__title">
          {namedNear ? t('هل تقصد هذا المتجر؟', 'Did you mean this shop?') : t('متاجر بهذا الاسم', 'Shops with this name')}
        </h2>
        <div className="sd-tiles">
          {named.map((c) => (
            <Link key={c.id} href={`/s/${encodeURIComponent(c.slug)}`} className="sd-tile">
              <span className="sd-tile__icon" aria-hidden data-filled={c.logoUrl ? true : undefined}>
                {c.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={imageUrl(c.logoUrl) ?? ''} alt="" width={44} height={44} loading="lazy" />
                ) : (
                  <Icon name="store" size={19} />
                )}
              </span>
              <span className="sd-tile__label">{nameIn(locale, c)}</span>
            </Link>
          ))}
        </div>
      </section>
    ) : null;

  // ST-05 — لا شيء يطابق الكلمة أصلاً (لا التصفية): صفحة تقترح بدل شبكة فارغة
  if (result.total === 0 && !filtered) {
    return (
      <div className="sd-noresults">
        {namedShops}
        <section className="sd-noresults__card">
          <h1 className="sd-noresults__title">{t(`لا نتائج لـ «${q}»`, `No results for “${q}”`)}</h1>
          {/* أقرب الأسماء الموجودة — «geh» ← ghazza (29 نوفمبر 2026). كل اسم رابط يبحث به */}
          {result.didYouMean?.length ? (
            <p className="sd-noresults__dym">
              {t('هل تقصد: ', 'Did you mean: ')}
              {result.didYouMean.map((name, i) => (
                <span key={name}>
                  {i > 0 ? t('، ', ', ') : null}
                  <Link href={`/search?q=${encodeURIComponent(name)}`} className="sd-noresults__dym-link">
                    {name}
                  </Link>
                </span>
              ))}
              {t('؟', '?')}
            </p>
          ) : null}
          <p className="sd-noresults__body">{t('جرّب كلمات أقل أو تحقّق من الإملاء.', 'Try fewer words or check the spelling.')}</p>
          <ul className="sd-noresults__tips">
            <li>
              {t(
                'جرّب كلمة أعمّ: «قميص» بدل «قميص قطني أزرق مقاس M».',
                'Try a more general word: “shirt” instead of “blue cotton shirt size M”.',
              )}
            </li>
            <li>{t('الأخطاء الإملائية والهمزات مقبولة، والمرادفات الشائعة كذلك.', 'Spelling mistakes are fine, and so are common synonyms.')}</li>
          </ul>
        </section>

        {shops.length > 0 ? (
          <section className="sd-section" aria-labelledby="sd-nr-shops">
            <div className="sd-section__head">
              <h2 id="sd-nr-shops" className="sd-section__title">
                {t('تصفّح المتاجر', 'Browse shops')}
              </h2>
              <Link href="/shops" className="sd-section__link">
                {t('كل المتاجر', 'All shops')}
                <Icon name="chev-end" size={14} mirror />
              </Link>
            </div>
            <div className="sd-tiles">
              {shops.map((c) => (
                <Link key={c.id} href={`/s/${encodeURIComponent(c.slug)}`} className="sd-tile">
                  <span className="sd-tile__icon" aria-hidden data-filled={c.logoUrl ? true : undefined}>
                    {c.logoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={imageUrl(c.logoUrl) ?? ''} alt="" width={44} height={44} loading="lazy" />
                    ) : (
                      <Icon name="store" size={19} />
                    )}
                  </span>
                  <span className="sd-tile__label">{nameIn(locale, c)}</span>
                </Link>
              ))}
            </div>
          </section>
        ) : null}
      </div>
    );
  }

  return (
    <Listing
      locale={locale}
      base="/search"
      params={query}
      result={result}
      title={t(`نتائج «${q}»`, `Results for “${q}”`)}
      shops={namedShops}
      crumbs={<Crumbs locale={locale} items={[{ href: '/', label: t('الرئيسية', 'Home') }, { label: t('نتائج البحث', 'Search results') }]} />}
      empty={
        <EmptyState
          icon="filter"
          title={t('لا نتائج مع هذه التصفية', 'No results with these filters')}
          actions={
            <Link className="btn btn--primary" href={`/search?q=${encodeURIComponent(q)}`}>
              {t('امسح التصفية', 'Clear filters')}
            </Link>
          }
        >
          {t(
            `لم نجد منتجاً يطابق «${q}» مع التصفية المطبّقة. أزل آخر تصفية أضفتها لترى نتائج أوسع.`,
            `We found no product matching “${q}” with the applied filters. Remove the last filter you added to see broader results.`,
          )}
        </EmptyState>
      }
    />
  );
}
