'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { SESSION_EXPIRED_EVENT } from '@/lib/api';
import { withNext } from '@/lib/safe-path';

/**
 * انتهت الجلسة ولم يجدّدها رمز التحديث (lib/api يطلق الحدث): يعود صاحبها إلى الدخول ثم
 * إلى الصفحة نفسها. كانت كل صفحة تقول «مطلوب تسجيل الدخول» بلا رابط، فيبقى عالقاً.
 * مستمع واحد في الجذر لكل الأقسام — المتجر والحساب ولوحتا البائع والإدارة.
 */
/**
 * الصفحات التي لا تعمل بلا حساب. خارجها (الرئيسية، المنتج، البحث) تسقط الجلسة بصمت ويصير
 * الرأس «ادخل» — من يتصفّح لا يُنتزع إلى نموذج الدخول لأن جرس الإشعارات سأل فرُفض.
 */
export const SESSION_EXPIRED_FLAG = 'basta.session-expired';

/**
 * صفحة الدخول تعرض التنبيه مرة واحدة فقط (SYS-087): تقرأ العلامة في حالتها الأولى ثم تمحوها
 * بعد الرسم — القراءة لا تمحو لأن الوضع الصارم يستدعي مُهيِّئ الحالة مرتين.
 */
export function peekSessionExpiredFlag(): boolean {
  try {
    return typeof window !== 'undefined' && window.sessionStorage.getItem(SESSION_EXPIRED_FLAG) === '1';
  } catch {
    return false;
  }
}

export function clearSessionExpiredFlag(): void {
  try {
    window.sessionStorage.removeItem(SESSION_EXPIRED_FLAG);
  } catch {
    /* تخزين محجوب: لا علامة أصلاً */
  }
}

const NEEDS_ACCOUNT =['/account', '/checkout', '/orders/', '/vendor', '/admin'];

export function SessionExpiredRedirect() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    const onExpired = () => {
      if (!NEEDS_ACCOUNT.some((p) => pathname === p || pathname.startsWith(p.endsWith('/') ? p : `${p}/`))) return;
      // علامة لمرة واحدة تقرؤها صفحة الدخول فتقول «انتهت جلستك» — لا في الرابط كي لا تبقى بعد التحديث أو تُشارَك
      try {
        window.sessionStorage.setItem(SESSION_EXPIRED_FLAG, '1');
      } catch {
        /* تخزين محجوب: يصل إلى الدخول بلا التنبيه */
      }
      router.replace(withNext('/login', `${pathname}${window.location.search}`));
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, [router, pathname]);

  return null;
}
