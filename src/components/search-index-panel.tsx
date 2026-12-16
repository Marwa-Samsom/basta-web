'use client';

import { useEffect } from 'react';
import { Feedback } from '@/components/admin';
import { Icon } from '@/components/icons';
import { useLocale, useT } from '@/components/locale';
import { api } from '@/lib/api';
import { useAction, useAdminData } from '@/lib/admin';
import { num } from '@/lib/catalog';
import { when } from '@/lib/orders';

interface SearchIndexStatus {
  up: boolean;
  documents: number;
  visible: number;
  healthy: boolean;
  rebuilding: boolean;
  pendingRetries: number;
  lastSyncAt: string | null;
  lastRebuild: { at: string; indexed: number | null; error: string | null } | null;
}

/**
 * فهرس البحث في لوحة الإدارة — 10 ديسمبر 2026. الفهرس نسخة من القاعدة يصلحها الخادم وحده (عند الإقلاع
 * وكل دقيقتين)، وهذا الزرّ لإعادة بنائه يدوياً: عدد وثائقه مقابل المنتجات الظاهرة، وآخر إعادة بناء.
 * بصلاحية الكتالوج — من لا يملكها لا يرى القسم.
 */
export function SearchIndexPanel() {
  const t = useT();
  const locale = useLocale();
  const status = useAdminData<SearchIndexStatus>('/admin/search/status');
  const act = useAction();
  const rebuilding = status.data?.rebuilding ?? false;

  // أثناء البناء تُقرأ الحالة كل ثلاث ثوانٍ حتى ينتهي
  useEffect(() => {
    if (!rebuilding) return;
    const timer = setInterval(status.reload, 3000);
    return () => clearInterval(timer);
  }, [rebuilding, status.reload]);

  if (status.forbidden) return null;
  const s = status.data;

  return (
    <section className="card" aria-label={t('فهرس البحث', 'Search index')}>
      <header className="card__head">
        <h2 className="ac2-title">{t('فهرس البحث', 'Search index')}</h2>
        <span className="ac2-hint">
          {t(
            'يتبع المنتجات وحده؛ أعد بناءه إن لم يجد البحث منتجاً ظاهراً.',
            "It follows the products by itself; rebuild it if search can't find a visible product.",
          )}
        </span>
      </header>
      <div className="card__body">
        <Feedback error={act.error ?? status.error} notice={act.notice} />
        {s ? (
          <p>
            {!s.up
              ? t('محرّك البحث لا يستجيب — البحث يعمل من قاعدة البيانات.', 'The search engine is not responding — search runs from the database.')
              : t(
                  `في الفهرس ${num(s.documents, locale)} منتجاً من ${num(s.visible, locale)} ظاهراً في المتجر.`,
                  `The index holds ${num(s.documents, locale)} of ${num(s.visible, locale)} products visible in the store.`,
                )}{' '}
            {s.rebuilding
              ? t('تجري إعادة البناء الآن…', 'Rebuilding now…')
              : s.lastRebuild
                ? s.lastRebuild.error
                  ? t(`تعذّرت آخر إعادة بناء (${when(s.lastRebuild.at, locale)}).`, `The last rebuild failed (${when(s.lastRebuild.at, locale)}).`)
                  : t(`آخر إعادة بناء: ${when(s.lastRebuild.at, locale)}.`, `Last rebuild: ${when(s.lastRebuild.at, locale)}.`)
                : null}
            {s.pendingRetries > 0
              ? ` ${t(`${num(s.pendingRetries, locale)} منتجاً بانتظار إعادة المحاولة.`, `${num(s.pendingRetries, locale)} products waiting to be retried.`)}`
              : null}
          </p>
        ) : null}
        <button
          type="button"
          className="btn btn--secondary"
          disabled={act.busy || rebuilding || !s?.up}
          onClick={() =>
            void act
              .run(
                () => api('/admin/search/reindex', { method: 'POST' }),
                t('بدأت إعادة بناء الفهرس — يعمل البحث أثناءها كالمعتاد.', 'The index rebuild has started — search keeps working meanwhile.'),
              )
              .then(() => status.reload())
          }
        >
          <Icon name="refresh" size={15} />
          {rebuilding ? t('تجري إعادة البناء…', 'Rebuilding…') : t('أعد بناء فهرس البحث', 'Rebuild the search index')}
        </button>
      </div>
    </section>
  );
}
