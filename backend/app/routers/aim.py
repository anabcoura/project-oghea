import asyncio
import json
import time
import uuid
from datetime import datetime, timezone

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
    Request,
    WebSocket,
    WebSocketDisconnect,
)
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.core.database import SessionLocal, get_db
from app.core.screen_names import (
    normalize_screen_name,
    sanitize_master_screen_name,
    validate_player_screen_name,
)
from app.core.security import (
    COOKIE_NAME,
    decode_session_token,
    enforce_rate_limit,
    get_current_session,
    hash_password,
    is_valid_ws_origin,
    rate_limiter,
    require_master,
    verify_password,
)
from app.models.models import AimContact, AimMessage, XpAccount
from app.schemas.schemas import (
    AimBuddyActionResponse,
    AimBuddyAddRequest,
    AimBuddyRemoveRequest,
    AimProfileUpdateRequest,
    AimRegisterRequest,
    AimSendMessageRequest,
    AimSignInRequest,
    AimSignInResponse,
    AimSignOutRequest,
    AimStateResponse,
    AimWarnRequest,
    AolContactSchema,
    AolMessageSchema,
    AolTextStyleSchema,
    DiscordSessionSchema,
    NpcCreateRequest,
    NpcUpdateRequest,
)
from app.services.llm_service import generate_npc_reply
from app.services.ws_manager import ws_manager

router = APIRouter(tags=["aim"])


DUMMY_PASSWORD_HASH = hash_password("oghea-timing-guard-placeholder")
WS_DISCONNECT_GRACE_SEC = 5.0
PRESENCE_IDLE_TIMEOUT_SEC = 65.0
_last_msg_by_warned_sender: dict[str, float] = {}


def format_time_now() -> str:
    return datetime.now(timezone.utc).strftime("%H:%M:%S")


def reset_stale_player_presence(db: Session) -> int:
    """Reset any persisted 'online'/'away' non-NPC player contacts to 'offline' on server boot."""
    stale_players = (
        db.query(AimContact)
        .filter(
            AimContact.is_npc.is_(False),
            AimContact.status != "offline",
        )
        .all()
    )
    for player in stale_players:
        player.status = "offline"
        ws_manager.clear_contact(player.id)
    if stale_players:
        db.commit()
    return len(stale_players)


async def sweep_stale_player_presence() -> None:
    """Mark non-NPC player contacts offline if they have no active WebSocket/heartbeat."""
    with SessionLocal() as db:
        online_players = (
            db.query(AimContact)
            .filter(
                AimContact.is_npc.is_(False),
                AimContact.status != "offline",
            )
            .all()
        )
        changed = False
        for player in online_players:
            if ws_manager.is_contact_stale(
                player.id, max_idle_seconds=PRESENCE_IDLE_TIMEOUT_SEC
            ):
                player.status = "offline"
                ws_manager.clear_contact(player.id)
                changed = True
        if changed:
            db.commit()
            await broadcast_state_to_all(db)


def sign_out_player_contacts_for_session(
    db: Session,
    session: DiscordSessionSchema,
    contact_id: str | None = None,
) -> bool:
    """Immediately transition owned non-NPC AIM contact(s) to offline."""
    if session.role == "master":
        return False

    if contact_id:
        contact = assert_can_act_as(db, session, contact_id)
        targets = [contact] if not contact.is_npc else []
    else:
        owned_ids = get_owned_contact_ids(db, session)
        if not owned_ids:
            return False
        targets = (
            db.query(AimContact)
            .filter(
                AimContact.id.in_(owned_ids),
                AimContact.is_npc.is_(False),
            )
            .all()
        )

    changed = False
    for target in targets:
        ws_manager.clear_contact(target.id)
        if target.status != "offline":
            target.status = "offline"
            changed = True

    if changed:
        db.commit()
        schedule_state_broadcast()
    return changed


async def _delayed_ws_disconnect_cleanup(
    discord_id: str,
    orphaned_contact_ids: set[str],
) -> None:
    """After a brief reconnect grace window, mark disconnected player AIM contacts offline."""
    await asyncio.sleep(WS_DISCONNECT_GRACE_SEC)
    with SessionLocal() as db:
        xp_ids = [
            row[0]
            for row in db.query(XpAccount.id)
            .filter(
                XpAccount.owner_discord_id == discord_id,
                XpAccount.role == "player",
            )
            .all()
        ]
        candidate_ids = set(orphaned_contact_ids)
        if xp_ids and not ws_manager.has_active_ws_for_discord(discord_id):
            owned_rows = (
                db.query(AimContact.id)
                .filter(
                    AimContact.is_npc.is_(False),
                    or_(
                        AimContact.id.in_(xp_ids),
                        AimContact.owner_user_id.in_(xp_ids),
                    ),
                )
                .all()
            )
            candidate_ids.update(r[0] for r in owned_rows)

        if not candidate_ids:
            return

        contacts = (
            db.query(AimContact)
            .filter(
                AimContact.id.in_(candidate_ids),
                AimContact.is_npc.is_(False),
            )
            .all()
        )
        changed = False
        for c in contacts:
            if ws_manager.has_active_ws_for_contact(c.id):
                continue
            if ws_manager.has_active_ws_for_discord(discord_id) and c.id not in orphaned_contact_ids:
                continue
            ws_manager.clear_contact(c.id)
            if c.status != "offline":
                c.status = "offline"
                changed = True

        if changed:
            db.commit()
            await broadcast_state_to_all(db)


