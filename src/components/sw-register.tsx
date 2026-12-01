'use client';

import { useEffect } from 'react';

/**
 * نسخة العرض بلا عامل خدمة: بياناتها في المتصفّح أصلاً، والتخزين المؤقت للصفحات يُبقي نسخاً قديمة.
 * يُلغى أي عامل سجّلته نسخة سابقة على النطاق نفسه.
 */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => regs.forEach((r) => void r.unregister()))
      .catch(() => undefined);
  }, []);
  return null;
}
