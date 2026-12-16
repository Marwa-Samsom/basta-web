'use client';

import { useEffect, useRef } from 'react';

/**
 * سجلّ «تغييرات لم تُحفظ» — 10 ديسمبر 2026. زرّ اللغة وعملة العرض يعيدان تحميل الصفحة كاملة،
 * فكان ما كُتب في نموذج مفتوح (منتج، كوبون) يضيع بلا سؤال. كل نموذج يسجّل هنا فحصاً يقول إن كان
 * فيه ما لم يُحفظ، والزرّان يسألان بنافذة التأكيد قبل إعادة التحميل.
 *
 * الفحص دالة تُقرأ لحظة السؤال لا حالة تُحدَّث مع كل حرف: لا تصيير إضافي للنموذج.
 */
const checks = new Set<{ current: () => boolean }>();

/** يسجّل فحص النموذج ما دام مركّباً — `useUnsavedCheck(() => form !== saved)` */
export function useUnsavedCheck(check: () => boolean): void {
  const latest = useRef(check);
  useEffect(() => {
    latest.current = check;
  });
  useEffect(() => {
    checks.add(latest);
    return () => {
      checks.delete(latest);
    };
  }, []);
}

/** في الصفحة نموذج فيه ما لم يُحفظ */
export function hasUnsavedChanges(): boolean {
  for (const check of checks) {
    try {
      if (check.current()) return true;
    } catch {
      // فحص معطوب لا يمنع التبديل
    }
  }
  return false;
}

type Ask = (request: { title: string; body?: string; confirmLabel: string; danger?: boolean }) => Promise<boolean>;

/**
 * قبل إعادة تحميل تُضيّع ما لم يُحفظ: بلا تغييرات يمضي فوراً، ومعها يسأل بنافذة التأكيد (`useConfirm`).
 * النصوص بلغة الصفحة — `what` ما سيحدث: «تبديل اللغة» أو «تغيير العملة».
 */
export async function confirmDiscard(ask: Ask, what: { ar: string; en: string }, en: boolean): Promise<boolean> {
  if (!hasUnsavedChanges()) return true;
  return ask({
    title: en ? 'Leave unsaved changes?' : 'تترك تغييرات لم تُحفظ؟',
    body: en
      ? `${what.en} reloads the page, so anything you typed and haven't saved will be lost.`
      : `${what.ar} يعيد تحميل الصفحة، فيضيع ما كتبته ولم تحفظه.`,
    confirmLabel: en ? 'Discard and continue' : 'تجاهلها وتابع',
    danger: true,
  });
}
