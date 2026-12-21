import { NextRequest, NextResponse } from 'next/server';
import { cookieOptions, isCalendarConfigured, listEvents, readTokens, TOKEN_COOKIE } from '@/lib/google-calendar-server';

export const dynamic = 'force-dynamic';

/** GET /api/calendar/events: the connected user's Google Calendar events. */
export async function GET(req: NextRequest) {
  if (!isCalendarConfigured()) {
    return NextResponse.json({ connected: false, configured: false, events: [] });
  }
  const tokens = readTokens(req);
  if (!tokens) {
    return NextResponse.json({ connected: false, configured: true, events: [] });
  }
  try {
    const { events, refreshed } = await listEvents(req, tokens);
    const res = NextResponse.json({ connected: true, configured: true, events });
    if (refreshed) {
      res.cookies.set(TOKEN_COOKIE, JSON.stringify(refreshed), { ...cookieOptions, maxAge: 60 * 60 * 24 * 30 });
    }
    return res;
  } catch (error: any) {
    console.error('Google Calendar fetch failed:', error?.message ?? error);
    // Token revoked or expired without refresh: drop it so the user can reconnect
    const res = NextResponse.json(
      { connected: false, configured: true, events: [], error: 'Google Calendar access expired. Please reconnect.' },
      { status: 401 }
    );
    res.cookies.delete(TOKEN_COOKIE);
    return res;
  }
}

/** DELETE /api/calendar/events: disconnect Google Calendar in this browser. */
export async function DELETE() {
  const res = NextResponse.json({ connected: false });
  res.cookies.delete(TOKEN_COOKIE);
  return res;
}
