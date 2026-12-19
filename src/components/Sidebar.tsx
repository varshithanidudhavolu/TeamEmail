import {
  BookOpen,
  CalendarClock,
  Clock,
  Inbox,
  LogOut,
  Mail,
  PenSquare,
  Send,
  X,
} from 'lucide-react';
import type { AuthSession, NavView } from '../types/mail';

interface SidebarProps {
  activeView: NavView;
  onSelectView: (view: NavView) => void;
  unreadCount: number;
  session: AuthSession;
  onLogout: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  activeView,
  onSelectView,
  unreadCount,
  session,
  onLogout,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navItems: Array<{
    id: NavView;
    label: string;
    icon: typeof Inbox;
    count?: number;
  }> = [
    { id: 'inbox', label: 'Inbox', icon: Inbox, count: unreadCount },
    { id: 'sent', label: 'Sent Emails', icon: Send },
    { id: 'scheduled', label: 'Scheduled Emails', icon: CalendarClock },
    { id: 'history', label: 'Email History', icon: Clock },
    { id: 'setup', label: 'Setup & Testing', icon: BookOpen },
  ];

  const handleNavClick = (view: NavView) => {
    onSelectView(view);
    onCloseMobile();
  };

  const sidebarBody = (
    <div className="flex flex-col h-full bg-slate-100/80 border-r border-slate-200 w-64">
      <div className="flex items-center justify-between px-5 h-16 border-b border-slate-200 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-blue-700 text-white flex items-center justify-center shrink-0">
            <Mail className="w-4 h-4" />
          </div>
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            TeamMail
          </span>
        </div>

        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="p-4">
        <button
          type="button"
          onClick={() => handleNavClick('compose')}
          className={`w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
            activeView === 'compose'
              ? 'bg-blue-800 text-white shadow-xs'
              : 'bg-blue-700 hover:bg-blue-800 text-white'
          }`}
        >
          <PenSquare className="w-4 h-4" />
          <span>Compose Email</span>
        </button>
      </div>

      <nav
        aria-label="Primary mailbox navigation"
        className="flex-1 px-3 space-y-1 overflow-y-auto"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item.id)}
              className={`w-full flex items-center justify-between px-3 py-2.5 text-sm rounded-lg transition-colors ${
                isActive
                  ? 'bg-white text-slate-900 font-semibold border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 font-medium'
              }`}
            >
              <span className="flex items-center gap-2.5 whitespace-nowrap">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-blue-700' : 'text-slate-500'
                  }`}
                />
                <span>{item.label}</span>
              </span>

              {typeof item.count === 'number' && item.count > 0 && (
                <span className="font-mono text-xs tabular-nums text-blue-700 font-semibold">
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200 bg-slate-100 space-y-3 shrink-0">
        <div className="space-y-1">
          <div
            className="text-xs font-medium text-slate-900 truncate"
            title={session.mailboxEmail}
          >
            {session.mailboxEmail}
          </div>

          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <span className="font-medium text-slate-700">
              {session.emailProvider === 'resend'
                ? 'Resend API'
                : 'SMTP SSL/TLS'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="truncate">Authorized mailbox</span>
          </div>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0">{sidebarBody}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{sidebarBody}</div>
        </div>
      )}
    </>
  );
}