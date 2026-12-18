import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Inbox,
  Mail,
  MailOpen,
  RefreshCw,
  Reply,
  Search,
} from 'lucide-react';
import {
  fetchInbox,
  fetchInboxDetail,
  formatTimestamp,
  toggleMessageRead,
} from '../lib/api';
import { renderSanitizedEmailHtml } from '../lib/sanitize';
import type {
  InboxFilter,
  InboxMessageDetail,
  InboxMessageSummary,
} from '../types/mail';
import type { ComposePrefill } from './ComposeView';

interface InboxViewProps {
  apiBaseUrl: string;
  token: string;
  onUnauthorized: () => void;
  onUnreadCountChange: (count: number) => void;
  onReply: (prefill: ComposePrefill) => void;
}

export function InboxView({
  apiBaseUrl,
  token,
  onUnauthorized,
  onUnreadCountChange,
  onReply,
}: InboxViewProps) {
  const [filter, setFilter] = useState<InboxFilter>('all');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');

  const [messages, setMessages] = useState<InboxMessageSummary[]>([]);
  const [counts, setCounts] = useState({ total: 0, unread: 0, read: 0 });
  const [mailboxName, setMailboxName] = useState('');
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [detail, setDetail] = useState<InboxMessageDetail | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [isTogglingRead, setIsTogglingRead] = useState(false);

  const loadInbox = useCallback(async () => {
    setIsLoadingList(true);
    setListError(null);
    try {
      const data = await fetchInbox(
        apiBaseUrl,
        token,
        { filter, search: appliedSearch, limit: 40 },
        onUnauthorized,
      );
      setMessages(data.messages);
      setCounts({
        total: data.total_count,
        unread: data.unread_count,
        read: data.read_count,
      });
      setMailboxName(data.mailbox);
      onUnreadCountChange(data.unread_count);
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'Failed to load inbox.');
    } finally {
      setIsLoadingList(false);
    }
  }, [apiBaseUrl, token, filter, appliedSearch, onUnauthorized, onUnreadCountChange]);

  useEffect(() => {
    void loadInbox();
  }, [loadInbox]);

  const handleOpenMessage = async (summary: InboxMessageSummary) => {
    setSelectedUid(summary.uid);
    setIsLoadingDetail(true);
    setDetailError(null);
    try {
      const full = await fetchInboxDetail(apiBaseUrl, token, summary.uid, true, onUnauthorized);
      setDetail(full);
      if (!summary.is_read && full.is_read) {
        setMessages((prev) =>
          prev.map((m) => (m.uid === summary.uid ? { ...m, is_read: true } : m)),
        );
        setCounts((prev) => {
          const nextUnread = Math.max(0, prev.unread - 1);
          onUnreadCountChange(nextUnread);
          return {
            ...prev,
            unread: nextUnread,
            read: prev.read + 1,
          };
        });
      }
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : 'Unable to open email.');
      setDetail(null);
    } finally {
      setIsLoadingDetail(false);
    }
  };

  const handleToggleReadStatus = async () => {
    if (!detail) return;
    const targetRead = !detail.is_read;
    setIsTogglingRead(true);
    try {
      await toggleMessageRead(apiBaseUrl, token, detail.uid, targetRead, onUnauthorized);
      setDetail({ ...detail, is_read: targetRead });
      setMessages((prev) =>
        prev.map((m) => (m.uid === detail.uid ? { ...m, is_read: targetRead } : m)),
      );
      setCounts((prev) => {
        const delta = targetRead ? -1 : 1;
        const nextUnread = Math.max(0, prev.unread + delta);
        onUnreadCountChange(nextUnread);
        return {
          ...prev,
          unread: nextUnread,
          read: Math.max(0, prev.read - delta),
        };
      });
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : 'Failed to update read status.');
    } finally {
      setIsTogglingRead(false);
    }
  };

  const handleReplyClick = () => {
    if (!detail) return;
    const replySubject = detail.subject.toLowerCase().startsWith('re:')
      ? detail.subject
      : `Re: ${detail.subject}`;
    onReply({
      recipient: detail.sender_email,
      subject: replySubject,
      purpose: `Reply to ${detail.sender_name || detail.sender_email} regarding "${detail.subject}"`,
      body: `\n\n--- On ${formatTimestamp(detail.received_at)}, ${detail.sender_email} wrote ---\n${detail.text_body || detail.snippet}`,
    });
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAppliedSearch(searchInput);
  };

  return (
    <div className="flex flex-col h-[calc(100vh-4rem)]">
      {/* Toolbar */}
      <div className="px-4 sm:px-6 py-3 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(
            [
              { id: 'all', label: 'All', count: counts.total },
              { id: 'unread', label: 'Unread', count: counts.unread },
              { id: 'read', label: 'Read', count: counts.read },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setFilter(tab.id);
                setSelectedUid(null);
                setDetail(null);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap flex items-center gap-1.5 ${
                filter === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>{tab.label}</span>
              <span className="font-mono tabular-nums text-slate-400">{tab.count}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
          <form onSubmit={handleSearchSubmit} className="relative flex-1 sm:w-64">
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
              placeholder="Search sender or subject…"
              aria-label="Search inbox"
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
            />
          </form>

          <button
            type="button"
            onClick={() => void loadInbox()}
            disabled={isLoadingList}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isLoadingList ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Master-Detail Workspace */}
      <div className="flex-1 flex min-h-0 bg-white">
        {/* Message List */}
        <div
          className={`w-full lg:w-96 border-r border-slate-200 overflow-y-auto shrink-0 ${
            selectedUid ? 'hidden lg:block' : 'block'
          }`}
        >
          {mailboxName && (
            <div className="px-4 py-2 text-xs text-slate-500 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between">
              <span className="truncate font-mono">{mailboxName}</span>
              <span className="tabular-nums shrink-0">{messages.length} shown</span>
            </div>
          )}

          {isLoadingList && (
            <div className="divide-y divide-slate-100">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="p-4 space-y-2 animate-pulse">
                  <div className="flex justify-between gap-2">
                    <div className="h-3.5 bg-slate-200 rounded w-32" />
                    <div className="h-3 bg-slate-100 rounded w-16" />
                  </div>
                  <div className="h-4 bg-slate-200 rounded w-3/4" />
                  <div className="h-3 bg-slate-100 rounded w-44" />
                </div>
              ))}
            </div>
          )}

          {!isLoadingList && listError && (
            <div className="p-5 m-4 rounded-xl border border-red-200 bg-red-50 text-red-800 space-y-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="text-xs space-y-1">
                  <p className="font-semibold text-red-900">Unable to fetch IMAP Inbox</p>
                  <p className="leading-relaxed">{listError}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void loadInbox()}
                className="px-3 py-1.5 text-xs font-medium bg-white border border-red-200 rounded-md hover:bg-red-100 whitespace-nowrap"
              >
                Retry IMAP Sync
              </button>
            </div>
          )}

          {!isLoadingList && !listError && messages.length === 0 && (
            <div className="p-8 text-center space-y-3">
              <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
                <Inbox className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium text-slate-900">
                  No {filter === 'all' ? '' : filter} emails found
                </p>
                <p className="text-xs text-slate-500">
                  {appliedSearch
                    ? 'Try clearing your search filter or refreshing the mailbox.'
                    : 'Incoming messages delivered to your authorized IMAP mailbox will appear here.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadInbox()}
                className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
              >
                Refresh Inbox
              </button>
            </div>
          )}

          {!isLoadingList && !listError && messages.length > 0 && (
            <ul className="divide-y divide-slate-100">
              {messages.map((msg) => {
                const isSelected = selectedUid === msg.uid;
                return (
                  <li key={msg.uid}>
                    <button
                      type="button"
                      onClick={() => void handleOpenMessage(msg)}
                      className={`w-full text-left px-4 py-3.5 transition-colors hover:bg-slate-50 ${
                        isSelected ? 'bg-blue-50/70' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span
                          className={`text-sm truncate ${
                            msg.is_read ? 'font-medium text-slate-700' : 'font-semibold text-slate-900'
                          }`}
                        >
                          {msg.sender_name}
                        </span>
                        <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap shrink-0">
                          {formatTimestamp(msg.received_at)}
                        </span>
                      </div>

                      <div
                        className={`text-sm truncate mb-1 ${
                          msg.is_read ? 'text-slate-600' : 'font-semibold text-slate-900'
                        }`}
                      >
                        {msg.subject}
                      </div>

                      <div className="flex items-center gap-1.5 text-xs text-slate-500">
                        <span className="font-mono truncate">{msg.sender_email}</span>
                        {!msg.is_read && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-blue-700 shrink-0">Unread</span>
                          </>
                        )}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Reading Pane */}
        <div
          className={`flex-1 min-w-0 overflow-y-auto bg-slate-50/40 ${
            selectedUid ? 'block' : 'hidden lg:flex lg:items-center lg:justify-center'
          }`}
        >
          {!selectedUid && (
            <div className="text-center max-w-sm px-6 space-y-2">
              <Mail className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
              <p className="text-sm font-medium text-slate-700">Select an email to read</p>
              <p className="text-xs text-slate-500">
                Choose a message from the list to inspect its sanitized contents, toggle read status, or send a reply.
              </p>
            </div>
          )}

          {selectedUid && isLoadingDetail && (
            <div className="p-8 space-y-4 animate-pulse">
              <div className="h-6 bg-slate-200 rounded w-2/3" />
              <div className="h-4 bg-slate-100 rounded w-1/3" />
              <div className="h-px bg-slate-200 my-4" />
              <div className="space-y-2">
                <div className="h-4 bg-slate-100 rounded w-full" />
                <div className="h-4 bg-slate-100 rounded w-5/6" />
                <div className="h-4 bg-slate-100 rounded w-4/6" />
              </div>
            </div>
          )}

          {selectedUid && !isLoadingDetail && detailError && (
            <div className="p-6">
              <button
                type="button"
                onClick={() => {
                  setSelectedUid(null);
                  setDetail(null);
                }}
                className="lg:hidden mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back to Inbox</span>
              </button>
              <div className="p-4 rounded-xl border border-red-200 bg-red-50 text-xs text-red-700">
                {detailError}
              </div>
            </div>
          )}

          {selectedUid && !isLoadingDetail && detail && (
            <div className="bg-white min-h-full p-5 sm:p-8">
              <div className="mb-4 lg:hidden">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedUid(null);
                    setDetail(null);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back to Inbox</span>
                </button>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 pb-5 border-b border-slate-200">
                <div className="space-y-2 min-w-0">
                  <h2 className="text-xl font-semibold text-slate-900 break-words">
                    {detail.subject}
                  </h2>
                  <div className="text-xs text-slate-600 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-semibold text-slate-900">{detail.sender_name}</span>
                      <span className="font-mono text-slate-500">&lt;{detail.sender_email}&gt;</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums text-slate-500">
                        {formatTimestamp(detail.received_at)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className={detail.is_read ? 'text-slate-500' : 'font-semibold text-blue-700'}>
                        {detail.is_read ? 'Read' : 'Unread'}
                      </span>
                    </div>
                    {detail.to && (
                      <div className="text-slate-500">
                        To: <span className="font-mono">{detail.to}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleToggleReadStatus()}
                    disabled={isTogglingRead}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
                  >
                    {detail.is_read ? (
                      <>
                        <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Mark Unread</span>
                      </>
                    ) : (
                      <>
                        <MailOpen className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Mark Read</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleReplyClick}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Reply className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Reply</span>
                  </button>
                </div>
              </div>

              <div className="pt-6 max-w-3xl">
                {detail.html_body ? (
                  <div className="email-prose">{renderSanitizedEmailHtml(detail.html_body)}</div>
                ) : (
                  <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-800">
                    {detail.text_body || '(Empty message body)'}
                  </pre>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
