"""Cross-instance relay for interview rooms over Supabase Realtime Broadcast.

On Vercel every WebSocket can land on a different function instance, and each
instance only knows its own sockets. Without a relay a student and the examiner
watching them often sit in different instances and never exchange WebRTC offers,
answers or ICE candidates. Each instance therefore:

* publishes room events (join/leave/state/broadcast/direct) to the channel
  ``sb-interview-<room>`` through the Realtime REST broadcast endpoint, and
* keeps one Realtime WebSocket open, subscribed to the channels of the rooms it
  currently has sockets in, and hands other instances' events to the room manager.

Envelopes are HMAC-signed with SECRET_KEY, so anything not published by this
backend is ignored. If SUPABASE_URL / SUPABASE_ANON_KEY are not configured the bus
is disabled and rooms work within a single process, as before.
"""
from __future__ import annotations

import asyncio
import hashlib
import hmac
import json
import logging
import uuid
from typing import Awaitable, Callable, Dict, Optional, Set

import httpx

from app.config import get_settings

logger = logging.getLogger(__name__)

INSTANCE_ID = uuid.uuid4().hex[:12]
HEARTBEAT_SECONDS = 25

Handler = Callable[[str, dict], Awaitable[None]]


def _topic(room_id: str) -> str:
    return f"sb-interview-{room_id}"


