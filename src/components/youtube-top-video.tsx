'use client';

import { useEffect, useRef, useState } from 'react';
import { PlayCircle } from 'lucide-react';

type Video = {
  videoId: string;
  title: string;
  channel: string;
  url: string;
  thumbnail: string;
  duration: string;
};

/**
 * The top free YouTube tutorial for a skill, fetched once the card scrolls into view
 * (each search uses YouTube quota). Renders nothing if YouTube is not configured or finds nothing.
 */
export function YouTubeTopVideo({ topic, compact = false }: { topic: string; compact?: boolean }) {
  const ref = useRef<HTMLAnchorElement & HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [video, setVideo] = useState<Video | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || visible) return;
    const io = new IntersectionObserver(([entry]) => entry.isIntersecting && setVisible(true), { rootMargin: '200px' });
    io.observe(el);
    return () => io.disconnect();
  }, [visible]);

  useEffect(() => {
    if (!visible || !topic) return;
    let cancelled = false;
    fetch(`/api/youtube/search?q=${encodeURIComponent(topic)}&limit=1`)
      .then((r) => r.json())
      .then((d) => !cancelled && setVideo(d.videos?.[0] ?? null))
      .catch(() => {})
      .finally(() => !cancelled && setDone(true));
    return () => {
      cancelled = true;
    };
  }, [visible, topic]);

  if (!video) {
    // Placeholder keeps the observer attached until the search finishes
    return done ? null : <div ref={ref} className="h-1" aria-hidden />;
  }

  return (
    <a
      ref={ref}
      href={video.url}
      target="_blank"
      rel="noopener noreferrer"
      className="group flex items-center gap-3 rounded-lg border border-red-500/20 bg-red-500/5 p-2 hover:bg-red-500/10 transition-colors"
      title={video.title}
    >
      <div className={`relative shrink-0 overflow-hidden rounded ${compact ? 'h-10 w-16' : 'h-12 w-20'}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={video.thumbnail} alt="" className="h-full w-full object-cover" loading="lazy" />
        <PlayCircle className="absolute inset-0 m-auto h-5 w-5 text-white drop-shadow" />
      </div>
      <div className="min-w-0 text-left">
        <p className="line-clamp-2 text-xs font-medium text-slate-200 group-hover:text-white">{video.title}</p>
        <p className="truncate text-[11px] text-slate-400">
          {video.channel}
          {video.duration && ` · ${video.duration}`}
        </p>
      </div>
    </a>
  );
}
