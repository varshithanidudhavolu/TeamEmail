# TeamMail — Team Email Management Application

TeamMail is a full-stack email management web application built with a **React + TypeScript + Tailwind CSS** frontend and a separate **Python FastAPI** backend.

- **Outgoing email**: Resend API (primary) or `smtplib` SSL/TLS (alternative), controlled via `EMAIL_PROVIDER=resend` or `smtp`, with automatic `Reply-To` routing to the authorized IMAP mailbox.
- **AI Drafting**: Server-side Gemini API integration (`POST /api/emails/draft`) generates editable drafts from the **Email Purpose**.
- **Incoming email**: Secure `imaplib.IMAP4_SSL` retrieval supporting **All**, **Unread**, and **Read** views, Read/Unread flag toggling, and two-layer HTML sanitization (`nh3` on backend + `DOMPurify` + `html-react-parser` on frontend).
- **Persistence & Security**: Password-protected login, HMAC-SHA256 Bearer token required on every API route, strict CORS allowlist, and SQLite (`teammail.db`) storing sent emails and full delivery attempt history.

---

## Project Structure

```text
.
├── .env.example                    # Frontend env template (VITE_API_BASE_URL)
├── index.html
├── package.json
├── src/
│   ├── App.tsx                     # Authenticated workspace shell
│   ├── index.css                   # Tailwind CSS + safe .email-prose rules
│   ├── lib/
│   │   ├── api.ts                  # Typed FastAPI client (in-memory Bearer token)
│   │   └── sanitize.tsx            # DOMPurify + html-react-parser HTML sanitizer
│   ├── types/
│   │   └── mail.ts                 # Shared TypeScript interfaces
│   └── components/
│       ├── LoginScreen.tsx         # Password login & initial setup + backend URL picker
│       ├── Sidebar.tsx             # Navigation & mailbox summary
│       ├── ComposeView.tsx         # Stage 1: Compose + Gemini Generate Draft + Send
│       ├── InboxView.tsx           # Stage 2: IMAP Inbox (All/Unread/Read) + Reading Pane
│       ├── SentAndHistoryView.tsx  # Stage 3: SQLite Sent Emails & Full History
│       └── SetupGuideView.tsx      # In-app reference guide
└── backend/
    ├── .env.example                # Backend credentials template
    ├── requirements.txt            # FastAPI, resend, google-genai, nh3, etc.
    ├── main.py                     # FastAPI routes & CORS middleware
    ├── config.py                   # Typed environment loader
    ├── auth.py                     # Scrypt password verification & HMAC Bearer tokens
    ├── database.py                 # Parameterized SQLite queries (email_logs, app_settings)
    ├── email_sender.py             # Stage 1: Resend API / SMTP SSL/TLS delivery
    ├── ai_draft.py                 # Stage 1: Gemini API draft generator
    ├── imap_client.py              # Stage 2: Secure IMAP4_SSL fetcher & flag manager
    └── sanitizer.py                # Stage 2: nh3 HTML sanitizer
```

---

## Step-by-Step Setup Instructions

### 1. Download & Prepare Both Projects Locally
Download or clone the project folder to your computer, then open two terminals (one for `backend/`, one for the root frontend).

### 2. Configure Credentials in `backend/.env`
Copy the template:
```bash
cp backend/.env.example backend/.env
```

Fill in the sections in `backend/.env`:

1. **Workspace Login & CORS**:
   - `TEAMMAIL_APP_PASSWORD`: Set a strong password for signing into TeamMail (or leave blank to set it on first run in the browser).
   - `TEAMMAIL_AUTH_SECRET`: Generate a signing secret with:
     ```bash
     python -c "import secrets; print(secrets.token_hex(32))"
     ```
   - `ALLOWED_ORIGINS`: Comma-separated frontend URLs allowed to call FastAPI, e.g.:
     ```env
     ALLOWED_ORIGINS=http://localhost:3000,http://127.0.0.1:3000
     ```
     If connecting from the hosted Google AI Studio preview URL via an HTTPS tunnel (like ngrok or Cloudflare Tunnel), add your AI Studio origin to `ALLOWED_ORIGINS` as well.

