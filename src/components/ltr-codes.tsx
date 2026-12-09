import { Fragment } from 'react';

/** رمز لاتيني بشرطات: رقم طلب «BST-261202-2LN3JU6B» أو «…-1»، ومرجع «GZ-001» */
const CODE = /([A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+)/g;

/**
 * نصّ عربي فيه رموز لاتينية بشرطات — كل رمز قطعة واحدة من اليسار إلى اليمين لا ينكسر عند شرطاته.
 * في قائمة الجرس الضيّقة كان «BST-261202-2LN3JU6B» يلتفّ عند الشرطة فيظهر «-BST-261202» في سطر
 * و«2LN3JU6B.» في التالي (2 ديسمبر 2026).
 */
export function LtrCodes({ text }: { text: string | null | undefined }) {
  if (!text) return null;
  const parts = text.split(CODE);
  if (parts.length === 1) return <>{text}</>;
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <bdi key={i} dir="ltr" className="ltr-code">
            {p}
          </bdi>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </>
  );
}
