import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  generateDraft,
  isValidEmail,
  scheduleEmail,
  sendEmail,
} from '../lib/api';
import type { EmailLogRecord } from '../types/mail';

export interface ComposePrefill {
  recipient?: string;
  subject?: string;
  purpose?: string;
  body?: string;
}

interface ComposeViewProps {
  apiBaseUrl: string;
  token: string;
  replyTo: string;
  emailProvider: 'resend' | 'smtp';
  prefill: ComposePrefill | null;
  onConsumePrefill: () => void;
  onUnauthorized: () => void;
  onEmailAttempted: (record: EmailLogRecord) => void;
  onNavigateTo: (view: 'sent' | 'history' | 'scheduled') => void;
}

interface FieldErrors {
  recipient?: string;
  purpose?: string;
  subject?: string;
  body?: string;
  scheduledAt?: string;
}

export function ComposeView({
  apiBaseUrl,
  token,
  replyTo,
  emailProvider,
  prefill,
  onConsumePrefill,
  onUnauthorized,
  onEmailAttempted,
  onNavigateTo,
}: ComposeViewProps) {
  const [recipient, setRecipient] = useState('');
  const [purpose, setPurpose] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [isDrafting, setIsDrafting] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [draftNotice, setDraftNotice] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);

  const [sendResult, setSendResult] = useState<{
    success: boolean;
    message: string;
    record?: EmailLogRecord;
    scheduled?: boolean;
  } | null>(null);

  useEffect(() => {
    if (prefill) {
      if (prefill.recipient !== undefined) setRecipient(prefill.recipient);
      if (prefill.subject !== undefined) setSubject(prefill.subject);
      if (prefill.purpose !== undefined) setPurpose(prefill.purpose);
      if (prefill.body !== undefined) setBody(prefill.body);

      setErrors({});
      setSendResult(null);
      setDraftError(null);
      onConsumePrefill();
    }
  }, [prefill, onConsumePrefill]);

  const validateAll = (isSchedule: boolean): boolean => {
    const next: FieldErrors = {};

    if (!recipient.trim()) {
      next.recipient = 'Recipient email address is required.';
    } else if (!isValidEmail(recipient)) {
      next.recipient = 'Enter a valid email address.';
    }

    if (purpose.trim().length < 2) {
      next.purpose = 'Email purpose is required (at least 2 characters).';
    }

    if (!subject.trim()) {
      next.subject = 'Subject line is required.';
    }

    if (!body.trim()) {
      next.body = 'Email message body cannot be empty.';
    }

    if (isSchedule) {
      if (!scheduledAt) {
        next.scheduledAt = 'Choose a date and time for scheduling.';
      } else if (new Date(scheduledAt).getTime() <= Date.now()) {
        next.scheduledAt = 'Scheduled date and time must be in the future.';
      }
    }

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleGenerateDraft = async () => {
    setDraftError(null);
    setDraftNotice(null);

    if (purpose.trim().length < 3) {
      setErrors((prev) => ({
        ...prev,
        purpose: 'Enter an Email Purpose (at least 3 characters) before generating a draft.',
      }));
      return;
    }

    setErrors((prev) => ({ ...prev, purpose: undefined }));
    setIsDrafting(true);

    try {
      const draft = await generateDraft(
        apiBaseUrl,
        token,
        {
          recipient: recipient.trim(),
          purpose: purpose.trim(),
          subject: subject.trim(),
        },
        onUnauthorized,
      );

      if (draft.subject && !subject.trim()) {
        setSubject(draft.subject);
      }

      if (draft.body) {
        setBody(draft.body);
        setErrors((prev) => ({
          ...prev,
          body: undefined,
          subject: undefined,
        }));
      }

      setDraftNotice(
        'Draft generated via Gemini. Review and edit the message before sending.',
      );
    } catch (err) {
      setDraftError(
        err instanceof Error ? err.message : 'Unable to generate draft.',
      );
    } finally {
      setIsDrafting(false);
    }
  };

  const clearForm = () => {
    setRecipient('');
    setPurpose('');
    setSubject('');
    setBody('');
    setScheduledAt('');
    setErrors({});
    setDraftError(null);
    setDraftNotice(null);
    setSendResult(null);
  };

  const handleAction = async (isSchedule: boolean) => {
    setSendResult(null);
    setDraftNotice(null);

    if (!validateAll(isSchedule)) return;

    setIsSending(true);

    try {
      const payload = {
        recipient: recipient.trim(),
        purpose: purpose.trim(),
        subject: subject.trim(),
        body: body.trim(),
      };

      if (isSchedule) {
        const result = await scheduleEmail(
          apiBaseUrl,
          token,
          {
            ...payload,
            scheduled_at: new Date(scheduledAt).toISOString(),
          },
          onUnauthorized,
        );

        if (result.success) clearForm();

        setSendResult({
          success: result.success,
          message: result.message,
          scheduled: true,
        });
      } else {
        const result = await sendEmail(
          apiBaseUrl,
          token,
          payload,
          onUnauthorized,
        );

        onEmailAttempted(result.record);

        if (result.success) clearForm();

        setSendResult({
          success: result.success,
          message: result.message,
          record: result.record,
        });
      }
    } catch (err) {
      setSendResult({
        success: false,
        message:
          err instanceof Error
            ? err.message
            : isSchedule
              ? 'Failed to schedule email.'
              : 'Failed to send email.',
        scheduled: isSchedule,
      });
    } finally {
      setIsSending(false);
    }
  };

  const minDateTime = (() => {
    const date = new Date(Date.now() + 60_000);
    const local = new Date(
      date.getTime() - date.getTimezoneOffset() * 60_000,
    );
    return local.toISOString().slice(0, 16);
  })();

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-8 py-6">
      <div className="mb-6">
        <h2 className="text-xl font-semibold text-slate-900">
          Compose Email
        </h2>
        <p className="text-sm text-slate-500 mt-0.5">
          Sending via {emailProvider === 'resend' ? 'Resend API' : 'SMTP SSL/TLS'}
          <span aria-hidden="true"> · </span>
          Reply-To{' '}
          <span className="font-mono text-xs text-slate-700">{replyTo}</span>
        </p>
      </div>

      {sendResult && (
        <div
          role="status"
          className={`mb-6 p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
            sendResult.success
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {sendResult.success ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
            )}

            <div className="text-sm space-y-0.5">
              <p className="font-semibold">
                {sendResult.success
                  ? sendResult.scheduled
                    ? 'Email Scheduled'
                    : 'Email Delivered'
                  : sendResult.scheduled
                    ? 'Scheduling Failed'
                    : 'Email Delivery Failed'}
              </p>
              <p className="text-xs leading-relaxed">{sendResult.message}</p>

              {sendResult.record?.provider_message_id && (
                <p className="text-xs font-mono">
                  ID: {sendResult.record.provider_message_id}
                </p>
              )}
            </div>
          </div>

          {sendResult.success && (
            <button
              type="button"
              onClick={() =>
                onNavigateTo(sendResult.scheduled ? 'scheduled' : 'sent')
              }
              className="px-3 py-1.5 text-xs font-medium rounded-lg border bg-white border-slate-300 hover:bg-slate-50 whitespace-nowrap"
            >
              {sendResult.scheduled
                ? 'View Scheduled Emails'
                : 'View Sent Emails'}
            </button>
          )}
        </div>
      )}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void handleAction(false);
        }}
        noValidate
        className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5"
      >
        <div>
          <label
            htmlFor="compose-to"
            className="block text-sm font-medium text-slate-700 mb-1.5"
          >
            Recipient Email Address (To)
          </label>

          <input
            id="compose-to"
            type="email"
            value={recipient}
            onChange={(event) => {
              setRecipient(event.target.value);
              if (errors.recipient) {
                setErrors((prev) => ({ ...prev, recipient: undefined }));
              }
            }}
            placeholder="colleague@company.com"
            className={`w-full px-3.5 py-2.5 text-sm bg-white border rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 ${
              errors.recipient ? 'border-red-400' : 'border-slate-300'
            }`}
          />

          {errors.recipient && (
            <p className="mt-1.5 text-xs text-red-600">{errors.recipient}</p>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <label
              htmlFor="compose-purpose"
              className="block text-sm font-medium text-slate-700"
            >
              Email Purpose
            </label>

            <button
              type="button"
              onClick={() => void handleGenerateDraft()}
              disabled={isDrafting || isSending}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {isDrafting ? 'Generating Draft…' : 'Generate Draft'}
            </button>
          </div>

          <input
            id="compose-purpose"
            type="text"
            value={purpose}
            onChange={(event) => {
              setPurpose(event.target.value);
              if (errors.purpose) {
                setErrors((prev) => ({ ...prev, purpose: undefined }));
              }
            }}
            placeholder="e.g. Share project milestones and request review"
            className={`w-full px-3.5 py-2.5 text-sm bg-white border rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 ${
              errors.purpose ? 'border-red-400' : 'border-slate-300'
            }`}
          />

          {errors.purpose && (
            <p className="mt-1.5 text-xs text-red-600">{errors.purpose}</p>
          )}
          {draftNotice && (
            <p className="mt-1.5 text-xs text-emerald-700">{draftNotice}</p>
          )}
          {draftError && (
            <p className="mt-1.5 text-xs text-red-600">{draftError}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="compose-subject"
            className="block text-sm font-medium text-slate-700 mb-1.5"
          >
            Subject
          </label>

          <input
            id="compose-subject"
            type="text"
            value={subject}
            onChange={(event) => {
              setSubject(event.target.value);
              if (errors.subject) {
                setErrors((prev) => ({ ...prev, subject: undefined }));
              }
            }}
            placeholder="Enter email subject"
            className={`w-full px-3.5 py-2.5 text-sm bg-white border rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 ${
              errors.subject ? 'border-red-400' : 'border-slate-300'
            }`}
          />

          {errors.subject && (
            <p className="mt-1.5 text-xs text-red-600">{errors.subject}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="compose-body"
            className="block text-sm font-medium text-slate-700 mb-1.5"
          >
            Email Message Body
          </label>

          <textarea
            id="compose-body"
            rows={10}
            value={body}
            onChange={(event) => {
              setBody(event.target.value);
              if (errors.body) {
                setErrors((prev) => ({ ...prev, body: undefined }));
              }
            }}
            placeholder="Write your message here or click Generate Draft above…"
            className={`w-full px-3.5 py-2.5 text-sm bg-white border rounded-lg text-slate-900 placeholder:text-slate-400 leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-600 ${
              errors.body ? 'border-red-400' : 'border-slate-300'
            }`}
          />

          {errors.body && (
            <p className="mt-1.5 text-xs text-red-600">{errors.body}</p>
          )}
        </div>

        <div className="rounded-lg border border-blue-100 bg-blue-50/50 p-4 space-y-2">
          <label
            htmlFor="compose-scheduled-at"
            className="block text-sm font-medium text-slate-700"
          >
            Schedule date and time (optional for Send Now)
          </label>

          <input
            id="compose-scheduled-at"
            type="datetime-local"
            min={minDateTime}
            value={scheduledAt}
            onChange={(event) => {
              setScheduledAt(event.target.value);
              if (errors.scheduledAt) {
                setErrors((prev) => ({ ...prev, scheduledAt: undefined }));
              }
            }}
            className="w-full sm:max-w-sm px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />

          <p className="text-xs text-slate-500">
            Select a future date/time, then click “Schedule Send”. Leave it
            blank to send immediately.
          </p>

          {errors.scheduledAt && (
            <p className="text-xs text-red-600">{errors.scheduledAt}</p>
          )}
        </div>

        <div className="pt-2 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <button
            type="button"
            onClick={clearForm}
            disabled={isSending || isDrafting}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear
          </button>

          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => void handleAction(true)}
              disabled={isSending || isDrafting}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 disabled:opacity-50 rounded-lg"
            >
              <Clock3 className="w-4 h-4" />
              {isSending ? 'Please wait…' : 'Schedule Send'}
            </button>

            <button
              type="submit"
              disabled={isSending || isDrafting}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg"
            >
              <Send className="w-4 h-4" />
              {isSending ? 'Sending…' : 'Send Now'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}