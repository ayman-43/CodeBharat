import { NextRequest, NextResponse } from 'next/server';
import { randomBytes } from 'crypto';
import { authUrl, cookieOptions, isCalendarConfigured, STATE_COOKIE } from '@/lib/google-calendar-server';

export const dynamic = 'force-dynamic';

/** GET /api/calendar/auth: send the browser to Google's consent screen. */
export async function GET(req: NextRequest) {
  if (!isCalendarConfigured()) {
    return NextResponse.json(
      { error: 'Google Calendar is not configured: set NEXT_PUBLIC_GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.local' },
      { status: 503 }
    );
  }
  const state = randomBytes(16).toString('hex');
  const res = NextResponse.redirect(authUrl(req, state));
  res.cookies.set(STATE_COOKIE, state, { ...cookieOptions, maxAge: 600 });
  return res;
}
