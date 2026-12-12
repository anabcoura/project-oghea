from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.models import AimContact, AimMessage, XpAccount


DEFAULT_MASTER_AVATAR = "/xp/icons/676(32x32).png"


def _is_auto_managed_master_avatar(avatar: str | None) -> bool:
    if not avatar:
        return True
    return avatar == DEFAULT_MASTER_AVATAR or avatar.startswith(
        "https://cdn.discordapp.com/avatars/"
    )


def ensure_master_xp_account(
    db: Session,
    discord_id: str,
    discord_username: str,
    avatar_url: str | None = None,
) -> XpAccount:
    """Ensure a Master OgOS XP account exists and stays in sync with Discord username/avatar changes."""
    clean_name = discord_username.strip() or "Mestre"
    existing = (
        db.query(XpAccount)
        .filter(XpAccount.owner_discord_id == discord_id, XpAccount.role == "master")
        .first()
    )

    name_conflict = (
        db.query(XpAccount)
        .filter(
            XpAccount.name.ilike(clean_name),
            XpAccount.owner_discord_id != discord_id,
        )
        .first()
    )
    desired_name = f"{clean_name}_admin" if name_conflict else clean_name

    if existing:
        changed = False
        if existing.name != desired_name:
            existing.name = desired_name
            changed = True
        if (
            avatar_url
            and _is_auto_managed_master_avatar(existing.avatar)
            and existing.avatar != avatar_url
        ):
            existing.avatar = avatar_url
            changed = True
        if changed:
            db.commit()
            db.refresh(existing)
        return existing

    account = XpAccount(
        id=f"master-{discord_id}",
        owner_discord_id=discord_id,
        name=desired_name,
        avatar=avatar_url or DEFAULT_MASTER_AVATAR,
        role="master",
        is_npc=False,
        password="",
    )
    db.add(account)
    db.commit()
    db.refresh(account)
    return account


