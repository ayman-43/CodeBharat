import json
import uuid
from collections import defaultdict
from typing import Dict, List, Optional

from fastapi import WebSocket


class InterviewConnectionManager:
    """Manages authenticated WebSocket rooms for dual-channel WebRTC signaling
    (webcam + screen share), live monitoring state, live code sync, and chat."""

    def __init__(self):
        self.rooms: Dict[str, List[Dict]] = defaultdict(list)

    async def connect(self, room_id: str, websocket: WebSocket, user_id: str, full_name: str, role: str) -> str:
        await websocket.accept()
        # id(websocket) can be reused after garbage collection, which mixed up
        # reconnecting peers; a UUID is unique per connection.
        conn_id = uuid.uuid4().hex
        self.rooms[room_id].append({
            "ws": websocket,
            "conn_id": conn_id,
            "user_id": user_id,
            "full_name": full_name,
            "role": role,
            "media_state": {
                "webcam_on": False,
                "mic_on": False,
                "screen_on": False,
                "fullscreen": False,
                "face_count": 0,
                "face_state": "init",
            },
        })
        await self.broadcast(
            room_id,
            {
                "type": "presence",
                "event": "joined",
                "conn_id": conn_id,
                "user_id": user_id,
                "full_name": full_name,
                "role": role,
                "participants": self.list_participants(room_id),
            },
        )
        return conn_id

    def disconnect(self, room_id: str, websocket: WebSocket):
        if room_id not in self.rooms:
            return
        self.rooms[room_id] = [p for p in self.rooms[room_id] if p["ws"] is not websocket]
        if not self.rooms[room_id]:
            self.rooms.pop(room_id, None)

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
                return dict(cur)
        return {}

    def list_participants(self, room_id: str) -> List[Dict]:
        return [
            {
                "conn_id": p.get("conn_id", str(id(p["ws"]))),
                "user_id": p["user_id"],
                "full_name": p["full_name"],
                "role": p["role"],
                "media_state": p.get("media_state", {}),
            }
            for p in self.rooms.get(room_id, [])
        ]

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
        payload = json.dumps(message)
        dead = []
        for p in self.rooms.get(room_id, []):
            if p["user_id"] != target_user_id or p["ws"] is exclude:
                continue
            try:
                await p["ws"].send_text(payload)
            except Exception:
                dead.append(p["ws"])
        for ws in dead:
            self.disconnect(room_id, ws)

    async def send_to_connection_id(self, room_id: str, target_conn_id: str, message: dict, exclude: Optional[WebSocket] = None):
        payload = json.dumps(message)
        dead = []
        for p in self.rooms.get(room_id, []):
            if p.get("conn_id") != target_conn_id or p["ws"] is exclude:
                continue
            try:
                await p["ws"].send_text(payload)
            except Exception:
                dead.append(p["ws"])
        for ws in dead:
            self.disconnect(room_id, ws)

    async def broadcast(self, room_id: str, message: dict, exclude: Optional[WebSocket] = None):
        payload = json.dumps(message)
        dead = []
        for p in self.rooms.get(room_id, []):
            if p["ws"] is exclude:
                continue
            try:
                await p["ws"].send_text(payload)
            except Exception:
                dead.append(p["ws"])
        for ws in dead:
            self.disconnect(room_id, ws)


ws_manager = InterviewConnectionManager()
