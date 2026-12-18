import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Send, Sparkles, Trash2 } from 'lucide-react';
import { generateDraft, isValidEmail, sendEmail } from '../lib/api';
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
  onNavigateTo: (view: 'sent' | 'history') => void;
}

interface FieldErrors {
  recipient?: string;
  purpose?: string;
  subject?: string;
  body?: string;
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

  const [errors, setErrors] = useState<FieldErrors>({});
  const [isDrafting, setIsDrafting] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [draftNotice, setDraftNotice] = useState<string | null>(null);

  const [isSending, setIsSending] = useState(false);
  const [sendResult, setSendResult] = useState<{
    success: boolean;
    message: string;
    record?: EmailLogRecord;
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

  const validateAll = (): boolean => {
    const next: FieldErrors = {};
    if (!recipient.trim()) {
      next.recipient = 'Recipient email address is required.';
    } else if (!isValidEmail(recipient)) {
      next.recipient = 'Enter a valid email address (for example, colleague@company.com).';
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

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleGenerateDraft = async () => {
    setDraftError(null);
    setDraftNotice(null);

    if (purpose.trim().length < 3) {
      setErrors((prev) => ({
        ...prev,
        purpose: 'Enter a brief Email Purpose (at least 3 characters) before generating a draft.',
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
        setErrors((prev) => ({ ...prev, body: undefined, subject: undefined }));
      }
      setDraftNotice('Draft generated via Gemini. Review and edit the message before sending.');
    } catch (err) {
      setDraftError(err instanceof Error ? err.message : 'Unable to generate draft.');
    } finally {
      setIsDrafting(false);
    }
  };

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    setSendResult(null);
    setDraftNotice(null);

    if (!validateAll()) {
      return;
    }

    setIsSending(true);
    try {
      const res = await sendEmail(
        apiBaseUrl,
        token,
        {
          recipient: recipient.trim(),
          purpose: purpose.trim(),
          subject: subject.trim(),
          body: body.trim(),
        },
        onUnauthorized,
      );

      onEmailAttempted(res.record);
      setSendResult({
        success: res.success,
        message: res.message,
        record: res.record,
      });

      if (res.success) {
        setRecipient('');
        setPurpose('');
        setSubject('');
        setBody('');
        setErrors({});
      }
    } catch (err) {
      setSendResult({
        success: false,
        message: err instanceof Error ? err.message : 'Failed to send email.',
      });
    } finally {
      setIsSending(false);
    }
  };

  const handleReset = () => {
    setRecipient('');
    setPurpose('');
    setSubject('');
    setBody('');
    setErrors({});
    setDraftError(null);
    setDraftNotice(null);
    setSendResult(null);
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-8 py-6">
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Compose Email</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Sending via {emailProvider === 'resend' ? 'Resend API' : 'SMTP SSL/TLS'}
            <span aria-hidden="true"> · </span>
            Reply-To <span className="font-mono text-xs text-slate-700">{replyTo}</span>
          </p>
        </div>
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
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <div className="text-sm space-y-0.5">
              <p className="font-semibold">
                {sendResult.success ? 'Email Delivered' : 'Email Delivery Failed'}
              </p>
              <p className="text-xs leading-relaxed">{sendResult.message}</p>
              {sendResult.record?.provider_message_id && (
                <p className="text-xs font-mono text-emerald-800">
                  ID: {sendResult.record.provider_message_id}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigateTo(sendResult.success ? 'sent' : 'history')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap shrink-0 ${
              sendResult.success
                ? 'bg-white border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                : 'bg-white border-red-300 text-red-800 hover:bg-red-100'
            }`}
          >
            {sendResult.success ? 'View Sent Emails' : 'Inspect in History'}
          </button>
        </div>
      )}

      <form
        onSubmit={handleSend}
        noValidate
        className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5"
      >
        <div>
          <label htmlFor="compose-to" className="block text-sm font-medium text-slate-700 mb-1.5">
            Recipient Email Address (To)
          </label>
          <input
            id="compose-to"
            type="email"
            value={recipient}
            onChange={(e) => {
              setRecipient(e.target.value);
              if (errors.recipient) setErrors((prev) => ({ ...prev, recipient: undefined }));
            }}
            placeholder="colleague@company.com"
            className={`w-full px-3.5 py-2.5 text-sm bg-white border rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 ${
              errors.recipient ? 'border-red-400' : 'border-slate-300'
            }`}
          />
          {errors.recipient && <p className="mt-1.5 text-xs text-red-600">{errors.recipient}</p>}
        </div>

        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <label htmlFor="compose-purpose" className="block text-sm font-medium text-slate-700">
              Email Purpose
            </label>
            <button
              type="button"
              onClick={() => void handleGenerateDraft()}
              disabled={isDrafting || isSending}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isDrafting ? 'Generating Draft…' : 'Generate Draft'}</span>
            </button>
          </div>
          <input
            id="compose-purpose"
            type="text"
            value={purpose}
            onChange={(e) => {
              setPurpose(e.target.value);
              if (errors.purpose) setErrors((prev) => ({ ...prev, purpose: undefined }));
            }}
            placeholder="e.g. Share Q4 sprint milestones and request review by Friday"
            className={`w-full px-3.5 py-2.5 text-sm bg-white border rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 ${
              errors.purpose ? 'border-red-400' : 'border-slate-300'
            }`}
          />
          {errors.purpose && <p className="mt-1.5 text-xs text-red-600">{errors.purpose}</p>}
          {draftNotice && (
            <p className="mt-1.5 text-xs text-emerald-700">{draftNotice}</p>
          )}
          {draftError && (
            <p className="mt-1.5 text-xs text-red-600">{draftError}</p>
          )}
        </div>

        <div>
          <label htmlFor="compose-subject" className="block text-sm font-medium text-slate-700 mb-1.5">
            Subject
          </label>
          <input
            id="compose-subject"
            type="text"
            value={subject}
            onChange={(e) => {
              setSubject(e.target.value);
              if (errors.subject) setErrors((prev) => ({ ...prev, subject: undefined }));
            }}
            placeholder="Enter email subject"
            className={`w-full px-3.5 py-2.5 text-sm bg-white border rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 ${
              errors.subject ? 'border-red-400' : 'border-slate-300'
            }`}
          />
          {errors.subject && <p className="mt-1.5 text-xs text-red-600">{errors.subject}</p>}
        </div>

        <div>
          <label htmlFor="compose-body" className="block text-sm font-medium text-slate-700 mb-1.5">
            Email Message Body
          </label>
          <textarea
            id="compose-body"
            rows={10}
            value={body}
            onChange={(e) => {
              setBody(e.target.value);
              if (errors.body) setErrors((prev) => ({ ...prev, body: undefined }));
            }}
            placeholder="Write your message here or click Generate Draft above…"
            className={`w-full px-3.5 py-2.5 text-sm bg-white border rounded-lg text-slate-900 placeholder:text-slate-400 leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-600 ${
              errors.body ? 'border-red-400' : 'border-slate-300'
            }`}
          />
          {errors.body && <p className="mt-1.5 text-xs text-red-600">{errors.body}</p>}
        </div>

        <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleReset}
            disabled={isSending}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Clear</span>
          </button>

          <button
            type="submit"
            disabled={isSending || isDrafting}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
            <span>{isSending ? 'Sending…' : 'Send Email'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
