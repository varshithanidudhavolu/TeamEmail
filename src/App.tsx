import { useCallback, useState } from 'react';
import { Menu } from 'lucide-react';
import {
  ComposeView,
  type ComposePrefill,
} from './components/ComposeView';
import { InboxView } from './components/InboxView';
import { LoginScreen } from './components/LoginScreen';
import { ScheduledEmailsView } from './components/ScheduledEmailsView';
import { SentAndHistoryView } from './components/SentAndHistoryView';
import { SetupGuideView } from './components/SetupGuideView';
import { Sidebar } from './components/Sidebar';
import { DEFAULT_API_BASE_URL } from './lib/api';
import type {
  AuthSession,
  EmailLogRecord,
  NavView,
} from './types/mail';

const VIEW_LABELS: Record<NavView, string> = {
  inbox: 'Inbox',
  compose: 'Compose Email',
  sent: 'Sent Emails',
  history: 'Email History',
  scheduled: 'Scheduled Emails',
  setup: 'Setup & Testing',
};

export default function App() {
  const [apiBaseUrl, setApiBaseUrl] = useState<string>(
    DEFAULT_API_BASE_URL,
  );
  const [session, setSession] = useState<AuthSession | null>(null);
  const [activeView, setActiveView] = useState<NavView>('inbox');
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [composePrefill, setComposePrefill] =
    useState<ComposePrefill | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleUnauthorized = useCallback(() => {
    setSession(null);
  }, []);

  const handleLogout = useCallback(() => {
    setSession(null);
    setUnreadCount(0);
    setComposePrefill(null);
    setActiveView('inbox');
  }, []);

  const handleOpenComposeWithPrefill = useCallback(
    (prefill: ComposePrefill) => {
      setComposePrefill(prefill);
      setActiveView('compose');
    },
    [],
  );

  const handleConsumePrefill = useCallback(() => {
    setComposePrefill(null);
  }, []);

  const handleEmailAttempted = useCallback(
    (_record: EmailLogRecord) => {
      // Sent and History views query SQLite when opened.
    },
    [],
  );

  if (!session) {
    return (
      <LoginScreen
        apiBaseUrl={apiBaseUrl}
        onChangeApiBaseUrl={setApiBaseUrl}
        onAuthenticated={(newSession) => {
          setSession(newSession);
          setActiveView('inbox');
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex text-slate-900">
      <Sidebar
        activeView={activeView}
        onSelectView={setActiveView}
        unreadCount={unreadCount}
        session={session}
        onLogout={handleLogout}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-8 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 whitespace-nowrap">
                Mailbox
              </span>
              <span className="text-slate-300" aria-hidden="true">
                /
              </span>
              <h1 className="font-display font-semibold text-slate-900 truncate">
                {VIEW_LABELS[activeView]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline text-xs font-mono text-slate-500 truncate max-w-[240px]">
              {session.mailboxEmail}
            </span>

            {activeView !== 'compose' && (
              <button
                type="button"
                onClick={() => setActiveView('compose')}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                New Email
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 min-w-0">
          {activeView === 'inbox' && (
            <InboxView
              apiBaseUrl={apiBaseUrl}
              token={session.token}
              onUnauthorized={handleUnauthorized}
              onUnreadCountChange={setUnreadCount}
              onReply={handleOpenComposeWithPrefill}
            />
          )}

          {activeView === 'compose' && (
            <ComposeView
              apiBaseUrl={apiBaseUrl}
              token={session.token}
              replyTo={session.replyTo}
              emailProvider={session.emailProvider}
              prefill={composePrefill}
              onConsumePrefill={handleConsumePrefill}
              onUnauthorized={handleUnauthorized}
              onEmailAttempted={handleEmailAttempted}
              onNavigateTo={(view) => setActiveView(view)}
            />
          )}

          {activeView === 'sent' && (
            <SentAndHistoryView
              mode="sent"
              apiBaseUrl={apiBaseUrl}
              token={session.token}
              onUnauthorized={handleUnauthorized}
              onComposeNew={() => setActiveView('compose')}
              onReuseEmail={handleOpenComposeWithPrefill}
            />
          )}

          {activeView === 'history' && (
            <SentAndHistoryView
              mode="history"
              apiBaseUrl={apiBaseUrl}
              token={session.token}
              onUnauthorized={handleUnauthorized}
              onComposeNew={() => setActiveView('compose')}
              onReuseEmail={handleOpenComposeWithPrefill}
            />
          )}

          {activeView === 'scheduled' && (
            <ScheduledEmailsView
              apiBaseUrl={apiBaseUrl}
              token={session.token}
              onUnauthorized={handleUnauthorized}
              onComposeNew={() => setActiveView('compose')}
            />
          )}

          {activeView === 'setup' && <SetupGuideView />}
        </main>
      </div>
    </div>
  );
}