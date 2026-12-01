/**
 * «الدور» الوهمي في نسخة العرض: الشريط العلوي يبدّل بين المتجر ولوحة التاجر ولوحة الإدارة.
 * لا حسابات ولا تحقّق — رمز وصول مصطنع غير موقَّع يحمل الأدوار كي تقرأها الواجهة كما كانت.
 *
 * Fake signed-in role for the demo. The "token" is an unsigned JWT-shaped string so the
 * existing UI (session.roles()) keeps working; nothing verifies it.
 */
export type DemoRole = 'store' | 'vendor' | 'admin';

const ROLE_KEY = 'basta.demo.role';
const OUT_KEY = 'basta.demo.signedOut';

export const DEMO_USER_ID = '00000007-0000-4000-8000-000000000001';

const ROLES: Record<DemoRole, string[]> = {
  store: ['customer'],
  vendor: ['customer', 'vendor_owner'],
  admin: ['customer', 'admin'],
};

const safe = <T>(fn: () => T, fallback: T): T => {
  try {
    return fn();
  } catch {
    return fallback;
  }
};

export function currentRole(): DemoRole {
  if (typeof window === 'undefined') return 'store';
  const v = safe(() => window.localStorage.getItem(ROLE_KEY), null);
  return v === 'vendor' || v === 'admin' ? v : 'store';
}

export function setRole(role: DemoRole): void {
  safe(() => {
    window.localStorage.setItem(ROLE_KEY, role);
    window.localStorage.removeItem(OUT_KEY);
  }, undefined);
}

export const isSignedOut = (): boolean =>
  typeof window !== 'undefined' && safe(() => window.localStorage.getItem(OUT_KEY) === '1', false);

export function markSignedOut(out: boolean): void {
  safe(() => (out ? window.localStorage.setItem(OUT_KEY, '1') : window.localStorage.removeItem(OUT_KEY)), undefined);
}

const b64 = (s: string): string => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** رمز بشكل JWT غير موقَّع للدور */
export function demoToken(role: DemoRole = currentRole()): string {
  return `${b64('{"alg":"none"}')}.${b64(JSON.stringify({ sub: DEMO_USER_ID, roles: ROLES[role], demo: true }))}.demo`;
}
