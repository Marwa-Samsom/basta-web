'use client';

import { useId, type ReactNode } from 'react';
import { useConfirm, type ConfirmRequest } from './confirm';
import { useT } from './locale';
import { toLatinDigits } from '@/lib/digits';

/**
 * إعادة الإثبات قبل فعل إداري حسّاس (10 ديسمبر 2026): منح الإدارة وتغيير الصلاحيات (ووجهة تحويل
 * المشترين أُلغيت مع الدفع بالتحويل) — كلمة المرور ورمز التطبيق، كما يطلبهما البائع قبل إضافة حساب بنكي (إعدادات لوحة البائع).
 * الخانتان في نافذة التأكيد نفسها: سؤال واحد لا سؤالان. والقيم في كائن يحمله الإغلاق لا في حالة
 * الصفحة — النافذة تأخذ نصّها لقطةً لحظة السؤال.
 */
export interface StepUpProof {
  password: string;
  code: string;
}

function StepUpFields({ set }: { set: (key: keyof StepUpProof, value: string) => void }) {
  const t = useT();
  const id = useId();
  return (
    <div className="stack stack--tight">
      <div className="field">
        <label className="field__label" htmlFor={`${id}-password`}>
          {t('كلمة المرور', 'Password')}
        </label>
        <input
          id={`${id}-password`}
          className="field__control"
          type="password"
          dir="ltr"
          autoComplete="current-password"
          onChange={(e) => {
            set('password', e.target.value);
          }}
        />
      </div>
      <div className="field">
        <label className="field__label" htmlFor={`${id}-code`}>
          {t('رمز التطبيق أو رمز استعادة', 'Authenticator code or recovery code')}
        </label>
        <input
          id={`${id}-code`}
          className="field__control ac-mono"
          dir="ltr"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={11}
          onChange={(e) => {
            set('code', toLatinDigits(e.target.value).trim());
          }}
        />
      </div>
    </div>
  );
}

/** يسأل التأكيد ومعه كلمة المرور والرمز — يعيد الإثبات، أو null إن تراجع */
export function useStepUp(): (request: ConfirmRequest & { body?: ReactNode }) => Promise<StepUpProof | null> {
  const ask = useConfirm();
  const t = useT();
  return async (request) => {
    const proof: StepUpProof = { password: '', code: '' };
    const ok = await ask({
      ...request,
      body: (
        <>
          {request.body}
          <p className="ac2-hint">
            {t('تغيير حسّاس: أكّد هويتك بكلمة المرور ورمز التحقق.', 'Sensitive change: confirm it’s you with your password and verification code.')}
          </p>
          <StepUpFields set={(key, value) => { proof[key] = value; }} />
        </>
      ),
    });
    return ok ? proof : null;
  };
}
