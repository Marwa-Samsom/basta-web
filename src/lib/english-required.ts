/**
 * كل خانة عربية لها خانة إنجليزية إلزامية جنبها — قرار صاحبة المشروع 19 ديسمبر 2026. نظير
 * apps/api/src/common/english-text.ts (assertEnglishPair) برسائله نفسها باللغتين: العربي مكتوب والإنجليزي
 * فارغ، أو إنجليزي بحرف عربي أو بلا حرف لاتيني. والعربي الفارغ لا يطلب شيئاً.
 *
 * للصفحات واللافتات والحملات والنوافذ — يمنع الإرسال والخطأ تحت خانة الإنجليزي، والخادم يرفض بالنصّ نفسه.
 */
import type { Translate } from './i18n';
import { hasArabicLetters } from './english-name';

/** رسالة كل خانة باللغتين — تُمرَّر إلى t() */
export const ENGLISH_REQUIRED = {
  pageTitle: ['اكتب عنوان الصفحة بالإنجليزية.', 'Enter the page title in English.'],
  pageBody: ['اكتب نصّ الصفحة بالإنجليزية.', 'Enter the page text in English.'],
  bannerTitle: ['اكتب عنوان اللافتة بالإنجليزية.', 'Enter the banner title in English.'],
  campaignName: ['اكتب اسم الحملة بالإنجليزية.', 'Enter the campaign name in English.'],
  popupTitle: ['اكتب عنوان النافذة بالإنجليزية.', 'Enter the popup title in English.'],
  popupBody: ['اكتب نصّ النافذة بالإنجليزية.', 'Enter the popup text in English.'],
  popupCta: ['اكتب نصّ الزرّ بالإنجليزية.', 'Enter the button text in English.'],
  templateSubject: ['اكتب عنوان الإشعار بالإنجليزية.', 'Enter the notification title in English.'],
  templateBody: ['اكتب نصّ الإشعار بالإنجليزية.', 'Enter the notification text in English.'],
  imageAlt: ['اكتب النص البديل للصورة بالإنجليزية.', 'Enter the image alt text in English.'],
} as const satisfies Record<string, readonly [string, string]>;

export const ENGLISH_TEXT_LETTERS = ['اكتب النصّ الإنجليزي بحروف إنجليزية.', 'Write the English text in English letters.'] as const;

/** حرف عربي بعينه — لا رقم هندي ولا علامة ترقيم */
const ARABIC_WORD = /(?=\p{L})\p{Script=Arabic}/u;

/** إنجليزي غير مقبول لنظيره العربي — كـ isEnglishText في الخادم: مقاس «42» بلا كلمة عربية إنجليزيه «42» */
export const notEnglishFor = (ar: string | null | undefined, en: string): boolean =>
  hasArabicLetters(en) || (!/[A-Za-z]/.test(en) && (!ar?.trim() || ARABIC_WORD.test(ar)));

/** سبب رفض الإنجليزي باللغتين بحسب رسالة نقصه، أو null */
export function englishPairError(ar: string, en: string, required: readonly [string, string]): readonly [string, string] | null {
  if (!en.trim()) return ar.trim() ? required : null;
  return notEnglishFor(ar, en) ? ENGLISH_TEXT_LETTERS : null;
}

/** مشكلة الإنجليزي في زوج عربي/إنجليزي، أو undefined (شكل خريطة أخطاء الخانات) */
export function englishProblem(kind: keyof typeof ENGLISH_REQUIRED, ar: string | null | undefined, en: string | null | undefined, t: Translate): string | undefined {
  const [requiredAr, requiredEn] = ENGLISH_REQUIRED[kind];
  if (!en?.trim()) return ar?.trim() ? t(requiredAr, requiredEn) : undefined;
  return notEnglishFor(ar, en) ? t(...ENGLISH_TEXT_LETTERS) : undefined;
}
