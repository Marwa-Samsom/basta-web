import type { Metadata } from 'next';
import Link from 'next/link';
import '@/styles/screens/storefront-extra.css';
import { Icon } from '@/components/icons';
import { ProductGrid } from '@/components/product-card';
import { EmptyState } from '@/components/ui';
import { pageCurrency } from '@/lib/currency-server';
import { formatDate, intlLocale, nameIn, translator, type Locale } from '@/lib/i18n';
import { pageLocale } from '@/lib/i18n-server';
import { money } from '@/lib/orders';
import { getCampaign, type CampaignCoupon } from '@/lib/storefront';

type Params = { params: Promise<{ id: string }> };

export const dynamic = 'force-dynamic';

const day = (iso: string, locale: Locale) => formatDate(locale, iso, 'dayMonth');

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { id } = await params;
  const locale = await pageLocale();
  const campaign = await getCampaign(id, await pageCurrency(), locale);
  return { title: nameIn(locale, campaign) };
}

/** قيمة الكوبون كما يقرؤها المشتري: نسبة، أو مبلغ بعملة المتجر، أو شحن مجاني */
function couponValue(c: CampaignCoupon, locale: Locale): string {
  const t = translator(locale);
  if (c.type === 'percent' && c.valueBps) {
    const pct = (c.valueBps / 100).toLocaleString(intlLocale(locale), { maximumFractionDigits: 2 });
    return t(`خصم ${pct}%`, `${pct}% off`);
  }
  if (c.type === 'fixed' && c.valueMinorUnits && c.currency) return t(`خصم ${money(c.valueMinorUnits, c.currency, locale)}`, `${money(c.valueMinorUnits, c.currency, locale)} off`);
  return t('شحن مجاني', 'Free shipping');
}

/**
 * صفحة الحملة — 21 نوفمبر 2026. يصلها زرّ «شوف العروض» في نافذة الحملة: منتجاتها المميّزة،
 * وكوبونات المتاجر المشاركة (كل كوبون على منتجات متجره وحدها، وعلى حسابه). المنتهية أو الموقوفة
 * «غير موجودة».
 */
export default async function CampaignPage({ params }: Params) {
  const { id } = await params;
  const locale = await pageLocale();
  const campaign = await getCampaign(id, await pageCurrency(), locale);
  const t = translator(locale);

  return (
    <div className="sd-home sd-campaign-page">
      <header className="sd-section__head sd-campaign-page__head">
        <h1 className="sd-section__title">{nameIn(locale, campaign)}</h1>
        <span className="sd-section__note">
          {t('من', 'From')} <time dateTime={campaign.startsAt}>{day(campaign.startsAt, locale)}</time> {t('إلى', 'to')}{' '}
          <time dateTime={campaign.endsAt}>{day(campaign.endsAt, locale)}</time>
        </span>
        {campaign.couponCode ? (
          <span className="sd-campaign__coupon">
            <Icon name="star" size={14} />
            {t('استعمل الرمز', 'Use code')}
            <span className="sd-campaign__code num" dir="ltr">
              {campaign.couponCode}
            </span>
          </span>
        ) : null}
      </header>

      {campaign.coupons.length > 0 ? (
        <section className="sd-section" aria-labelledby="sd-campaign-coupons">
          <div className="sd-section__head">
            <h2 id="sd-campaign-coupons" className="sd-section__title">
              {t('كوبونات المتاجر المشاركة', 'Coupons from participating shops')}
            </h2>
            <span className="sd-section__note">{t('كل كوبون على منتجات متجره وحدها', 'Each coupon applies to its own shop’s products only')}</span>
          </div>
          <ul className="sd-campaign-coupons">
            {campaign.coupons.map((c) => (
              <li key={c.code} className="sd-campaign-coupons__item">
                <Link href={`/s/${encodeURIComponent(c.shop.slug)}`} className="sd-campaign-coupons__shop">
                  {nameIn(locale, c.shop)}
                </Link>
                <span className="sd-campaign-coupons__value">{couponValue(c, locale)}</span>
                <span className="sd-campaign__code num" dir="ltr">
                  {c.code}
                </span>
                {c.minOrderMinorUnits && c.currency ? (
                  <span className="sd-section__note">{t(`لطلب من ${money(c.minOrderMinorUnits, c.currency, locale)}`, `On orders from ${money(c.minOrderMinorUnits, c.currency, locale)}`)}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {campaign.products.length > 0 ? (
        <section className="sd-section" aria-labelledby="sd-campaign-products">
          <div className="sd-section__head">
            <h2 id="sd-campaign-products" className="sd-section__title">
              {t('منتجات الحملة', 'Campaign products')}
            </h2>
          </div>
          <ProductGrid products={campaign.products} locale={locale} />
        </section>
      ) : campaign.coupons.length === 0 ? (
        <EmptyState icon="star" title={t('العروض في الطريق', 'Offers are on the way')}>
          {t('لم تُضف منتجات ولا كوبونات لهذه الحملة بعد — عُد قريباً.', 'No products or coupons have been added to this campaign yet — come back soon.')}
        </EmptyState>
      ) : null}
    </div>
  );
}
