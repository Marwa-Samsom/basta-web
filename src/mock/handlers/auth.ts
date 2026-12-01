import { get, noContent, post } from '../core';
import { currentRole, DEMO_USER_ID, demoToken } from '../role';

/**
 * الدخول والتسجيل والاستعادة والتحقق الثنائي — كلها «تنجح» شكلياً. لا كلمات مرور تُفحص
 * ولا رموز تُوقَّع: «الدخول» يعيد رمزاً وهمياً بدور الشريط العلوي.
 *
 * Auth endpoints: everything "succeeds"; no credentials are checked.
 */

/** كل صلاحيات الإدارة — المدير في العرض «مدير عام» */
export const ALL_PERMISSIONS = [
  'vendors.review',
  'catalog.manage',
  'orders.manage',
  'payouts.approve',
  'disputes.resolve',
  'customers.manage',
  'content.manage',
  'coupons.manage',
  'commissions.edit',
  'settings.edit',
  'reports.view',
  'users.manage',
  'audit.view',
];

const login = () => ({ tokens: { accessToken: demoToken(currentRole()) }, requiresTotpSetup: false });

post('/auth/login', login);
post('/auth/register', () => ({ ok: true, userId: DEMO_USER_ID }));
post('/auth/refresh', () => ({ accessToken: demoToken(currentRole()) }));
post('/auth/logout', () => noContent());
post('/auth/logout-all', () => noContent());

/** الأدوار كلها: أي لوحة تُفتح برابطها المباشر */
get('/auth/me', () => ({
  userId: DEMO_USER_ID,
  roles: ['customer', 'vendor_owner', 'admin'],
  permissions: ALL_PERMISSIONS,
}));

post('/auth/password/forgot', (req) => ({
  message:
    req.lang === 'en'
      ? 'Demo: no email is sent — enter any 6-digit code on the next page.'
      : 'نسخة عرض: لا يُرسل بريد — اكتب أي رمز من 6 أرقام في الصفحة التالية.',
}));
post('/auth/password/reset', () => ({ ok: true }));

post('/auth/totp/setup', () => ({
  secret: 'DEMODEMODEMODEMO',
  uri: 'otpauth://totp/Basta%20Demo:demo@basta.demo?secret=DEMODEMODEMODEMO&issuer=Basta%20Demo',
}));
const codes = () => ({
  recoveryCodes: ['demo-1111', 'demo-2222', 'demo-3333', 'demo-4444', 'demo-5555', 'demo-6666', 'demo-7777', 'demo-8888'],
});
post('/auth/totp/confirm', codes);
post('/auth/totp/recovery-codes', codes);
post('/auth/totp/disable', () => ({ ok: true }));
