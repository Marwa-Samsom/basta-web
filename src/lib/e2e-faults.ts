import { cookies } from 'next/headers';

/**
 * أعطال مصطنعة لاختبارات المتصفّح — على خادم التطوير وحده.
 *
 * الرئيسية تجلب أقسامها من الـ API داخل الخادم، فلا يبلغ Playwright تلك الطلبات ليجعل واحداً
 * منها يفشل، وإيقاف الـ API يُسقط الموقع الذي تجرّب عليه صاحبة المشروع. الكوكي `basta.e2e.fail`
 * يسمّي الأقسام التي «يفشل» جلبها (مفصولة بفاصلة)، فيُختبر حارس كل قسم كما لو ردّ الخادم 500
 * (DISC-010). في الإنتاج لا يُقرأ الكوكي أبداً.
 */
export async function injectedFaults(): Promise<ReadonlySet<string>> {
  if (process.env.NODE_ENV === 'production') return new Set();
  const raw = (await cookies()).get('basta.e2e.fail')?.value ?? '';
  return new Set(raw.split(',').map((s) => s.trim()).filter(Boolean));
}

/** يجلب القسم، أو يفشل كما يفشل طلب ردّه الخادم 500 إن سمّاه الكوكي */
export function faultable<T>(faults: ReadonlySet<string>, name: string, run: () => Promise<T>): Promise<T> {
  return faults.has(name) ? Promise.reject(new Error(`تعذّر تحميل ${name}: 500 (عطل مصطنع)`)) : run();
}