def contact_to_schema(
    c: AimContact,
    include_master_fields: bool = False,
    include_owner_fields: bool = False,
    is_blocked_by_viewer: bool = False,
) -> AolContactSchema:
    raw_style = c.profile_style or {}
    show_owner = include_master_fields or include_owner_fields
    return AolContactSchema(
        id=c.id,
        ownerUserId=c.owner_user_id if show_owner else None,
        name=c.name,
        screenName=c.screen_name,
        category=c.category,
        status=c.status,  # type: ignore[arg-type]
        isNpc=c.is_npc,
        isPublic=bool(c.is_public),
        isStarter=bool(c.is_starter),
        avatar=c.avatar,
        location=c.location,
        occupation=c.occupation,
        memberSince=c.member_since,
        awayMessage=c.away_message,
        bio=c.bio,
        warnLevel=c.warn_level,
        blocked=is_blocked_by_viewer,
        buddyIds=list(c.buddy_ids or []) if show_owner else [],
        profileStyle=AolTextStyleSchema(**raw_style)
        if raw_style
        else AolTextStyleSchema(),
        aiEnabled=c.ai_enabled if include_master_fields else False,
        aiSystemPrompt=(c.ai_system_prompt or "") if include_master_fields else "",
        aiReplies=list(c.ai_replies or []) if include_master_fields else [],
        aiWarnReactions=list(c.ai_warn_reactions or []) if include_master_fields else [],
    )


def is_message_visible_to(m: AimMessage, viewer_ids: set[str]) -> bool:
    """Return True if at least one owned participant of the message has not hidden it."""
    involved_owned = {m.from_id, m.to_id} & viewer_ids
    if not involved_owned:
        return False
    hidden_set = set(m.deleted_for or [])
    return any(uid not in hidden_set for uid in involved_owned)


def message_to_schema(m: AimMessage) -> AolMessageSchema:
    return AolMessageSchema(
        id=m.id,
        fromId=m.from_id,
        fromName=m.from_name,
        toId=m.to_id,
        text=m.text,
        timestamp=m.timestamp,
        style=AolTextStyleSchema(**m.style) if m.style else None,
    )


def get_owned_contact_ids(db: Session, session: DiscordSessionSchema) -> set[str]:
    """Return all AIM contact IDs that the authenticated Discord session may act as."""
    if session.role == "master":
        return {
            row[0]
            for row in db.query(AimContact.id).filter(AimContact.is_npc.is_(True)).all()
        }

    xp_ids = [
        row[0]
        for row in db.query(XpAccount.id)
        .filter(
            XpAccount.owner_discord_id == session.discordId,
            XpAccount.role == "player",
        )
        .all()
    ]
    if not xp_ids:
        return set()

    return {
        row[0]
        for row in db.query(AimContact.id)
        .filter(
            AimContact.is_npc.is_(False),
            or_(AimContact.id.in_(xp_ids), AimContact.owner_user_id.in_(xp_ids)),
        )
        .all()
    }


def get_public_npc_ids(db: Session) -> set[str]:
    """NPCs visible to every player, even when not explicitly added to a buddy list."""
    return {
        row[0]
        for row in db.query(AimContact.id)
        .filter(
            AimContact.is_npc.is_(True),
            AimContact.is_public.is_(True),
        )
        .all()
    }


def get_starter_npc_ids(db: Session) -> list[str]:
    """NPCs automatically added to new players' initial buddy list."""
    return [
        row[0]
        for row in db.query(AimContact.id)
        .filter(
            AimContact.is_npc.is_(True),
            AimContact.is_starter.is_(True),
        )
        .order_by(AimContact.id.asc())
        .all()
    ]


def assert_can_act_as(
    db: Session,
    session: DiscordSessionSchema,
    contact_id: str,
) -> AimContact:
    """Verify the authenticated session owns (or as Master controls) the target AIM contact."""
    contact = db.query(AimContact).filter(AimContact.id == contact_id).first()
    if not contact:
        raise HTTPException(status_code=404, detail="Contato AIM nao encontrado.")

    if session.role == "master":
        if not contact.is_npc:
            raise HTTPException(
                status_code=403,
                detail="O Mestre pode agir apenas atraves de NPCs.",
            )
        return contact

    if contact.id not in get_owned_contact_ids(db, session):
        raise HTTPException(
            status_code=403,
            detail="Voce nao tem permissao para agir por esta conta AIM.",
        )
    return contact


def build_state_for_session(db: Session, session: DiscordSessionSchema) -> AimStateResponse:
    """Build an AIM state view strictly scoped to the authenticated session."""
    if session.role == "master":
        contacts = db.query(AimContact).all()
        npc_contacts = [c for c in contacts if c.is_npc]
        npc_ids = {c.id for c in npc_contacts}
        viewer_blocked_ids = {
            bid for npc in npc_contacts for bid in (npc.blocked_ids or [])
        }
        raw_messages = (
            db.query(AimMessage)
            .filter(or_(AimMessage.from_id.in_(npc_ids), AimMessage.to_id.in_(npc_ids)))
            .order_by(AimMessage.created_at.asc())
            .all()
            if npc_ids
            else []
        )
        messages = [m for m in raw_messages if is_message_visible_to(m, npc_ids)]
        return AimStateResponse(
            contacts=[
                contact_to_schema(
                    c,
                    include_master_fields=True,
                    include_owner_fields=True,
                    is_blocked_by_viewer=(c.id in viewer_blocked_ids),
                )
                for c in contacts
            ],
            messages=[message_to_schema(m) for m in messages],
        )

    owned_ids = get_owned_contact_ids(db, session)
    raw_messages = (
        db.query(AimMessage)
        .filter(or_(AimMessage.from_id.in_(owned_ids), AimMessage.to_id.in_(owned_ids)))
        .order_by(AimMessage.created_at.asc())
        .all()
        if owned_ids
        else []
    )
    messages = [m for m in raw_messages if is_message_visible_to(m, owned_ids)]

    visible_ids: set[str] = set(owned_ids) | get_public_npc_ids(db)
    viewer_blocked_ids: set[str] = set()
    if owned_ids:
        owned_contacts = (
            db.query(AimContact).filter(AimContact.id.in_(owned_ids)).all()
        )
        for oc in owned_contacts:
            visible_ids.update(oc.buddy_ids or [])
            viewer_blocked_ids.update(oc.blocked_ids or [])

    for msg in messages:
        visible_ids.add(msg.from_id)
        visible_ids.add(msg.to_id)

    contacts = db.query(AimContact).filter(AimContact.id.in_(visible_ids)).all()
    return AimStateResponse(
        contacts=[
            contact_to_schema(
                c,
                include_master_fields=False,
                include_owner_fields=(c.id in owned_ids),
                is_blocked_by_viewer=(c.id in viewer_blocked_ids),
            )
            for c in contacts
        ],
        messages=[message_to_schema(m) for m in messages],
    )


