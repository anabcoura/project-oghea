from pathlib import Path
import time

import httpx

from app.core.config import settings
from app.models.models import AimContact, AimMessage

_last_unreachable_ts: float = 0.0
_UNREACHABLE_COOLDOWN_SEC = 25.0


def _resolve_llm_endpoint() -> str:
    base = settings.LLM_BASE_URL.strip().rstrip("/")
    if "host.docker.internal" in base and not Path("/.dockerenv").exists():
        base = base.replace("host.docker.internal", "127.0.0.1")
    return f"{base}/chat/completions"


async def generate_npc_reply(
    contact: AimContact,
    history: list[AimMessage],
    incoming_text: str,
) -> str:
    """
    Generate an in-character NPC reply using any OpenAI-compatible endpoint
    (Ollama locally or Azure AI Foundry / Groq / OpenRouter in production),
    falling back quickly to scripted responses if the LLM endpoint is offline.
    """
    global _last_unreachable_ts

    fallback_replies = contact.ai_replies or [
        "Recebi sua mensagem. Me de um minuto para checar isso."
    ]
    existing_npc_count = sum(1 for m in history if m.from_id == contact.id)
    fallback_text = fallback_replies[existing_npc_count % len(fallback_replies)]

    endpoint = _resolve_llm_endpoint()
    is_local_default = "127.0.0.1:11434" in endpoint or "localhost:11434" in endpoint
    if (
        is_local_default
        and (time.monotonic() - _last_unreachable_ts) < _UNREACHABLE_COOLDOWN_SEC
    ):
        return fallback_text

    system_prompt = contact.ai_system_prompt.strip() or (
        f"Voce interpreta {contact.name} ({contact.occupation}) no universo de RPG Oghea, "
        "no ano de 2004, conversando pelo AOL Instant Messenger (AIM). "
        "Responda em portugues, em no maximo 2 frases curtas, mantendo o personagem."
    )

    chat_messages: list[dict[str, str]] = [{"role": "system", "content": system_prompt}]
    for msg in history[-10:]:
        role = "assistant" if msg.from_id == contact.id else "user"
        chat_messages.append({"role": role, "content": msg.text})

    if not history or history[-1].text != incoming_text:
        chat_messages.append({"role": "user", "content": incoming_text})

    headers = {"Content-Type": "application/json"}
    if settings.LLM_API_KEY.strip():
        headers["Authorization"] = f"Bearer {settings.LLM_API_KEY.strip()}"

    timeout = httpx.Timeout(18.0, connect=1.2)

    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            response = await client.post(
                endpoint,
                headers=headers,
                json={
                    "model": settings.LLM_MODEL,
                    "messages": chat_messages,
                    "temperature": 0.7,
                    "max_tokens": 180,
                },
            )
            response.raise_for_status()
            data = response.json()
            content = (
                data.get("choices", [{}])[0]
                .get("message", {})
                .get("content", "")
                .strip()
            )
            return content or fallback_text
    except (httpx.ConnectError, httpx.ConnectTimeout):
        if is_local_default:
            _last_unreachable_ts = time.monotonic()
        return fallback_text
    except Exception:
        return fallback_text
