'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { PromoPopup } from './promo-popup';
import { api } from '@/lib/api';
import { useReturnTick } from '@/lib/fresh';
import { markSeen, POPUP_DELAY_MS, popupBlocked, popupContext, seenRecently, type PopupView } from '@/lib/popups';

/** ما ظهر في هذا التبويب — حين يُحجب التخزين لا تتكرّر النافذة بين صفحاته */
const shownThisTab = new Set<string>();

/**
 * نافذة الصفحة العامة: نافذة المتجر على صفحته، وإلا إعلان حملة بموضعه (الخادم يختار واحدة أو لا شيء).
 * بعد ثانيتين من فتح الصفحة، ولا تُفتح في صفحات الدفع أبداً. نافذة المتجر مرة في الأسبوع لكل زائر،
 * وإعلان الحملة مرة للحملة كلها (lib/popups). تُسأل مع كل انتقال بين الصفحات — نافذة واحدة لكل صفحة —
 * ومع كل رجوع إلى التبويب: نافذة نُشرت والصفحة مفتوحة تظهر بلا F5.
 */
export function StorePopupHost() {
  const pathname = usePathname();
  if (!pathname || popupBlocked(pathname)) return null;
  // صفحة جديدة = مضيف جديد: لا تبقى نافذة صفحة سابقة ولا مؤقّتها
  return <PagePopup key={pathname} pathname={pathname} />;
}

function PagePopup({ pathname }: { pathname: string }) {
  const [popup, setPopup] = useState<PopupView | null>(null);
  const showing = useRef(false);
  const tick = useReturnTick();

  useEffect(() => {
    if (showing.current) return;
    let alive = true;
    let timer: number | undefined;
    const { context, shop } = popupContext(pathname);
    const qs = new URLSearchParams({ context, ...(shop ? { shop } : {}) });
    void api<{ popup: PopupView | null }>(`/storefront/popup?${qs}`, { auth: false })
      .then((r) => {
        const p = r.popup;
        if (!alive || !p || shownThisTab.has(p.id) || seenRecently(p)) return;
        timer = window.setTimeout(() => {
          if (!alive) return;
          shownThisTab.add(p.id);
          markSeen(p.id);
          showing.current = true;
          setPopup(p);
          void api(`/storefront/popups/${p.id}/view`, { method: 'POST', auth: false }).catch(() => undefined);
        }, POPUP_DELAY_MS);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      if (timer) window.clearTimeout(timer);
    };
  }, [pathname, tick]);

  if (!popup) return null;
  const click = () => void api(`/storefront/popups/${popup.id}/click`, { method: 'POST', auth: false }).catch(() => undefined);
  return (
    <PromoPopup
      key={popup.id}
      popup={popup}
      onCopy={click}
      onClose={(clicked) => {
        showing.current = false;
        setPopup(null);
        if (clicked) click();
      }}
    />
  );
}
