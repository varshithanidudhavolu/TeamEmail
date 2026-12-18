import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, ArrowRight, CheckCircle2, Lock, Mail, RefreshCw, Server } from 'lucide-react';
import {
  ApiError,
  getAuthStatus,
  loginWorkspace,
  normalizeBaseUrl,
  setupWorkspacePassword,
} from '../lib/api';
import type { AuthSession } from '../types/mail';

interface LoginScreenProps {
  apiBaseUrl: string;
  onChangeApiBaseUrl: (url: string) => void;
  onAuthenticated: (session: AuthSession) => void;
}

export function LoginScreen({
  apiBaseUrl,
  onChangeApiBaseUrl,
  onAuthenticated,
}: LoginScreenProps) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [needsSetup, setNeedsSetup] = useState(false);
  const [backendStatus, setBackendStatus] = useState<'checking' | 'online' | 'offline'>('checking');
  const [statusError, setStatusError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [showUrlEditor, setShowUrlEditor] = useState(false);
  const [draftUrl, setDraftUrl] = useState(apiBaseUrl);
  const [urlError, setUrlError] = useState<string | null>(null);

  const checkBackend = useCallback(async (targetUrl: string) => {
    setBackendStatus('checking');
    setStatusError(null);
    try {
      const res = await getAuthStatus(targetUrl);
      setNeedsSetup(res.needs_setup);
      setBackendStatus('online');
    } catch (err) {
      setBackendStatus('offline');
      setStatusError(
        err instanceof Error
          ? err.message
          : 'Cannot reach the FastAPI backend. Start uvicorn and verify CORS.',
      );
    }
  }, []);

  useEffect(() => {
    void checkBackend(apiBaseUrl);
  }, [apiBaseUrl, checkBackend]);

  const handleSaveBackendUrl = (e: FormEvent) => {
    e.preventDefault();
    setUrlError(null);
    try {
      const normalized = normalizeBaseUrl(draftUrl);
      onChangeApiBaseUrl(normalized);
      setDraftUrl(normalized);
      setShowUrlEditor(false);
    } catch (err) {
      setUrlError(err instanceof Error ? err.message : 'Invalid URL');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!password.trim()) {
      setSubmitError('Please enter your workspace password.');
      return;
    }

    if (needsSetup) {
      if (password.length < 8) {
        setSubmitError('Initial password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setSubmitError('Passwords do not match.');
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const res = needsSetup
        ? await setupWorkspacePassword(apiBaseUrl, password)
        : await loginWorkspace(apiBaseUrl, password);

      onAuthenticated({
        token: res.access_token,
        mailboxEmail: res.mailbox_email,
        emailProvider: res.email_provider,
        replyTo: res.reply_to,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 0) {
        setBackendStatus('offline');
      }
      setSubmitError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="flex items-center justify-center gap-3 mb-8">
          <div className="w-10 h-10 rounded-lg bg-blue-700 text-white flex items-center justify-center">
            <Mail className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">TeamMail</h1>
            <p className="text-xs text-slate-500">Internal Team Email Workspace</p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 shadow-xs">
          <div className="mb-6">
            <h2 className="text-lg font-semibold text-slate-900">
              {needsSetup ? 'Set Workspace Password' : 'Sign in to Mailbox'}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {needsSetup
                ? 'No password is set in backend/.env yet. Create an initial workspace password (minimum 8 characters).'
                : 'Enter your TeamMail password to access the mailbox and send emails.'}
            </p>
          </div>

          {backendStatus === 'offline' && (
            <div className="mb-5 p-3.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-900 text-xs space-y-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="font-semibold text-amber-950">FastAPI backend not reachable</p>
                  <p className="text-amber-800 leading-relaxed">{statusError}</p>
                </div>
              </div>
              <div className="pt-1 font-mono text-[11px] bg-white/80 border border-amber-200 rounded p-2 text-slate-800 space-y-0.5">
                <div>cd backend</div>
                <div>pip install -r requirements.txt</div>
                <div>uvicorn main:app --reload --port 8000</div>
              </div>
              <button
                type="button"
                onClick={() => void checkBackend(apiBaseUrl)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-900 hover:text-amber-950 underline underline-offset-2 whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                Retry connection
              </button>
            </div>
          )}

          {backendStatus === 'online' && (
            <div className="mb-5 flex items-center gap-2 text-xs text-emerald-700">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Connected to FastAPI backend</span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span className="font-mono text-slate-600 truncate">{apiBaseUrl}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="workspace-password" className="block text-sm font-medium text-slate-700 mb-1.5">
                {needsSetup ? 'New Workspace Password' : 'Workspace Password'}
              </label>
              <div className="relative">
                <Lock
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  id="workspace-password"
                  type="password"
                  autoComplete={needsSetup ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={needsSetup ? 'Minimum 8 characters' : 'Enter password'}
                  className="w-full pl-9 pr-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                />
              </div>
            </div>

            {needsSetup && (
              <div>
                <label htmlFor="confirm-password" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    id="confirm-password"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full pl-9 pr-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                  />
                </div>
              </div>
            )}

            {submitError && (
              <div
                role="alert"
                className="flex items-start gap-2 p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{submitError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting || backendStatus === 'checking'}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap"
            >
              <span>
                {isSubmitting
                  ? 'Verifying…'
                  : needsSetup
                    ? 'Save Password & Sign In'
                    : 'Sign In'}
              </span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-200">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <Server className="w-3.5 h-3.5" aria-hidden="true" />
                <span>API Endpoint</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setDraftUrl(apiBaseUrl);
                  setShowUrlEditor((prev) => !prev);
                }}
                className="font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
              >
                {showUrlEditor ? 'Cancel' : 'Change URL'}
              </button>
            </div>

            {showUrlEditor && (
              <form onSubmit={handleSaveBackendUrl} className="mt-3 space-y-2">
                <input
                  type="url"
                  value={draftUrl}
                  onChange={(e) => setDraftUrl(e.target.value)}
                  placeholder="http://localhost:8000"
                  aria-label="FastAPI Backend URL"
                  className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                {urlError && <p className="text-xs text-red-600">{urlError}</p>}
                <button
                  type="submit"
                  className="px-3 py-1.5 text-xs font-medium text-white bg-slate-800 hover:bg-slate-900 rounded-md whitespace-nowrap"
                >
                  Apply Endpoint
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
