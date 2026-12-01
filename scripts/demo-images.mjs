/**
 * يولّد صور نسخة العرض (SVG) في public/demo من الكتالوج الوهمي — لا صور خارجية.
 * Generates the demo's placeholder SVG images from the mock catalog. Run: node scripts/demo-images.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BANNERS, PRODUCTS, SHOPS } from '../src/mock/seed/catalog.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'demo');
const write = (rel, svg) => {
  const file = join(root, rel);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, svg.trim() + '\n');
};
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/’/g, '&#8217;');
const FONT = "'Segoe UI', Tahoma, 'Noto Sans Arabic', sans-serif";

/** يفتّح لوناً نحو الأبيض بنسبة */
function tint(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const mix = (c) => Math.round(c + (255 - c) * amount);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(mix);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

for (const p of PRODUCTS) {
  const shop = SHOPS.find((s) => s.n === p.shop);
  const c = shop.color;
  const shapes = [
    `<circle cx="400" cy="360" r="210" fill="${c}" opacity="0.92"/><circle cx="400" cy="360" r="150" fill="${tint(c, 0.82)}"/>`,
    `<rect x="210" y="170" width="380" height="380" rx="48" fill="${c}" opacity="0.92"/><rect x="260" y="220" width="280" height="280" rx="28" fill="${tint(c, 0.82)}"/>`,
    `<path d="M400 140 L640 560 L160 560 Z" fill="${c}" opacity="0.9"/><circle cx="400" cy="430" r="90" fill="${tint(c, 0.82)}"/>`,
  ][p.n % 3];
  write(
    `products/${p.slug}.svg`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${tint(c, 0.9)}"/><stop offset="1" stop-color="${tint(c, 0.7)}"/></linearGradient></defs>
  <rect width="800" height="800" fill="url(#g)"/>
  ${shapes}
  <text x="400" y="395" text-anchor="middle" font-family="${FONT}" font-size="120" fill="${c}">${esc(p.glyph)}</text>
  <text x="400" y="690" text-anchor="middle" font-family="${FONT}" font-size="44" font-weight="700" fill="${c}">${esc(p.nameEn)}</text>
  <text x="400" y="740" text-anchor="middle" font-family="${FONT}" font-size="26" fill="${c}" opacity="0.75">${esc(shop.nameEn)} · demo image</text>
</svg>`,
  );
}

for (const s of SHOPS) {
  const c = s.color;
  const initial = s.nameEn[0];
  write(
    `stores/${s.slug}/logo.svg`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <rect width="256" height="256" rx="56" fill="${c}"/>
  <circle cx="128" cy="128" r="86" fill="none" stroke="${tint(c, 0.7)}" stroke-width="6"/>
  <text x="128" y="160" text-anchor="middle" font-family="${FONT}" font-size="96" font-weight="700" fill="#FDFAF6">${esc(initial)}</text>
</svg>`,
  );
  write(
    `stores/${s.slug}/cover.svg`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="400" viewBox="0 0 1600 400">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${c}"/><stop offset="1" stop-color="${tint(c, 0.45)}"/></linearGradient></defs>
  <rect width="1600" height="400" fill="url(#g)"/>
  ${Array.from({ length: 9 }, (_, i) => `<circle cx="${120 + i * 180}" cy="${i % 2 ? 90 : 310}" r="${40 + (i % 3) * 22}" fill="#FFFFFF" opacity="0.08"/>`).join('')}
  <text x="1520" y="230" text-anchor="end" font-family="${FONT}" font-size="64" font-weight="700" fill="#FDFAF6" opacity="0.9">${esc(s.nameEn)}</text>
</svg>`,
  );
}

for (const b of BANNERS) {
  const c = b.color;
  const popup = b.key.startsWith('popups/');
  const [w, h] = popup ? [800, 600] : [1600, 600];
  write(
    `${b.key}.svg`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c}"/><stop offset="1" stop-color="${tint(c, 0.35)}"/></linearGradient></defs>
  <rect width="${w}" height="${h}" fill="url(#g)"/>
  ${Array.from({ length: 6 }, (_, i) => `<circle cx="${(w / 6) * i + 80}" cy="${i % 2 ? 120 : h - 120}" r="${70 + (i % 3) * 30}" fill="#FFFFFF" opacity="0.07"/>`).join('')}
  <text x="${w / 2}" y="${h / 2 - 10}" text-anchor="middle" font-family="${FONT}" font-size="${popup ? 56 : 72}" font-weight="700" fill="#FDFAF6">${esc(b.titleAr)}</text>
  <text x="${w / 2}" y="${h / 2 + 60}" text-anchor="middle" font-family="${FONT}" font-size="${popup ? 30 : 36}" fill="#FDFAF6" opacity="0.85">${esc(b.titleEn)}</text>
</svg>`,
  );
}
console.log('demo images written to', root);
