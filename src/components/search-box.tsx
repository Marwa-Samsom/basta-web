'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useId, useRef, useState } from 'react';
import { Icon } from '@/components/icons';
import { useT } from '@/components/locale';
import { apiBase, pageLanguageHeaders } from '@/lib/api';
import { mockFetch } from '@/mock/fetch';
import { SEARCH_MAX } from '@/lib/storefront';

/** اقتراح بنوعه (29 نوفمبر 2026): المنتج والفئة كلمة بحث، والمتجر يفتح صفحته */
type Suggestion = { kind: 'product' | 'store' | 'category'; label: string; href?: string };

const KINDS = new Set(['product', 'store', 'category']);

/**
 * ردّ الخادم كما وصل: items بأنواعها، وإلا suggestions القديمة (أسماء منتجات) — وما ليس على الشكل يسقط.
 * رابط المتجر داخل الموقع وحده (/s/…): لا يُتبع رابط خارجي من ردّ.
 */
function suggestionsOf(data: { suggestions?: unknown; items?: unknown } | null): Suggestion[] {
  if (Array.isArray(data?.items)) {
    return data.items.flatMap((raw): Suggestion[] => {
      const item = raw as { kind?: unknown; label?: unknown; href?: unknown };
      if (typeof item.label !== 'string' || !item.label || typeof item.kind !== 'string' || !KINDS.has(item.kind)) return [];
      if (item.kind === 'store') return typeof item.href === 'string' && item.href.startsWith('/s/') ? [{ kind: 'store', label: item.label, href: item.href }] : [];
      return [{ kind: item.kind as Suggestion['kind'], label: item.label }];
    });
  }
  return Array.isArray(data?.suggestions)
    ? data.suggestions.filter((s): s is string => typeof s === 'string').map((label) => ({ kind: 'product' as const, label }))
    : [];
}

/**
 * صندوق البحث — ST-06.
 *
 * **نموذج GET حقيقي** إلى /search: يعمل بلا JavaScript، والاقتراحات تحسين
 * فوقه لا بديل عنه. والاقتراح بتأخير 200 مللي ثانية: عند كل ضغطة يُغرق
 * الخادم، وبعد التوقّف يصل متأخّراً فلا يفيد.
 */