2. **Verify a Sending Domain & Configure Resend (Primary)**:
   - Sign in to [Resend](https://resend.com) and add your sending domain under **Domains**.
   - Publish the **SPF** (`TXT`) and **DKIM** (`TXT`/`CNAME`) DNS records provided by Resend at your DNS registrar and wait for status **Verified**.
   - Create an API key under **API Keys** and set in `backend/.env`:
     ```env
     EMAIL_PROVIDER=resend
     FROM_EMAIL=TeamMail <team@yourdomain.com>
     RESEND_API_KEY=re_...
     ```

3. **Configure SMTP SSL/TLS (Alternative)** *(only used when `EMAIL_PROVIDER=smtp`)*:
   - For Gmail with 2-Step Verification enabled, generate a 16-character **Google App Password** in Google Account → Security → App passwords.
   - Set:
     ```env
     EMAIL_PROVIDER=smtp
     SMTP_HOST=smtp.gmail.com
     SMTP_PORT=465
     SMTP_USE_SSL=true
     SMTP_USERNAME=your-mailbox@gmail.com
     SMTP_PASSWORD=your-16-char-app-password
     FROM_EMAIL=your-mailbox@gmail.com
     ```

4. **Configure IMAP SSL/TLS (Incoming Inbox & Reply-To)**:
   - Enable IMAP in your mailbox provider settings (Gmail: Settings → Forwarding and POP/IMAP → Enable IMAP; use an App Password).
   - Set:
     ```env
     TEAMMAIL_MAILBOX_EMAIL=your-mailbox@gmail.com
     IMAP_HOST=imap.gmail.com
     IMAP_PORT=993
     IMAP_USERNAME=your-mailbox@gmail.com
     IMAP_PASSWORD=your-16-char-app-password
     IMAP_MAILBOX=INBOX
     ```
   - TeamMail automatically sets the `Reply-To` header on outgoing emails to `IMAP_USERNAME` (falling back to `TEAMMAIL_MAILBOX_EMAIL`), so colleague replies arrive directly in this Inbox.

5. **Configure Gemini Draft Generation**:
   - Add your server-side key in `backend/.env`:
     ```env
     GEMINI_API_KEY=your-gemini-api-key
     GEMINI_MODEL=gemini-4-hydrogen
     ```

### 3. Run the Python FastAPI Backend
```bash
cd backend
python -m venv .venv
source .venv/bin/activate        # On Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```
Confirm it is running at `http://localhost:8000/api/health`.

### 4. Run the Frontend Locally & Connect to FastAPI
In a second terminal at the project root:
```bash
cp .env.example .env
# Confirm VITE_API_BASE_URL="http://localhost:8000"
npm install
npm run dev
```
Open `http://localhost:3000` in your browser and sign in with your `TEAMMAIL_APP_PASSWORD`.

> **Connecting from Google AI Studio Preview**: Because the AI Studio preview runs on `https://`, browsers block `http://localhost:8000` mixed-content requests from an HTTPS origin. To test from the remote preview, expose port `8000` with an HTTPS tunnel (e.g. `ngrok http 8000`), add the AI Studio origin to `ALLOWED_ORIGINS` in `backend/.env`, and click **Change URL** on the TeamMail login screen to enter your `https://...` tunnel URL.

---

## Testing in 3 Stages

### Stage 1: Outgoing Email & AI Drafting
1. Start the FastAPI backend and React frontend, then sign in.
2. Open **Compose Email**.
3. Test validation by clicking **Send Email** with empty fields or an invalid email address.
4. Enter a colleague's email in **Recipient Email Address (To)** and a short **Email Purpose** (e.g. `Share weekly engineering release notes`).
5. Click **Generate Draft** — verify Gemini populates an editable Subject and Email Message Body.
6. Edit the draft and click **Send Email**. Confirm you receive a **Delivered** status banner and that the recipient receives a single email (via Resend or SMTP depending on `EMAIL_PROVIDER`) with `Reply-To` pointing to your IMAP mailbox.

### Stage 2: Incoming IMAP Inbox & Sanitization
1. Reply to the Stage 1 email from the colleague's mailbox (or send a fresh email with HTML formatting to `IMAP_USERNAME`).
2. Open **Inbox** in TeamMail and click **Refresh**.
3. Switch between **All**, **Unread**, and **Read** tabs and test live search.
4. Click an unread email to open it in the reading pane: verify the sender, subject, date, and sanitized HTML/text render cleanly, and verify its status updates to **Read**.
5. Test **Mark Unread** / **Mark Read** and click **Reply** to confirm Compose pre-fills `To` and `Re: ...`.

### Stage 3: SQLite Sent Emails & Full History
1. Open **Sent Emails** and verify the successfully delivered Stage 1 email appears with its timestamp, recipient, and provider (`Resend` or `SMTP`).
2. To test failure logging, temporarily set an invalid `RESEND_API_KEY` or `SMTP_PASSWORD` in `backend/.env`, restart `uvicorn`, and attempt to send an email.
3. Confirm the failed attempt does **not** appear in **Sent Emails**, and **does** appear in **Email History** marked **Failed** with the provider error message when clicked.