async def broadcast_state_to_all(db: Session) -> None:
    """Push per-session scoped AIM state updates using a single batched query snapshot."""
    conns = ws_manager.connections()
    if not conns:
        return

    all_contacts = db.query(AimContact).all()
    all_messages = db.query(AimMessage).order_by(AimMessage.created_at.asc()).all()
    all_xp = (
        db.query(XpAccount.id, XpAccount.owner_discord_id)
        .filter(XpAccount.role == "player")
        .all()
    )

    xp_by_discord: dict[str, set[str]] = {}
    for xp_id, owner_did in all_xp:
        xp_by_discord.setdefault(owner_did, set()).add(xp_id)

    npc_contacts = [c for c in all_contacts if c.is_npc]
    npc_ids = {c.id for c in npc_contacts}
    public_npc_ids = {c.id for c in npc_contacts if c.is_public}
    master_blocked_ids = {
        bid for npc in npc_contacts for bid in (npc.blocked_ids or [])
    }

    for ws, session in conns:
        if session.role == "master":
            scoped_msgs = [
                message_to_schema(m).model_dump()
                for m in all_messages
                if (m.from_id in npc_ids or m.to_id in npc_ids)
                and is_message_visible_to(m, npc_ids)
            ]
            scoped_contacts = [
                contact_to_schema(
                    c,
                    include_master_fields=True,
                    include_owner_fields=True,
                    is_blocked_by_viewer=(c.id in master_blocked_ids),
                ).model_dump()
                for c in all_contacts
            ]
        else:
            xp_ids = xp_by_discord.get(session.discordId, set())
            owned_contacts = [
                c
                for c in all_contacts
                if not c.is_npc
                and (c.id in xp_ids or (c.owner_user_id and c.owner_user_id in xp_ids))
            ]
            owned_ids = {c.id for c in owned_contacts}
            filtered_msgs = [
                m
                for m in all_messages
                if (m.from_id in owned_ids or m.to_id in owned_ids)
                and is_message_visible_to(m, owned_ids)
            ]
            visible_ids: set[str] = set(owned_ids) | public_npc_ids
            viewer_blocked: set[str] = set()
            for oc in owned_contacts:
                visible_ids.update(oc.buddy_ids or [])
                viewer_blocked.update(oc.blocked_ids or [])
            for m in filtered_msgs:
                visible_ids.add(m.from_id)
                visible_ids.add(m.to_id)

            scoped_msgs = [message_to_schema(m).model_dump() for m in filtered_msgs]
            scoped_contacts = [
                contact_to_schema(
                    c,
                    include_master_fields=False,
                    include_owner_fields=(c.id in owned_ids),
                    is_blocked_by_viewer=(c.id in viewer_blocked),
                ).model_dump()
                for c in all_contacts
                if c.id in visible_ids
            ]

        await ws_manager.send_json_safe(
            ws,
            {
                "type": "SYNC_AOL_STATE",
                "contacts": scoped_contacts,
                "messages": scoped_msgs,
            },
        )


async def _broadcast_state_bg() -> None:
    if not ws_manager.connections():
        return
    with SessionLocal() as bg_db:
        await broadcast_state_to_all(bg_db)


def schedule_state_broadcast() -> None:
    """Fire-and-forget WebSocket state broadcast so HTTP responses return immediately."""
    if ws_manager.connections():
        asyncio.create_task(_broadcast_state_bg())


async def broadcast_typing(
    db: Session,
    contact_id: str,
    target_id: str,
    is_typing: bool,
) -> None:
    """Notify only the Master and the target conversation owner when an NPC is typing."""
    payload = {
        "type": "SYNC_AOL_TYPING",
        "contactId": contact_id,
        "isTyping": is_typing,
    }
    for ws, session in ws_manager.connections():
        if session.role == "master" or target_id in get_owned_contact_ids(db, session):
            await ws_manager.send_json_safe(ws, payload)


async def run_npc_ai_reply_task(npc_id: str, player_id: str, incoming_text: str) -> None:
    """Background task generating an LLM response for an NPC and broadcasting it."""
    started = time.monotonic()
    with SessionLocal() as db:
        await broadcast_typing(db, npc_id, player_id, True)
    try:
        with SessionLocal() as db:
            npc = db.query(AimContact).filter(AimContact.id == npc_id).first()
            if not npc or not npc.ai_enabled or npc.status == "offline" or npc.warn_level >= 100:
                return

            history = (
                db.query(AimMessage)
                .filter(
                    or_(
                        (AimMessage.from_id == npc_id) & (AimMessage.to_id == player_id),
                        (AimMessage.from_id == player_id) & (AimMessage.to_id == npc_id),
                    )
                )
                .order_by(AimMessage.created_at.asc())
                .all()
            )
            reply_text = await generate_npc_reply(npc, history, incoming_text)

            elapsed = time.monotonic() - started
            if elapsed < 0.7:
                await asyncio.sleep(0.7 - elapsed)

            npc_style = npc.profile_style or {}
            reply_msg = AimMessage(
                id=f"msg-{int(time.time() * 1000)}-ai-{uuid.uuid4().hex[:4]}",
                from_id=npc.id,
                from_name=npc.name,
                to_id=player_id,
                text=reply_text,
                timestamp=format_time_now(),
                style={
                    "textColor": npc_style.get("textColor", "#111111"),
                    "bgColor": "transparent",
                    "fontFamily": npc_style.get("fontFamily", "Tahoma, sans-serif"),
                },
                deleted_for=[],
            )
            db.add(reply_msg)
            db.commit()
            await broadcast_state_to_all(db)
    finally:
        with SessionLocal() as db:
            await broadcast_typing(db, npc_id, player_id, False)


