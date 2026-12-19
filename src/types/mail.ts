export type NavView =
  | 'inbox'
  | 'compose'
  | 'sent'
  | 'history'
  | 'scheduled'
  | 'setup';

export type InboxFilter = 'all' | 'unread' | 'read';
export type HistoryFilter = 'all' | 'sent' | 'failed';

export type ScheduledEmailStatus =
  | 'pending'
  | 'sending'
  | 'sent'
  | 'failed'
  | 'cancelled';

export interface AuthSession {
  token: string;
  mailboxEmail: string;
  emailProvider: 'resend' | 'smtp';
  replyTo: string;
}

export interface AuthStatusResponse {
  needs_setup: boolean;
  configured: boolean;
}

export interface LoginResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  mailbox_email: string;
  email_provider: 'resend' | 'smtp';
  reply_to: string;
}

export interface InboxMessageSummary {
  uid: string;
  sender_name: string;
  sender_email: string;
  subject: string;
  received_at: string;
  is_read: boolean;
}

export interface InboxListResponse {
  mailbox: string;
  total_count: number;
  unread_count: number;
  read_count: number;
  messages: InboxMessageSummary[];
}

export interface InboxMessageDetail {
  uid: string;
  sender_name: string;
  sender_email: string;
  to: string;
  subject: string;
  received_at: string;
  is_read: boolean;
  text_body: string;
  html_body: string;
  snippet: string;
}

export interface EmailLogRecord {
  id: number;
  recipient: string;
  subject: string;
  purpose: string;
  body: string;
  provider: 'resend' | 'smtp';
  status: 'sent' | 'failed';
  provider_message_id: string | null;
  error_message: string | null;
  reply_to: string | null;
  created_at: string;
}

export interface ScheduledEmailRecord {
  id: number;
  recipient: string;
  subject: string;
  purpose: string;
  body: string;
  provider: 'resend' | 'smtp';
  reply_to: string | null;
  scheduled_at: string;
  status: ScheduledEmailStatus;
  provider_message_id: string | null;
  error_message: string | null;
  created_at: string;
  sent_at: string | null;
}

export interface SendEmailPayload {
  recipient: string;
  purpose: string;
  subject: string;
  body: string;
}

export interface SendEmailResponse {
  success: boolean;
  record: EmailLogRecord;
  message: string;
}

export interface ScheduleEmailPayload extends SendEmailPayload {
  scheduled_at: string;
}

export interface ScheduleEmailResponse {
  success: boolean;
  message: string;
  record: ScheduledEmailRecord;
}

export interface ScheduledEmailListResponse {
  items: ScheduledEmailRecord[];
  count: number;
}

export interface CancelScheduledEmailResponse {
  success: boolean;
  message: string;
  email_id: number;
}

export interface DraftPayload {
  recipient: string;
  purpose: string;
  subject: string;
}

export interface DraftResponse {
  subject: string;
  body: string;
}

export interface EmailListResponse {
  items: EmailLogRecord[];
  count: number;
}