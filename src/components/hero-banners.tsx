'use client';

import Link from 'next/link';
import { useEffect, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import { Icon } from '@/components/icons';
import { useT } from '@/components/locale';

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
const prefersReducedMotion = (): boolean => window.matchMedia(REDUCED_MOTION).matches;
function subscribeReducedMotion(onChange: () => void): () => void {
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

export interface HeroSlide {
  id: string;
  title: string | null;
  /** مسار داخلي فُحص على الخادم — null بلا رابط */
  href: string | null;
  src: string;
}

type RotationState = { index: number; stopped: boolean };
type RotationAction =
  | { type: 'advance'; slideCount: number }
  | { type: 'select'; index: number }
  | { type: 'toggle' };

function reduceRotation(state: RotationState, action: RotationAction): RotationState {
  switch (action.type) {
    case 'advance':
      // Ignore a delayed timer tick once the user has stopped rotation.
      if (state.stopped) return state;
      return { ...state, index: (state.index + 1) % action.slideCount };
    case 'select':
      return { ...state, index: action.index };
    case 'toggle':
      return { ...state, stopped: !state.stopped };
  }
}

/**
 * البطل بلافتات «أعلى الرئيسية» — ACFG-052، 5 نوفمبر 2026: كانت الأولى وحدها تظهر ولا تُرى البقية في أي
 * مكان. تتبدّل كل سبع ثوانٍ، ونقاط تحتها لاختيار لافتة بعينها؛ ويقف التبدّل حين يقف المؤشّر أو التركيز
 * عليها، ولا يبدأ لمن طلب جهازه حركة أقلّ. بلا لافتات: اللوحة بنصّها وحدها كما كانت.
 */
export function HeroBanners({
  slides: allSlides,
  kicker,
  title,
  body,
}: {
  slides: HeroSlide[];
  kicker: string;
  /** العنوان حين لا لافتة أو لافتة بلا عنوان */
  title: string;
  body: string;
}) {
  const t = useT();
  /**
   * لافتة صورتها لا تُحمَّل (رابط مكسور أو ملف حُذف) تسقط من التدوير، وبلا لافتة سليمة تعود اللوحة بنصّها
   * وحدها تملأ المكان — كانت تظهر أيقونة صورة مكسورة واسمها (30 نوفمبر 2026)
   */
  const [broken, setBroken] = useState<ReadonlySet<string>>(() => new Set());
  const slides = allSlides.filter((s) => !broken.has(s.id));
  const markBroken = (id: string) => setBroken((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
  const img = useRef<HTMLImageElement>(null);
  const [paused, setPaused] = useState(false);
  /**
   * زرّ إيقاف ظاهر (10 ديسمبر 2026، WCAG 2.2.2): الوقوف كان بالمؤشّر أو التركيز وحدهما — على الجوال
   * لا مؤشّر، والتبدّل يمضي وهو يقرأ. «أوقف» يبقى حتى يُكبس «شغّل»؛ ولمن طلب جهازه حركة أقلّ لا تدوير
   * أصلاً فلا زرّ (والطلب يُتابَع إن تغيّر والصفحة مفتوحة).
   */
  const [{ index, stopped }, dispatchRotation] = useReducer(reduceRotation, { index: 0, stopped: false });
  const reduced = useSyncExternalStore(subscribeReducedMotion, prefersReducedMotion, () => false);
  const rotating = slides.length > 1 && !reduced && !stopped;

  useEffect(() => {
    if (!rotating || paused) return;
    const timer = window.setInterval(() => dispatchRotation({ type: 'advance', slideCount: slides.length }), 7000);
    return () => window.clearInterval(timer);
  }, [slides.length, paused, rotating]);

  const slide = slides[index % Math.max(slides.length, 1)];
  // خطأ تحميل وقع قبل أن تعمل JavaScript لا يصل onError: يُفحص بعد الرسم
  useEffect(() => {
    const el = img.current;
    if (slide && el && el.complete && el.naturalWidth === 0) markBroken(slide.id);
  }, [slide]);
  return (
    <section
      className={slide ? 'sd-hero sd-hero--media' : 'sd-hero'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="sd-hero__panel">
        <span className="sd-hero__kicker">{kicker}</span>
        <h1 className="sd-hero__title">{slide?.title ?? title}</h1>
        <p className="sd-hero__body">{body}</p>
        {slide?.href ? (
          <Link href={slide.href} className="btn btn--on-brand btn--lg sd-hero__cta">
            {t('تسوّق الآن', 'Shop now')}
            <Icon name="next" size={17} mirror />
          </Link>
        ) : (
          <Link href="/shops" className="btn btn--on-brand btn--lg sd-hero__cta">
            {t('تصفّح المتاجر', 'Browse shops')}
            <Icon name="next" size={17} mirror />
          </Link>
        )}
        {slides.length > 1 ? (
          <div className="sd-hero__dots" role="group" aria-label={t('لافتات الرئيسية', 'Home banners')}>
            {slides.map((s, i) => (
              <button
                key={s.id}
                type="button"
                className="sd-hero__dot"
                aria-label={t(`اللافتة ${i + 1} من ${slides.length}`, `Banner ${i + 1} of ${slides.length}`)}
                aria-pressed={i === index % slides.length}
                onClick={() => dispatchRotation({ type: 'select', index: i })}
              />
            ))}
            {!reduced ? (
              <button
                type="button"
                className="sd-hero__toggle"
                aria-label={stopped ? t('شغّل تبديل اللافتات', 'Play banner rotation') : t('أوقف تبديل اللافتات', 'Pause banner rotation')}
                title={stopped ? t('شغّل', 'Play') : t('أوقف', 'Pause')}
                onClick={() => dispatchRotation({ type: 'toggle' })}
              >
                <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden focusable="false">
                  {stopped ? <path d="M3 1.5v9l7.5-4.5z" fill="currentColor" /> : <path d="M2.5 1.5h2.5v9H2.5zM7 1.5h2.5v9H7z" fill="currentColor" />}
                </svg>
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
      {slide ? (
        <div className="sd-hero__media">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img ref={img} key={slide.id} src={slide.src} alt={slide.title ?? t('عرض', 'Offer')} onError={() => markBroken(slide.id)} />
        </div>
      ) : null}
    </section>
  );
}
