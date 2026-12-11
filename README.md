# OgOS XP (`project-oghea`)

Sistema operacional retrô fictício em desenvolvimento para uma campanha de RPG, recriando a experiência de um computador pessoal dos anos 2000 com boot teatral, internet discada e mensageiro em tempo real.

## Stack

- **Frontend (`frontend/`):** React 19, TypeScript, Vite, Zustand e `xp.css`
- **Backend (`backend/`):** FastAPI, SQLAlchemy, psycopg3, WebSocket (`/ws/aim`) e PostgreSQL (Supabase)
- **Deploy / CI:** Docker, GitHub Actions, Azure Container Apps e Cloudflare

## O que já está funcionando

- **Experiência OgOS XP:** boot completo (botão Power, aquecimento CRT, POST/BIOS, tela de carregamento `OgOS xp Professional` e tela `Bem-vindo` de 5s), logoff com tela de encerramento, efeito CRT desativável, barra de tarefas com relógio 24h, menu de contexto e janelas redimensionáveis/minimizáveis.
- **Áudio & Imersão:** som ambiente contínuo, sons reais de startup/shutdown, digitação fatiada tecla a tecla, clique de mouse e discador 56k (`OgheaNet`) de 20s com progressão aleatória.
- **Contas e Segurança:** login via Discord OAuth2, isolamento de dados por usuário no Supabase com RLS, personalização de wallpaper e avatar com pixelização/dither.
- **AOL Instant Messenger 5.5 (`AIM`):** chat em tempo real via WebSocket, lista de contatos, Screen Names normalizados para jogadores, criação/edição dinâmica de NPCs no Painel do Mestre e sons clássicos do AIM.

## Próximas etapas do projeto

1. **Validação de UX com usuários reais:**
   - Testar o fluxo completo em produção com jogadores comuns (contas não-Mestre): criação de conta/Screen Name, discador 56k, troca de status e conversas no AIM.
2. **Fechamento da rotina de deploy em produção:**
   - Configurar o secret `AZURE_CREDENTIALS` no GitHub Actions para atualizar os containers (`oghea-web` e `project-oghea`) automaticamente a cada merge na `main`.
   - Validar o callback do Discord OAuth2 no domínio unificado (`https://oghea.fntsma.com.br`), remover recursos temporários de teste e rotacionar chaves antes da abertura pública.
3. **IA real para os NPCs no AIM:**
   - Conectar um provedor de LLM (`LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`) para substituir as respostas de fallback (`ai_replies`) e otimizar o tempo de resposta.
4. **Novos aplicativos do OgOS XP (habilitados via `frontend/src/config/features.ts`):**
   - **OgheaNet (Rede Social & Ficha Diegética)** no Oghea Explorer (`SOCIAL_APP_ENABLED`).
   - **Oghea Bank 2004** (`BANK_APP_ENABLED`), gerenciador financeiro da campanha.
   - **Orquestrador do Mestre** para criação de posts no feed e movimentações financeiras dos personagens.
5. **Hardening e testes pré-público:**
   - Rate limiting distribuído, política de retenção/exclusão de dados de conta e ampliação dos testes automatizados em `backend/tests/`.