function SearchBoxInner() {
  const t = useT();
  const router = useRouter();
  const params = useSearchParams();
  const [value, setValue] = useState(params.get('q') ?? '');
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** بعد 429 تتوقّف الاقتراحات قليلاً — لا تُثقل خادماً يقول «أبطئ» */
  const pausedUntil = useRef(0);

  /**
   * الاقتراحات تحسين لا شرط: أي ردّ غير قائمة نصوص (429، 500، جسم آخر) يُفرغها ولا
   * يمسّ الصندوق. كان جسم الخطأ يُقرأ كأنه اقتراحات فتصير undefined، ويسقط المكوّن
   * كله عند أول .length — ومعه البحث نفسه. والطلب السابق يُلغى: ردّ قديم بطيء لا
   * يكتب فوق ما كُتب بعده.
   */
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    const abort = new AbortController();
    timer.current = setTimeout(async () => {
      if (value.trim().length < 2 || Date.now() < pausedUntil.current) {
        setSuggestions([]);
        return;
      }
      try {
        const res = await mockFetch(`${apiBase()}/storefront/suggest?q=${encodeURIComponent(value)}`, { signal: abort.signal, headers: pageLanguageHeaders() });
        if (res.status === 429) pausedUntil.current = Date.now() + 10_000;
        const data = res.ok ? ((await res.json()) as { suggestions?: unknown; items?: unknown }) : null;
        setSuggestions(suggestionsOf(data));
        setActive(-1);
      } catch {
        if (!abort.signal.aborted) setSuggestions([]);
      }
    }, 200);
    return () => {
      abort.abort();
      if (timer.current) clearTimeout(timer.current);
    };
  }, [value]);

  function go(term: string): void {
    setOpen(false);
    // الاقتراح المختار يصير في الخانة — كانت تبقى على ما كُتب («قمي») فوق نتائج «قميص كتان» (DISC-011)
    setValue(term);
    if (term.trim()) router.push(`/search?q=${encodeURIComponent(term.trim())}`);
  }

  /** المتجر يفتح صفحته ويبقى المكتوب كما هو؛ المنتج والفئة بحث بالاسم */
  function pick(s: Suggestion): void {
    if (s.kind === 'store' && s.href) {
      setOpen(false);
      router.push(s.href);
    } else go(s.label);
  }

  return (
    <form
      className="search"
      role="search"
      action="/search"
      method="get"
      onSubmit={(e) => {
        e.preventDefault();
        const chosen = active >= 0 ? suggestions[active] : undefined;
        if (chosen) pick(chosen);
        else go(value);
      }}
    >
      <label htmlFor={`${listId}-input`} className="visually-hidden">
        {t('ابحث في بسطة', 'Search Basta')}
      </label>
      <Icon name="search" size={18} className="search__icon" />
      <input
        ref={input}
        id={`${listId}-input`}
        name="q"
        type="search"
        className="search__input"
        placeholder={t('ابحث عن منتج أو متجر', 'Search for a product or shop')}
        autoComplete="off"
        maxLength={SEARCH_MAX}
        role="combobox"
        aria-expanded={open && suggestions.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        {...(active >= 0 ? { 'aria-activedescendant': `${listId}-${active}` } : {})}
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive((i) => Math.min(i + 1, suggestions.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((i) => Math.max(i - 1, -1));
          } else if (e.key === 'Escape') {
            setOpen(false);
          }
        }}
      />
      {/* يمحو المكتوب كله ويُبقي المؤشّر في الخانة لكتابة غيره (26 أكتوبر 2026، بطلب صاحبة المشروع) */}
      {value ? (
        <button
          type="button"
          className="search__clear"
          aria-label={t('امسح ما كتبته', 'Clear search')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setValue('');
            setSuggestions([]);
            setActive(-1);
            input.current?.focus();
          }}
        >
          <Icon name="x" size={16} />
        </button>
      ) : null}
      <button type="submit" className="search__go">
        {t('ابحث', 'Search')}
      </button>

      {open && suggestions.length > 0 ? (
        <ul className="search__list" id={listId} role="listbox">
          {suggestions.map((s, i) => (
            <li
              key={`${s.kind}:${s.label}`}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className="search__option"
              onMouseDown={(e) => {
                e.preventDefault();
                pick(s);
              }}
              data-kind={s.kind}
            >
              <span className="search__option-icon" aria-hidden>
                <Icon name={s.kind === 'store' ? 'store' : s.kind === 'category' ? 'list' : 'search'} size={16} />
              </span>
              <span className="search__option-label">{s.label}</span>
              {/* النوع نصّ ظاهر لا أيقونة وحدها — قارئ الشاشة يسمع «غزة، متجر» */}
              {s.kind !== 'product' ? (
                <span className="search__option-kind">{s.kind === 'store' ? t('متجر', 'Shop') : t('فئة', 'Category')}</span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </form>
  );
}

/**
 * ما يصل في HTML قبل JavaScript: الصندوق الحيّ يقرأ useSearchParams فيُصيَّر داخل Suspense ويصل
 * مخفياً، فكان مكانه غلاف فارغ ولا بحث في الرأس بلا JavaScript (DISC-012). البديل نموذج GET حقيقي
 * بالحقل والزرّ نفسيهما، وتحلّ محلّه النسخة الحيّة (الاقتراحات) حين تعمل JavaScript.
 */
function PlainSearchForm() {
  const t = useT();
  const id = useId();
  return (
    <form className="search" role="search" action="/search" method="get">
      <label htmlFor={`${id}-input`} className="visually-hidden">
        {t('ابحث في بسطة', 'Search Basta')}
      </label>
      <Icon name="search" size={18} className="search__icon" />
      <input
        id={`${id}-input`}
        name="q"
        type="search"
        className="search__input"
        placeholder={t('ابحث عن منتج أو متجر', 'Search for a product or shop')}
        autoComplete="off"
        maxLength={SEARCH_MAX}
        role="combobox"
        aria-expanded={false}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
      />
      <button type="submit" className="search__go">
        {t('ابحث', 'Search')}
      </button>
      <ul id={`${id}-list`} role="listbox" hidden />
    </form>
  );
}

export function SearchBox() {
  return (
    <Suspense fallback={<PlainSearchForm />}>
      <SearchBoxInner />
    </Suspense>
  );
}
