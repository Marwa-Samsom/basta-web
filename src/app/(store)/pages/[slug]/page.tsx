import type { Metadata } from 'next';
import { Icon } from '@/components/icons';
import { formatDate, textIn, translator, type Locale } from '@/lib/i18n';
import { pageLocale } from '@/lib/i18n-server';
import { getPage } from '@/lib/storefront';

/** «1 سبتمبر 2026» كما في التصميم — أرقام لاتينية، والتاريخ الفاسد لا يُعرض */
function formatUpdated(iso: string, locale: Locale): string | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return formatDate(locale, date, 'date');
}

/** ST-30 — صفحة محتوى من AD-18. مكوّن خادم، والنص يُعرض بفقراته كما كُتب */
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const [page, locale] = await Promise.all([getPage((await params).slug), pageLocale()]);
  // «· بسطة» يضيفه قالب العنوان في app/layout.tsx
  return { title: textIn(locale, page.titleAr, page.titleEn) };
}

export default async function ContentPage({ params }: { params: Promise<{ slug: string }> }) {
  const page = await getPage((await params).slug);
  const locale = await pageLocale();
  const t = translator(locale);
  const updated = formatUpdated(page.updatedAt, locale);
  return (
    <div className="ac-page">
      <article className="ac-page__article">
        <h1 className="ac-page__title">{textIn(locale, page.titleAr, page.titleEn)}</h1>
        {updated ? (
          <p className="ac-page__updated">
            <Icon name="clock" size={14} />
            <span>
              {t('آخر تحديث', 'Last updated')} <time dateTime={page.updatedAt}>{updated}</time>
            </span>
          </p>
        ) : null}
        <div className="ac-prose">
          {/* النصّ بالإنجليزية إن كتبته الإدارة، وإلا العربي (27 نوفمبر 2026) */}
          {textIn(locale, page.bodyAr, page.bodyEn)
            .split(/\n{2,}/)
            .filter((p) => p.trim())
            .map((p, i) => (
              <p key={i}>{p}</p>
            ))}
        </div>
      </article>
    </div>
  );
}
