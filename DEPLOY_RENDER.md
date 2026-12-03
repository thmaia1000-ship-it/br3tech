# 🚀 Guia de Deploy e Banco PostgreSQL no Render.com + GitHub

Este sistema foi configurado para executar integralmente usando **GitHub + Render.com (Web Service Docker + Render PostgreSQL)** no projeto **`MasterTech`** (ambiente **`Production`**), sem depender de Supabase ou bancos externos.

---

## 🗄️ Arquitetura no Render (`MasterTech` → `Production`)

1. **Web Service (`Br3tecnologia`)**: container Node.js 20 rodando `.output/server/index.mjs` (frontend React + API REST `/api/*`).
2. **PostgreSQL (`mastertech-db`)**: banco PostgreSQL gerenciado no mesmo projeto/ambiente e na mesma região (`oregon`), conectado via `DATABASE_URL`.
3. **Health Checks**:
   - **`/_health`** (e `/healthz`): endpoint rápido de liveness usado pelo Render (**Health Check Path**), responde `200 OK` sem depender do banco.
   - **`/api/health`**: endpoint de diagnóstico que valida conexão e bootstrap do PostgreSQL.
4. **Auto-inicialização de Schema**: na primeira inicialização ou deploy com `DATABASE_URL` configurada, qualquer rota da API e `/api/health` aplicam automaticamente o schema idempotente em PostgreSQL (`src/server/schema.ts`), preservando dados existentes.
5. **Primeiro Administrador**: quando o banco recém-criado está vazio (`0` usuários), a tela `/auth` exibe automaticamente o formulário **"Criar Primeiro Administrador"**.

---

## ⚙️ Passo a Passo — Deploy via Blueprint (`render.yaml`)

1. Envie o código atualizado para o repositório GitHub (`thmaia1000-ship-it/br3tech`).
2. No [dashboard.render.com](https://dashboard.render.com):
   - **Sincronizando via Blueprint (`New + → Blueprint`)**:
     1. Clique em **New + → Blueprint** e conecte o repositório `thmaia1000-ship-it/br3tech`.
     2. O arquivo `render.yaml` (versão `"1"`, com `projects: MasterTech` e `environments: Production`) provisiona o PostgreSQL **`mastertech-db`**, vincula o serviço **`Br3tecnologia`** (`runtime: docker`), define `healthCheckPath: /_health`, injeta **`DATABASE_URL`** via `fromDatabase` e gera **`AUTH_SECRET`** automaticamente.
     3. Confira no cabeçalho do serviço **`Br3tecnologia`** no Render qual é a URL `.onrender.com` atribuída ao serviço.
   - **Se preferir configurar manualmente no serviço `Br3tecnologia` já existente**:
     1. Dentro de **MasterTech → Production**, crie um **PostgreSQL** no Render (região **`oregon`**).
     2. Copie a **Internal Database URL** do banco criado.
     3. Em **`Br3tecnologia` → Environment**, adicione:
        - `DATABASE_URL`: cole a **Internal Database URL** do PostgreSQL.
        - `AUTH_SECRET`: clique em **Generate** (ou informe uma string aleatória com 32+ caracteres).
     4. Remova variáveis antigas (`VITE_SUPABASE_*`, se ainda existirem no painel).
     5. Verifique em **`Br3tecnologia` → Settings → Health Check Path**: `/_health`.
     6. Faça um **Manual Deploy → Clear build cache & deploy** (ou execute `npm run render:deploy`).

---

## 🔄 Scripts auxiliares no painel Render

- Renomear o serviço via script auxiliar:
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
- No plano **Free** do Render PostgreSQL, o banco possui validade de 30 dias na nuvem do Render — para uso contínuo de longo prazo em produção sem expiração, recomenda-se plano pago (ex.: `basic-256mb`) no Render ou backups periódicos.
