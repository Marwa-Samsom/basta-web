import { hrefIn, textIn, type Locale } from './i18n';
import { minorUnitDigits } from './money';
import { imageUrl, type ProductPage, type ShopPage } from './storefront';

/**
 * SEO تقني — المرحلة 12. البيانات المنظّمة (Schema.org) تُصيَّر في مصدر
 * HTML مع الصفحة، فيقرأ محرّك البحث السعر والتوفّر والتقييم بلا تشغيل سكربت.
 */
export const SITE_URL = (process.env['NEXT_PUBLIC_SITE_URL'] ?? 'http://localhost:3000').replace(/\/$/, '');

/**
 * الرابط القياسي للصفحة بلغتها، ونسختاها لمحرّكات البحث (hreflang) — 19 ديسمبر 2026: كان للغتين رابط قياسي
 * واحد، فلا تُفهرس الإنجليزية وحدها. العربية بلا معامل، والإنجليزية «?lang=en» (proxy.ts يقرؤه).
 */
export function localeAlternates(locale: Locale, path: string): { canonical: string; languages: Record<string, string> } {
  return {
    canonical: `${SITE_URL}${hrefIn(locale, path)}`,
    languages: { ar: `${SITE_URL}${hrefIn('ar', path)}`, en: `${SITE_URL}${hrefIn('en', path)}`, 'x-default': `${SITE_URL}${hrefIn('ar', path)}` },
  };
}

/** المبلغ بخانات عملته كما يطلبه Schema.org — نصّ لا عدد عشري */
function decimal(minor: string, currency: string): string {
  const d = minorUnitDigits(currency);
  const v = BigInt(minor);
  if (d === 0) return v.toString();
  const s = v.toString().padStart(d + 1, '0');
  return `${s.slice(0, -d)}.${s.slice(-d)}`;
}

// البيانات المنظّمة بلغة الصفحة (#9، 24 ديسمبر 2026): الاسم الأساسي بلغتها واسم اللغة الأخرى بديلاً،
// ليقرأ محرّك البحث والصفحة الإنجليزية الاسم الإنجليزي لا العربي دائماً.
export function productJsonLd(p: ProductPage, locale: Locale = 'ar'): Record<string, unknown> {
  const prices = p.variants.map((v) => BigInt(v.price.minorUnits));
  const low = prices.length ? prices.reduce((a, b) => (b < a ? b : a)) : BigInt(p.priceFrom.minorUnits);
  const high = prices.length ? prices.reduce((a, b) => (b > a ? b : a)) : low;
  const availability = p.isSoldOut ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock';
  const url = `${SITE_URL}/p/${encodeURIComponent(p.slug)}`;
  const name = textIn(locale, p.nameAr, p.nameEn);
  const alt = locale === 'en' ? p.nameAr : p.nameEn;
  const description = textIn(locale, p.descriptionAr, p.descriptionEn);
  const sellerName = textIn(locale, p.vendor.nameAr, p.vendor.nameEn);
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name,
    ...(alt && alt !== name ? { alternateName: alt } : {}),
    ...(description ? { description: description.slice(0, 5000) } : {}),
    url,
    image: p.images.map((i) => imageUrl(i.urls['full'] ?? null)).filter(Boolean),
    sku: p.variants[0]?.sku,
    ...(p.storeCategory ? { category: textIn(locale, p.storeCategory.nameAr, p.storeCategory.nameEn) } : {}),
    ...(p.brand ? { brand: { '@type': 'Brand', name: textIn(locale, p.brand.nameAr, p.brand.nameEn) } } : {}),
    offers:
      low === high
        ? { '@type': 'Offer', url, price: decimal(low.toString(), p.currency), priceCurrency: p.currency, availability, seller: { '@type': 'Organization', name: sellerName } }
        : {
            '@type': 'AggregateOffer',
            url,
            lowPrice: decimal(low.toString(), p.currency),
            highPrice: decimal(high.toString(), p.currency),
            priceCurrency: p.currency,
            offerCount: p.variants.length,
            availability,
            seller: { '@type': 'Organization', name: sellerName },
          },
  };
}

export function shopJsonLd(s: ShopPage, locale: Locale = 'ar'): Record<string, unknown> {
  const name = textIn(locale, s.vendor.nameAr, s.vendor.nameEn);
  const alt = locale === 'en' ? s.vendor.nameAr : s.vendor.nameEn;
  const description = textIn(locale, s.vendor.descriptionAr, s.vendor.descriptionEn);
  return {
    '@context': 'https://schema.org',
    '@type': 'OnlineStore',
    name,
    ...(alt && alt !== name ? { alternateName: alt } : {}),
    ...(description ? { description: description.slice(0, 5000) } : {}),
    url: `${SITE_URL}/s/${encodeURIComponent(s.vendor.slug)}`,
    ...(s.vendor.ratingCount > 0
      ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: s.vendor.ratingAvg.toFixed(1), reviewCount: s.vendor.ratingCount } }
      : {}),
  };
}

export function breadcrumbJsonLd(items: { name: string; path: string }[]): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, item: `${SITE_URL}${it.path}` })),
  };
}

/**
 * يُدرج JSON-LD في المصدر. `<` يُهرَّب: وصف بائع فيه «</script>» كان سيُغلق
 * الوسم ويحقن ما بعده — XSS من حقل نصّي عادي.
 */
export function JsonLd({ data }: { data: Record<string, unknown> | Record<string, unknown>[] }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />;
}
