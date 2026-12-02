# 🚀 Guia de Deploy e Banco PostgreSQL no Render.com + GitHub

Este sistema foi configurado para executar integralmente usando **GitHub + Render.com (Web Service Docker + Render PostgreSQL)**, sem depender de Supabase ou bancos externos.

👉 URL padrão no Render: **`https://br3tech.onrender.com`**

---

## 🗄️ Arquitetura no Render

1. **Web Service (`br3tech`)**: container Node.js 20 rodando `.output/server/index.mjs` (frontend React + API REST `/api/*`).
2. **PostgreSQL (`br3tech-db`)**: banco PostgreSQL próprio provisionado via Blueprint (`render.yaml`).
3. **Auto-inicialização de Schema**: na primeira inicialização ou deploy, `/api/health` e qualquer rota da API aplicam automaticamente o schema idempotente em PostgreSQL (`src/server/schema.ts`), preservando dados existentes.
4. **Primeiro Administrador**: quando o banco recém-criado está vazio (`0` usuários), a tela `/auth` exibe automaticamente o formulário **"Criar Primeiro Administrador"**.

---

## ⚙️ Passo a Passo — Deploy via Blueprint (`render.yaml`)

1. Envie o código atualizado para o repositório GitHub (`thmaia1000-ship-it/br3tech`).
2. No [dashboard.render.com](https://dashboard.render.com):
   - **Se estiver criando via Blueprint**: clique em **New + → Blueprint**, conecte o repositório GitHub e aprove a criação do serviço `br3tech` e do banco `br3tech-db`. O Render preencherá automaticamente `DATABASE_URL` e `AUTH_SECRET`.
   - **Se já possuir o serviço web `br3tech` criado anteriormente**:
     1. Crie um **PostgreSQL** no Render (mesma região `oregon`).
     2. Em **br3tech → Environment**, adicione:
        - `DATABASE_URL`: copie a **Internal Database URL** do banco criado no Render.
        - `AUTH_SECRET`: clique em **Generate** (ou informe uma string aleatória com 32+ caracteres).
     3. Remova variáveis antigas (`VITE_SUPABASE_*`, se ainda existirem no painel).
     4. Verifique em **Settings → Health Check Path**: `/api/health`.
     5. Faça um **Manual Deploy → Clear build cache & deploy** (ou dispare `npm run render:deploy`).

---

## 🔄 Scripts auxiliares no painel Render

- Renomear o serviço para `br3tech`:
  ```bash
  RENDER_API_KEY="seu_token" npm run render:rename
  ```
- Disparar Deploy Hook imediato no Render:
  ```bash
  npm run render:deploy
  ```

---

## 💾 Backup e Segurança

- Em produção, use o botão **Backup JSON** na tela **Usuários** (logado como Administrador) para baixar uma cópia completa de todas as tabelas (`empresa_config`, `clientes`, `pecas`, `ordens_servico`, `os_historico`, `orcamentos`, `vendas`, `contas_receber`, `recibos_avulsos`, etc.).
- No plano **Free** do Render PostgreSQL, o banco possui validade de 30 dias na nuvem do Render — para uso contínuo de longo prazo em produção sem expiração, recomenda-se plano pago (`basic-256mb` / Starter) no Render ou backups periódicos.
