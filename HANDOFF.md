# HANDOFF — Projeto Oghea (Windows XP + AIM, FastAPI + React + Supabase)

Estado em 2026-12-10. Documento para outro modelo/dev continuar. Nada foi commitado no git ainda.

## 1. Contexto e decisões
- Objetivo: publicar o site para testar UX com usuários reais, usando **Supabase** (PostgreSQL) + **Azure** (Static Web Apps p/ frontend, Container Apps p/ backend) + domínio próprio. **Segurança dos dados dos usuários é prioridade.**
- Stack: backend `backend/` (FastAPI, SQLAlchemy, psycopg3, WebSocket `/ws/aim`), frontend `frontend/` (React 19 + Vite + Zustand + xp.css).
- Login real é **Discord OAuth**. `ALLOW_DEV_LOGIN=false` no `.env` local → não existe login de teste; o usuário é **Mestre** (ID em `MASTER_DISCORD_IDS`).
- Guia de deploy já escrito (fora do repo): `C:\Users\anabe\.gemini\antigravity\brain\964586db-5789-408d-9249-418c8797168f\deploy_supabase_azure.md`.

## 2. Ambiente local (Windows / PowerShell 5.1)
- `.env` na raiz (gitignored). `DATABASE_URL` aponta para o pooler do Supabase (`aws-1-us-east-2...:6543`). Havia uma segunda linha `DATABASE_URL` antiga (`@db:5432`) que foi comentada. **Nunca imprimir/commitar o `.env`** (tem senha do banco e segredos do Discord).
- Docker Desktop não está em uso. Backend roda direto no venv: `backend/.venv` (Python 3.15).
  - Subir backend: `cd backend; .venv\Scripts\uvicorn.exe app.main:app --host :: --port 8000 --reload` (`--host ::` evita atraso de ~2s do `localhost` IPv6 no Windows).
  - Subir frontend: `$d="C:\Users\anabe\AppData\Roaming\fnm\node-versions\v26.13.1\installation"; $env:PATH="$d;$env:PATH"; cd frontend; & "$d\npm.cmd" run dev -- --port 5173`
  - Use sempre `npm.cmd`/`npx.cmd` (a política de execução bloqueia `npm.ps1`).
  - Validar: `npx.cmd tsc -b`, `npm.cmd run lint`, `npm.cmd run build`, `python -m py_compile` nos `.py` do backend. Último `tsc -b` + `eslint` passaram (0 erros); `npm run build` **não foi rodado após as últimas mudanças**.
- Os servidores foram iniciados como tarefas em background e podem precisar ser reiniciados.

## 3. FEITO e verificado
1. **Supabase conectado**: tabelas `xp_accounts`, `aim_contacts`, `aim_messages` criadas; RLS ativado e acesso de `PUBLIC/anon/authenticated` revogado em `harden_database_security()` (`backend/app/core/database.py`, roda no startup). Colunas `blocked_ids`, `deleted_for` e `avatar TEXT` aplicadas por `ALTER ... IF NOT EXISTS`.
2. **Hardening** (config/security/auth/main/schemas): validação fail-fast em produção (`ENVIRONMENT=production` exige JWT forte, HTTPS, sem dev login, Discord configurado); Mestre em produção só por `MASTER_DISCORD_IDS`; rate limit; checagem de `Origin` (CSRF + WebSocket); headers de segurança; Docker com usuário não-root; docs OpenAPI desligados em produção; bloqueio/limpar conversa individuais; sem `localStorage` de dados em build de produção.
3. **Desempenho**: UI otimista no `useAolStore` (online/IA/warn/block/perfil/mensagem), broadcast WebSocket em background em lote (`schedule_state_broadcast`).
4. **NPCs dinâmicos**: `POST /api/aim/npcs`, `PATCH /api/aim/npcs/{id}` (só Mestre); criação pelo fluxo "Get a Screen Name" do AIM (botão `+ NPC` e botão no Painel do Mestre); editor completo no Painel do Mestre (`frontend/src/components/desktop/MasterPanel.tsx`, componente `MasterNpcManager`); seletores de NPC dinâmicos (AIM e Taskbar).
5. **Auto-resposta de IA** (backend, testado direto no banco): `run_npc_ai_reply_task("npc-2","npc-1",...)` gravou a resposta e terminou. Mudanças: removida a trava `is_master_manual` em `aim_send_message` (antes o Mestre nunca disparava IA, nem NPC→NPC); `llm_service.py` troca `host.docker.internal` por `127.0.0.1` fora do Docker, `connect timeout` 1.2s e cooldown de 25s quando o Ollama local está fora; task exige NPC online, IA ligada e warn < 100.

