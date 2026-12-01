'use client';

import { useEffect, useState } from 'react';
import { PromoPopup } from './promo-popup';
import { api } from '@/lib/api';
import { POPUP_DELAY_MS, type PopupView } from '@/lib/popups';

/**
 * نافذة لوحة المتجر — إعلان الإدارة أولاً، وإلا دعوة حملة (الخادم يختار واحدة أو لا شيء). تظهر
 * بعد ثانيتين من فتح اللوحة، ومرة لكل متجر: بعد الإغلاق أو الضغط لا تعود (يحفظها الخادم).
 * اللوحة تبقى مركّبة بين صفحاتها، فالسؤال مرة لكل فتح للوحة — نافذة واحدة على الأكثر.
 */
export function VendorPopupHost() {
  const [popup, setPopup] = useState<PopupView | null>(null);

  useEffect(() => {
    let alive = true;
    let timer: number | undefined;
    void api<{ popup: PopupView | null }>('/vendor/popups/current')
      .then((r) => {
        if (!alive || !r.popup) return;
        const p = r.popup;
        timer = window.setTimeout(() => {
          if (!alive) return;
          setPopup(p);
          void api(`/vendor/popups/${p.id}/seen`, { method: 'POST' }).catch(() => undefined);
        }, POPUP_DELAY_MS);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  if (!popup) return null;
  return (
    <PromoPopup
      key={popup.id}
      popup={popup}
      onClose={(clicked) => {
        setPopup(null);
        void api(`/vendor/popups/${popup.id}/close`, { method: 'POST', body: { clicked } }).catch(() => undefined);
      }}
    />
  );
}