async def run_npc_warn_retaliation_task(
    npc_id: str, player_id: str, anonymous: bool
) -> None:
    """Background task for NPC reaction and Warn War retaliation."""
    await asyncio.sleep(1.1)
    with SessionLocal() as db:
        npc = db.query(AimContact).filter(AimContact.id == npc_id).first()
        player = db.query(AimContact).filter(AimContact.id == player_id).first()
        if not npc or not player or not npc.ai_enabled or npc.warn_level >= 100:
            return

        reactions = npc.ai_warn_reactions or [
            "Ta me dando Warn por que?! Toma um Warn de volta!"
        ]
        idx = max(0, (npc.warn_level // 20) - 1) % len(reactions)
        npc_style = npc.profile_style or {}

        angry_msg = AimMessage(
            id=f"msg-{int(time.time() * 1000)}-angry-{uuid.uuid4().hex[:4]}",
            from_id=npc.id,
            from_name=npc.name,
            to_id=player_id,
            text=reactions[idx],
            timestamp=format_time_now(),
            style={
                "textColor": "#990000",
                "bgColor": "transparent",
                "fontFamily": npc_style.get("fontFamily", "Tahoma, sans-serif"),
                "bold": True,
            },
        )
        db.add(angry_msg)

        if not anonymous:
            player.warn_level = min(100, (player.warn_level or 0) + 20)
            penalty_note = (
                " [ACCOUNT SILENCED AT 100%]"
                if player.warn_level >= 100
                else f" [Rate Limit Active: {(player.warn_level + 14) // 15}s delay]"
                if player.warn_level >= 30
                else ""
            )
            retaliation_sys = AimMessage(
                id=f"msg-{int(time.time() * 1000)}-warn-{uuid.uuid4().hex[:4]}",
                from_id=npc.id,
                from_name="AIM System",
                to_id=player.id,
                text=f"{npc.name} warned {player.name} (+20%)! Warning Level is now {player.warn_level}%.{penalty_note}",
                timestamp=format_time_now(),
                style={
                    "textColor": "#cc0000",
                    "bgColor": "#fff0f0",
                    "fontFamily": "Tahoma, sans-serif",
                    "bold": True,
                },
            )
            db.add(retaliation_sys)

        db.commit()
        await broadcast_state_to_all(db)


@router.get("/api/aim/state", response_model=AimStateResponse)
def get_aim_state(
    session: DiscordSessionSchema = Depends(get_current_session),
    db: Session = Depends(get_db),
) -> AimStateResponse:
    """Return AIM contacts and messages scoped strictly to the authenticated session."""
    return build_state_for_session(db, session)


@router.post("/api/aim/sign-in", response_model=AimSignInResponse)
async def aim_sign_in(
    request: Request,
    payload: AimSignInRequest,
    session: DiscordSessionSchema = Depends(get_current_session),
    db: Session = Depends(get_db),
) -> AimSignInResponse:
    enforce_rate_limit(
        request,
        "aim_signin",
        max_requests=10,
        window_seconds=60,
        subject=session.discordId,
    )
    raw_name = payload.screenName.strip().lower()
    normalized = normalize_screen_name(payload.screenName)
    contacts = db.query(AimContact).filter(AimContact.is_npc.is_(False)).all()
    found = next(
        (
            c
            for c in contacts
            if c.screen_name.lower() in {raw_name, normalized}
            or c.name.lower() == raw_name
        ),
        None,
    )
    if not found:
        verify_password(payload.password, DUMMY_PASSWORD_HASH)
        return AimSignInResponse(
            ok=False,
            error="Screen Name nao encontrado. Clique em 'Get a Screen Name' para criar sua conta no AIM.",
        )

    if found.id not in get_owned_contact_ids(db, session):
        verify_password(payload.password, DUMMY_PASSWORD_HASH)
        return AimSignInResponse(
            ok=False,
            error="Este Screen Name pertence a outra conta.",
        )

    if not verify_password(payload.password, found.password):
        return AimSignInResponse(
            ok=False,
            error="Senha incorreta para este Screen Name.",
        )

    found.status = "online"
    ws_manager.touch_contact(found.id)
    db.commit()
    db.refresh(found)
    schedule_state_broadcast()
    return AimSignInResponse(
        ok=True,
        contact=contact_to_schema(
            found,
            include_master_fields=(session.role == "master"),
            include_owner_fields=True,
        ),
    )


@router.post("/api/aim/sign-out")
async def aim_sign_out(
    request: Request,
    payload: AimSignOutRequest,
    session: DiscordSessionSchema = Depends(get_current_session),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    enforce_rate_limit(
        request,
        "aim_signout",
        max_requests=30,
        window_seconds=60,
        subject=session.discordId,
    )
    sign_out_player_contacts_for_session(db, session, payload.contactId)
    return {"ok": True}


@router.post("/api/aim/register", response_model=AimSignInResponse)
async def aim_register(
    request: Request,
    payload: AimRegisterRequest,
    session: DiscordSessionSchema = Depends(get_current_session),
    db: Session = Depends(get_db),
) -> AimSignInResponse:
    enforce_rate_limit(
        request,
        "aim_register",
        max_requests=5,
        window_seconds=60,
        subject=session.discordId,
    )
    xp_account = (
        db.query(XpAccount)
        .filter(
            XpAccount.id == payload.ownerUserId,
            XpAccount.owner_discord_id == session.discordId,
            XpAccount.role == "player",
        )
        .first()
    )
    if not xp_account:
        raise HTTPException(
            status_code=403,
            detail="Conta de personagem invalida para esta sessao.",
        )

    already_registered = (
        db.query(AimContact).filter(AimContact.id == payload.ownerUserId).first()
    )
    if already_registered:
        return AimSignInResponse(
            ok=False,
            error="Este personagem ja possui uma conta AIM.",
        )

    clean_sn, screen_name_error = validate_player_screen_name(payload.screenName)
    if screen_name_error:
        return AimSignInResponse(ok=False, error=screen_name_error)

    exists = (
        db.query(AimContact)
        .filter(AimContact.screen_name.ilike(clean_sn))
        .first()
    )
    if exists:
        return AimSignInResponse(
            ok=False,
            error=f'O Screen Name "{clean_sn}" ja esta em uso. Escolha outro.',
        )

    allowed_initial_npc_ids = get_public_npc_ids(db) | set(get_starter_npc_ids(db))
    filtered_requested_buddies = [
        bid
        for bid in dict.fromkeys(payload.initialBuddyIds)
        if bid in allowed_initial_npc_ids
    ]
    initial_buddies = (
        filtered_requested_buddies
        if len(filtered_requested_buddies) > 0
        else get_starter_npc_ids(db)
    )
    new_contact = AimContact(
        id=payload.ownerUserId,
        owner_user_id=payload.ownerUserId,
        name=payload.name.strip() or clean_sn,
        screen_name=clean_sn,
        password=hash_password(payload.password.strip()),
        category="Jogadores",
        status="online",
        is_npc=False,
        avatar=payload.avatar or "/xp/avatars/chess.png",
        location=payload.location.strip() or "Oghea",
        occupation=payload.occupation.strip() or "Novo Usuario AIM",
        member_since="Novembro de 2004",
        away_message=payload.awayMessage.strip() or "Acabei de criar meu AIM!",
        bio=payload.bio.strip() or "Ola! Me adicione na sua Buddy List.",
        warn_level=0,
        blocked=False,
        buddy_ids=initial_buddies,
        profile_style=payload.profileStyle.model_dump(),
        ai_enabled=False,
        ai_system_prompt="",
        ai_replies=[],
        ai_warn_reactions=[],
    )
    db.add(new_contact)

    npcs = db.query(AimContact).filter(AimContact.is_npc.is_(True)).all()
    for npc in npcs:
        current_buddies = list(npc.buddy_ids or [])
        if new_contact.id not in current_buddies:
            npc.buddy_ids = [*current_buddies, new_contact.id]

    db.commit()
    db.refresh(new_contact)
    ws_manager.touch_contact(new_contact.id)
    schedule_state_broadcast()
    return AimSignInResponse(
        ok=True,
        contact=contact_to_schema(new_contact, include_owner_fields=True),
    )


@router.post("/api/aim/buddies/add", response_model=AimBuddyActionResponse)
async def aim_add_buddy(
    request: Request,
    payload: AimBuddyAddRequest,
    session: DiscordSessionSchema = Depends(get_current_session),
    db: Session = Depends(get_db),
) -> AimBuddyActionResponse:
    enforce_rate_limit(
        request,
        "aim_buddy_add",
        max_requests=20,
        window_seconds=60,
        subject=session.discordId,
    )
    owner = assert_can_act_as(db, session, payload.ownerContactId)

    clean = payload.targetScreenName.strip().lower()
    normalized = normalize_screen_name(payload.targetScreenName)
    if not clean:
        return AimBuddyActionResponse(ok=False, error="Digite um Screen Name valido.")

    all_contacts = db.query(AimContact).all()
    target = next(
        (
            c
            for c in all_contacts
            if c.screen_name.lower() in {clean, normalized}
            or (c.is_npc and c.is_public and c.name.lower() == clean)
        ),
        None,
    )
    if not target:
        return AimBuddyActionResponse(
            ok=False,
            error=f'Nenhum usuario encontrado com o Screen Name "{payload.targetScreenName}".',
        )
    if target.id == owner.id:
        return AimBuddyActionResponse(
            ok=False, error="Voce nao pode adicionar a si mesmo."
        )

    current_buddies = list(owner.buddy_ids or [])
    if target.id in current_buddies:
        return AimBuddyActionResponse(
            ok=False, error=f"{target.name} ja esta na sua Buddy List."
        )

    owner.buddy_ids = [*current_buddies, target.id]
    db.commit()
    schedule_state_broadcast()
    return AimBuddyActionResponse(
        ok=True, addedName=f"{target.name} ({target.screen_name})"
    )


@router.post("/api/aim/buddies/remove")
async def aim_remove_buddy(
    request: Request,
    payload: AimBuddyRemoveRequest,
    session: DiscordSessionSchema = Depends(get_current_session),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    enforce_rate_limit(
        request,
        "aim_buddy_remove",
        max_requests=30,
        window_seconds=60,
        subject=session.discordId,
    )
    owner = assert_can_act_as(db, session, payload.ownerContactId)
    owner.buddy_ids = [
        bid for bid in (owner.buddy_ids or []) if bid != payload.targetContactId
    ]
    db.commit()
    schedule_state_broadcast()
    return {"ok": True}


@router.patch("/api/aim/profile/{contact_id}")
async def aim_update_profile(
    contact_id: str,
    request: Request,
    payload: AimProfileUpdateRequest,
    session: DiscordSessionSchema = Depends(get_current_session),
    db: Session = Depends(get_db),
) -> AolContactSchema:
    enforce_rate_limit(
        request,
        "aim_profile_update",
        max_requests=20,
        window_seconds=60,
        subject=session.discordId,
    )
    contact = assert_can_act_as(db, session, contact_id)

    if payload.avatar is not None:
        contact.avatar = payload.avatar
        if not contact.is_npc and contact.owner_user_id:
            xp_acc = (
                db.query(XpAccount)
                .filter(XpAccount.id == contact.owner_user_id)
                .first()
            )
            if xp_acc:
                xp_acc.avatar = payload.avatar
    if payload.awayMessage is not None:
        contact.away_message = payload.awayMessage
    if payload.location is not None:
        contact.location = payload.location
    if payload.occupation is not None:
        contact.occupation = payload.occupation
    if payload.bio is not None:
        contact.bio = payload.bio
    if payload.status is not None:
        contact.status = payload.status
        if not contact.is_npc:
            if payload.status == "offline":
                ws_manager.clear_contact(contact.id)
            else:
                ws_manager.touch_contact(contact.id)
    if payload.profileStyle is not None:
        contact.profile_style = payload.profileStyle.model_dump()

    db.commit()
    db.refresh(contact)
    schedule_state_broadcast()
    return contact_to_schema(
        contact,
        include_master_fields=(session.role == "master"),
        include_owner_fields=True,
    )


@router.post("/api/aim/messages", response_model=AolMessageSchema)
async def aim_send_message(
    request: Request,
    payload: AimSendMessageRequest,
    session: DiscordSessionSchema = Depends(get_current_session),
    db: Session = Depends(get_db),
) -> AolMessageSchema:
    enforce_rate_limit(
        request,
        "aim_send_msg",
        max_requests=30,
        window_seconds=60,
        subject=session.discordId,
    )
    trimmed = payload.text.strip()
    if not trimmed:
        raise HTTPException(status_code=400, detail="Mensagem vazia.")

    sender = assert_can_act_as(db, session, payload.fromId)
    if sender.warn_level >= 100:
        raise HTTPException(
            status_code=429,
            detail="Conta silenciada por Warning Level em 100%.",
        )
    if sender.warn_level >= 30:
        required_delay = (sender.warn_level + 14) // 15
        now_mono = time.monotonic()
        last_sent = _last_msg_by_warned_sender.get(sender.id, 0.0)
        if now_mono - last_sent < required_delay:
            raise HTTPException(
                status_code=429,
                detail=f"Rate Limit ativo por Warning Level ({sender.warn_level}%): aguarde {required_delay}s.",
            )
        _last_msg_by_warned_sender[sender.id] = now_mono
    if not sender.is_npc:
        ws_manager.touch_contact(sender.id)

    target = db.query(AimContact).filter(AimContact.id == payload.toId).first()
    if not target:
        raise HTTPException(status_code=404, detail="Destinatario nao encontrado.")

    if target.id in (sender.blocked_ids or []) or sender.id in (target.blocked_ids or []):
        raise HTTPException(
            status_code=403,
            detail="Mensagem nao entregue: contato bloqueado.",
        )

    msg = AimMessage(
        id=f"msg-{int(time.time() * 1000)}-{uuid.uuid4().hex[:4]}",
        from_id=sender.id,
        from_name=sender.name,
        to_id=target.id,
        text=trimmed,
        timestamp=format_time_now(),
        style=payload.style.model_dump() if payload.style else None,
        deleted_for=[],
    )
    db.add(msg)
    db.commit()
    db.refresh(msg)
    schedule_state_broadcast()

    if (
        sender.id != target.id
        and target.is_npc
        and target.ai_enabled
        and target.status != "offline"
        and target.warn_level < 100
    ):
        try:
            rate_limiter.check(f"aim_llm:{session.discordId}", max_requests=12, window_seconds=60)
            asyncio.create_task(
                run_npc_ai_reply_task(target.id, sender.id, trimmed)
            )
        except HTTPException:
            # Skip external LLM call when per-user AI quota is exceeded
            pass

    return message_to_schema(msg)


@router.post("/api/aim/warn")
async def aim_warn_contact(
    request: Request,
    payload: AimWarnRequest,
    session: DiscordSessionSchema = Depends(get_current_session),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    enforce_rate_limit(
        request,
        "aim_warn",
        max_requests=10,
        window_seconds=60,
        subject=session.discordId,
    )
    sender = assert_can_act_as(db, session, payload.fromId)
    if sender.id == payload.targetId:
        raise HTTPException(
            status_code=400,
            detail="Voce nao pode enviar Warn para a propria conta.",
        )
    target = db.query(AimContact).filter(AimContact.id == payload.targetId).first()
    if not target:
        raise HTTPException(status_code=404, detail="Contato nao encontrado.")
    if target.status == "offline":
        raise HTTPException(
            status_code=400,
            detail="Nao e possivel enviar Warn para um contato offline.",
        )

    if session.role != "master":
        visible_for_sender = set(sender.buddy_ids or []) | get_public_npc_ids(db)
        has_conv = (
            db.query(AimMessage.id)
            .filter(
                or_(
                    (AimMessage.from_id == sender.id) & (AimMessage.to_id == target.id),
                    (AimMessage.from_id == target.id) & (AimMessage.to_id == sender.id),
                )
            )
            .first()
            is not None
        )
        if target.id not in visible_for_sender and not has_conv:
            raise HTTPException(
                status_code=403,
                detail="Voce nao tem permissao para enviar Warn a este contato.",
            )

    if target.id in (sender.blocked_ids or []) or sender.id in (target.blocked_ids or []):
        raise HTTPException(
            status_code=403,
            detail="Nao e possivel enviar Warn para um contato bloqueado.",
        )

    increment = 5 if payload.anonymous else 20
    target.warn_level = min(100, (target.warn_level or 0) + increment)
    warner_label = "An anonymous user" if payload.anonymous else sender.name
    penalty_note = (
        " [ACCOUNT SILENCED AT 100%]"
        if target.warn_level >= 100
        else f" [Rate Limit Active: {(target.warn_level + 14) // 15}s delay]"
        if target.warn_level >= 30
        else ""
    )

    warn_msg = AimMessage(
        id=f"msg-{int(time.time() * 1000)}-warn-{uuid.uuid4().hex[:4]}",
        from_id=sender.id,
        from_name="AIM System",
        to_id=target.id,
        text=f"{warner_label} warned {target.name} (+{increment}%)! Warning Level is now {target.warn_level}%.{penalty_note}",
        timestamp=format_time_now(),
        style={
            "textColor": "#cc0000",
            "bgColor": "#fff0f0",
            "fontFamily": "Tahoma, sans-serif",
            "bold": True,
        },
    )
    db.add(warn_msg)
    db.commit()
    schedule_state_broadcast()

    if target.is_npc and target.ai_enabled and target.status != "offline" and target.warn_level < 100:
        asyncio.create_task(
            run_npc_warn_retaliation_task(target.id, sender.id, payload.anonymous)
        )

    return {"ok": True}


@router.post("/api/aim/contacts/{contact_id}/toggle-online")
async def aim_toggle_online(
    contact_id: str,
    _master: DiscordSessionSchema = Depends(require_master),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    contact = db.query(AimContact).filter(AimContact.id == contact_id).first()
    if not contact:
        raise HTTPException(status_code=404, detail="Contato nao encontrado.")
    contact.status = "offline" if contact.status == "online" else "online"
    db.commit()
    schedule_state_broadcast()
    return {"ok": True}


@router.post("/api/aim/contacts/{contact_id}/toggle-ai")
async def aim_toggle_ai(
    contact_id: str,
    _master: DiscordSessionSchema = Depends(require_master),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    contact = db.query(AimContact).filter(AimContact.id == contact_id).first()
    if not contact:
        raise HTTPException(status_code=404, detail="Contato nao encontrado.")
    contact.ai_enabled = not contact.ai_enabled
    db.commit()
    schedule_state_broadcast()
    return {"ok": True}


@router.post("/api/aim/contacts/{contact_id}/reset-warn")
async def aim_reset_warn(
    contact_id: str,
    _master: DiscordSessionSchema = Depends(require_master),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    contact = db.query(AimContact).filter(AimContact.id == contact_id).first()
    if not contact:
        raise HTTPException(status_code=404, detail="Contato nao encontrado.")
    contact.warn_level = 0
    db.commit()
    schedule_state_broadcast()
    return {"ok": True}


@router.post("/api/aim/npcs", response_model=AimSignInResponse)
async def aim_create_npc(
    request: Request,
    payload: NpcCreateRequest,
    master: DiscordSessionSchema = Depends(require_master),
    db: Session = Depends(get_db),
) -> AimSignInResponse:
    """Create a new NPC AIM account (Master only, triggered via AIM Get-a-Screen-Name flow)."""
    enforce_rate_limit(
        request,
        "npc_create",
        max_requests=15,
        window_seconds=60,
        subject=master.discordId,
    )
    clean_sn = sanitize_master_screen_name(payload.screenName)
    if len(clean_sn) < 3:
        return AimSignInResponse(
            ok=False,
            error="Escolha um Screen Name com pelo menos 3 caracteres.",
        )

    exists = (
        db.query(AimContact)
        .filter(AimContact.screen_name.ilike(clean_sn))
        .first()
    )
    if exists:
        return AimSignInResponse(
            ok=False,
            error=f'O Screen Name "{clean_sn}" ja esta em uso. Escolha outro.',
        )

    npc_id = f"npc-{int(time.time() * 1000)}-{uuid.uuid4().hex[:4]}"
    clean_name = payload.name.strip() or clean_sn
    initial_buddies = list(dict.fromkeys(payload.initialBuddyIds))

    default_prompt = payload.aiSystemPrompt.strip() or (
        f"Voce e {clean_name} ({payload.occupation.strip() or 'Morador de Oghea'}) em Oghea no ano de 2004. "
        "Voce conversa pelo AOL Instant Messenger (AIM). Responda em portugues, em 1 a 3 frases curtas, mantendo o personagem."
    )
    default_replies = payload.aiReplies or [
        "Acabei de entrar no AIM. Ja te respondo com calma.",
        "Me conta melhor essa historia... quem mais sabe disso?",
    ]
    default_warn_reactions = payload.aiWarnReactions or [
        "Por que voce acabou de me dar um Warn no AIM?! Toma um de volta!",
        "Para de apertar Warn na minha conta!",
    ]

    new_npc = AimContact(
        id=npc_id,
        owner_user_id=None,
        name=clean_name,
        screen_name=clean_sn,
        password="",
        category=payload.category.strip() or "Contatos",
        status=payload.status,
        is_npc=True,
        is_public=payload.isPublic,
        is_starter=payload.isStarter,
        avatar=payload.avatar or "/xp/icons/676(32x32).png",
        location=payload.location.strip() or "Oghea",
        occupation=payload.occupation.strip() or "Morador de Oghea",
        member_since="Dezembro de 2004",
        away_message=payload.awayMessage.strip(),
        bio=payload.bio.strip(),
        warn_level=0,
        blocked=False,
        blocked_ids=[],
        buddy_ids=initial_buddies,
        profile_style=payload.profileStyle.model_dump(),
        ai_enabled=payload.aiEnabled,
        ai_system_prompt=default_prompt,
        ai_replies=default_replies,
        ai_warn_reactions=default_warn_reactions,
    )
    db.add(new_npc)

    # Any contact selected in the AIM initial buddy list also gets this NPC added to their buddy list
    if initial_buddies:
        linked_contacts = (
            db.query(AimContact).filter(AimContact.id.in_(initial_buddies)).all()
        )
        for lc in linked_contacts:
            current_b = list(lc.buddy_ids or [])
            if npc_id not in current_b:
                lc.buddy_ids = [*current_b, npc_id]

    db.commit()
    db.refresh(new_npc)
    schedule_state_broadcast()
    return AimSignInResponse(
        ok=True,
        contact=contact_to_schema(
            new_npc,
            include_master_fields=True,
            include_owner_fields=True,
        ),
    )


@router.patch("/api/aim/npcs/{npc_id}", response_model=AolContactSchema)
async def aim_update_npc(
    npc_id: str,
    payload: NpcUpdateRequest,
    _master: DiscordSessionSchema = Depends(require_master),
    db: Session = Depends(get_db),
) -> AolContactSchema:
    """Update all fields of an existing NPC (identity, AIM profile, AI prompt, scripted replies)."""
    npc = (
        db.query(AimContact)
        .filter(AimContact.id == npc_id, AimContact.is_npc.is_(True))
        .first()
    )
    if not npc:
        raise HTTPException(status_code=404, detail="NPC nao encontrado.")

    if payload.screenName is not None:
        clean_sn = payload.screenName.strip().replace(" ", "_")
        if len(clean_sn) < 3:
            raise HTTPException(
                status_code=400,
                detail="O Screen Name precisa ter pelo menos 3 caracteres.",
            )
        conflict = (
            db.query(AimContact)
            .filter(
                AimContact.id != npc_id,
                AimContact.screen_name.ilike(clean_sn),
            )
            .first()
        )
        if conflict:
            raise HTTPException(
                status_code=409,
                detail=f'O Screen Name "{clean_sn}" ja esta em uso.',
            )
        npc.screen_name = clean_sn

    if payload.name is not None and payload.name.strip():
        npc.name = payload.name.strip()
    if payload.avatar is not None:
        npc.avatar = payload.avatar
    if payload.category is not None and payload.category.strip():
        npc.category = payload.category.strip()
    if payload.status is not None:
        npc.status = payload.status
    if payload.isPublic is not None:
        npc.is_public = payload.isPublic
    if payload.isStarter is not None:
        npc.is_starter = payload.isStarter
    if payload.location is not None:
        npc.location = payload.location.strip()
    if payload.occupation is not None:
        npc.occupation = payload.occupation.strip()
    if payload.awayMessage is not None:
        npc.away_message = payload.awayMessage.strip()
    if payload.bio is not None:
        npc.bio = payload.bio.strip()
    if payload.profileStyle is not None:
        npc.profile_style = payload.profileStyle.model_dump()
    if payload.aiEnabled is not None:
        npc.ai_enabled = payload.aiEnabled
    if payload.aiSystemPrompt is not None:
        npc.ai_system_prompt = payload.aiSystemPrompt.strip()
    if payload.aiReplies is not None:
        npc.ai_replies = payload.aiReplies
    if payload.aiWarnReactions is not None:
        npc.ai_warn_reactions = payload.aiWarnReactions

    db.commit()
    db.refresh(npc)
    schedule_state_broadcast()
    return contact_to_schema(
        npc,
        include_master_fields=True,
        include_owner_fields=True,
    )


@router.post("/api/aim/contacts/{contact_id}/toggle-block")
async def aim_toggle_block(
    contact_id: str,
    request: Request,
    session: DiscordSessionSchema = Depends(get_current_session),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    enforce_rate_limit(
        request,
        "aim_toggle_block",
        max_requests=30,
        window_seconds=60,
        subject=session.discordId,
    )
    contact = db.query(AimContact).filter(AimContact.id == contact_id).first()
    if not contact:
        raise HTTPException(status_code=404, detail="Contato nao encontrado.")

    owned_ids = get_owned_contact_ids(db, session)
    if not owned_ids:
        raise HTTPException(
            status_code=403,
            detail="Nenhuma conta AIM ativa nesta sessao.",
        )
    if contact_id in owned_ids:
        raise HTTPException(
            status_code=400,
            detail="Voce nao pode bloquear a propria conta.",
        )

    owned_contacts = db.query(AimContact).filter(AimContact.id.in_(owned_ids)).all()
    if session.role != "master":
        visible_ids = set(owned_ids) | get_public_npc_ids(db)
        for oc in owned_contacts:
            visible_ids.update(oc.buddy_ids or [])
        if contact_id not in visible_ids:
            raise HTTPException(
                status_code=403,
                detail="Voce nao tem permissao para alterar este contato.",
            )

    currently_blocked = any(contact_id in (oc.blocked_ids or []) for oc in owned_contacts)
    for oc in owned_contacts:
        existing = list(oc.blocked_ids or [])
        if currently_blocked:
            oc.blocked_ids = [bid for bid in existing if bid != contact_id]
        elif contact_id not in existing:
            oc.blocked_ids = [*existing, contact_id]

    db.commit()
    schedule_state_broadcast()
    return {"ok": True}


@router.delete("/api/aim/messages")
async def aim_clear_conversation(
    request: Request,
    userA: str = Query(..., max_length=80),
    userB: str = Query(..., max_length=80),
    session: DiscordSessionSchema = Depends(get_current_session),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    enforce_rate_limit(
        request,
        "aim_clear_msgs",
        max_requests=15,
        window_seconds=60,
        subject=session.discordId,
    )
    owned_ids = get_owned_contact_ids(db, session)
    actor_ids = owned_ids & {userA, userB}
    if not actor_ids:
        raise HTTPException(
            status_code=403,
            detail="Voce nao tem permissao para apagar esta conversa.",
        )

    msgs = (
        db.query(AimMessage)
        .filter(
            or_(
                (AimMessage.from_id == userA) & (AimMessage.to_id == userB),
                (AimMessage.from_id == userB) & (AimMessage.to_id == userA),
            )
        )
        .all()
    )
    for msg in msgs:
        hidden = set(msg.deleted_for or [])
        hidden.update(actor_ids)
        msg.deleted_for = sorted(hidden)

    db.commit()
    schedule_state_broadcast()
    return {"ok": True}


@router.websocket("/ws/aim")
async def aim_websocket(websocket: WebSocket) -> None:
    if not is_valid_ws_origin(websocket):
        await websocket.close(code=1008)
        return

    token = websocket.cookies.get(COOKIE_NAME)
    session = decode_session_token(token) if token else None
    if not session:
        await websocket.close(code=1008)
        return

    await ws_manager.connect(websocket, session)
    try:
        while True:
            raw_text = await websocket.receive_text()
            if len(raw_text) > 4096:
                continue
            try:
                frame = json.loads(raw_text)
            except Exception:
                continue
            if not isinstance(frame, dict):
                continue

            msg_type = frame.get("type")
            if msg_type == "PING":
                for cid in list(ws_manager.ws_contacts.get(websocket, set())):
                    ws_manager.touch_contact(cid)
                await ws_manager.send_json_safe(websocket, {"type": "PONG"})
            elif msg_type == "AIM_PRESENCE" and session.role != "master":
                cid = str(frame.get("contactId") or "").strip()
                active = bool(frame.get("active", True))
                if not cid or len(cid) > 80:
                    continue
                with SessionLocal() as db:
                    owned_ids = get_owned_contact_ids(db, session)
                    if cid not in owned_ids:
                        continue
                    contact = (
                        db.query(AimContact)
                        .filter(
                            AimContact.id == cid,
                            AimContact.is_npc.is_(False),
                        )
                        .first()
                    )
                    if not contact:
                        continue
                    if active:
                        ws_manager.bind_contact(websocket, cid)
                        if contact.status == "offline":
                            contact.status = "online"
                            db.commit()
                            await broadcast_state_to_all(db)
                    else:
                        ws_manager.unbind_contact(websocket, cid)
                        if not ws_manager.has_active_ws_for_contact(cid) and contact.status != "offline":
                            contact.status = "offline"
                            db.commit()
                            await broadcast_state_to_all(db)
    except WebSocketDisconnect:
        orphaned = ws_manager.disconnect(websocket)
        if session.role != "master":
            asyncio.create_task(
                _delayed_ws_disconnect_cleanup(session.discordId, orphaned)
            )
