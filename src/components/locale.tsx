'use client';

import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { api, session } from '@/lib/api';
import { DEFAULT_LOCALE, hrefIn, LOCALE_COOKIE, LOCALE_PARAM, translator, type Locale, type Translate } from '@/lib/i18n';
import { confirmDiscard } from '@/lib/unsaved';
import { useConfirm, type ConfirmRequest } from '@/components/confirm';

const LocaleContext = createContext<Locale>(DEFAULT_LOCALE);

/** في الجذر: لغة الطلب كما قرأها الخادم من الكوكي — منها تقرأ مكوّنات العميل */
export function LocaleProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

export const useLocale = (): Locale => useContext(LocaleContext);

/** `const t = useT(); t('السلة', 'Cart')` */
export function useT(): Translate {
  const locale = useLocale();
  return useMemo(() => translator(locale), [locale]);
}

/**
 * يختار الزائر لغة: الكوكي سنة، ثم تُعاد الصفحة كاملة — الخادم يصيّرها بلغتها
 * واتجاهها من أول بايت، كما تفعل عملة العرض. ومن كان داخلاً تُحفظ في حسابه:
 * بها تصله إشعاراته وبريده (4 نوفمبر 2026). تعذّر الحفظ لا يمنع التبديل.
 */
async function chooseLocale(next: Locale, ask?: (r: ConfirmRequest) => Promise<boolean>): Promise<void> {
  document.cookie = `${LOCALE_COOKIE}=${next}; Path=/; Max-Age=31536000; SameSite=Lax`;
  let saved = true;
  if (session.read()) saved = await api('/me/account/locale', { method: 'PUT', body: { locale: next } }).then(() => true).catch(() => false);
  // فشل حفظ لغة الحساب لا يُبتلع بصمت (#7، 24 ديسمبر 2026): العرض يتبدّل، لكن لغة البريد والإشعارات
  // تتبع إعداد الحساب — فنُعلم المستخدم أنها قد تبقى القديمة وأن بوسعه إعادة المحاولة لاحقاً.
  if (!saved && ask) {
    await ask({
      title: next === 'en' ? 'Display language changed' : 'تبدّلت لغة العرض',
      body:
        next === 'en'
          ? "Saving it to your account failed, so your emails and notifications may stay in the previous language. You can try again later from the language button."
          : 'تعذّر حفظها في حسابك، فقد تبقى لغة بريدك وإشعاراتك كما كانت. أعد المحاولة لاحقاً من زرّ اللغة.',
      confirmLabel: next === 'en' ? 'OK' : 'حسناً',
    });
  }
  // الرابط بلغته الجديدة — فيُنسخ بها
  window.location.replace(hrefIn(next, window.location.pathname + window.location.search) + window.location.hash);
}

/**
 * زرّ اللغة — يعرض اللغة التي ينقل إليها: «EN» في العربية، و«ع» في الإنجليزية.
 * اسمه بلغة وجهته (`lang`)، فقارئ الشاشة ينطقه كما يعرفه من يبحث عنه.
 */
export function LanguageToggle() {
  const locale = useLocale();
  const ask = useConfirm();
  const next: Locale = locale === 'ar' ? 'en' : 'ar';
  const label = next === 'en' ? 'English' : 'العربية';
  // نموذج فيه ما لم يُحفظ: سؤال قبل إعادة التحميل التي تمحوه (10 ديسمبر 2026)
  const toggle = async (): Promise<void> => {
    if (!(await confirmDiscard(ask, { ar: 'تبديل اللغة', en: 'Switching the language' }, locale === 'en'))) return;
    await chooseLocale(next, ask);
  };
  return (
    // مربّع كأخواته في الرأس بلا أيقونة: على عرض 400 لا يتّسع الرأس لزرّ أعرض
    <button type="button" className="icon-btn lang-btn" lang={next} aria-label={label} title={label} onClick={() => void toggle()}>
      {next === 'en' ? 'EN' : 'ع'}
    </button>
  );
}

/**
 * الصفحة الإنجليزية تحمل لغتها في شريط العنوان «?lang=en» (19 ديسمبر 2026) — من ينسخ الرابط ويشاركه يرسله
 * بالإنجليزية، فيفتح بها لمن ليس عنده كوكي (proxy.ts). العربية الافتراضية بلا معامل. لا تنقّل ولا إعادة
 * تحميل: replaceState يغيّر العنوان وحده، ويُعاد بعد كل انتقال داخلي أو تصفية
 * (الروابط الداخلية لا تحمل المعامل). ولمن يفتح رابطاً بغير لغته: يُنزع المعامل، فالعنوان يقول ما يراه.
 */
export function LocaleInUrl() {
  const locale = useLocale();
  const pathname = usePathname();
  const query = useSearchParams().toString();
  useEffect(() => {
    const { search, hash } = window.location;
    const has = new URLSearchParams(search).get(LOCALE_PARAM);
    if (locale === DEFAULT_LOCALE ? has === null : has === locale) return;
    window.history.replaceState(window.history.state, '', hrefIn(locale, pathname + search) + hash);
  }, [locale, pathname, query]);
  return null;
}
