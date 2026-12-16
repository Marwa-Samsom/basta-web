/**
 * الاسم الإنجليزي للمنتج ولفئة المتجر بحروف إنجليزية — 29 نوفمبر 2026: كتبت صاحبة المشروع «ددد» في خانة
 * الإنجليزي فحُفظت. الحرف العربي بأي نطاق يرفضه؛ الأرقام واللاتيني والفراغات وعلامات الترقيم مقبولة.
 * نظير apps/api/src/modules/catalog/domain/english-name.ts — والخادم يرفض بالنصّ نفسه.
 */
const ARABIC_LETTERS = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;

/** في الاسم حرف عربي — فليس اسماً إنجليزياً */
export const hasArabicLetters = (name: string): boolean => ARABIC_LETTERS.test(name);

/** رسالة الرفض باللغتين — تُمرَّر إلى t() */
export const ENGLISH_NAME_LETTERS = ['اكتب الاسم الإنجليزي بحروف إنجليزية.', 'Write the English name in English letters.'] as const;

/** ليس اسماً إنجليزياً: حرف عربي، أو لا حرف لاتيني واحد فيه («123») — كالخادم (10 ديسمبر 2026) */
export const notEnglishName = (name: string): boolean => hasArabicLetters(name) || !/[A-Za-z]/.test(name);
