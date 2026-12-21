import asyncio
import json
import time
import uuid
from collections import defaultdict
from typing import Dict, List, Optional

from fastapi import WebSocket

from app.services.realtime_bus import realtime_bus

# Participants on other instances are dropped if their instance stops announcing
# them (e.g. the platform killed it without a clean disconnect).
REMOTE_TTL_SECONDS = 45
ANNOUNCE_SECONDS = 15
# Fallback JPEG frames are large; relay them across instances sparingly.
FRAME_RELAY_MIN_INTERVAL = 1.5
FRAME_RELAY_MAX_BYTES = 200_000

_DEFAULT_MEDIA = {
    "webcam_on": False,
    "mic_on": False,
    "screen_on": False,
    "fullscreen": False,
    "face_count": 0,
    "face_state": "init",
}


class InterviewConnectionManager:
    """Authenticated WebSocket rooms for dual-channel WebRTC signalling (webcam +
    screen share), live monitoring state, live code sync and chat.

    Sockets of one room may be spread over several server instances (Vercel runs
    WebSockets on separate function instances). Local sockets are kept here; the
    realtime bus relays joins/leaves/state, room broadcasts and targeted messages to
    the other instances, which track those participants in ``remote``.
    """

    def __init__(self):
        self.rooms: Dict[str, List[Dict]] = defaultdict(list)
        # room -> conn_id -> {participant fields..., "instance", "seen"}
        self.remote: Dict[str, Dict[str, Dict]] = defaultdict(dict)
        self._announcer: Optional[asyncio.Task] = None
        self._last_frame_relay: Dict[str, float] = {}
        realtime_bus.set_handler(self._on_remote)

    # ------------------------------------------------------------------ helpers
    @staticmethod
    def _public(p: Dict) -> Dict:
        return {
            "conn_id": p["conn_id"],
            "user_id": p["user_id"],
            "full_name": p["full_name"],
            "role": p["role"],
            "media_state": dict(p.get("media_state", {})),
            "joined_at": p.get("joined_at", 0),
        }

    def _expire_remote(self, room_id: str) -> List[Dict]:
        now = time.time()
        room = self.remote.get(room_id, {})
        gone = [c for c, p in room.items() if now - p["seen"] > REMOTE_TTL_SECONDS]
        return [room.pop(c) for c in gone]

    async def _deliver_local(self, room_id: str, message: dict, exclude_conn: Optional[str] = None,
                             target_conn: Optional[str] = None, target_user: Optional[str] = None) -> bool:
        payload = json.dumps(message)
        delivered = False
        dead = []
        for p in list(self.rooms.get(room_id, [])):
            if exclude_conn and p["conn_id"] == exclude_conn:
                continue
            if target_conn and p["conn_id"] != target_conn:
                continue
            if target_user and p["user_id"] != target_user:
                continue
            try:
                await p["ws"].send_text(payload)
                delivered = True
            except Exception:
                dead.append(p["ws"])
        for ws in dead:
            self.disconnect(room_id, ws)
        return delivered

    def _conn_of(self, room_id: str, websocket: Optional[WebSocket]) -> Optional[str]:
        if websocket is None:
            return None
        for p in self.rooms.get(room_id, []):
            if p["ws"] is websocket:
                return p["conn_id"]
        return None

    def _spawn(self, coro) -> None:
        try:
            asyncio.get_running_loop().create_task(coro)
        except RuntimeError:
            coro.close()

    def _ensure_announcer(self) -> None:
        if realtime_bus.enabled and (self._announcer is None or self._announcer.done()):
            self._announcer = asyncio.create_task(self._announce_loop())

    async def _announce_loop(self) -> None:
        while self.rooms:
            await asyncio.sleep(ANNOUNCE_SECONDS)
            for room_id in list(self.rooms.keys()):
                await self._announce(room_id)
                for p in self._expire_remote(room_id):
                    await self._presence_local(room_id, "left", p)

    async def _announce(self, room_id: str) -> None:
        local = [self._public(p) for p in self.rooms.get(room_id, [])]
        if local:
            await realtime_bus.publish(room_id, "announce", {"participants": local})

    async def _presence_local(self, room_id: str, event: str, p: Dict) -> None:
        await self._deliver_local(room_id, {
            "type": "presence",
            "event": event,
            "conn_id": p["conn_id"],
            "user_id": p["user_id"],
            "full_name": p["full_name"],
            "role": p["role"],
            "participants": self.list_participants(room_id),
        })

    # ------------------------------------------------------------- remote side
    def _learn_remote(self, room_id: str, p: Dict, instance: str) -> bool:
        """Record a participant from another instance; True if it was new."""
        room = self.remote[room_id]
        known = p["conn_id"] in room
        room[p["conn_id"]] = {**p, "instance": instance, "seen": time.time()}
        return not known

    async def _on_remote(self, kind: str, env: dict) -> None:
        room_id = env["room"]
        data = env.get("data") or {}
        origin = env.get("origin", "")
        if room_id not in self.rooms:
            return  # no local sockets in this room
        if kind == "join":
            p = data["participant"]
            if self._learn_remote(room_id, p, origin):
                await self._presence_local(room_id, "joined", p)
            await self._announce(room_id)  # let the newcomer's instance learn our sockets
        elif kind == "announce":
            for p in data.get("participants", []):
                if self._learn_remote(room_id, p, origin):
                    await self._presence_local(room_id, "joined", p)
        elif kind == "leave":
            p = self.remote[room_id].pop(data.get("conn_id", ""), None)
            if p:
                await self._presence_local(room_id, "left", p)
        elif kind == "state":
            p = self.remote[room_id].get(data.get("conn_id", ""))
            if p:
                p["media_state"] = data.get("media_state", {})
                p["seen"] = time.time()
        elif kind == "broadcast":
            await self._deliver_local(room_id, data["message"], exclude_conn=data.get("exclude_conn"))
        elif kind == "direct":
            await self._deliver_local(room_id, data["message"], target_conn=data.get("target_conn"),
                                      target_user=data.get("target_user"), exclude_conn=data.get("exclude_conn"))

    # ------------------------------------------------------------------ public
    async def connect(self, room_id: str, websocket: WebSocket, user_id: str, full_name: str, role: str) -> str:
        await websocket.accept()
        # id(websocket) can be reused after garbage collection, which mixed up
        # reconnecting peers; a UUID is unique per connection.
        conn_id = uuid.uuid4().hex
        entry = {
            "ws": websocket,
            "conn_id": conn_id,
            "user_id": user_id,
            "full_name": full_name,
            "role": role,
            "joined_at": time.time(),
            "media_state": dict(_DEFAULT_MEDIA),
        }
        first_local = not self.rooms.get(room_id)
        self.rooms[room_id].append(entry)
        if first_local:
            await realtime_bus.subscribe(room_id)
        self._ensure_announcer()
        await realtime_bus.publish(room_id, "join", {"participant": self._public(entry)})
        await self._presence_local(room_id, "joined", entry)
        return conn_id

    def disconnect(self, room_id: str, websocket: WebSocket):
        if room_id not in self.rooms:
            return
        leaving = [p for p in self.rooms[room_id] if p["ws"] is websocket]
        self.rooms[room_id] = [p for p in self.rooms[room_id] if p["ws"] is not websocket]
        empty = not self.rooms[room_id]
        if empty:
            self.rooms.pop(room_id, None)
            self.remote.pop(room_id, None)
        if realtime_bus.enabled:
            for p in leaving:
                self._spawn(realtime_bus.publish(room_id, "leave", {"conn_id": p["conn_id"]}))
            if empty:
                self._spawn(realtime_bus.unsubscribe(room_id))

    async def notify_left(self, room_id: str, conn_id: str, user_id: str, full_name: str, role: str) -> None:
        """Tell this instance's sockets someone left (other instances get the bus 'leave')."""
        await self._presence_local(room_id, "left", {"conn_id": conn_id, "user_id": user_id, "full_name": full_name, "role": role})

    def update_media_state(self, room_id: str, websocket: WebSocket, state: dict):
        for p in self.rooms.get(room_id, []):
            if p["ws"] is websocket:
                cur = p.setdefault("media_state", {})
                for key in ("webcam_on", "mic_on", "screen_on", "fullscreen"):
                    if key in state:
                        cur[key] = bool(state[key])
                if "face_count" in state:
                    cur["face_count"] = int(state["face_count"])
                if "face_state" in state:
                    cur["face_state"] = str(state["face_state"])
                if realtime_bus.enabled:
                    self._spawn(realtime_bus.publish(room_id, "state", {"conn_id": p["conn_id"], "media_state": dict(cur)}))
                return dict(cur)
        return {}

    def list_participants(self, room_id: str) -> List[Dict]:
        self._expire_remote(room_id)
        everyone = [self._public(p) for p in self.rooms.get(room_id, [])]
        local_ids = {p["conn_id"] for p in everyone}
        everyone += [
            {
                "conn_id": p["conn_id"],
                "user_id": p["user_id"],
                "full_name": p["full_name"],
                "role": p["role"],
                "media_state": p.get("media_state", {}),
                "joined_at": p.get("joined_at", 0),
            }
            for c, p in self.remote.get(room_id, {}).items()
            if c not in local_ids
        ]
        # A student has one live exam session: if a reconnect left an older socket
        # announced (its instance was killed), keep only the newest one.
        everyone.sort(key=lambda p: p.get("joined_at", 0), reverse=True)
        seen_students = set()
        result = []
        for p in everyone:
            if p["role"] == "student":
                if p["user_id"] in seen_students:
                    continue
                seen_students.add(p["user_id"])
            result.append({k: p[k] for k in ("conn_id", "user_id", "full_name", "role", "media_state")})
        return result

    def room_snapshot(self, room_id: str) -> Dict:
        participants = self.list_participants(room_id)
        students = [p for p in participants if p["role"] == "student"]
        examiners = [p for p in participants if p["role"] in ("recruiter", "admin")]
        student_media = students[0]["media_state"] if students else {}
        return {
            "student_online": len(students) > 0,
            "examiner_online": len(examiners) > 0,
            "participant_count": len(participants),
            "webcam_on": bool(student_media.get("webcam_on")),
            "mic_on": bool(student_media.get("mic_on")),
            "screen_on": bool(student_media.get("screen_on")),
            "fullscreen": bool(student_media.get("fullscreen")),
            "face_count": int(student_media.get("face_count", 0) or 0),
            "face_state": str(student_media.get("face_state", "init") or "init"),
        }

    async def send_to_user(self, room_id: str, target_user_id: str, message: dict, exclude: Optional[WebSocket] = None):
        exclude_conn = self._conn_of(room_id, exclude)
        await self._deliver_local(room_id, message, exclude_conn=exclude_conn, target_user=target_user_id)
        await realtime_bus.publish(room_id, "direct", {"message": message, "target_user": target_user_id, "exclude_conn": exclude_conn})

    async def send_to_connection_id(self, room_id: str, target_conn_id: str, message: dict, exclude: Optional[WebSocket] = None):
        exclude_conn = self._conn_of(room_id, exclude)
        if await self._deliver_local(room_id, message, exclude_conn=exclude_conn, target_conn=target_conn_id):
            return
        await realtime_bus.publish(room_id, "direct", {"message": message, "target_conn": target_conn_id, "exclude_conn": exclude_conn})

    async def broadcast(self, room_id: str, message: dict, exclude: Optional[WebSocket] = None):
        exclude_conn = self._conn_of(room_id, exclude)
        await self._deliver_local(room_id, message, exclude_conn=exclude_conn)
        if not realtime_bus.enabled:
            return
        if message.get("type") in ("screen_frame", "cam_frame"):
            # Large fallback frames: rate-limit and size-cap what crosses instances
            key = f"{room_id}:{message['type']}"
            now = time.time()
            if now - self._last_frame_relay.get(key, 0) < FRAME_RELAY_MIN_INTERVAL or len(str(message.get("data", ""))) > FRAME_RELAY_MAX_BYTES:
                return
            self._last_frame_relay[key] = now
        # Also reaches sockets on other instances, including broadcasts made from REST
        # endpoints (exam started/terminated) handled by an instance with no sockets.
        await realtime_bus.publish(room_id, "broadcast", {"message": message, "exclude_conn": exclude_conn})


ws_manager = InterviewConnectionManager()
