/**
 * أكبر جسم يمرّ (19 ديسمبر 2026): أكبر رفع يقبله الـ API عشرة ميغابايتات، وهذا معه هامش ترويسات النموذج.
 * كان الجسم يُقرأ كله إلى الذاكرة بلا سقف قبل أن يصل الـ API وحدوده — طلبات متوازية بمئات الميغابايتات
 * تُسقط خادم الواجهة. الطول المعلن يُرفض به قبل القراءة، والمقروء يُعدّ أثناءها: الجسم المقطّع بلا طول معلن.
 *
 * في ملف وحده: ملف route.ts لا يقبل عند بناء Next إلا تصدير دوالّ HTTP وإعداداتها.
 */
export const MAX_BODY_BYTES = 11 * 1024 * 1024;

/** الجسم كاملاً حتى السقف، أو null إن تجاوزه — يتوقّف عن القراءة عنده */
export async function readCapped(req: Request): Promise<ArrayBuffer | null> {
  const declared = Number(req.headers.get('content-length') ?? '');
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return null;
  if (!req.body) return new ArrayBuffer(0);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out.buffer;
}
