import logging
import time
from typing import Dict, List
from urllib.parse import urlparse

import httpx

from app.config import get_settings

logger = logging.getLogger(__name__)

_NEWS_CACHE: Dict[str, Dict] = {}
_NEWS_TTL = 1800  # 30 minutes

TECH_KEYWORDS = (
    "ai", "artificial intelligence", "machine learning", "llm", "python", "software",
    "developer", "coding", "programming", "cloud", "cybersecurity", "data science",
    "chip", "gpu", "nvidia", "openai", "google", "microsoft", "meta", "startup",
    "tech", "api", "database", "open source", "react", "rust", "kubernetes", "docker",
    "agent", "robotics", "quantum", "semiconductor", "app", "web", "model",
)

FALLBACK_TECH_IMAGES = [
    "https://images.unsplash.com/photo-1677442136019-21780ecad995?auto=format&fit=crop&w=800&q=70",
    "https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=800&q=70",
    "https://images.unsplash.com/photo-1555949963-ff9fe0c870eb?auto=format&fit=crop&w=800&q=70",
    "https://images.unsplash.com/photo-1504639725590-34d0984388bd?auto=format&fit=crop&w=800&q=70",
    "https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?auto=format&fit=crop&w=800&q=70",
    "https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=800&q=70",
]


def _is_strictly_tech(title: str, snippet: str) -> bool:
    hay = (title + " " + snippet).lower()
    return any(kw in hay for kw in TECH_KEYWORDS)


def fetch_tech_news(topic: str = "software engineering AI technology", max_results: int = 6) -> Dict:
    """
    Fetches live tech-only news WITH images via Tavily News API (plus honest source disclosure).
    Note: Google API keys (AIzaSy...) power YouTube Data API, not NewsAPI.org; if the user later
    supplies a NewsAPI.org key, add NEWS_API_KEY in backend/.env.
    """
    settings = get_settings()
    cache_key = f"{topic.lower()}::{max_results}"
    cached = _NEWS_CACHE.get(cache_key)
    if cached and (time.time() - cached["ts"] < _NEWS_TTL):
        return {**cached["data"], "cached": True}

    articles: List[Dict] = []
    source_used = "tavily_news"

    if settings.TAVILY_API_KEY:
        try:
            resp = httpx.post(
                "https://api.tavily.com/search",
                json={
                    "api_key": settings.TAVILY_API_KEY,
                    "query": f"latest {topic} tech news breakthroughs",
                    "topic": "news",
                    "include_images": True,
                    "max_results": max(6, max_results + 3),
                },
                timeout=15.0,
            )
            if resp.status_code == 200:
                data = resp.json()
                images = [u for u in (data.get("images") or []) if isinstance(u, str) and u.startswith("http")]
                raw_results = data.get("results") or []
                img_idx = 0
                for it in raw_results:
                    title = (it.get("title") or "").strip()
                    snippet = (it.get("content") or "").strip()
                    url = (it.get("url") or "").strip()
                    if not title or not url or not _is_strictly_tech(title, snippet):
                        continue
                    thumb = images[img_idx] if img_idx < len(images) else FALLBACK_TECH_IMAGES[img_idx % len(FALLBACK_TECH_IMAGES)]
                    img_idx += 1
                    articles.append({
                        "title": title[:160],
                        "summary": snippet[:220],
                        "url": url,
                        "source": urlparse(url).netloc.replace("www.", ""),
                        "image_url": thumb,
                        "published_at": str(it.get("published_date") or "Recent")[:30],
                        "category": "Tech",
                    })
                    if len(articles) >= max_results:
                        break
        except Exception as exc:
            logger.warning("Tavily tech news fetch error: %s", exc)

    # Supplement from YouTube Tech News videos if Tavily returned fewer than 3 (uses Google/YouTube API key!)
    if len(articles) < 3 and settings.YOUTUBE_API_KEY:
        try:
            yr = httpx.get(
                "https://www.googleapis.com/youtube/v3/search",
                params={
                    "part": "snippet",
                    "q": "latest AI software engineering tech news today",
                    "type": "video",
                    "maxResults": 4,
                    "order": "date",
                    "key": settings.YOUTUBE_API_KEY,
                },
                timeout=10.0,
            )
            if yr.status_code == 200:
                source_used = "youtube_tech_news" if not articles else "tavily_news+youtube"
                for it in yr.json().get("items", []):
                    vid = it.get("id", {}).get("videoId")
                    snip = it.get("snippet", {})
                    if not vid:
                        continue
                    articles.append({
                        "title": snip.get("title", "Tech News Update"),
                        "summary": (snip.get("description") or "")[:200],
                        "url": f"https://www.youtube.com/watch?v={vid}",
                        "source": snip.get("channelTitle", "YouTube Tech"),
                        "image_url": snip.get("thumbnails", {}).get("high", {}).get("url")
                        or snip.get("thumbnails", {}).get("medium", {}).get("url")
                        or FALLBACK_TECH_IMAGES[0],
                        "published_at": (snip.get("publishedAt") or "")[:10],
                        "category": "Tech Video",
                    })
                    if len(articles) >= max_results:
                        break
        except Exception as exc:
            logger.warning("YouTube tech news supplement failed: %s", exc)

    payload = {
        "articles": articles,
        "source": source_used,
        "cached": False,
        "note": "Filtered strictly to Technology, AI, Software Engineering & Data Science news. (Note: the AIzaSy... key is a Google/YouTube key, so live news articles use Tavily News + YouTube Tech fallback.)",
    }
    if articles:
        _NEWS_CACHE[cache_key] = {"ts": time.time(), "data": payload}
    return payload