class RealtimeBus:
    def __init__(self) -> None:
        settings = get_settings()
        self.url = (settings.SUPABASE_URL or "").rstrip("/")
        self.key = settings.SUPABASE_ANON_KEY or ""
        self.secret = (settings.SECRET_KEY or "").encode()
        self.enabled = bool(self.url and self.key and self.secret)
        self._handler: Optional[Handler] = None
        self._rooms: Set[str] = set()
        self._joined: Dict[str, asyncio.Event] = {}
        self._ws = None
        self._runner: Optional[asyncio.Task] = None
        self._ref = 0
        self._http: Optional[httpx.AsyncClient] = None
        self._http_loop = None
        self._send_lock: Optional[asyncio.Lock] = None

    # ------------------------------------------------------------------ public
    def set_handler(self, handler: Handler) -> None:
        self._handler = handler

    async def subscribe(self, room_id: str, wait: float = 3.0) -> None:
        """Start receiving another instance's events for this room."""
        if not self.enabled:
            return
        self._rooms.add(room_id)
        self._joined.setdefault(room_id, asyncio.Event())
        self._ensure_runner()
        if self._ws is not None:
            try:
                await self._join(room_id)
            except Exception as exc:
                # The bus socket is closing/reconnecting; the runner re-joins every room
                logger.info("Realtime join for %s deferred: %r", room_id, exc)
        try:
            await asyncio.wait_for(self._joined[room_id].wait(), timeout=wait)
        except asyncio.TimeoutError:
            logger.warning("Realtime join for room %s not confirmed within %.1fs", room_id, wait)

    async def unsubscribe(self, room_id: str) -> None:
        if not self.enabled or room_id not in self._rooms:
            return
        self._rooms.discard(room_id)
        self._joined.pop(room_id, None)
        if self._ws is not None and room_id not in self._rooms:
            try:
                await self._send({"topic": f"realtime:{_topic(room_id)}", "event": "phx_leave", "payload": {}})
            except Exception:
                pass

    async def publish(self, room_id: str, kind: str, data: dict) -> None:
        """Send an event to every other instance with sockets in the room."""
        if not self.enabled:
            return
        envelope = {"v": 1, "origin": INSTANCE_ID, "room": room_id, "kind": kind, "data": data}
        body = json.dumps(envelope, separators=(",", ":"), sort_keys=True)
        message = {"body": body, "sig": self._sign(body)}
        try:
            loop = asyncio.get_running_loop()
            if self._http is None or self._http_loop is not loop:
                # A client is bound to the event loop it was created on
                self._http = httpx.AsyncClient(timeout=10)
                self._http_loop = loop
            resp = await self._http.post(
                f"{self.url}/realtime/v1/api/broadcast",
                headers={"apikey": self.key, "Authorization": f"Bearer {self.key}"},
                json={"messages": [{"topic": _topic(room_id), "event": "sig", "payload": message}]},
            )
            if resp.status_code >= 300:
                logger.warning("Realtime publish %s for %s failed: %s %s", kind, room_id, resp.status_code, resp.text[:200])
        except Exception as exc:
            logger.warning("Realtime publish %s for %s failed: %r", kind, room_id, exc)

    # ---------------------------------------------------------------- internals
    def _sign(self, body: str) -> str:
        return hmac.new(self.secret, body.encode(), hashlib.sha256).hexdigest()

    def _ensure_runner(self) -> None:
        if self._runner is None or self._runner.done():
            self._runner = asyncio.create_task(self._run())

    async def _send(self, frame: dict) -> None:
        if self._ws is None:
            raise ConnectionError("realtime bus not connected")
        if self._send_lock is None:
            self._send_lock = asyncio.Lock()
        self._ref += 1
        frame = {**frame, "ref": str(self._ref)}
        async with self._send_lock:
            await self._ws.send(json.dumps(frame))

    async def _join(self, room_id: str) -> None:
        await self._send({
            "topic": f"realtime:{_topic(room_id)}",
            "event": "phx_join",
            "payload": {"config": {"broadcast": {"self": False, "ack": False}, "presence": {"key": ""}, "private": False}},
        })

    async def _heartbeat(self) -> None:
        while True:
            await asyncio.sleep(HEARTBEAT_SECONDS)
            await self._send({"topic": "phoenix", "event": "heartbeat", "payload": {}})

    async def _run(self) -> None:
        import websockets  # shipped with uvicorn[standard]

        ws_url = self.url.replace("https://", "wss://", 1).replace("http://", "ws://", 1)
        ws_url += f"/realtime/v1/websocket?apikey={self.key}&vsn=1.0.0"
        backoff = 1.0
        while self._rooms:
            hb: Optional[asyncio.Task] = None
            try:
                async with websockets.connect(ws_url, open_timeout=10, ping_interval=None, max_size=8 * 1024 * 1024) as ws:
                    self._ws = ws
                    backoff = 1.0
                    for ev in self._joined.values():
                        ev.clear()
                    for room_id in list(self._rooms):
                        await self._join(room_id)
                    hb = asyncio.create_task(self._heartbeat())
                    async for raw in ws:
                        await self._on_frame(raw)
                        if not self._rooms:
                            await asyncio.sleep(2)  # a new socket may join right away
                            if not self._rooms:
                                break
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                logger.warning("Realtime bus connection dropped: %s", exc)
            finally:
                self._ws = None
                if hb:
                    hb.cancel()
            if self._rooms:
                await asyncio.sleep(backoff)
                backoff = min(backoff * 2, 15)

    async def _on_frame(self, raw) -> None:
        try:
            frame = json.loads(raw)
        except Exception:
            return
        topic = str(frame.get("topic", ""))
        event = frame.get("event")
        prefix = "realtime:sb-interview-"
        room_id = topic[len(prefix):] if topic.startswith(prefix) else None
        if event == "phx_reply" and room_id and frame.get("payload", {}).get("status") == "ok":
            ev = self._joined.get(room_id)
            if ev:
                ev.set()
            return
        if event != "broadcast" or not room_id:
            return
        message = (frame.get("payload") or {}).get("payload") or {}
        body, sig = message.get("body"), message.get("sig")
        if not isinstance(body, str) or not isinstance(sig, str) or not hmac.compare_digest(self._sign(body), sig):
            return  # not from this backend
        try:
            envelope = json.loads(body)
        except Exception:
            return
        if envelope.get("origin") == INSTANCE_ID or envelope.get("room") != room_id or not self._handler:
            return
        try:
            await self._handler(envelope.get("kind", ""), envelope)
        except Exception as exc:
            logger.warning("Realtime event %s for %s failed: %s", envelope.get("kind"), room_id, exc)


realtime_bus = RealtimeBus()
