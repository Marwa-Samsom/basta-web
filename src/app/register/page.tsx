'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { api, ApiError, session, type Tokens } from '@/lib/api';
import { syncAccountCurrency } from '@/lib/currency';
import { Icon } from '@/components/icons';
import { useT } from '@/components/locale';
import { TextInput } from '@/components/ui';
import { useFieldErrors } from '@/lib/field-errors';
import { internalPath, withNext } from '@/lib/safe-path';
import { NewPasswordField } from '../reset/new-password-field';

/**
 * SH-02 — إنشاء حساب. يليه الدخول مباشرةً فلا يُطلب إدخال البيانات مرتين،
 * ثم SH-03 تأكيد البريد — ومعها «تخطَّ الآن»: التأكيد لا يحجب الحساب.
 *
 * الوجهة بعد التأكيد ما جاء الزائر من أجله (`next`) — بائع من «ابدأ البيع» يُكمل
 * إلى تسجيل متجره — وإلا فحسابه. كانت ثابتة على تسجيل المتجر، فيصل كل مشترٍ جديد
 * إلى نموذج فتح متجر.
 */
function RegisterForm() {
  const t = useT();
  const router = useRouter();
  const next = internalPath(useSearchParams().get('next'));
  const [form, setForm] = useState({ fullName: '', email: '', phone: '', password: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /**
   * الخادم يردّ الردّ نفسه للبريد الجديد والمسجّل (10 ديسمبر 2026) — كان 409 «تعذّر إنشاء الحساب» يكشف من
   * له حساب. بعده يُجرَّب الدخول: ينجح للحساب الجديد (أو لصاحب حساب كتب كلمة مروره)، وإلا تظهر خطوة
   * «تفقّد بريدك» العامة — صاحب الحساب القائم وصله تذكير به، ولا يعلق في النموذج.
   */
  const [checkEmail, setCheckEmail] = useState<string | null>(null);
  // خطأ كل خانة تحتها بإطار أحمر، والشريط لما لا يخصّ خانة (1 ديسمبر 2026)
  const fe = useFieldErrors<keyof typeof form>();

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => {
    fe.clear(key);
    setForm((f) => ({ ...f, [key]: e.target.value }));
  };

  async function submit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    setBusy(true);
    setError(null);
    fe.reset();
    try {
      await api('/auth/register', {
        method: 'POST',
        auth: false,
        body: {
          fullName: form.fullName,
          email: form.email,
          password: form.password,
          ...(form.phone ? { phone: form.phone } : {}),
        },
      });
      let login: { tokens: Tokens };
      try {
        login = await api<{ tokens: Tokens }>('/auth/login', {
          method: 'POST',
          auth: false,
          body: { email: form.email, password: form.password },
        });
      } catch (err) {
        // لم يُنشأ حساب بهذه البيانات (البريد أو الجوال لحساب قائم): الخطوة العامة لا رسالة خطأ
        if (err instanceof ApiError && (err.status === 401 || err.status === 429)) {
          setCheckEmail(form.email.trim());
          return;
        }
        throw err;
      }
      session.write(login.tokens);
      await syncAccountCurrency();
      router.push(withNext('/verify', next ?? '/account'));
    } catch (err) {
      setError(fe.fromApi(err, ['fullName', 'email', 'phone', 'password'], t('تعذّر إنشاء الحساب.', "Couldn't create the account.")));
      fe.focusFirst();
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="ac-auth">
      <div className="ac-auth__box ac-auth__box--wide">
        <header className="ac-auth__head">
          <Link href="/" className="ac-wordmark">
            {t('بسطة', 'Basta')}
          </Link>
          <h1 className="ac-auth__title">{t('أنشئ حسابك', 'Create your account')}</h1>
          <p className="ac-auth__sub">
            {t(
              'دقيقة واحدة، ثم نرسل إلى بريدك رمز تأكيد من ست خانات.',
              'It takes a minute, then we email you a six-digit confirmation code.',
            )}
          </p>
        </header>

        {checkEmail ? (
          <section className="ac-auth__card" aria-live="polite">
            <div className="alert alert--info ac-note">
              <Icon name="msg" size={19} />
              <span className="ac-note__text">
                <span className="ac-note__title">{t('تفقّد بريدك', 'Check your email')}</span>
                <span className="ac-note__body">
                  {t('أرسلنا رسالة إلى', 'We sent a message to')} <bdi dir="ltr">{checkEmail}</bdi>.{' '}
                  {t(
                    'إن كان لك حساب بهذا البريد أو الجوال فالرسالة تذكّرك به: ادخل بكلمة مرورك، أو استعدها إن نسيتها.',
                    'If you already have an account with this email or mobile number, the message reminds you of it: sign in with your password, or reset it if you forgot it.',
                  )}
                </span>
              </span>
            </div>
            <Link href={withNext('/login', next)} className="btn btn--primary btn--block">
              {t('ادخل', 'Sign in')}
            </Link>
            <Link href="/forgot" className="btn btn--secondary btn--block ac-auth__cta">
              {t('نسيت كلمة المرور', 'Forgot password')}
            </Link>
            <button type="button" className="btn btn--ghost btn--block" onClick={() => setCheckEmail(null)}>
              {t('عُد إلى النموذج', 'Back to the form')}
            </button>
          </section>
        ) : (
        <form className="ac-auth__card" onSubmit={submit} noValidate>
          {error ? (
            <div className="alert alert--danger ac-note" role="alert">
              <Icon name="alert" size={16} />
              <span>{error}</span>
            </div>
          ) : null}

          <TextInput
            label={t('الاسم الكامل', 'Full name')}
            autoComplete="name"
            required
            error={fe.of('fullName')}
            value={form.fullName}
            onChange={set('fullName')}
          />
          <TextInput
            label={t('البريد الإلكتروني', 'Email')}
            type="email"
            dir="ltr"
            autoComplete="email"
            required
            error={fe.of('email')}
            value={form.email}
            onChange={set('email')}
          />

          <NewPasswordField
            label={t('كلمة المرور', 'Password')}
            value={form.password}
            error={fe.of('password')}
            onChange={(password) => {
              fe.clear('password');
              setForm((f) => ({ ...f, password }));
            }}
          />

          <TextInput
            label={t('رقم الجوال', 'Mobile number')}
            optional
            type="tel"
            dir="ltr"
            inputMode="tel"
            autoComplete="tel"
            className="field__control ac-mono"
            placeholder="+962790000000"
            error={fe.of('phone')}
            value={form.phone}
            onChange={set('phone')}
          />

          <button className="btn btn--primary btn--block ac-auth__cta" type="submit" disabled={busy}>
            {busy ? t('جارٍ الإنشاء…', 'Creating…') : t('أنشئ الحساب', 'Create account')}
          </button>
        </form>
        )}

        <p className="ac-auth__foot">
          <span>{t('لديك حساب بالفعل؟', 'Already have an account?')}</span>
          <Link href={withNext('/login', next)}>{t('ادخل', 'Sign in')}</Link>
        </p>
      </div>
    </main>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<main className="ac-auth" />}>
      <RegisterForm />
    </Suspense>
  );
}
