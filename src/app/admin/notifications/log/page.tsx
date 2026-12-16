'use client';

import { useState } from 'react';
import { AdminHeader, Loading, MoreButton } from '@/components/admin';
import { useLocale, useT } from '@/components/locale';
import { EmptyState } from '@/components/ui';
import { useAdminList } from '@/lib/admin';
import { when } from '@/lib/orders';

interface LogRow {
  id: string;
  channel: string;
  templateCode: string;
  status: string;
  error: string | null;
  recipient: string | null;
  subject: string | null;
  createdAt: string;
  sentAt: string | null;
  attempts: number;
}

const STATUSES = ['queued', 'sending', 'sent', 'failed', 'skipped'] as const;
const STATUS_LABEL: Record<string, { ar: string; en: string }> = {
  queued: { ar: 'في الانتظار', en: 'Queued' },
  sending: { ar: 'يُرسل', en: 'Sending' },
  sent: { ar: 'أُرسل', en: 'Sent' },
  failed: { ar: 'فشل', en: 'Failed' },
  skipped: { ar: 'تُخطّي', en: 'Skipped' },
};
const CHANNELS = ['email', 'sms', 'whatsapp', 'push', 'in_app'] as const;
const CHANNEL_LABEL: Record<string, { ar: string; en: string }> = {
  email: { ar: 'البريد', en: 'Email' },
  sms: { ar: 'رسالة نصية', en: 'SMS' },
  whatsapp: { ar: 'واتساب', en: 'WhatsApp' },
  push: { ar: 'إشعار المتصفّح', en: 'Browser push' },
  in_app: { ar: 'داخل الموقع', en: 'In the site' },
};

/**
 * سجل إرسال الإشعارات (10 ديسمبر 2026): كان مساراً بلا صفحة يعيد أحدث 200 بلا ما قبلها، وفيه بريد كل
 * مستلم وجواله لمن يحرّر القوالب. الآن بصفحات من الخادم بـ«المزيد» و«السابق»، والمستلم مقنَّع إلا لمن
 * يحمل صلاحية العملاء.
 */
export default function AdminNotificationLogPage() {
  const t = useT();
  const locale = useLocale();
  const [status, setStatus] = useState('');
  const [channel, setChannel] = useState('');
  const q = new URLSearchParams({ ...(status ? { status } : {}), ...(channel ? { channel } : {}) });
  const list = useAdminList<LogRow, { recipientsMasked?: boolean }>(`/admin/notifications/log?${q}`, (r) => r.id);
  const { data, error, forbidden, reload } = list;
  if (!data) return <Loading error={error} forbidden={forbidden} onRetry={reload} />;
  const label = (map: Record<string, { ar: string; en: string }>, key: string) => (map[key] ? (locale === 'en' ? map[key]!.en : map[key]!.ar) : key);

  return (
    <div className="ac2-page">
      <AdminHeader
        title={t('سجل إرسال الإشعارات', 'Notification send log')}
        count={list.total}
        hint={
          data.recipientsMasked
            ? t('المستلمون مقنَّعون — يراهم من يحمل صلاحية العملاء.', 'Recipients are masked — those with the customers permission see them.')
            : undefined
        }
      />
      <div className="ac2-filters">
        <select className="field__control" aria-label={t('الحالة', 'Status')} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">{t('كل الحالات', 'All statuses')}</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {label(STATUS_LABEL, s)}
            </option>
          ))}
        </select>
        <select className="field__control" aria-label={t('القناة', 'Channel')} value={channel} onChange={(e) => setChannel(e.target.value)}>
          <option value="">{t('كل القنوات', 'All channels')}</option>
          {CHANNELS.map((c) => (
            <option key={c} value={c}>
              {label(CHANNEL_LABEL, c)}
            </option>
          ))}
        </select>
      </div>
      {list.items.length === 0 ? (
        <EmptyState icon="bell" title={t('لا إشعارات بهذه التصفية', 'No notifications match this filter')}>
          {t('جرّب حالة أو قناة أخرى.', 'Try another status or channel.')}
        </EmptyState>
      ) : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('سجل الإرسال', 'Send log')}>
          <table className="table">
            <thead>
              <tr>
                <th scope="col">{t('الحدث', 'Event')}</th>
                <th scope="col">{t('القناة', 'Channel')}</th>
                <th scope="col">{t('المستلم', 'Recipient')}</th>
                <th scope="col">{t('الحالة', 'Status')}</th>
                <th scope="col">{t('الوقت', 'Time')}</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((r) => (
                <tr key={r.id} data-tone={r.status === 'failed' ? 'danger' : undefined}>
                  <td className="num" data-label={t('الحدث', 'Event')}>
                    {r.templateCode}
                  </td>
                  <td data-label={t('القناة', 'Channel')}>{label(CHANNEL_LABEL, r.channel)}</td>
                  <td data-label={t('المستلم', 'Recipient')}>
                    <bdi dir="ltr">{r.recipient ?? '—'}</bdi>
                  </td>
                  <td data-label={t('الحالة', 'Status')}>
                    {label(STATUS_LABEL, r.status)}
                    {r.error ? <span className="ac2-cell__sub"> · {r.error}</span> : null}
                  </td>
                  <td className="ac2-muted-cell" data-label={t('الوقت', 'Time')}>
                    {when(r.sentAt ?? r.createdAt, locale)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <MoreButton list={list} />
    </div>
  );
}
