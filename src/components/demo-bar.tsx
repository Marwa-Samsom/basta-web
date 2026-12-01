'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { useT } from '@/components/locale';
import { currentRole, setRole, type DemoRole } from '@/mock/role';
import { resetDemo } from '@/mock/store';

/**
 * شريط نسخة العرض فوق كل صفحة: يقول إن البيانات وهمية، ويبدّل «الدور» بين المتجر ولوحة التاجر
 * ولوحة الإدارة ثم ينتقل إلى رئيسية القسم. ليس جزءاً من تصميم بسطة الأصلي.
 *
 * Demo switcher bar: mock-data note + jump between storefront / vendor / admin.
 */
const SECTIONS: { role: DemoRole; href: string; ar: string; en: string }[] = [
  { role: 'store', href: '/', ar: 'المتجر', en: 'Storefront' },
  { role: 'vendor', href: '/vendor', ar: 'لوحة التاجر', en: 'Vendor dashboard' },
  { role: 'admin', href: '/admin', ar: 'لوحة الإدارة', en: 'Admin dashboard' },
];

const sectionOf = (path: string): DemoRole =>
  path === '/admin' || path.startsWith('/admin/') ? 'admin' : path === '/vendor' || path.startsWith('/vendor/') ? 'vendor' : 'store';

export function DemoBar() {
  const t = useT();
  const pathname = usePathname() ?? '/';
  const active = sectionOf(pathname);

  // الدور يتبع القسم المفتوح: رابط مباشر إلى /admin يدخل مديراً
  useEffect(() => {
    if (active !== 'store' && currentRole() !== active) {
      setRole(active);
      window.dispatchEvent(new Event('basta:session-changed'));
    }
  }, [active]);

  return (
    <div className="demo-bar" role="region" aria-label={t('نسخة العرض', 'Demo')}>
      <span className="demo-bar__note">
        <span className="demo-bar__dot" aria-hidden />
        {t('نسخة عرض ببيانات وهمية', 'Demo with mock data')}
      </span>
      <nav className="demo-bar__switch" aria-label={t('التبديل بين الأقسام', 'Switch section')}>
        {SECTIONS.map((s) => (
          <a
            key={s.role}
            href={s.href}
            className="demo-bar__link"
            aria-current={active === s.role ? 'page' : undefined}
            onClick={(e) => {
              e.preventDefault();
              setRole(s.role);
              window.location.assign(s.href);
            }}
          >
            {t(s.ar, s.en)}
          </a>
        ))}
      </nav>
      <button
        type="button"
        className="demo-bar__reset"
        title={t('إرجاع البيانات الوهمية إلى أولها', 'Reset the mock data')}
        onClick={() => {
          resetDemo();
          try {
            window.localStorage.removeItem('basta.cart');
          } catch {
            /* محجوب */
          }
          window.location.reload();
        }}
      >
        {t('إعادة ضبط', 'Reset')}
      </button>
    </div>
  );
}