## 4. TESTADO no navegador em 2026-12-10 (ok)
`tsc -b`, `npm run lint` e `npm run build` passaram (vite: 41 módulos, ~575 ms). Testado logado como Mestre, com sessão local de teste (sem alterar o `.env`):
- **Remoção da frase** "visível só ao Mestre" do System Prompt (`MasterPanel.tsx`): confirmada ausente no editor de NPC.
- **`XpSelect`** (`frontend/src/components/common/XpSelect.tsx/.css`): clique, setas, Enter e Esc ok; popup em portal abre dentro de janelas e acima da Taskbar, sem corte; selecionar NPC no AIM sincroniza Taskbar e status bar.
- **Upload de foto com pixelização/dither** (`frontend/src/utils/pixelAvatar.ts` + `components/common/AvatarPicker.tsx/.css`): fluxo de seleção de arquivo gera PNG data URL; Dither/Pixelizar, resolução (32–96px) e tons de cinza alteram o resultado; preview ok; **salvar pela UI validado** (`PATCH /api/aim/profile/npc-1` → 200, avatar persistido) e avatar original restaurado depois.
- **Menu de botão direito da Área de Trabalho** (`components/desktop/DesktopContextMenu.tsx/.css`, ligado em `App.tsx`): abre, submenu "Organizar ícones por ▸", "Propriedades" abre o diálogo de Vídeo, posições são limitadas às bordas; menu nativo preservado em `textarea`.
- **Redimensionar janelas** (`WindowFrame.tsx`, `useWindowStore.setWindowGeometry`, CSS `.xp-resize-*` em `Desktop.css`): 8 alças, mínimo 340×240 respeitado, limites de borda ok; maximizar/restaurar, arrastar pelo título e minimizar/restaurar também funcionam.

## 5. PENDENTE (em ordem sugerida)
1. ~~Rodar `npm.cmd run build` e testar a seção 4~~ **Feito em 2026-12-10**: build + lint ok; recursos da seção 4 verificados na UI, incluindo salvamento de avatar. Resta testar os fluxos como jogador comum (não-Mestre).
2. **Auto-resposta — validar o cenário relatado pelo usuário.** Em 2026-12-10 o cenário positivo foi confirmado na UI: Mestre controlando `npc-1`/"teste 2" (offline) enviou mensagem para `npc-2`/"teste 1" (online/IA on); a resposta fallback foi gravada e exibida em ~5 s (`msg-1796936194483-1da6` 20:56:34 → `msg-1796936199248-ai-7589` 20:56:39; mensagem de teste no Supabase). Se o usuário falou com `npc-1` (offline/IA off), **não haverá resposta** — provável explicação do relato. O Ollama **não** está rodando, então hoje só respondem as **frases de fallback** (`ai_replies`). A latência de ~5 s (Supabase us-east-2 + delay mínimo de 0,7 s) pode ser otimizada (menos queries por resposta, região São Paulo). Para IA real, definir `LLM_BASE_URL`/`LLM_API_KEY`/`LLM_MODEL` (Azure OpenAI, Groq ou OpenRouter — pergunta ainda em aberto com o usuário).
3. Pontos de fragilidade conhecidos:
   - `visible_ids` inclui o id fixo `"npc-1"` em `build_state_for_session` e `broadcast_state_to_all` (`aim.py`) e o frontend ainda tem `MASTER_NPCS`/`"npc-1"` como padrão (buddy inicial, `selectBuddy`). Como NPCs agora são dinâmicos, trocar por "NPCs marcados como públicos/iniciais".
   - Relógio da Taskbar fixo em `16:45`.
   - Abas "Fichas/Rede Social/Banco" do Painel do Mestre são botões sem função (features desligadas em `config/features.ts`).
   - "Organizar automaticamente" e "Alinhar à grade" do menu de contexto só alternam o check (sem efeito visual); só "Nome" reordena ícones.
   - O jogador só ganha o avatar novo no `LoginScreen` após recarregar `/api/xp-accounts`.
4. **Commit e GitHub**: nada foi commitado. Conferir `git status` (não incluir `.env`, `backend/.venv`, `postgres_data`, `frontend/dist`), commits pequenos e push para repo **privado**.
5. **Deploy Azure** conforme o guia: Container App (1 réplica — `ws_manager` guarda conexões em memória), Static Web App (`VITE_API_URL`), DNS `api.` + raiz, Discord redirect `https://api.<dominio>/api/auth/discord/callback`, variáveis `ENVIRONMENT=production`, `COOKIE_SECURE=true`, `ALLOW_DEV_LOGIN=false`, secrets (`DATABASE_URL`, `JWT_SECRET`, `DISCORD_CLIENT_SECRET`, `LLM_API_KEY`).
6. Backlog de segurança antes de abrir para o público: testes automatizados de isolamento entre usuários, rate limit distribuído (hoje em memória), política de retenção/exclusão de dados, rotacionar a senha do Supabase e o `JWT_SECRET` ao subir.
