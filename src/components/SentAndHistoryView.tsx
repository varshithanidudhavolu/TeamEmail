import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  RefreshCw,
  Search,
  Send,
  X,
} from 'lucide-react';
import { fetchEmailHistory, fetchSentEmails, formatTimestamp } from '../lib/api';
import type { EmailLogRecord, HistoryFilter } from '../types/mail';
import type { ComposePrefill } from './ComposeView';

interface SentAndHistoryViewProps {
  mode: 'sent' | 'history';
  apiBaseUrl: string;
  token: string;
  onUnauthorized: () => void;
  onComposeNew: () => void;
  onReuseEmail: (prefill: ComposePrefill) => void;
}

export function SentAndHistoryView({
  mode,
  apiBaseUrl,
  token,
  onUnauthorized,
  onComposeNew,
  onReuseEmail,
}: SentAndHistoryViewProps) {
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [items, setItems] = useState<EmailLogRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedRecord, setSelectedRecord] = useState<EmailLogRecord | null>(null);

  const loadRecords = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data =
        mode === 'sent'
          ? await fetchSentEmails(apiBaseUrl, token, appliedSearch, onUnauthorized)
          : await fetchEmailHistory(apiBaseUrl, token, filter, appliedSearch, onUnauthorized);
      setItems(data.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load records.');
    } finally {
      setIsLoading(false);
    }
  }, [mode, apiBaseUrl, token, filter, appliedSearch, onUnauthorized]);

  useEffect(() => {
    setSelectedRecord(null);
    void loadRecords();
  }, [loadRecords]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAppliedSearch(searchInput);
  };

  return (
    <div className="px-4 sm:px-8 py-6 max-w-6xl mx-auto">
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            {mode === 'sent' ? 'Sent Emails' : 'Email History'}
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            {mode === 'sent'
              ? 'Successfully delivered outgoing emails stored in SQLite.'
              : 'Complete audit log of every outgoing email attempt, including failures.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {mode === 'history' && (
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['all', 'sent', 'failed'] as const).map((statusOption) => (
                <button
                  key={statusOption}
                  type="button"
                  onClick={() => setFilter(statusOption)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors capitalize whitespace-nowrap ${
                    filter === statusOption
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {statusOption}
                </button>
              ))}
            </div>
          )}

          <form onSubmit={handleSearchSubmit} className="relative">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                if (!e.target.value.trim() && appliedSearch) {
                  setAppliedSearch('');
                }
              }}
              placeholder="Search recipient or subject…"
              aria-label="Search email records"
              className="w-56 pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </form>

          <button
            type="button"
            onClick={() => void loadRecords()}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-4 p-4 rounded-xl border border-red-200 bg-red-50 text-xs text-red-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {isLoading ? (
          <div className="divide-y divide-slate-100">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div key={idx} className="px-5 py-3.5 flex items-center justify-between gap-4 animate-pulse">
                <div className="h-3.5 bg-slate-200 rounded w-16" />
                <div className="h-3.5 bg-slate-200 rounded w-44" />
                <div className="h-3.5 bg-slate-100 rounded flex-1" />
                <div className="h-3.5 bg-slate-100 rounded w-28" />
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
              {mode === 'sent' ? <Send className="w-5 h-5" /> : <Clock className="w-5 h-5" />}
            </div>
            <div className="space-y-1">
              <p className="text-sm font-medium text-slate-900">
                {mode === 'sent' ? 'No sent emails yet' : 'No email attempts recorded'}
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {mode === 'sent'
                  ? 'Delivered emails will appear here once sent from Compose Email.'
                  : 'Every outgoing email attempt (both successful and failed) is logged here.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onComposeNew}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
            >
              Compose First Email
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Recipient</th>
                  <th className="py-2.5 px-4">Subject &amp; Purpose</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Provider</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {items.map((row) => (
                  <tr
                    key={row.id}
                    onClick={() => setSelectedRecord(row)}
                    className="hover:bg-slate-50 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-4 whitespace-nowrap">
                      {row.status === 'sent' ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>Sent</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>Failed</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700 whitespace-nowrap max-w-[200px] truncate">
                      {row.recipient}
                    </td>
                    <td className="py-3 px-4 min-w-[240px]">
                      <div className="font-medium text-slate-900 truncate max-w-md">{row.subject}</div>
                      <div className="text-xs text-slate-500 truncate max-w-md">
                        {row.status === 'failed' && row.error_message
                          ? row.error_message
                          : row.purpose}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {row.provider === 'resend' ? 'Resend' : 'SMTP'}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 text-right tabular-nums whitespace-nowrap">
                      {formatTimestamp(row.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Record Inspection Drawer */}
      {selectedRecord && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex justify-end"
          onClick={() => setSelectedRecord(null)}
        >
          <div
            className="w-full max-w-lg bg-white h-full border-l border-slate-200 flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                {selectedRecord.status === 'sent' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-red-700" aria-hidden="true" />
                )}
                <span>{selectedRecord.status === 'sent' ? 'Sent Email Details' : 'Failed Attempt Details'}</span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRecord(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
                aria-label="Close details"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">{selectedRecord.subject}</h3>
                <div className="mt-2 text-xs text-slate-600 space-y-1">
                  <div>
                    To: <span className="font-mono text-slate-900">{selectedRecord.recipient}</span>
                  </div>
                  {selectedRecord.reply_to && (
                    <div>
                      Reply-To: <span className="font-mono text-slate-900">{selectedRecord.reply_to}</span>
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <span>Provider: {selectedRecord.provider === 'resend' ? 'Resend API' : 'SMTP SSL/TLS'}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{formatTimestamp(selectedRecord.created_at)}</span>
                  </div>
                  {selectedRecord.provider_message_id && (
                    <div className="font-mono text-slate-500">
                      Message ID: {selectedRecord.provider_message_id}
                    </div>
                  )}
                </div>
              </div>

              {selectedRecord.error_message && (
                <div className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-800 space-y-1">
                  <div className="font-semibold text-red-900">Delivery Error</div>
                  <div className="break-words">{selectedRecord.error_message}</div>
                </div>
              )}

              <div className="space-y-1">
                <div className="text-xs font-medium text-slate-500">Email Purpose</div>
                <div className="text-sm text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-3">
                  {selectedRecord.purpose}
                </div>
              </div>

              <div className="space-y-1">
                <div className="text-xs font-medium text-slate-500">Message Body</div>
                <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-4">
                  {selectedRecord.body}
                </pre>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-end gap-2 bg-slate-50">
              <button
                type="button"
                onClick={() => {
                  onReuseEmail({
                    recipient: selectedRecord.recipient,
                    purpose: selectedRecord.purpose,
                    subject: selectedRecord.subject,
                    body: selectedRecord.body,
                  });
                  setSelectedRecord(null);
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
              >
                Load into Compose
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
