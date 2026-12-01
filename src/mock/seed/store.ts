/**
 * بذرة قسم «store» — ما يخصّه وحده من البيانات الوهمية (فوق البذرة المشتركة في core.ts).
 * Section seed slice for "store" (extra collections beyond the shared core).
 */
export type StoreSlice = Record<never, never>;

export function seedStore(): StoreSlice {
  return {};
}
