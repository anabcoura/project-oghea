from fastapi import WebSocket

from app.schemas.schemas import DiscordSessionSchema


class ConnectionManager:
    """Manages authenticated WebSocket connections for real-time AIM updates."""

    def __init__(self) -> None:
        self.active_connections: dict[WebSocket, DiscordSessionSchema] = {}

    async def connect(self, websocket: WebSocket, session: DiscordSessionSchema) -> None:
        await websocket.accept()
        self.active_connections[websocket] = session

    def disconnect(self, websocket: WebSocket) -> None:
        self.active_connections.pop(websocket, None)

    def connections(self) -> list[tuple[WebSocket, DiscordSessionSchema]]:
        return list(self.active_connections.items())

    async def send_json_safe(self, websocket: WebSocket, payload: dict) -> None:
        try:
            await websocket.send_json(payload)
        except Exception:
            self.disconnect(websocket)


ws_manager = ConnectionManager()
