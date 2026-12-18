export function SetupGuideView() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-8 py-6 space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-slate-900">Setup &amp; 3-Stage Verification Guide</h2>
        <p className="text-sm text-slate-500 mt-0.5">
          Run the Python FastAPI backend locally alongside this React frontend and verify each stage in order.
        </p>
      </div>

      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <h3 className="text-base font-semibold text-slate-900">01. Local Run &amp; CORS Setup</h3>
        <ol className="list-decimal pl-5 text-sm text-slate-700 space-y-2 leading-relaxed">
          <li>
            Copy <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">backend/.env.example</code> to{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">backend/.env</code> and fill in{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">TEAMMAIL_APP_PASSWORD</code>,{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">ALLOWED_ORIGINS</code>, and your mail credentials.
          </li>
          <li>
            Start FastAPI from the <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">backend/</code> directory:
            <pre className="mt-2 font-mono text-xs bg-slate-900 text-slate-100 rounded-lg p-3 overflow-x-auto">
{`python -m venv .venv
source .venv/bin/activate  # Windows: .venv\\Scripts\\activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000`}
            </pre>
          </li>
          <li>
            Start the React frontend in the project root with{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">VITE_API_BASE_URL=http://localhost:8000</code>:
            <pre className="mt-2 font-mono text-xs bg-slate-900 text-slate-100 rounded-lg p-3 overflow-x-auto">
{`npm install
npm run dev`}
            </pre>
          </li>
        </ol>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <h3 className="text-base font-semibold text-slate-900">02. Stage 1 — Outgoing Email &amp; Gemini Drafts</h3>
        <ul className="list-disc pl-5 text-sm text-slate-700 space-y-2 leading-relaxed">
          <li>
            <strong>Resend (Primary):</strong> Verify your sending domain in the Resend dashboard (add the SPF and DKIM TXT/CNAME DNS records), set{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">EMAIL_PROVIDER=resend</code>,{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">RESEND_API_KEY</code>, and{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">FROM_EMAIL</code>.
          </li>
          <li>
            <strong>SMTP (Alternative):</strong> Set{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">EMAIL_PROVIDER=smtp</code> with{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">SMTP_HOST</code>,{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">SMTP_PORT=465</code>, and a Gmail App Password. Only the active provider sends, preventing duplicate emails.
          </li>
          <li>
            <strong>Test Stage 1:</strong> Open <strong>Compose Email</strong>, enter a recipient and Email Purpose, click <strong>Generate Draft</strong> (requires{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">GEMINI_API_KEY</code>), edit the text, and click <strong>Send Email</strong>. Confirm the recipient receives it with <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">Reply-To</code> set to your IMAP mailbox.
          </li>
        </ul>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <h3 className="text-base font-semibold text-slate-900">03. Stage 2 — Incoming IMAP Inbox</h3>
        <ul className="list-disc pl-5 text-sm text-slate-700 space-y-2 leading-relaxed">
          <li>
            Configure <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">IMAP_HOST=imap.gmail.com</code>,{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">IMAP_PORT=993</code>,{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">IMAP_USERNAME</code>, and{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">IMAP_PASSWORD</code> (use a Google App Password if using Gmail with 2FA).
          </li>
          <li>
            <strong>Test Stage 2:</strong> Reply to the Stage 1 email from the colleague inbox. Open <strong>Inbox</strong>, filter by <strong>Unread</strong>, open the reply (automatically sanitized), and toggle <strong>Mark Unread</strong> / <strong>Mark Read</strong>.
          </li>
        </ul>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <h3 className="text-base font-semibold text-slate-900">04. Stage 3 — SQLite Sent &amp; History</h3>
        <p className="text-sm text-slate-700 leading-relaxed">
          Every outgoing attempt is persisted in <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">backend/teammail.db</code>.{' '}
          <strong>Sent Emails</strong> lists delivered messages (<code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">status = &apos;sent&apos;</code>), while{' '}
          <strong>Email History</strong> tracks both successful deliveries and failed attempts with diagnostic error messages.
        </p>
      </section>
    </div>
  );
}
