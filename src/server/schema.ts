// Schema PostgreSQL completo e idempotente para o MasterTech / BR3 Tech no Render.
// Não contém dados fictícios de clientes, estoque, ordens de serviço ou usuários.

export const POSTGRES_BOOTSTRAP_SQL = `
DO $$ BEGIN
  CREATE TYPE public.app_role AS ENUM ('admin', 'atendente', 'tecnico');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.os_status AS ENUM (
    'recebida',
    'em_diagnostico',
    'orcamento_enviado',
    'aguardando_aprovacao',
    'em_reparo',
    'pronta',
    'entregue',
    'orcamento_recusado',
    'cancelada'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.orcamento_status AS ENUM (
    'rascunho',
    'aguardando_aprovacao',
    'aprovado',
    'recusado',
    'vencido',
    'cancelado',
    'convertido'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.orcamento_item_tipo AS ENUM ('produto', 'servico');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.desconto_geral_tipo AS ENUM ('valor', 'percentual');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.forma_pagamento_comercial AS ENUM (
    'pix',
    'dinheiro',
    'cartao_credito',
    'cartao_debito',
    'boleto',
    'transferencia',
    'a_combinar'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- 1. Empresa / Identidade Visual
CREATE TABLE IF NOT EXISTS public.empresa_config (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  razao_social text NOT NULL,
  nome_fantasia text NOT NULL,
  cnpj text,
  inscricao_estadual text,
  telefone text,
  whatsapp text,
  email text,
  endereco text,
  cidade text NOT NULL DEFAULT 'Manaus',
  uf text NOT NULL DEFAULT 'AM',
  cep text,
  logo_url text DEFAULT '/images/logo3d.jpg',
  rodape_padrao text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS empresa_config_updated_at ON public.empresa_config;
CREATE TRIGGER empresa_config_updated_at
  BEFORE UPDATE ON public.empresa_config
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.empresa_config (
  id, razao_social, nome_fantasia, cnpj, telefone, whatsapp, email, endereco, cidade, uf, logo_url, rodape_padrao
) VALUES (
  '00000000-0000-4000-8000-000000000001',
  'BR3 Tech Laboratório de Tecnologia Ltda',
  'BR3 Tech',
  '00.000.000/0001-00',
  '(92) 99236-5757',
  '5592992365757',
  'br3tech.am@gmail.com',
  'Manaus - Amazonas',
  'Manaus',
  'AM',
  '/images/logo3d.jpg',
  'BR3 Tech — Laboratório de Tecnologia · Orçamento válido mediante aprovação formal dentro do prazo estipulado.'
) ON CONFLICT (id) DO NOTHING;

-- 2. Usuários e Perfis Próprios (Autenticação Local Render PostgreSQL)
CREATE TABLE IF NOT EXISTS public.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001'
    REFERENCES public.empresa_config(id) ON DELETE RESTRICT,
  nome text NOT NULL DEFAULT '',
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role public.app_role NOT NULL DEFAULT 'atendente',
  telefone text,
  ativo boolean NOT NULL DEFAULT true,
  assinatura_digital text,
  assinatura_atualizada_em timestamptz,
  assinatura_tipo text CHECK (assinatura_tipo IS NULL OR assinatura_tipo IN ('desenho', 'upload')),
  reset_token_hash text,
  reset_token_expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS users_updated_at ON public.users;
CREATE TRIGGER users_updated_at
  BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS users_empresa_idx ON public.users (empresa_id, ativo);

-- 3. Clientes
CREATE TABLE IF NOT EXISTS public.clientes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001'
    REFERENCES public.empresa_config(id) ON DELETE RESTRICT,
  nome text NOT NULL,
  telefone text NOT NULL DEFAULT '',
  email text,
  documento text,
  endereco text,
  observacoes text,
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS clientes_updated_at ON public.clientes;
CREATE TRIGGER clientes_updated_at
  BEFORE UPDATE ON public.clientes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS clientes_nome_idx ON public.clientes (empresa_id, nome);

-- 4. Peças / Estoque
CREATE TABLE IF NOT EXISTS public.pecas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001'
    REFERENCES public.empresa_config(id) ON DELETE RESTRICT,
  nome text NOT NULL,
  codigo text,
  quantidade integer NOT NULL DEFAULT 0,
  quantidade_minima integer NOT NULL DEFAULT 1,
  custo numeric(12,2) NOT NULL DEFAULT 0,
  preco numeric(12,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS pecas_updated_at ON public.pecas;
CREATE TRIGGER pecas_updated_at
  BEFORE UPDATE ON public.pecas
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. Catálogo de Serviços
CREATE TABLE IF NOT EXISTS public.servicos_catalogo (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001'
    REFERENCES public.empresa_config(id) ON DELETE CASCADE,
  codigo text,
  nome text NOT NULL,
  descricao text,
  unidade text NOT NULL DEFAULT 'SERV',
  valor_padrao numeric(12,2) NOT NULL DEFAULT 0 CHECK (valor_padrao >= 0),
  garantia_padrao text,
  ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS servicos_catalogo_updated_at ON public.servicos_catalogo;
CREATE TRIGGER servicos_catalogo_updated_at
  BEFORE UPDATE ON public.servicos_catalogo
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.servicos_catalogo (id, codigo, nome, descricao, unidade, valor_padrao, garantia_padrao) VALUES
  ('22222222-2222-4222-8222-222222222201', 'SRV-DIAG', 'Diagnóstico Técnico Avançado', 'Análise completa de hardware, placa-mãe e software em bancada especializada', 'SERV', 80.00, 'Não aplicável'),
  ('22222222-2222-4222-8222-222222222202', 'SRV-TELA', 'Mão de Obra — Substituição de Display / Frontal', 'Desmontagem técnica, troca de módulo frontal, vedação e testes de calibração', 'SERV', 150.00, '90 dias'),
  ('22222222-2222-4222-8222-222222222203', 'SRV-BAT', 'Mão de Obra — Substituição de Bateria', 'Troca segura de bateria, calibração de ciclos e descarte ecológico', 'SERV', 90.00, '90 dias'),
  ('22222222-2222-4222-8222-222222222204', 'SRV-PLACA', 'Reparo Avançado em Placa-Mãe / Microssolda', 'Intervenção em circuitos SMD/BGA sob microscópio com componentes originais', 'SERV', 380.00, '90 dias'),
  ('22222222-2222-4222-8222-222222222205', 'SRV-LIMP', 'Manutenção Preventiva e Troca de Pasta Térmica', 'Higienização interna completa e aplicação de pasta térmica de alta condutividade', 'SERV', 140.00, '90 dias'),
  ('22222222-2222-4222-8222-222222222206', 'SRV-SOFT', 'Formatação, Sistema Operacional e Backup', 'Reinstalação limpa, drivers oficiais, otimização e restauração de arquivos', 'SERV', 120.00, '30 dias')
ON CONFLICT (id) DO NOTHING;

-- 6. Modelos de Condições Comerciais
CREATE TABLE IF NOT EXISTS public.orcamento_condicoes_modelos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001'
    REFERENCES public.empresa_config(id) ON DELETE CASCADE,
  nome text NOT NULL,
  forma_pagamento public.forma_pagamento_comercial NOT NULL DEFAULT 'pix',
  numero_parcelas integer NOT NULL DEFAULT 1 CHECK (numero_parcelas >= 1 AND numero_parcelas <= 36),
  prazo_entrega text,
  prazo_execucao text,
  garantia text,
  condicoes_instalacao text,
  observacoes_gerais text,
  termos_condicoes text,
  padrao boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS orcamento_condicoes_modelos_updated_at ON public.orcamento_condicoes_modelos;
CREATE TRIGGER orcamento_condicoes_modelos_updated_at
  BEFORE UPDATE ON public.orcamento_condicoes_modelos
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.orcamento_condicoes_modelos (
  id, nome, forma_pagamento, numero_parcelas, prazo_entrega, prazo_execucao, garantia, condicoes_instalacao, observacoes_gerais, termos_condicoes, padrao
) VALUES
(
  '33333333-3333-4333-8333-333333333301',
  'Padrão Assistência Técnica (90 dias de garantia)',
  'pix',
  1,
  'Retirada em bancada após conclusão e testes',
  '1 a 3 dias úteis após aprovação formal',
  '90 (noventa) dias sobre os serviços executados e peças substituídas',
  'Instalação técnica e calibração executadas no laboratório BR3 Tech.',
  'Os valores podem ser reavaliados caso haja constatação de danos adicionais não visíveis na triagem inicial.',
  '1. Validade desta proposta conforme data indicada.\n2. O serviço inicia-se somente após aprovação formal ou assinatura digital.\n3. Aparelhos não retirados em até 90 dias após conclusão estão sujeitos às normas do Código Civil Art. 1.275.',
  true
),
(
  '33333333-3333-4333-8333-333333333302',
  'Venda de Peças / Equipamentos (Parcelado até 3x)',
  'cartao_credito',
  3,
  'Imediata para itens em estoque ou sob encomenda em até 5 dias úteis',
  'Não aplicável para venda avulsa',
  '90 (noventa) dias de garantia legal contra defeitos de fabricação',
  'Instalação não inclusa salvo quando discriminada nos itens do orçamento.',
  'Disponibilidade de estoque confirmada no ato da aprovação do orçamento.',
  '1. Preços garantidos até a data de validade do orçamento.\n2. Trocas em garantia requerem selo de identificação intacto e ausência de mau uso ou contato com líquidos.',
  false
)
ON CONFLICT (id) DO NOTHING;

-- 7. Sequências e Ordens de Serviço
CREATE SEQUENCE IF NOT EXISTS public.os_numero_seq START 1;
CREATE OR REPLACE FUNCTION public.gera_numero_os() RETURNS text
LANGUAGE sql VOLATILE AS $$
  SELECT 'OS-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.os_numero_seq')::text, 4, '0');
$$;

CREATE SEQUENCE IF NOT EXISTS public.orcamento_numero_seq START 1;
CREATE OR REPLACE FUNCTION public.gera_numero_orcamento() RETURNS text
LANGUAGE sql VOLATILE AS $$
  SELECT 'ORC-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.orcamento_numero_seq')::text, 4, '0');
$$;

CREATE SEQUENCE IF NOT EXISTS public.venda_numero_seq START 1;
CREATE OR REPLACE FUNCTION public.gera_numero_venda() RETURNS text
LANGUAGE sql VOLATILE AS $$
  SELECT 'VND-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.venda_numero_seq')::text, 4, '0');
$$;

CREATE SEQUENCE IF NOT EXISTS public.recibo_numero_seq START 1;
CREATE OR REPLACE FUNCTION public.gera_numero_recibo() RETURNS text
LANGUAGE sql VOLATILE AS $$
  SELECT 'REC-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.recibo_numero_seq')::text, 4, '0');
$$;

CREATE TABLE IF NOT EXISTS public.ordens_servico (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001'
    REFERENCES public.empresa_config(id) ON DELETE RESTRICT,
  numero text NOT NULL UNIQUE DEFAULT public.gera_numero_os(),
  cliente_id uuid NOT NULL REFERENCES public.clientes(id) ON DELETE RESTRICT,
  aparelho text NOT NULL DEFAULT '',
  marca text,
  modelo text,
  imei text,
  acessorios text,
  defeito_relatado text NOT NULL DEFAULT '',
  estado_fisico text,
  diagnostico text,
  valor_pecas numeric(12,2) NOT NULL DEFAULT 0,
  valor_mao_obra numeric(12,2) NOT NULL DEFAULT 0,
  prazo date,
  tecnico_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  status public.os_status NOT NULL DEFAULT 'recebida',
  garantia_dias integer NOT NULL DEFAULT 90,
  entregue_em timestamptz,
  orcamento_id uuid UNIQUE,
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS os_updated_at ON public.ordens_servico;
CREATE TRIGGER os_updated_at
  BEFORE UPDATE ON public.ordens_servico
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS ordens_servico_status_idx ON public.ordens_servico(status);
CREATE INDEX IF NOT EXISTS ordens_servico_cliente_idx ON public.ordens_servico(cliente_id);

CREATE TABLE IF NOT EXISTS public.os_historico (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  os_id uuid NOT NULL REFERENCES public.ordens_servico(id) ON DELETE CASCADE,
  status public.os_status NOT NULL,
  observacao text,
  usuario_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  usuario_nome text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS os_historico_os_idx ON public.os_historico(os_id);

-- 8. Orçamentos e Tabelas Relacionadas
CREATE TABLE IF NOT EXISTS public.orcamentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001'
    REFERENCES public.empresa_config(id) ON DELETE RESTRICT,
  numero text NOT NULL UNIQUE DEFAULT public.gera_numero_orcamento(),
  versao integer NOT NULL DEFAULT 1 CHECK (versao >= 1),
  orcamento_origem_id uuid REFERENCES public.orcamentos(id) ON DELETE SET NULL,
  substituido_por_id uuid REFERENCES public.orcamentos(id) ON DELETE SET NULL,
  titulo text NOT NULL,
  descricao text,
  data_emissao date NOT NULL DEFAULT CURRENT_DATE,
  data_validade date NOT NULL,
  responsavel_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  responsavel_nome text NOT NULL DEFAULT '',
  cliente_id uuid REFERENCES public.clientes(id) ON DELETE SET NULL,
  cliente_nome text NOT NULL,
  cliente_documento text,
  cliente_telefone text,
  cliente_email text,
  cliente_endereco text,
  subtotal_produtos numeric(12,2) NOT NULL DEFAULT 0 CHECK (subtotal_produtos >= 0),
  subtotal_servicos numeric(12,2) NOT NULL DEFAULT 0 CHECK (subtotal_servicos >= 0),
  desconto_itens numeric(12,2) NOT NULL DEFAULT 0 CHECK (desconto_itens >= 0),
  desconto_geral_tipo public.desconto_geral_tipo NOT NULL DEFAULT 'valor',
  desconto_geral_valor numeric(12,2) NOT NULL DEFAULT 0 CHECK (desconto_geral_valor >= 0),
  desconto_geral_calculado numeric(12,2) NOT NULL DEFAULT 0 CHECK (desconto_geral_calculado >= 0),
  taxas_adicionais numeric(12,2) NOT NULL DEFAULT 0 CHECK (taxas_adicionais >= 0),
  frete numeric(12,2) NOT NULL DEFAULT 0 CHECK (frete >= 0),
  valor_instalacao numeric(12,2) NOT NULL DEFAULT 0 CHECK (valor_instalacao >= 0),
  valor_total numeric(12,2) NOT NULL DEFAULT 0 CHECK (valor_total >= 0),
  valor_entrada numeric(12,2) NOT NULL DEFAULT 0 CHECK (valor_entrada >= 0),
  saldo_restante numeric(12,2) NOT NULL DEFAULT 0 CHECK (saldo_restante >= 0),
  numero_parcelas integer NOT NULL DEFAULT 1 CHECK (numero_parcelas >= 1 AND numero_parcelas <= 36),
  valor_parcela numeric(12,2) NOT NULL DEFAULT 0 CHECK (valor_parcela >= 0),
  condicao_comercial_modelo_id uuid REFERENCES public.orcamento_condicoes_modelos(id) ON DELETE SET NULL,
  forma_pagamento public.forma_pagamento_comercial NOT NULL DEFAULT 'pix',
  prazo_entrega text,
  prazo_execucao text,
  garantia text,
  condicoes_instalacao text,
  observacoes_gerais text,
  termos_condicoes text,
  status public.orcamento_status NOT NULL DEFAULT 'rascunho',
  enviado_em timestamptz,
  aprovado_em timestamptz,
  recusado_em timestamptz,
  cancelado_em timestamptz,
  convertido_em timestamptz,
  convertido_os_id uuid REFERENCES public.ordens_servico(id) ON DELETE SET NULL,
  convertido_venda_id uuid,
  deleted_at timestamptz,
  deleted_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT orcamentos_validade_apos_emissao_chk CHECK (data_validade >= data_emissao)
);

CREATE INDEX IF NOT EXISTS orcamentos_empresa_status_idx ON public.orcamentos (empresa_id, status) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS orcamentos_cliente_idx ON public.orcamentos (cliente_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS orcamentos_responsavel_idx ON public.orcamentos (responsavel_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS orcamentos_data_emissao_idx ON public.orcamentos (data_emissao DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS orcamentos_data_validade_idx ON public.orcamentos (data_validade) WHERE deleted_at IS NULL;

DROP TRIGGER IF EXISTS orcamentos_updated_at ON public.orcamentos;
CREATE TRIGGER orcamentos_updated_at
  BEFORE UPDATE ON public.orcamentos
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DO $$ BEGIN
  ALTER TABLE public.ordens_servico
    ADD CONSTRAINT ordens_servico_orcamento_fkey
    FOREIGN KEY (orcamento_id) REFERENCES public.orcamentos(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS public.orcamento_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  orcamento_id uuid NOT NULL REFERENCES public.orcamentos(id) ON DELETE CASCADE,
  ordem integer NOT NULL DEFAULT 0,
  tipo public.orcamento_item_tipo NOT NULL DEFAULT 'produto',
  peca_id uuid REFERENCES public.pecas(id) ON DELETE SET NULL,
  servico_id uuid REFERENCES public.servicos_catalogo(id) ON DELETE SET NULL,
  codigo text,
  nome text NOT NULL,
  descricao text,
  unidade text NOT NULL DEFAULT 'UN',
  quantidade numeric(12,3) NOT NULL DEFAULT 1 CHECK (quantidade > 0),
  valor_unitario numeric(12,2) NOT NULL DEFAULT 0 CHECK (valor_unitario >= 0),
  desconto numeric(12,2) NOT NULL DEFAULT 0 CHECK (desconto >= 0),
  valor_total numeric(12,2) NOT NULL DEFAULT 0 CHECK (valor_total >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS orcamento_itens_orcamento_idx ON public.orcamento_itens (orcamento_id, ordem);

DROP TRIGGER IF EXISTS orcamento_itens_updated_at ON public.orcamento_itens;
CREATE TRIGGER orcamento_itens_updated_at
  BEFORE UPDATE ON public.orcamento_itens
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.orcamento_historico_alteracoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  orcamento_id uuid NOT NULL REFERENCES public.orcamentos(id) ON DELETE CASCADE,
  versao integer NOT NULL DEFAULT 1,
  tipo_acao text NOT NULL,
  campo_resumo text NOT NULL,
  dados_anteriores jsonb,
  dados_novos jsonb,
  usuario_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  usuario_nome text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS orcamento_hist_alt_idx ON public.orcamento_historico_alteracoes (orcamento_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.orcamento_historico_status (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  orcamento_id uuid NOT NULL REFERENCES public.orcamentos(id) ON DELETE CASCADE,
  status_anterior public.orcamento_status,
  status_novo public.orcamento_status NOT NULL,
  observacao text,
  origem text NOT NULL DEFAULT 'usuario' CHECK (origem IN ('usuario', 'cliente', 'sistema')),
  usuario_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  usuario_nome text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS orcamento_hist_status_idx ON public.orcamento_historico_status (orcamento_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.orcamento_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  orcamento_id uuid NOT NULL REFERENCES public.orcamentos(id) ON DELETE CASCADE,
  token text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  versao_orcamento integer NOT NULL,
  expira_em timestamptz NOT NULL,
  revogado_em timestamptz,
  revogado_por uuid REFERENCES public.users(id) ON DELETE SET NULL,
  ultimo_acesso_em timestamptz,
  acessos_count integer NOT NULL DEFAULT 0,
  criado_por uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS orcamento_tokens_orcamento_idx ON public.orcamento_tokens (orcamento_id, created_at DESC);
CREATE INDEX IF NOT EXISTS orcamento_tokens_hash_idx ON public.orcamento_tokens (token_hash) WHERE revogado_em IS NULL;

CREATE TABLE IF NOT EXISTS public.orcamento_aprovacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  orcamento_id uuid NOT NULL REFERENCES public.orcamentos(id) ON DELETE CASCADE,
  token_id uuid REFERENCES public.orcamento_tokens(id) ON DELETE SET NULL,
  versao_orcamento integer NOT NULL,
  decisao text NOT NULL CHECK (decisao IN ('aprovado', 'recusado')),
  cliente_identificacao text NOT NULL,
  cliente_documento text,
  observacoes text,
  assinatura_data_url text,
  origem text NOT NULL DEFAULT 'link_publico' CHECK (origem IN ('link_publico', 'manual_interno')),
  user_agent text,
  registrado_por uuid REFERENCES public.users(id) ON DELETE SET NULL,
  registrado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS orcamento_aprovacoes_orcamento_idx ON public.orcamento_aprovacoes (orcamento_id, registrado_em DESC);

CREATE TABLE IF NOT EXISTS public.orcamento_notificacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001'
    REFERENCES public.empresa_config(id) ON DELETE CASCADE,
  orcamento_id uuid NOT NULL REFERENCES public.orcamentos(id) ON DELETE CASCADE,
  usuario_destino_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  titulo text NOT NULL,
  mensagem text NOT NULL,
  tipo text NOT NULL DEFAULT 'aprovacao' CHECK (tipo IN ('aprovacao', 'recusa', 'vencimento', 'sistema')),
  lida boolean NOT NULL DEFAULT false,
  lida_em timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS orcamento_notif_destino_idx ON public.orcamento_notificacoes (empresa_id, usuario_destino_id, lida, created_at DESC);

-- 9. Vendas, Contas a Receber e Recibos Avulsos
CREATE TABLE IF NOT EXISTS public.vendas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001'
    REFERENCES public.empresa_config(id) ON DELETE RESTRICT,
  numero text NOT NULL UNIQUE DEFAULT public.gera_numero_venda(),
  orcamento_id uuid UNIQUE REFERENCES public.orcamentos(id) ON DELETE RESTRICT,
  cliente_id uuid REFERENCES public.clientes(id) ON DELETE SET NULL,
  cliente_nome text NOT NULL,
  vendedor_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  vendedor_nome text,
  valor_produtos numeric(12,2) NOT NULL DEFAULT 0 CHECK (valor_produtos >= 0),
  valor_servicos numeric(12,2) NOT NULL DEFAULT 0 CHECK (valor_servicos >= 0),
  desconto numeric(12,2) NOT NULL DEFAULT 0 CHECK (desconto >= 0),
  taxas_frete_instalacao numeric(12,2) NOT NULL DEFAULT 0 CHECK (taxas_frete_instalacao >= 0),
  valor_total numeric(12,2) NOT NULL DEFAULT 0 CHECK (valor_total >= 0),
  forma_pagamento public.forma_pagamento_comercial NOT NULL DEFAULT 'pix',
  status text NOT NULL DEFAULT 'concluida' CHECK (status IN ('pendente', 'concluida', 'cancelada')),
  estoque_baixado boolean NOT NULL DEFAULT false,
  observacoes text,
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS vendas_updated_at ON public.vendas;
CREATE TRIGGER vendas_updated_at
  BEFORE UPDATE ON public.vendas
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DO $$ BEGIN
  ALTER TABLE public.orcamentos
    ADD CONSTRAINT orcamentos_convertido_venda_fkey
    FOREIGN KEY (convertido_venda_id) REFERENCES public.vendas(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS public.venda_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  venda_id uuid NOT NULL REFERENCES public.vendas(id) ON DELETE CASCADE,
  tipo public.orcamento_item_tipo NOT NULL DEFAULT 'produto',
  peca_id uuid REFERENCES public.pecas(id) ON DELETE SET NULL,
  codigo text,
  nome text NOT NULL,
  quantidade numeric(12,3) NOT NULL DEFAULT 1 CHECK (quantidade > 0),
  valor_unitario numeric(12,2) NOT NULL DEFAULT 0 CHECK (valor_unitario >= 0),
  desconto numeric(12,2) NOT NULL DEFAULT 0 CHECK (desconto >= 0),
  valor_total numeric(12,2) NOT NULL DEFAULT 0 CHECK (valor_total >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.contas_receber (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001'
    REFERENCES public.empresa_config(id) ON DELETE RESTRICT,
  orcamento_id uuid REFERENCES public.orcamentos(id) ON DELETE SET NULL,
  venda_id uuid REFERENCES public.vendas(id) ON DELETE CASCADE,
  os_id uuid REFERENCES public.ordens_servico(id) ON DELETE SET NULL,
  cliente_id uuid REFERENCES public.clientes(id) ON DELETE SET NULL,
  cliente_nome text NOT NULL,
  descricao text NOT NULL,
  parcela_numero integer NOT NULL DEFAULT 1 CHECK (parcela_numero >= 1),
  total_parcelas integer NOT NULL DEFAULT 1 CHECK (total_parcelas >= 1),
  valor numeric(12,2) NOT NULL DEFAULT 0 CHECK (valor >= 0),
  valor_pago numeric(12,2) NOT NULL DEFAULT 0 CHECK (valor_pago >= 0),
  data_vencimento date NOT NULL DEFAULT CURRENT_DATE,
  data_pagamento timestamptz,
  forma_pagamento public.forma_pagamento_comercial NOT NULL DEFAULT 'pix',
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'pago', 'atrasado', 'cancelado')),
  observacoes text,
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS contas_receber_empresa_status_idx ON public.contas_receber (empresa_id, status, data_vencimento);
CREATE INDEX IF NOT EXISTS contas_receber_orcamento_idx ON public.contas_receber (orcamento_id);

DROP TRIGGER IF EXISTS contas_receber_updated_at ON public.contas_receber;
CREATE TRIGGER contas_receber_updated_at
  BEFORE UPDATE ON public.contas_receber
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.recibos_avulsos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001'
    REFERENCES public.empresa_config(id) ON DELETE CASCADE,
  legacy_local_id text,
  numero text NOT NULL DEFAULT public.gera_numero_recibo(),
  cliente_id uuid REFERENCES public.clientes(id) ON DELETE SET NULL,
  os_id uuid REFERENCES public.ordens_servico(id) ON DELETE SET NULL,
  cliente_nome text NOT NULL,
  cliente_documento text,
  cliente_telefone text,
  valor numeric(12,2) NOT NULL CHECK (valor >= 0),
  valor_extenso text NOT NULL,
  referente text NOT NULL,
  forma_pagamento text NOT NULL CHECK (
    forma_pagamento IN ('pix', 'dinheiro', 'cartao_credito', 'cartao_debito', 'transferencia')
  ),
  data_emissao timestamptz NOT NULL DEFAULT now(),
  cidade text NOT NULL DEFAULT 'Manaus - AM',
  emitente_nome text NOT NULL DEFAULT 'BR3 Tech',
  emitente_cargo text,
  observacoes text,
  modelo_impressao text NOT NULL DEFAULT 'duas_vias' CHECK (
    modelo_impressao IN ('padrao_a4', 'duas_vias', 'pagina_unica', 'termica_80mm')
  ),
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS recibos_avulsos_empresa_numero_idx
  ON public.recibos_avulsos (empresa_id, numero);
CREATE UNIQUE INDEX IF NOT EXISTS recibos_avulsos_legacy_local_idx
  ON public.recibos_avulsos (empresa_id, legacy_local_id)
  WHERE legacy_local_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS recibos_avulsos_empresa_data_idx
  ON public.recibos_avulsos (empresa_id, data_emissao DESC, created_at DESC);

DROP TRIGGER IF EXISTS recibos_avulsos_updated_at ON public.recibos_avulsos;
CREATE TRIGGER recibos_avulsos_updated_at
  BEFORE UPDATE ON public.recibos_avulsos
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
`;
