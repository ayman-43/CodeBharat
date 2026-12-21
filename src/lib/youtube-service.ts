/**
 * YouTube Data API v3: find free long-form tutorial videos for a topic. Server-side only (uses YOUTUBE_API_KEY).
 * A search costs 100 of the 10,000 daily quota units, so results are cached in memory for 6 hours.
 */

export interface YouTubeVideo {
  videoId: string;
  title: string;
  channel: string;
  description: string;
  url: string;
  thumbnail: string;
  duration: string; // e.g. "3h 12m"
  views: number;
  publishedAt: string;
}

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const cache = new Map<string, { at: number; videos: YouTubeVideo[] }>();

export function isYouTubeConfigured(): boolean {
  return Boolean(process.env.YOUTUBE_API_KEY || process.env.NEXT_PUBLIC_YOUTUBE_API_KEY);
}

/** "PT3H12M5S" -> "3h 12m" */
function formatDuration(iso: string | undefined): string {
  const m = iso?.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return '';
  const [h, min, s] = [Number(m[1] || 0), Number(m[2] || 0), Number(m[3] || 0)];
  if (h) return `${h}h ${min}m`;
  if (min) return `${min}m`;
  return `${s}s`;
}

function decodeEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

async function ytFetch(endpoint: string, params: Record<string, string>) {
  const apiKey = process.env.YOUTUBE_API_KEY || process.env.NEXT_PUBLIC_YOUTUBE_API_KEY || '';
  const res = await fetch(`https://www.googleapis.com/youtube/v3/${endpoint}?${new URLSearchParams(params)}`, {
    headers: { 'X-Goog-Api-Key': apiKey },
    cache: 'no-store',
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message || `YouTube API error ${res.status}`);
  return data;
}

/** Long tutorial / full-course videos for a topic, most relevant first. */
export async function searchYouTubeCourses(topic: string, limit = 10): Promise<YouTubeVideo[]> {
  if (!isYouTubeConfigured()) return [];
  const max = Math.min(Math.max(limit, 1), 25);
  const key = `${topic.trim().toLowerCase()}|${max}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.videos;

  const search = await ytFetch('search', {
    part: 'snippet',
    q: `${topic} full course tutorial`,
    type: 'video',
    videoDuration: 'long', // over 20 minutes
    relevanceLanguage: 'en',
    safeSearch: 'strict',
    maxResults: String(max),
  });
  const ids: string[] = (search.items ?? []).map((i: any) => i.id?.videoId).filter(Boolean);
  if (ids.length === 0) {
    cache.set(key, { at: Date.now(), videos: [] });
    return [];
  }

  // 1 quota unit: durations and view counts
  const details = await ytFetch('videos', { part: 'contentDetails,statistics', id: ids.join(',') });
  const byId = new Map<string, any>((details.items ?? []).map((v: any) => [v.id, v]));

  const videos: YouTubeVideo[] = (search.items ?? [])
    .filter((i: any) => i.id?.videoId)
    .map((i: any) => {
      const id = i.id.videoId as string;
      const d = byId.get(id);
      return {
        videoId: id,
        title: decodeEntities(i.snippet.title),
        channel: decodeEntities(i.snippet.channelTitle),
        description: decodeEntities(i.snippet.description || ''),
        url: `https://www.youtube.com/watch?v=${id}`,
        thumbnail: i.snippet.thumbnails?.high?.url || i.snippet.thumbnails?.medium?.url || '',
        duration: formatDuration(d?.contentDetails?.duration),
        views: Number(d?.statistics?.viewCount || 0),
        publishedAt: i.snippet.publishedAt,
      };
    });

  cache.set(key, { at: Date.now(), videos });
  return videos;
}
