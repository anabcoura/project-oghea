import time

from fastapi import WebSocket

from app.schemas.schemas import DiscordSessionSchema

MAX_CONNECTIONS_PER_USER = 6


class ConnectionManager:
    """Manages authenticated WebSocket connections and live AIM player presence."""

    def __init__(self) -> None:
        self.active_connections: dict[WebSocket, DiscordSessionSchema] = {}
        self.ws_contacts: dict[WebSocket, set[str]] = {}
        self.contact_last_seen: dict[str, float] = {}

    async def connect(self, websocket: WebSocket, session: DiscordSessionSchema) -> None:
        existing_for_user = [
            ws
            for ws, sess in list(self.active_connections.items())
            if sess.discordId == session.discordId
        ]
        if len(existing_for_user) >= MAX_CONNECTIONS_PER_USER:
            oldest = existing_for_user[0]
            self.disconnect(oldest)
            try:
                await oldest.close(code=1000)
            except Exception:
                pass

        await websocket.accept()
        self.active_connections[websocket] = session
        self.ws_contacts[websocket] = set()

    def disconnect(self, websocket: WebSocket) -> set[str]:
        """Remove a WebSocket and return bound contact IDs that have no other active socket."""
        self.active_connections.pop(websocket, None)
        bound = self.ws_contacts.pop(websocket, set())
        orphaned: set[str] = set()
        for cid in bound:
            if not self.has_active_ws_for_contact(cid):
                orphaned.add(cid)
        return orphaned

    def connections(self) -> list[tuple[WebSocket, DiscordSessionSchema]]:
        return list(self.active_connections.items())

    def touch_contact(self, contact_id: str) -> None:
        self.contact_last_seen[contact_id] = time.monotonic()

    def bind_contact(self, websocket: WebSocket, contact_id: str) -> None:
        if websocket in self.ws_contacts:
            self.ws_contacts[websocket].add(contact_id)
        self.touch_contact(contact_id)

    def unbind_contact(self, websocket: WebSocket, contact_id: str) -> None:
        if websocket in self.ws_contacts:
            self.ws_contacts[websocket].discard(contact_id)
        if not self.has_active_ws_for_contact(contact_id):
            self.contact_last_seen.pop(contact_id, None)

    def clear_contact(self, contact_id: str) -> None:
        for cset in self.ws_contacts.values():
            cset.discard(contact_id)
        self.contact_last_seen.pop(contact_id, None)

    def has_active_ws_for_contact(self, contact_id: str) -> bool:
        return any(
            contact_id in cset
            for ws, cset in self.ws_contacts.items()
            if ws in self.active_connections
        )

    def has_active_ws_for_discord(self, discord_id: str) -> bool:
        return any(
            sess.discordId == discord_id
            for sess in self.active_connections.values()
        )

    def is_contact_stale(self, contact_id: str, max_idle_seconds: float = 65.0) -> bool:
        last_seen = self.contact_last_seen.get(contact_id)
        if last_seen is None:
            return not self.has_active_ws_for_contact(contact_id)
        return (time.monotonic() - last_seen) > max_idle_seconds

    async def send_json_safe(self, websocket: WebSocket, payload: dict) -> None:
        try:
            await websocket.send_json(payload)
        except Exception:
            self.disconnect(websocket)


ws_manager = ConnectionManager()
