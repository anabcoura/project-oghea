import unittest

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base, get_db
from app.core.security import COOKIE_NAME, create_session_token, rate_limiter
from app.main import app
from app.models.models import AimContact
from app.routers.aim import reset_stale_player_presence
from app.routers.auth import upsert_discord_profile
from app.services.seed_service import ensure_master_xp_account
from app.services.ws_manager import ws_manager


class SecurityAndPlayerFlowTests(unittest.TestCase):
    """Automated isolation, authorization, and player-flow tests (isolated SQLite DB)."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.engine = create_engine(
            "sqlite:///:memory:",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        cls.TestingSessionLocal = sessionmaker(
            autocommit=False, autoflush=False, bind=cls.engine
        )
        Base.metadata.create_all(bind=cls.engine)

        def override_get_db():
            db = cls.TestingSessionLocal()
            try:
                yield db
            finally:
                db.close()

        app.dependency_overrides[get_db] = override_get_db
        cls.client = TestClient(app, raise_server_exceptions=True)

    @classmethod
    def tearDownClass(cls) -> None:
        app.dependency_overrides.clear()
        cls.engine.dispose()

    def setUp(self) -> None:
        rate_limiter._hits.clear()
        ws_manager.contact_last_seen.clear()
        self.client.cookies.clear()
        with self.TestingSessionLocal() as db:
            for table in reversed(Base.metadata.sorted_tables):
                db.execute(table.delete())
            db.commit()

    def _headers_for(self, discord_id: str, username: str, role: str = "player") -> dict[str, str]:
        token = create_session_token(discord_id, username, role, None)
        return {
            "Authorization": f"Bearer {token}",
            "Origin": "http://localhost:5173",
        }

    def test_unauthenticated_endpoints_require_session(self) -> None:
        for method, path in [
            ("GET", "/api/auth/me"),
            ("GET", "/api/xp-accounts"),
            ("GET", "/api/aim/state"),
            ("GET", "/api/xp-accounts/any-id/wallpaper"),
        ]:
            resp = self.client.request(method, path)
            self.assertEqual(resp.status_code, 401, f"{method} {path} should return 401")

    def test_player_isolation_xp_aim_wallpaper_and_clear(self) -> None:
        master_h = self._headers_for("discord-master-1", "mestre", "master")
        alice_h = self._headers_for("discord-alice", "alice", "player")
        bob_h = self._headers_for("discord-bob", "bob", "player")

        # 1. Master creates a public starter NPC and a hidden NPC
        r_pub = self.client.post(
            "/api/aim/npcs",
            headers=master_h,
            json={
                "name": "Detetive Publico",
                "screenName": "detetive_pub",
                "avatar": "/xp/icons/676(32x32).png",
                "isPublic": True,
                "isStarter": True,
                "aiEnabled": True,
                "aiSystemPrompt": "SEGREDO DO MESTRE",
                "aiReplies": ["Resposta secreta"],
            },
        )
        self.assertEqual(r_pub.status_code, 200)
        pub_npc = r_pub.json()["contact"]
        pub_id = pub_npc["id"]

        r_sec = self.client.post(
            "/api/aim/npcs",
            headers=master_h,
            json={
                "name": "Contato Oculto",
                "screenName": "contato_oculto",
                "avatar": "/xp/icons/307(32x32).png",
                "isPublic": False,
                "isStarter": False,
            },
        )
        self.assertEqual(r_sec.status_code, 200)
        sec_id = r_sec.json()["contact"]["id"]

        # 2. Alice & Bob create XP accounts
        alice_xp = self.client.post(
            "/api/xp-accounts",
            headers=alice_h,
            json={"name": "Alice", "password": "123", "avatar": "/xp/avatars/chess.png"},
        )
        self.assertEqual(alice_xp.status_code, 201)
        alice_id = alice_xp.json()["id"]

        bob_xp = self.client.post(
            "/api/xp-accounts",
            headers=bob_h,
            json={"name": "Bob", "password": "", "avatar": "/xp/avatars/chess.png"},
        )
        self.assertEqual(bob_xp.status_code, 201)
        bob_id = bob_xp.json()["id"]

        # Bob only sees his own XP account
        bob_list = self.client.get("/api/xp-accounts", headers=bob_h).json()
        self.assertEqual([a["id"] for a in bob_list], [bob_id])

        # Bob cannot verify Alice's password or access Alice's wallpaper
        self.assertEqual(
            self.client.post(
                f"/api/xp-accounts/{alice_id}/verify",
                headers=bob_h,
                json={"password": "123"},
            ).status_code,
            404,
        )
        self.assertEqual(
            self.client.get(f"/api/xp-accounts/{alice_id}/wallpaper", headers=bob_h).status_code,
            404,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/xp-accounts/{alice_id}/wallpaper",
                headers=bob_h,
                json={"wallpaper": "/xp/bliss.jpg"},
            ).status_code,
            404,
        )

        # 3. Screen Name normalization & reserved name blocking on AIM register
        bad_reg = self.client.post(
            "/api/aim/register",
            headers=alice_h,
            json={"ownerUserId": alice_id, "name": "Alice", "screenName": "admin"},
        )
        self.assertEqual(bad_reg.status_code, 200)
        self.assertFalse(bad_reg.json()["ok"])

        alice_reg = self.client.post(
            "/api/aim/register",
            headers=alice_h,
            json={"ownerUserId": alice_id, "name": "Alice", "screenName": "José"},
        )
        self.assertEqual(alice_reg.status_code, 200)
        self.assertTrue(alice_reg.json()["ok"])
        self.assertEqual(alice_reg.json()["contact"]["screenName"], "jose")
        self.assertIn(pub_id, alice_reg.json()["contact"]["buddyIds"])

        bob_reg = self.client.post(
            "/api/aim/register",
            headers=bob_h,
            json={"ownerUserId": bob_id, "name": "Bob", "screenName": "Bob_2004"},
        )
        self.assertTrue(bob_reg.json()["ok"])

        # 4. Alice sees public NPC without Master secrets, and does NOT see hidden NPC or Bob
        alice_state = self.client.get("/api/aim/state", headers=alice_h).json()
        visible_ids = {c["id"] for c in alice_state["contacts"]}
        self.assertIn(pub_id, visible_ids)
        self.assertNotIn(sec_id, visible_ids)
        self.assertNotIn(bob_id, visible_ids)

        pub_for_alice = next(c for c in alice_state["contacts"] if c["id"] == pub_id)
        self.assertEqual(pub_for_alice["aiSystemPrompt"], "")
        self.assertEqual(pub_for_alice["aiReplies"], [])
        self.assertFalse(pub_for_alice["aiEnabled"])

        # 5. Alice sends message to public NPC; Bob cannot see it or impersonate Alice
        send_resp = self.client.post(
            "/api/aim/messages",
            headers=alice_h,
            json={
                "fromId": alice_id,
                "fromName": "Alice",
                "toId": pub_id,
                "text": "Mensagem privada da Alice",
            },
        )
        self.assertEqual(send_resp.status_code, 200)

        impersonate_resp = self.client.post(
            "/api/aim/messages",
            headers=bob_h,
            json={
                "fromId": alice_id,
                "fromName": "Alice",
                "toId": pub_id,
                "text": "Tentativa de spoofing",
            },
        )
        self.assertEqual(impersonate_resp.status_code, 403)

        bob_state = self.client.get("/api/aim/state", headers=bob_h).json()
        self.assertEqual(bob_state["messages"], [])

        # 6. Alice clears conversation: hidden for Alice, still preserved for Master
        clr = self.client.delete(
            f"/api/aim/messages?userA={alice_id}&userB={pub_id}",
            headers=alice_h,
        )
        self.assertEqual(clr.status_code, 200)
        alice_after = self.client.get("/api/aim/state", headers=alice_h).json()
        master_after = self.client.get("/api/aim/state", headers=master_h).json()
        self.assertEqual(alice_after["messages"], [])
        self.assertEqual(len(master_after["messages"]), 1)

    def test_master_only_routes_and_input_sanitization(self) -> None:
        player_h = self._headers_for("discord-p1", "jogador1", "player")
        master_h = self._headers_for("discord-m1", "mestre", "master")

        # Player cannot access Master routes
        self.assertEqual(
            self.client.post(
                "/api/aim/npcs",
                headers=player_h,
                json={"name": "Fake", "screenName": "fake_npc"},
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.post("/api/aim/contacts/npc-1/toggle-online", headers=player_h).status_code,
            403,
        )
        self.assertEqual(
            self.client.post("/api/aim/contacts/npc-1/toggle-ai", headers=player_h).status_code,
            403,
        )

        # Master cannot impersonate a player contact
        pxp = self.client.post(
            "/api/xp-accounts",
            headers=player_h,
            json={"name": "PlayerOne", "password": "", "avatar": "/xp/avatars/chess.png"},
        ).json()
        self.client.post(
            "/api/aim/register",
            headers=player_h,
            json={"ownerUserId": pxp["id"], "name": "PlayerOne", "screenName": "player_one"},
        )
        self.assertEqual(
            self.client.post(
                "/api/aim/messages",
                headers=master_h,
                json={
                    "fromId": pxp["id"],
                    "fromName": "PlayerOne",
                    "toId": pxp["id"],
                    "text": "Spoof",
                },
            ).status_code,
            403,
        )

        # External tracking URLs rejected for avatar & wallpaper
        self.assertEqual(
            self.client.post(
                "/api/xp-accounts",
                headers=player_h,
                json={
                    "name": "Tracker",
                    "password": "",
                    "avatar": "https://evil.example.com/pixel.png",
                },
            ).status_code,
            422,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/xp-accounts/{pxp['id']}/wallpaper",
                headers=player_h,
                json={"wallpaper": "https://evil.example.com/bg.jpg"},
            ).status_code,
            422,
        )

    def test_p0_discord_username_propagation_and_master_sync(self) -> None:
        discord_id = "discord-master-999"
        old_token_headers = self._headers_for(discord_id, "antigo_nick", "master")

        with self.TestingSessionLocal() as db:
            upsert_discord_profile(db, discord_id, "antigo_nick", None)
            acc1 = ensure_master_xp_account(db, discord_id, "antigo_nick", None)
            self.assertEqual(acc1.name, "antigo_nick")

        # User changes their Discord handle to "novo_nick" and logs in on OAuth callback
        new_avatar = "https://cdn.discordapp.com/avatars/999/newhash.png"
        with self.TestingSessionLocal() as db:
            upsert_discord_profile(db, discord_id, "novo_nick", new_avatar)
            acc2 = ensure_master_xp_account(db, discord_id, "novo_nick", new_avatar)
            self.assertEqual(acc2.name, "novo_nick")
            self.assertEqual(acc2.avatar, new_avatar)

        # Even a browser still holding the older JWT immediately sees "novo_nick" via /api/auth/me & /api/xp-accounts
        me_resp = self.client.get("/api/auth/me", headers=old_token_headers)
        self.assertEqual(me_resp.status_code, 200)
        self.assertEqual(me_resp.json()["discordUsername"], "novo_nick")
        self.assertEqual(me_resp.json()["avatarUrl"], new_avatar)

        xp_list = self.client.get("/api/xp-accounts", headers=old_token_headers).json()
        self.assertEqual(len(xp_list), 1)
        self.assertEqual(xp_list[0]["name"], "novo_nick")

    def test_p0_real_aim_player_presence_signout_and_startup_reset(self) -> None:
        master_h = self._headers_for("discord-m-pres", "mestre_pres", "master")
        player_h = self._headers_for("discord-p-pres", "carlos", "player")

        # Master creates an online NPC
        npc_res = self.client.post(
            "/api/aim/npcs",
            headers=master_h,
            json={
                "name": "NPC Sempre Online",
                "screenName": "npc_online",
                "status": "online",
                "isPublic": True,
                "isStarter": True,
            },
        ).json()["contact"]

        # Player creates XP account and AIM account (starts online)
        pxp = self.client.post(
            "/api/xp-accounts",
            headers=player_h,
            json={"name": "Carlos", "password": "", "avatar": "/xp/avatars/chess.png"},
        ).json()
        reg = self.client.post(
            "/api/aim/register",
            headers=player_h,
            json={"ownerUserId": pxp["id"], "name": "Carlos", "screenName": "carlos_2004"},
        ).json()
        self.assertTrue(reg["ok"])
        self.assertEqual(reg["contact"]["status"], "online")

        # Explicit AIM sign-out marks player offline immediately
        so = self.client.post(
            "/api/aim/sign-out",
            headers=player_h,
            json={"contactId": pxp["id"]},
        )
        self.assertEqual(so.status_code, 200)

        master_view = self.client.get("/api/aim/state", headers=master_h).json()["contacts"]
        carlos_for_master = next(c for c in master_view if c["id"] == pxp["id"])
        self.assertEqual(carlos_for_master["status"], "offline")

        # Sign back in -> online, then simulate stale server restart -> player reset to offline, NPC stays online
        si = self.client.post(
            "/api/aim/sign-in",
            headers=player_h,
            json={"screenName": "carlos_2004", "password": ""},
        ).json()
        self.assertTrue(si["ok"])
        self.assertEqual(si["contact"]["status"], "online")

        with self.TestingSessionLocal() as db:
            cleaned = reset_stale_player_presence(db)
            self.assertEqual(cleaned, 1)

        master_after_boot = self.client.get("/api/aim/state", headers=master_h).json()["contacts"]
        carlos_after = next(c for c in master_after_boot if c["id"] == pxp["id"])
        npc_after = next(c for c in master_after_boot if c["id"] == npc_res["id"])
        self.assertEqual(carlos_after["status"], "offline")
        self.assertEqual(npc_after["status"], "online")

    def test_p0_security_audit_idor_warn_spoof_and_payload_cap(self) -> None:
        master_h = self._headers_for("discord-m-sec", "mestre_sec", "master")
        alice_h = self._headers_for("discord-alice-sec", "alice_sec", "player")
        bob_h = self._headers_for("discord-bob-sec", "bob_sec", "player")

        # Hidden non-public NPC
        hidden_npc = self.client.post(
            "/api/aim/npcs",
            headers=master_h,
            json={
                "name": "Informante Secreto",
                "screenName": "informante_x",
                "isPublic": False,
                "isStarter": False,
            },
        ).json()["contact"]

        alice_xp = self.client.post(
            "/api/xp-accounts",
            headers=alice_h,
            json={"name": "AliceSec", "password": "", "avatar": "/xp/avatars/chess.png"},
        ).json()
        bob_xp = self.client.post(
            "/api/xp-accounts",
            headers=bob_h,
            json={"name": "BobSec", "password": "", "avatar": "/xp/avatars/chess.png"},
        ).json()

        # 1. IDOR attempt: Alice tries to inject hidden NPC ID into initialBuddyIds on register
        alice_reg = self.client.post(
            "/api/aim/register",
            headers=alice_h,
            json={
                "ownerUserId": alice_xp["id"],
                "name": "AliceSec",
                "screenName": "alice_sec",
                "initialBuddyIds": [hidden_npc["id"]],
            },
        ).json()
        self.assertTrue(alice_reg["ok"])
        self.assertNotIn(hidden_npc["id"], alice_reg["contact"]["buddyIds"])

        alice_visible = {
            c["id"]
            for c in self.client.get("/api/aim/state", headers=alice_h).json()["contacts"]
        }
        self.assertNotIn(hidden_npc["id"], alice_visible)

        # 2. Blind Warn & Self-Warn protections
        self.client.post(
            "/api/aim/register",
            headers=bob_h,
            json={"ownerUserId": bob_xp["id"], "name": "BobSec", "screenName": "bob_sec"},
        )
        # Self-warn blocked (400)
        self.assertEqual(
            self.client.post(
                "/api/aim/warn",
                headers=alice_h,
                json={"fromId": alice_xp["id"], "targetId": alice_xp["id"]},
            ).status_code,
            400,
        )
        # Blind-warn against unrelated player Bob blocked (403)
        self.assertEqual(
            self.client.post(
                "/api/aim/warn",
                headers=alice_h,
                json={"fromId": alice_xp["id"], "targetId": bob_xp["id"]},
            ).status_code,
            403,
        )

        # 3. Spoofed X-Forwarded-For cannot bypass IP rate limiting
        for i in range(10):
            r = self.client.post(
                "/api/auth/dev-login",
                headers={
                    "Origin": "http://localhost:5173",
                    "X-Forwarded-For": f"203.0.113.{i + 1}",
                },
                json={"discordHandle": "ratelimit_probe"},
            )
            self.assertIn(r.status_code, {200, 403})
        r_11 = self.client.post(
            "/api/auth/dev-login",
            headers={
                "Origin": "http://localhost:5173",
                "X-Forwarded-For": "198.51.100.250",
            },
            json={"discordHandle": "ratelimit_probe"},
        )
        self.assertEqual(r_11.status_code, 429)

        # 4. Oversized payload Content-Length rejected with 413 before parsing
        big_resp = self.client.post(
            "/api/xp-accounts",
            headers={**alice_h, "Content-Length": "2000000"},
            content=b"{}",
        )
        self.assertEqual(big_resp.status_code, 413)


if __name__ == "__main__":
    unittest.main()