def seed_initial_data(db: Session) -> None:
    """Populate initial NPCs, dev accounts, and starter AIM conversation idempotently."""
    npc_definitions = [
        AimContact(
            id="npc-1",
            owner_user_id=None,
            name="Detetive Silva",
            screen_name="silva_investigacoes",
            password="",
            category="Contatos",
            status="online",
            is_npc=True,
            is_public=True,
            is_starter=True,
            avatar="/xp/icons/676(32x32).png",
            location="Distrito Central - 4a Delegacia de Oghea",
            occupation="Investigador Policial",
            member_since="Marco de 2001",
            away_message="Na delegacia revisando os arquivos de 2003.",
            bio=(
                "Se tiver informacoes urgentes sobre o caso do Armazem 7, deixe mensagem direta. "
                "Nao envie arquivos suspeitos por aqui."
            ),
            warn_level=0,
            blocked=False,
            buddy_ids=["1", "npc-2"],
            profile_style={
                "textColor": "#0d234a",
                "bgColor": "#eef3fa",
                "fontFamily": "Courier New, monospace",
            },
            ai_enabled=True,
            ai_system_prompt=(
                "Voce e o Detetive Silva, investigador policial cinico e direto de Oghea no ano de 2004. "
                "Voce conversa pelo AOL Instant Messenger (AIM). Fale em portugues, frases curtas (1 a 3 linhas), "
                "desconfiado de canais abertos e investigando um deposito suspeito ligado ao Armazem 7."
            ),
            ai_replies=[
                "Nao fale sobre isso em canal aberto. Voce verificou o deposito bancario de ontem?",
                "Interessante... Mas ainda falta o nome de quem assinou o documento na OgheaNet.",
                "Me encontre perto do arquivo municipal se descobrir mais alguma coisa.",
                "Vou puxar a ficha desse suspeito aqui no terminal. Me da dois minutos.",
            ],
            ai_warn_reactions=[
                "Voce acabou de me dar um Warn no AIM?! Ta achando que terminal da policia e brinquadeira? Toma um Warn de volta!",
                "Continua clicando em Warn pra voce ver se eu nao travo a sua conta em 100%!",
                "Mais um Warn?! Vou cortar seu acesso aos arquivos da investigacao!",
            ],
        ),
        AimContact(
            id="npc-2",
            owner_user_id=None,
            name="Dona Helena",
            screen_name="helena_antiguidades",
            password="",
            category="Contatos",
            status="offline",
            is_npc=True,
            is_public=True,
            is_starter=True,
            avatar="/xp/icons/307(32x32).png",
            location="Rua das Relojoarias, 114 - Centro Antigo",
            occupation="Antiquaria e Avaliadora",
            member_since="Julho de 2002",
            away_message="Loja fechada. Volto amanha as 09h.",
            bio=(
                "Compra e venda de relogios antigos, moedas raras e documentos historicos de Oghea. "
                "Atendimento somente com hora marcada."
            ),
            warn_level=0,
            blocked=False,
            buddy_ids=["1", "npc-1"],
            profile_style={
                "textColor": "#4a154b",
                "bgColor": "#fdf4ff",
                "fontFamily": "Georgia, serif",
            },
            ai_enabled=True,
            ai_system_prompt=(
                "Voce e Dona Helena, proprietaria de um antiquario tradicional em Oghea em 2004. "
                "Voce escreve no AIM de forma educada, formal e um pouco misteriosa, conhecendo historias antigas da cidade."
            ),
            ai_replies=[
                "Querido, aquela caixa antiga que voce perguntou ja foi vendida ontem a noite.",
                "Se precisar falar sobre o relogio antigo, passe na loja.",
            ],
            ai_warn_reactions=[
                "Que falta de educacao me dar um Warn! Os jovens de hoje nao tem respeito no AIM!",
                "Pare de apertar esse botao de Warn na minha conta, menino!",
            ],
        ),
    ]

    for npc in npc_definitions:
        existing = db.query(AimContact).filter(AimContact.id == npc.id).first()
        if not existing:
            db.add(npc)
        elif existing.is_npc and not existing.is_public and not existing.is_starter:
            # Bootstrap visibility flags for rows created before these columns existed.
            existing.is_public = npc.is_public
            existing.is_starter = npc.is_starter

    if settings.ALLOW_DEV_LOGIN and not settings.is_production:
        if not db.query(XpAccount).filter(XpAccount.id == "1").first():
            db.add(
                XpAccount(
                    id="1",
                    owner_discord_id="discord-teste",
                    name="teste",
                    avatar="/xp/avatars/chess.png",
                    role="player",
                    is_npc=False,
                    password="",
                )
            )
        if not db.query(AimContact).filter(AimContact.id == "1").first():
            db.add(
                AimContact(
                    id="1",
                    owner_user_id="1",
                    name="teste",
                    screen_name="teste_xp2004",
                    password="",
                    category="Jogadores",
                    status="online",
                    is_npc=False,
                    avatar="/xp/avatars/chess.png",
                    location="Oghea",
                    occupation="Morador de Oghea",
                    member_since="Janeiro de 2004",
                    away_message="~* Ouvindo Linkin Park - In The End no Winamp *~",
                    bio="Bem-vindo ao meu perfil do AIM!! Se nao responder e pq to jogando CS na lan house.",
                    warn_level=0,
                    blocked=False,
                    buddy_ids=["npc-1", "npc-2"],
                    profile_style={
                        "textColor": "#00ff41",
                        "bgColor": "#0a0a0a",
                        "fontFamily": "Comic Sans MS, Tahoma, sans-serif",
                    },
                    ai_enabled=False,
                    ai_system_prompt="",
                    ai_replies=[],
                    ai_warn_reactions=[],
                )
            )

        for handle in settings.master_username_set:
            ensure_master_xp_account(db, f"discord-{handle}", handle)

        if db.query(AimMessage).count() == 0:
            db.add_all(
                [
                    AimMessage(
                        id="msg-1",
                        from_id="npc-1",
                        from_name="Detetive Silva",
                        to_id="1",
                        text="Conseguiu acessar o computador? Preciso que voce olhe o seu extrato no Oghea Bank.",
                        timestamp="16:40:12",
                        style={
                            "textColor": "#0d234a",
                            "bgColor": "transparent",
                            "fontFamily": "Courier New, monospace",
                        },
                    ),
                    AimMessage(
                        id="msg-2",
                        from_id="1",
                        from_name="teste",
                        to_id="npc-1",
                        text="Acabei de ligar o PC. Vou abrir o aplicativo do banco agora.",
                        timestamp="16:41:05",
                        style={
                            "textColor": "#003399",
                            "bgColor": "#ffffcc",
                            "fontFamily": "Comic Sans MS, Tahoma, sans-serif",
                        },
                    ),
                ]
            )

    db.commit()
