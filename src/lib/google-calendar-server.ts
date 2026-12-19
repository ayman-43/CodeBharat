/**
 * Server-only Google Calendar helpers (OAuth + events), one OAuth client per request.
 * The client secret stays on the server: set GOOGLE_CLIENT_SECRET (not NEXT_PUBLIC_).
 * Tokens are kept in an httpOnly cookie, so each browser has its own connection.
 */
import { google } from 'googleapis';
import type { NextRequest } from 'next/server';
import type { CareerEvent } from '@/lib/google-calendar-service';

export const TOKEN_COOKIE = 'gcal_tokens';
export const STATE_COOKIE = 'gcal_oauth_state';

const SCOPES = [
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/calendar.events',
];

export function isCalendarConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

function redirectUri(req: NextRequest): string {
  return process.env.NEXT_PUBLIC_GOOGLE_REDIRECT_URI || `${req.nextUrl.origin}/auth/callback`;
}

export function oauthClient(req: NextRequest) {
  return new google.auth.OAuth2(
    process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    redirectUri(req)
  );
}

export function authUrl(req: NextRequest, state: string): string {
  return oauthClient(req).generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: SCOPES,
    state,
  });
}

export const cookieOptions = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
};

type StoredTokens = { access_token?: string | null; refresh_token?: string | null; expiry_date?: number | null };

export function readTokens(req: NextRequest): StoredTokens | null {
  const raw = req.cookies.get(TOKEN_COOKIE)?.value;
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StoredTokens;
  } catch {
    return null;
  }
}

const TYPE_BY_KEYWORD: Array<[RegExp, CareerEvent['type']]> = [
  [/interview/i, 'interview'],
  [/learn|study|course|class|lecture/i, 'learning'],
  [/network|coffee|meetup/i, 'networking'],
  [/deadline|due|submit/i, 'deadline'],
  [/meet|call|sync|standup/i, 'meeting'],
];

function toCareerEvent(e: any): CareerEvent {
  const text = `${e.summary ?? ''} ${e.description ?? ''}`;
  const type = TYPE_BY_KEYWORD.find(([re]) => re.test(text))?.[1] ?? 'task';
  // All-day events only have start.date / end.date
  const start = e.start?.dateTime ?? (e.start?.date ? new Date(`${e.start.date}T00:00:00`).toISOString() : new Date().toISOString());
  const end = e.end?.dateTime ?? (e.end?.date ? new Date(`${e.end.date}T00:00:00`).toISOString() : start);
  return {
    id: `gcal-${e.id}`,
    summary: e.summary || '(No title)',
    description: e.description ?? undefined,
    location: e.location ?? undefined,
    start: { dateTime: start, timeZone: e.start?.timeZone },
    end: { dateTime: end, timeZone: e.end?.timeZone },
    status: e.status,
    type,
    priority: type === 'interview' || type === 'deadline' ? 'high' : 'medium',
    completed: false,
  };
}

/** Events from the user's primary calendar, 1 month back to 3 months ahead. Returns refreshed tokens if Google issued new ones. */
export async function listEvents(req: NextRequest, tokens: StoredTokens) {
  const client = oauthClient(req);
  client.setCredentials(tokens);
  let refreshed: StoredTokens | null = null;
  client.on('tokens', (t) => {
    refreshed = { ...tokens, ...t, refresh_token: t.refresh_token ?? tokens.refresh_token };
  });

  const now = new Date();
  const timeMin = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const timeMax = new Date(now.getFullYear(), now.getMonth() + 3, 1);
  const res = await google.calendar({ version: 'v3', auth: client }).events.list({
    calendarId: 'primary',
    timeMin: timeMin.toISOString(),
    timeMax: timeMax.toISOString(),
    singleEvents: true,
    orderBy: 'startTime',
    maxResults: 250,
  });
  const events = (res.data.items ?? []).filter((e) => e.status !== 'cancelled').map(toCareerEvent);
  return { events, refreshed: refreshed as StoredTokens | null };
}
