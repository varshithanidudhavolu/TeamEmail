import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Clock3,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import {
  cancelScheduledEmail,
  fetchScheduledEmails,
  formatTimestamp,
} from '../lib/api';
import type {
  ScheduledEmailRecord,
  ScheduledEmailStatus,
} from '../types/mail';

interface ScheduledEmailsViewProps {
  apiBaseUrl: string;
  token: string;
  onUnauthorized: () => void;
  onComposeNew: () => void;
}

const STATUS_LABELS: Record<ScheduledEmailStatus, string> = {
  pending: 'Pending',
  sending: 'Sending',
  sent: 'Sent',
  failed: 'Failed',
  cancelled: 'Cancelled',
};

function statusClass(status: ScheduledEmailStatus): string {
  switch (status) {
    case 'sent':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'failed':
      return 'bg-red-50 text-red-700 border-red-200';
    case 'cancelled':
      return 'bg-slate-100 text-slate-600 border-slate-200';
    case 'sending':
      return 'bg-blue-50 text-blue-700 border-blue-200';
    default:
      return 'bg-amber-50 text-amber-700 border-amber-200';
  }
}

export function ScheduledEmailsView({
  apiBaseUrl,
  token,
  onUnauthorized,
  onComposeNew,
}: ScheduledEmailsViewProps) {
  const [items, setItems] = useState<ScheduledEmailRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadItems = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const result = await fetchScheduledEmails(
        apiBaseUrl,
        token,
        onUnauthorized,
      );
      setItems(result.items);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load scheduled emails.',
      );
    } finally {
      setLoading(false);
    }
  }, [apiBaseUrl, token, onUnauthorized]);

  useEffect(() => {
    void loadItems();
  }, [loadItems]);

  const handleCancel = async (item: ScheduledEmailRecord) => {
    if (
      !window.confirm(
        `Cancel the scheduled email to ${item.recipient}?`,
      )
    ) {
      return;
    }

    setBusyId(item.id);
    setNotice(null);
    setError(null);

    try {
      const result = await cancelScheduledEmail(
        apiBaseUrl,
        token,
        item.id,
        onUnauthorized,
      );

      setNotice(result.message);
      await loadItems();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to cancel scheduled email.',
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6">
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            Scheduled Emails
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Review upcoming emails and their delivery status.
          </p>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void loadItems()}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw
              className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`}
            />
            Refresh
          </button>

          <button
            type="button"
            onClick={onComposeNew}
            className="px-3 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
          >
            Schedule Email
          </button>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className="mb-4 p-3 rounded-lg border border-emerald-200 bg-emerald-50 text-sm text-emerald-800"
        >
          {notice}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mb-4 p-3 rounded-lg border border-red-200 bg-red-50 text-sm text-red-800"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          Loading scheduled emails…
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <CalendarClock className="w-9 h-9 text-slate-300 mx-auto mb-3" />

          <h3 className="font-semibold text-slate-800">
            No scheduled emails
          </h3>

          <p className="text-sm text-slate-500 mt-1">
            Emails you schedule will appear here.
          </p>

          <button
            type="button"
            onClick={onComposeNew}
            className="mt-4 text-sm font-semibold text-blue-700 hover:text-blue-800"
          >
            Create a scheduled email
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <article
              key={item.id}
              className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5"
            >
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-semibold text-slate-900 break-words">
                    {item.subject}
                  </h3>

                  <p className="text-sm text-slate-600 mt-1 break-all">
                    To: {item.recipient}
                  </p>

                  <p className="text-xs text-slate-500 mt-2">
                    {item.purpose}
                  </p>
                </div>

                <span
                  className={`self-start inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-semibold ${statusClass(item.status)}`}
                >
                  {item.status === 'sent' ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : item.status === 'failed' ||
                    item.status === 'cancelled' ? (
                    <XCircle className="w-3.5 h-3.5" />
                  ) : (
                    <Clock3 className="w-3.5 h-3.5" />
                  )}
                  {STATUS_LABELS[item.status]}
                </span>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="text-xs text-slate-600">
                  <span className="font-medium text-slate-700">
                    Scheduled for:{' '}
                  </span>
                  {formatTimestamp(item.scheduled_at)}
                </div>

                {item.status === 'pending' && (
                  <button
                    type="button"
                    onClick={() => void handleCancel(item)}
                    disabled={busyId === item.id}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 border border-red-200 rounded-lg hover:bg-red-50 disabled:opacity-50"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    {busyId === item.id
                      ? 'Cancelling…'
                      : 'Cancel schedule'}
                  </button>
                )}
              </div>

              {item.error_message && (
                <p className="mt-3 text-xs text-red-700">
                  <AlertCircle className="inline w-3.5 h-3.5 mr-1" />
                  {item.error_message}
                </p>
              )}

              {item.sent_at && (
                <p className="mt-2 text-xs text-emerald-700">
                  Sent at: {formatTimestamp(item.sent_at)}
                </p>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}