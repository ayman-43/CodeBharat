import logging
import time
from typing import Dict, List

import httpx

from app.config import get_settings

logger = logging.getLogger(__name__)

# Simple in-memory cache to save YouTube Data API daily quota (TTL: 6 hours)
_CACHE: Dict[str, Dict] = {}
_CACHE_TTL = 6 * 3600


def fetch_youtube_tutorials(skill: str, topic: str = "", max_results: int = 3) -> Dict:
    settings = get_settings()
    if not settings.YOUTUBE_API_KEY:
        return {
            "videos": [],
            "source": "youtube_unconfigured",
            "query": "",
            "message": "Set YOUTUBE_API_KEY in backend/.env to fetch real YouTube tutorial videos.",
        }

    clean_skill = skill.replace("-", " ").strip()
    query = f"{clean_skill} {topic} tutorial full course".strip() if topic else f"{clean_skill} practical tutorial for beginners"
    cache_key = f"{query.lower()}::{max_results}"
    cached = _CACHE.get(cache_key)
    if cached and (time.time() - cached["ts"] < _CACHE_TTL):
        return {**cached["data"], "cached": True}

    try:
        resp = httpx.get(
            "https://www.googleapis.com/youtube/v3/search",
            params={
                "part": "snippet",
                "q": query,
                "type": "video",
                "videoEmbeddable": "true",
                "relevanceLanguage": "en",
                "safeSearch": "strict",
                "maxResults": max(1, min(6, max_results)),
                "key": settings.YOUTUBE_API_KEY,
            },
            timeout=12.0,
        )
        if resp.status_code != 200:
            logger.warning("YouTube API HTTP %s: %s", resp.status_code, resp.text[:200])
            return {
                "videos": [],
                "source": "youtube_error",
                "query": query,
                "message": f"YouTube API returned HTTP {resp.status_code}.",
            }
        items = resp.json().get("items", [])
    except Exception as exc:
        logger.warning("YouTube API failed: %s", exc)
        return {
            "videos": [],
            "source": "youtube_error",
            "query": query,
            "message": f"YouTube API unreachable ({type(exc).__name__}).",
        }

    videos: List[Dict] = []
    for it in items:
        vid = it.get("id", {}).get("videoId")
        snip = it.get("snippet", {})
        if not vid:
            continue
        thumbs = snip.get("thumbnails", {})
        thumb_url = (
            thumbs.get("medium", {}).get("url")
            or thumbs.get("high", {}).get("url")
            or thumbs.get("default", {}).get("url")
            or ""
        )
        videos.append({
            "video_id": vid,
            "title": snip.get("title", "Tutorial Video"),
            "channel": snip.get("channelTitle", ""),
            "description": (snip.get("description") or "")[:180],
            "thumbnail_url": thumb_url,
            "watch_url": f"https://www.youtube.com/watch?v={vid}",
            "embed_url": f"https://www.youtube.com/embed/{vid}",
            "published_at": (snip.get("publishedAt") or "")[:10],
        })

    payload = {
        "videos": videos,
        "source": "youtube_api_v3",
        "query": query,
        "cached": False,
    }
    _CACHE[cache_key] = {"ts": time.time(), "data": payload}
    return payload
