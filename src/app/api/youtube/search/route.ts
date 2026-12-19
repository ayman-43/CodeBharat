import { NextRequest, NextResponse } from 'next/server';
import { isYouTubeConfigured, searchYouTubeCourses } from '@/lib/youtube-service';

export const dynamic = 'force-dynamic';

/** GET /api/youtube/search?q=React&limit=3: free long-form tutorial videos for a topic. */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get('q')?.trim().slice(0, 100);
  const limit = Number(req.nextUrl.searchParams.get('limit') || 5);
  if (!q) return NextResponse.json({ error: 'Missing q' }, { status: 400 });
  if (!isYouTubeConfigured()) return NextResponse.json({ configured: false, videos: [] });

  try {
    const videos = await searchYouTubeCourses(q, Number.isFinite(limit) ? limit : 5);
    return NextResponse.json({ configured: true, videos });
  } catch (error: any) {
    console.error('[YouTube] search failed:', error?.message ?? error);
    return NextResponse.json({ configured: true, videos: [], error: 'YouTube search failed' }, { status: 502 });
  }
}
