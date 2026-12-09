import { fold } from '@/lib/arabic-fold';
import type { MockRequest } from './core';
import { DEMO_SHOP_ID } from './seed';
import { db } from './store';

/**
 * «هل تقصد…؟» في نسخة العرض: حين ترجع قائمة فاضية لبحث مكتوب، تُقترح أقرب الأسماء بغلطة حرف
 * («بيت الفخر» ← «بيت الفخار»). تشابه أزواج الحروف فقط — لا منطق بحث حقيقي.
 *
 * Demo-only did-you-mean: nearest names by bigram similarity when a searched list comes back empty.
 */

const bigrams = (s: string): Set<string> => {
  const out = new Set<string>();
  const t = fold(s).replace(/\s+/g, ' ');
  for (let i = 0; i < t.length - 1; i++) out.add(t.slice(i, i + 2));
  return out;
};

function similarity(a: string, b: string): number {
  const x = bigrams(a);
  const y = bigrams(b);
  if (!x.size || !y.size) return 0;
  let common = 0;
  x.forEach((g) => {
    if (y.has(g)) common++;
  });
  return (2 * common) / (x.size + y.size);
}

const nearness = (q: string, name: string): number =>
  Math.max(similarity(q, name), ...name.split(/\s+/).map((w) => similarity(q, w)));

/**
 * أقرب ثلاثة أسماء للبحث، أو [] إن لم يقترب شيء. `keep` يُبقي الاسم إن كان البحث به يجد شيئاً
 * فعلاً (في نسخة العرض: الطلب نفسه يُعاد بالاسم) — فلا يقود الاقتراح إلى قائمة فاضية أخرى.
 */
export function nearestNames(q: string, names: string[], keep: (name: string) => boolean = () => true, min = 0.4): string[] {
  const term = q.trim();
  if (term.length < 2) return [];
  const ranked = [...new Set(names.filter(Boolean))]
    .map((name) => ({ name, score: nearness(term, name) }))
    .filter((x) => x.score >= min && fold(x.name) !== fold(term))
    .sort((a, b) => b.score - a.score);
  const out: string[] = [];
  for (const { name } of ranked) {
    if (out.length === 3) break;
    if (keep(name)) out.push(name);
  }
  return out;
}

/** الاسمان معاً: من يكتب بالإنجليزي يُقترح له الاسم الإنجليزي، ومن يكتب بالعربي العربي */
const both = (x: { nameAr: string; nameEn?: string | null }): string[] => (x.nameEn ? [x.nameAr, x.nameEn] : [x.nameAr]);

/** الأسماء التي تُقترح لمسار القائمة — منتجات، متاجر، أو عملاء؛ وغيرها لا اقتراح */
function poolFor(req: Pick<MockRequest, 'path'>): string[] {
  const { path } = req;
  const d = db();
  const own = path.startsWith('/vendor/');
  if (/products|inventory|picker/.test(path)) {
    return d.products.filter((p) => !own || p.vendorId === DEMO_SHOP_ID).flatMap(both);
  }
  if (/shops|vendors|commissions/.test(path)) return d.shops.flatMap(both);
  if (/customers|users|orders/.test(path)) return d.customers.flatMap(both);
  return [];
}

const SEARCH_KEYS = ['q', 'search', 'name', 'actor', 'filter'];

/**
 * يضيف didYouMean إلى ردّ قائمة: [] عادةً، وأقرب الأسماء إن رجعت فاضية لبحث مكتوب.
 * لا يلمس ردّاً فيه didYouMean من معالجه.
 */
export function withDidYouMean(
  req: Pick<MockRequest, 'method' | 'path' | 'query' | 'lang'>,
  body: unknown,
  found: (key: string, name: string) => boolean,
): unknown {
  if (req.method !== 'GET' || !body || typeof body !== 'object' || Array.isArray(body)) return body;
  const rec = body as Record<string, unknown>;
  if (!Array.isArray(rec['items']) || 'didYouMean' in rec) return body;
  const key = SEARCH_KEYS.find((k) => req.query.get(k)?.trim());
  const q = key ? (req.query.get(key) ?? '') : '';
  const names = key && q && rec['items'].length === 0 ? nearestNames(q, poolFor(req), (name) => found(key, name)) : [];
  return { ...rec, didYouMean: names };
}
