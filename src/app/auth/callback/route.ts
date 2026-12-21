import { NextRequest, NextResponse } from 'next/server';
import { cookieOptions, oauthClient, STATE_COOKIE, TOKEN_COOKIE } from '@/lib/google-calendar-server';

export const dynamic = 'force-dynamic';

/** GET /auth/callback: Google redirects here after consent; store tokens and return to the calendar. */
export async function GET(req: NextRequest) {
  const back = (status: string) => {
    const res = NextResponse.redirect(new URL(`/calendar?gcal=${status}`, req.nextUrl.origin));
    res.cookies.delete(STATE_COOKIE);
    return res;
  };

  const { searchParams } = req.nextUrl;
  if (searchParams.get('error')) return back('denied');

  const code = searchParams.get('code');
  const state = searchParams.get('state');
  if (!code || !state || state !== req.cookies.get(STATE_COOKIE)?.value) return back('invalid');

  try {
    const { tokens } = await oauthClient(req).getToken(code);
    const res = back('connected');
    res.cookies.set(
      TOKEN_COOKIE,
      JSON.stringify({
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
        expiry_date: tokens.expiry_date,
      }),
      { ...cookieOptions, maxAge: 60 * 60 * 24 * 30 }
    );
    return res;
  } catch (error) {
    console.error('Google Calendar token exchange failed:', error);
    return back('error');
  }
}
