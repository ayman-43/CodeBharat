import json
from collections import defaultdict
from typing import Dict, List

from fastapi import WebSocket


class InterviewConnectionManager:
    """Manages authenticated WebSocket rooms for WebRTC signaling, live code sync, and chat."""

    def __init__(self):
        self.rooms: Dict[str, List[Dict]] = defaultdict(list)

    async def connect(self, room_id: str, websocket: WebSocket, user_id: str, full_name: str, role: str):
        await websocket.accept()
        self.rooms[room_id].append({
            "ws": websocket,
            "user_id": user_id,
            "full_name": full_name,
            "role": role,
        })
        await self.broadcast(
            room_id,
            {
                "type": "presence",
                "event": "joined",
                "user_id": user_id,
                "full_name": full_name,
                "role": role,
                "participants": self.list_participants(room_id),
            },
        )

    def disconnect(self, room_id: str, websocket: WebSocket):
        self.rooms[room_id] = [p for p in self.rooms[room_id] if p["ws"] is not websocket]
        if not self.rooms[room_id]:
            self.rooms.pop(room_id, None)

    def list_participants(self, room_id: str) -> List[Dict]:
        return [
            {"user_id": p["user_id"], "full_name": p["full_name"], "role": p["role"]}
            for p in self.rooms.get(room_id, [])
        ]

    async def broadcast(self, room_id: str, message: dict, exclude: WebSocket | None = None):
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
