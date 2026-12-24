'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from './icons';
import { useLocale, useT } from './locale';
import { mediaUrl } from '@/lib/api';
import { ctaLabel, popupText, type PopupView } from '@/lib/popups';

/**
 * النافذة الإعلانية نفسها — للوحة المتجر وللمتجر العام (21 نوفمبر 2026).
 *
 * `<dialog>` أصيل كنافذة التأكيد: `showModal` يحبس التركيز ويعطّل ما خلفها، و Esc يغلقها. والضغط
 * خارجها يغلقها، و ✕ كذلك. التركيز يعود عند الإغلاق إلى ما كان عليه قبلها. على الجوال ورقة من
 * الأسفل لا تغطّي الشاشة كلها، والحركة تسقط مع prefers-reduced-motion (globals.css).
 *
 * `onClose(clicked)`: clicked = ضُغط زرّ الرابط. ونسخ رمز الكوبون ضغطة تُعدّ مرة (`onCopy`)
 * والنافذة تبقى مفتوحة ليُرى الرمز.
 */
export function PromoPopup({ popup, onClose, onCopy }: { popup: PopupView; onClose: (clicked: boolean) => void; onCopy?: () => void }) {
  const t = useT();
  const locale = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  const before = useRef<Element | null>(null);
  const done = useRef(false);
  const copiedOnce = useRef(false);
  const [copied, setCopied] = useState(false);
  const titleId = useId();
  const bodyId = useId();
  const { title, body } = popupText(popup, t, locale);
  const image = mediaUrl(popup.imageUrl);

  useEffect(() => {
    const el = dialog.current;
    if (!el || el.open) return;
    before.current = document.activeElement;
    el.showModal();
    return () => {
      if (el.open) el.close();
    };
  }, []);

  const finish = (clicked: boolean) => {
    if (done.current) return;
    done.current = true;
    dialog.current?.close();
    // التركيز إلى ما كان عليه قبل النافذة
    const back = before.current;
    if (back instanceof HTMLElement && back.isConnected) back.focus();
    onClose(clicked);
  };

  const copy = async (code: string) => {
    if (!copiedOnce.current) {
      copiedOnce.current = true;
      onCopy?.();
    }
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      // بلا إذن الحافظة: الرمز ظاهر يُنسخ باليد
    }
  };

  return (
    <dialog
      ref={dialog}
      className="promo-popup"
      aria-labelledby={titleId}
      aria-describedby={body ? bodyId : undefined}
      data-kind={popup.kind}
      // Esc: المتصفّح يرسل cancel — نغلقها نحن ليُحفظ الإغلاق ويعود التركيز
      onCancel={(e) => {
        e.preventDefault();
        finish(false);
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) finish(false);
      }}
    >
      <div className="promo-popup__card">
        <button type="button" className="icon-btn icon-btn--sm promo-popup__close" aria-label={t('أغلق النافذة', 'Close the popup')} onClick={() => finish(false)}>
          <Icon name="x" size={17} />
        </button>
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="promo-popup__image" src={image} alt="" />
        ) : null}
        <div className="promo-popup__body">
          <h2 className="promo-popup__title" id={titleId}>
            {title}
          </h2>
          {body ? (
            <p className="promo-popup__text" id={bodyId}>
              {body}
            </p>
          ) : null}
          {popup.cta?.code ? (
            <div className="promo-popup__coupon">
              <span className="promo-popup__code num" dir="ltr">
                {popup.cta.code}
              </span>
              <button type="button" className="btn btn--primary" onClick={() => void copy(popup.cta!.code!)}>
                <Icon name="copy" size={15} />
                {copied ? t('نُسخ الرمز', 'Code copied') : ctaLabel(popup.cta, t, locale)}
              </button>
            </div>
          ) : popup.cta?.href ? (
            <div className="promo-popup__actions">
              <Link href={popup.cta.href} className="btn btn--primary" onClick={() => finish(true)}>
                {ctaLabel(popup.cta, t, locale)}
              </Link>
            </div>
          ) : null}
        </div>
      </div>
    </dialog>
  );
}
