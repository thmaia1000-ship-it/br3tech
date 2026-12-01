-- ============================================================================
-- MÓDULO DE ORÇAMENTOS — BR3 TECH
-- Migration incremental e idempotente (preserva integralmente os dados atuais)
-- ============================================================================

-- 1. Tipos enumerados do módulo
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

-- 2. Configuração da Empresa / Multi-empresa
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

GRANT SELECT ON public.empresa_config TO authenticated;
GRANT INSERT, UPDATE ON public.empresa_config TO authenticated;
GRANT ALL ON public.empresa_config TO service_role;
ALTER TABLE public.empresa_config ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS empresa_config_updated_at ON public.empresa_config;
CREATE TRIGGER empresa_config_updated_at
  BEFORE UPDATE ON public.empresa_config
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.empresa_config (
  id,
  razao_social,
  nome_fantasia,
  cnpj,
  telefone,
  whatsapp,
  email,
  endereco,
  cidade,
  uf,
  logo_url,
  rodape_padrao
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

-- Adiciona coluna empresa_id em profiles para isolamento multiempresa (compatível com dados atuais)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS empresa_id uuid NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001'
  REFERENCES public.empresa_config(id) ON DELETE RESTRICT;

CREATE OR REPLACE FUNCTION public.usuario_empresa_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT p.empresa_id FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1),
    '00000000-0000-4000-8000-000000000001'::uuid
  );
$$;

REVOKE ALL ON FUNCTION public.usuario_empresa_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.usuario_empresa_id() TO authenticated;

CREATE OR REPLACE FUNCTION public.is_admin_or_atendente(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_role(_user_id, 'admin'::public.app_role)
      OR public.has_role(_user_id, 'atendente'::public.app_role);
$$;

REVOKE ALL ON FUNCTION public.is_admin_or_atendente(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin_or_atendente(uuid) TO authenticated;

DROP POLICY IF EXISTS "empresa visivel aos usuarios da empresa" ON public.empresa_config;
CREATE POLICY "empresa visivel aos usuarios da empresa" ON public.empresa_config
  FOR SELECT TO authenticated
  USING (id = public.usuario_empresa_id());

DROP POLICY IF EXISTS "admin atualiza empresa" ON public.empresa_config;
CREATE POLICY "admin atualiza empresa" ON public.empresa_config
  FOR UPDATE TO authenticated
  USING (id = public.usuario_empresa_id() AND public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (id = public.usuario_empresa_id() AND public.has_role(auth.uid(), 'admin'::public.app_role));

-- 3. Catálogo de Serviços padrão (complementa a tabela pecas para seleção de serviços)
CREATE TABLE IF NOT EXISTS public.servicos_catalogo (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001' REFERENCES public.empresa_config(id) ON DELETE CASCADE,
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

GRANT SELECT, INSERT, UPDATE, DELETE ON public.servicos_catalogo TO authenticated;
GRANT ALL ON public.servicos_catalogo TO service_role;
ALTER TABLE public.servicos_catalogo ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS servicos_catalogo_updated_at ON public.servicos_catalogo;
CREATE TRIGGER servicos_catalogo_updated_at
  BEFORE UPDATE ON public.servicos_catalogo
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP POLICY IF EXISTS "servicos visiveis empresa" ON public.servicos_catalogo;
CREATE POLICY "servicos visiveis empresa" ON public.servicos_catalogo
  FOR SELECT TO authenticated
  USING (empresa_id = public.usuario_empresa_id());

DROP POLICY IF EXISTS "servicos gerenciamento autenticados" ON public.servicos_catalogo;
CREATE POLICY "servicos gerenciamento autenticados" ON public.servicos_catalogo
  FOR ALL TO authenticated
  USING (empresa_id = public.usuario_empresa_id())
  WITH CHECK (empresa_id = public.usuario_empresa_id());

INSERT INTO public.servicos_catalogo (id, codigo, nome, descricao, unidade, valor_padrao, garantia_padrao) VALUES
  ('22222222-2222-4222-8222-222222222201', 'SRV-DIAG', 'Diagnóstico Técnico Avançado', 'Análise completa de hardware, placa-mãe e software em bancada especializada', 'SERV', 80.00, 'Não aplicável'),
  ('22222222-2222-4222-8222-222222222202', 'SRV-TELA', 'Mão de Obra — Substituição de Display / Frontal', 'Desmontagem técnica, troca de módulo frontal, vedação e testes de calibração', 'SERV', 150.00, '90 dias'),
  ('22222222-2222-4222-8222-222222222203', 'SRV-BAT', 'Mão de Obra — Substituição de Bateria', 'Troca segura de bateria, calibração de ciclos e descarte ecológico', 'SERV', 90.00, '90 dias'),
  ('22222222-2222-4222-8222-222222222204', 'SRV-PLACA', 'Reparo Avançado em Placa-Mãe / Microssolda', 'Intervenção em circuitos SMD/BGA sob microscópio com componentes originais', 'SERV', 380.00, '90 dias'),
  ('22222222-2222-4222-8222-222222222205', 'SRV-LIMP', 'Manutenção Preventiva e Troca de Pasta Térmica', 'Higienização interna completa e aplicação de pasta térmica de alta condutividade', 'SERV', 140.00, '90 dias'),
  ('22222222-2222-4222-8222-222222222206', 'SRV-SOFT', 'Formatação, Sistema Operacional e Backup', 'Reinstalação limpa, drivers oficiais, otimização e restauração de arquivos', 'SERV', 120.00, '30 dias')
ON CONFLICT (id) DO NOTHING;

-- 4. Modelos reutilizáveis de condições comerciais
CREATE TABLE IF NOT EXISTS public.orcamento_condicoes_modelos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001' REFERENCES public.empresa_config(id) ON DELETE CASCADE,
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
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.orcamento_condicoes_modelos TO authenticated;
GRANT ALL ON public.orcamento_condicoes_modelos TO service_role;
ALTER TABLE public.orcamento_condicoes_modelos ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS orcamento_condicoes_modelos_updated_at ON public.orcamento_condicoes_modelos;
CREATE TRIGGER orcamento_condicoes_modelos_updated_at
  BEFORE UPDATE ON public.orcamento_condicoes_modelos
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP POLICY IF EXISTS "modelos condicoes leitura empresa" ON public.orcamento_condicoes_modelos;
CREATE POLICY "modelos condicoes leitura empresa" ON public.orcamento_condicoes_modelos
  FOR SELECT TO authenticated
  USING (empresa_id = public.usuario_empresa_id());

DROP POLICY IF EXISTS "modelos condicoes escrita equipe" ON public.orcamento_condicoes_modelos;
CREATE POLICY "modelos condicoes escrita equipe" ON public.orcamento_condicoes_modelos
  FOR INSERT TO authenticated
  WITH CHECK (empresa_id = public.usuario_empresa_id());

DROP POLICY IF EXISTS "modelos condicoes atualizacao admin_atendente" ON public.orcamento_condicoes_modelos;
CREATE POLICY "modelos condicoes atualizacao admin_atendente" ON public.orcamento_condicoes_modelos
  FOR UPDATE TO authenticated
  USING (empresa_id = public.usuario_empresa_id() AND (public.is_admin_or_atendente(auth.uid()) OR created_by = auth.uid()))
  WITH CHECK (empresa_id = public.usuario_empresa_id());

DROP POLICY IF EXISTS "modelos condicoes exclusao admin_atendente" ON public.orcamento_condicoes_modelos;
CREATE POLICY "modelos condicoes exclusao admin_atendente" ON public.orcamento_condicoes_modelos
  FOR DELETE TO authenticated
  USING (empresa_id = public.usuario_empresa_id() AND (public.is_admin_or_atendente(auth.uid()) OR created_by = auth.uid()));

INSERT INTO public.orcamento_condicoes_modelos (
  id,
  nome,
  forma_pagamento,
  numero_parcelas,
  prazo_entrega,
  prazo_execucao,
  garantia,
  condicoes_instalacao,
  observacoes_gerais,
  termos_condicoes,
  padrao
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

-- 5. Numeração sequencial única de orçamentos
CREATE SEQUENCE IF NOT EXISTS public.orcamento_numero_seq START 1;

CREATE OR REPLACE FUNCTION public.gera_numero_orcamento()
RETURNS text
LANGUAGE sql
VOLATILE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT 'ORC-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.orcamento_numero_seq')::text, 4, '0');
$$;

REVOKE ALL ON FUNCTION public.gera_numero_orcamento() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gera_numero_orcamento() TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.orcamento_numero_seq TO authenticated;
GRANT ALL ON SEQUENCE public.orcamento_numero_seq TO service_role;

-- 6. Numeração e tabela de vendas e contas a receber (para integração de conversão)
CREATE SEQUENCE IF NOT EXISTS public.venda_numero_seq START 1;

CREATE OR REPLACE FUNCTION public.gera_numero_venda()
RETURNS text
LANGUAGE sql
VOLATILE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT 'VND-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.venda_numero_seq')::text, 4, '0');
$$;

REVOKE ALL ON FUNCTION public.gera_numero_venda() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gera_numero_venda() TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.venda_numero_seq TO authenticated;
GRANT ALL ON SEQUENCE public.venda_numero_seq TO service_role;

-- 7. Tabela principal de Orçamentos
CREATE TABLE IF NOT EXISTS public.orcamentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001' REFERENCES public.empresa_config(id) ON DELETE RESTRICT,
  numero text NOT NULL UNIQUE DEFAULT public.gera_numero_orcamento(),
  versao integer NOT NULL DEFAULT 1 CHECK (versao >= 1),
  orcamento_origem_id uuid REFERENCES public.orcamentos(id) ON DELETE SET NULL,
  substituido_por_id uuid REFERENCES public.orcamentos(id) ON DELETE SET NULL,
  titulo text NOT NULL,
  descricao text,
  data_emissao date NOT NULL DEFAULT CURRENT_DATE,
  data_validade date NOT NULL,
  responsavel_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  responsavel_nome text NOT NULL DEFAULT '',

  -- Dados cadastrais e snapshot histórico do cliente
  cliente_id uuid REFERENCES public.clientes(id) ON DELETE SET NULL,
  cliente_nome text NOT NULL,
  cliente_documento text,
  cliente_telefone text,
  cliente_email text,
  cliente_endereco text,

  -- Valores calculados com precisão monetária (2 casas decimais)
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

  -- Condições comerciais
  condicao_comercial_modelo_id uuid REFERENCES public.orcamento_condicoes_modelos(id) ON DELETE SET NULL,
  forma_pagamento public.forma_pagamento_comercial NOT NULL DEFAULT 'pix',
  prazo_entrega text,
  prazo_execucao text,
  garantia text,
  condicoes_instalacao text,
  observacoes_gerais text,
  termos_condicoes text,

  -- Ciclo de vida e integrações
  status public.orcamento_status NOT NULL DEFAULT 'rascunho',
  enviado_em timestamptz,
  aprovado_em timestamptz,
  recusado_em timestamptz,
  cancelado_em timestamptz,
  convertido_em timestamptz,
  convertido_os_id uuid REFERENCES public.ordens_servico(id) ON DELETE SET NULL,
  convertido_venda_id uuid,

  -- Exclusão lógica e auditoria
  deleted_at timestamptz,
  deleted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT orcamentos_validade_apos_emissao_chk CHECK (data_validade >= data_emissao)
);

CREATE INDEX IF NOT EXISTS orcamentos_empresa_status_idx ON public.orcamentos (empresa_id, status) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS orcamentos_cliente_idx ON public.orcamentos (cliente_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS orcamentos_responsavel_idx ON public.orcamentos (responsavel_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS orcamentos_data_emissao_idx ON public.orcamentos (data_emissao DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS orcamentos_data_validade_idx ON public.orcamentos (data_validade) WHERE deleted_at IS NULL;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.orcamentos TO authenticated;
GRANT ALL ON public.orcamentos TO service_role;
ALTER TABLE public.orcamentos ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS orcamentos_updated_at ON public.orcamentos;
CREATE TRIGGER orcamentos_updated_at
  BEFORE UPDATE ON public.orcamentos
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP POLICY IF EXISTS "orcamentos leitura empresa" ON public.orcamentos;
CREATE POLICY "orcamentos leitura empresa" ON public.orcamentos
  FOR SELECT TO authenticated
  USING (empresa_id = public.usuario_empresa_id() AND deleted_at IS NULL);

DROP POLICY IF EXISTS "orcamentos criacao empresa" ON public.orcamentos;
CREATE POLICY "orcamentos criacao empresa" ON public.orcamentos
  FOR INSERT TO authenticated
  WITH CHECK (empresa_id = public.usuario_empresa_id());

DROP POLICY IF EXISTS "orcamentos atualizacao por permissao" ON public.orcamentos;
CREATE POLICY "orcamentos atualizacao por permissao" ON public.orcamentos
  FOR UPDATE TO authenticated
  USING (
    empresa_id = public.usuario_empresa_id()
    AND (
      public.is_admin_or_atendente(auth.uid())
      OR (
        public.has_role(auth.uid(), 'tecnico'::public.app_role)
        AND (created_by = auth.uid() OR responsavel_id = auth.uid())
      )
    )
  )
  WITH CHECK (empresa_id = public.usuario_empresa_id());

DROP POLICY IF EXISTS "orcamentos exclusao admin" ON public.orcamentos;
CREATE POLICY "orcamentos exclusao admin" ON public.orcamentos
  FOR DELETE TO authenticated
  USING (
    empresa_id = public.usuario_empresa_id()
    AND public.has_role(auth.uid(), 'admin'::public.app_role)
  );

-- 8. Itens dos orçamentos (preserva snapshot de nome/código/preço/descrição)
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

GRANT SELECT, INSERT, UPDATE, DELETE ON public.orcamento_itens TO authenticated;
GRANT ALL ON public.orcamento_itens TO service_role;
ALTER TABLE public.orcamento_itens ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS orcamento_itens_updated_at ON public.orcamento_itens;
CREATE TRIGGER orcamento_itens_updated_at
  BEFORE UPDATE ON public.orcamento_itens
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP POLICY IF EXISTS "itens visiveis empresa" ON public.orcamento_itens;
CREATE POLICY "itens visiveis empresa" ON public.orcamento_itens
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orcamentos o
      WHERE o.id = orcamento_id
        AND o.empresa_id = public.usuario_empresa_id()
        AND o.deleted_at IS NULL
    )
  );

DROP POLICY IF EXISTS "itens gerenciamento por permissao" ON public.orcamento_itens;
CREATE POLICY "itens gerenciamento por permissao" ON public.orcamento_itens
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orcamentos o
      WHERE o.id = orcamento_id
        AND o.empresa_id = public.usuario_empresa_id()
        AND (
          public.is_admin_or_atendente(auth.uid())
          OR (
            public.has_role(auth.uid(), 'tecnico'::public.app_role)
            AND (o.created_by = auth.uid() OR o.responsavel_id = auth.uid())
          )
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.orcamentos o
      WHERE o.id = orcamento_id
        AND o.empresa_id = public.usuario_empresa_id()
    )
  );

-- 9. Histórico de alterações (Auditoria detalhada e versionamento)
CREATE TABLE IF NOT EXISTS public.orcamento_historico_alteracoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  orcamento_id uuid NOT NULL REFERENCES public.orcamentos(id) ON DELETE CASCADE,
  versao integer NOT NULL DEFAULT 1,
  tipo_acao text NOT NULL,
  campo_resumo text NOT NULL,
  dados_anteriores jsonb,
  dados_novos jsonb,
  usuario_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  usuario_nome text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS orcamento_hist_alt_idx ON public.orcamento_historico_alteracoes (orcamento_id, created_at DESC);

GRANT SELECT, INSERT ON public.orcamento_historico_alteracoes TO authenticated;
GRANT ALL ON public.orcamento_historico_alteracoes TO service_role;
ALTER TABLE public.orcamento_historico_alteracoes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "hist alt leitura empresa" ON public.orcamento_historico_alteracoes;
CREATE POLICY "hist alt leitura empresa" ON public.orcamento_historico_alteracoes
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orcamentos o
      WHERE o.id = orcamento_id AND o.empresa_id = public.usuario_empresa_id()
    )
  );

DROP POLICY IF EXISTS "hist alt insercao empresa" ON public.orcamento_historico_alteracoes;
CREATE POLICY "hist alt insercao empresa" ON public.orcamento_historico_alteracoes
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.orcamentos o
      WHERE o.id = orcamento_id AND o.empresa_id = public.usuario_empresa_id()
    )
  );

-- 10. Histórico de status
CREATE TABLE IF NOT EXISTS public.orcamento_historico_status (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  orcamento_id uuid NOT NULL REFERENCES public.orcamentos(id) ON DELETE CASCADE,
  status_anterior public.orcamento_status,
  status_novo public.orcamento_status NOT NULL,
  observacao text,
  origem text NOT NULL DEFAULT 'usuario' CHECK (origem IN ('usuario', 'cliente', 'sistema')),
  usuario_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  usuario_nome text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS orcamento_hist_status_idx ON public.orcamento_historico_status (orcamento_id, created_at DESC);

GRANT SELECT, INSERT ON public.orcamento_historico_status TO authenticated;
GRANT ALL ON public.orcamento_historico_status TO service_role;
ALTER TABLE public.orcamento_historico_status ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "hist status leitura empresa" ON public.orcamento_historico_status;
CREATE POLICY "hist status leitura empresa" ON public.orcamento_historico_status
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orcamentos o
      WHERE o.id = orcamento_id AND o.empresa_id = public.usuario_empresa_id()
    )
  );

DROP POLICY IF EXISTS "hist status insercao empresa" ON public.orcamento_historico_status;
CREATE POLICY "hist status insercao empresa" ON public.orcamento_historico_status
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.orcamentos o
      WHERE o.id = orcamento_id AND o.empresa_id = public.usuario_empresa_id()
    )
  );

-- 11. Tokens de compartilhamento público (seguros, revogáveis e com expiração)
CREATE TABLE IF NOT EXISTS public.orcamento_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  orcamento_id uuid NOT NULL REFERENCES public.orcamentos(id) ON DELETE CASCADE,
  token text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  versao_orcamento integer NOT NULL,
  expira_em timestamptz NOT NULL,
  revogado_em timestamptz,
  revogado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ultimo_acesso_em timestamptz,
  acessos_count integer NOT NULL DEFAULT 0,
  criado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS orcamento_tokens_orcamento_idx ON public.orcamento_tokens (orcamento_id, created_at DESC);
CREATE INDEX IF NOT EXISTS orcamento_tokens_hash_idx ON public.orcamento_tokens (token_hash) WHERE revogado_em IS NULL;

GRANT SELECT, INSERT, UPDATE ON public.orcamento_tokens TO authenticated;
GRANT ALL ON public.orcamento_tokens TO service_role;
ALTER TABLE public.orcamento_tokens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tokens leitura empresa" ON public.orcamento_tokens;
CREATE POLICY "tokens leitura empresa" ON public.orcamento_tokens
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orcamentos o
      WHERE o.id = orcamento_id AND o.empresa_id = public.usuario_empresa_id()
    )
  );

DROP POLICY IF EXISTS "tokens criacao atualizacao empresa" ON public.orcamento_tokens;
CREATE POLICY "tokens criacao atualizacao empresa" ON public.orcamento_tokens
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orcamentos o
      WHERE o.id = orcamento_id AND o.empresa_id = public.usuario_empresa_id()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.orcamentos o
      WHERE o.id = orcamento_id AND o.empresa_id = public.usuario_empresa_id()
    )
  );

-- 12. Registros formais de aprovação e recusa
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
  registrado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  registrado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS orcamento_aprovacoes_orcamento_idx ON public.orcamento_aprovacoes (orcamento_id, registrado_em DESC);

GRANT SELECT, INSERT ON public.orcamento_aprovacoes TO authenticated;
GRANT ALL ON public.orcamento_aprovacoes TO service_role;
ALTER TABLE public.orcamento_aprovacoes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "aprovacoes leitura empresa" ON public.orcamento_aprovacoes;
CREATE POLICY "aprovacoes leitura empresa" ON public.orcamento_aprovacoes
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orcamentos o
      WHERE o.id = orcamento_id AND o.empresa_id = public.usuario_empresa_id()
    )
  );

DROP POLICY IF EXISTS "aprovacoes insercao empresa" ON public.orcamento_aprovacoes;
CREATE POLICY "aprovacoes insercao empresa" ON public.orcamento_aprovacoes
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.orcamentos o
      WHERE o.id = orcamento_id AND o.empresa_id = public.usuario_empresa_id()
    )
  );

-- 13. Notificações internas para o responsável
CREATE TABLE IF NOT EXISTS public.orcamento_notificacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001' REFERENCES public.empresa_config(id) ON DELETE CASCADE,
  orcamento_id uuid NOT NULL REFERENCES public.orcamentos(id) ON DELETE CASCADE,
  usuario_destino_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  titulo text NOT NULL,
  mensagem text NOT NULL,
  tipo text NOT NULL DEFAULT 'aprovacao' CHECK (tipo IN ('aprovacao', 'recusa', 'vencimento', 'sistema')),
  lida boolean NOT NULL DEFAULT false,
  lida_em timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS orcamento_notif_destino_idx ON public.orcamento_notificacoes (empresa_id, usuario_destino_id, lida, created_at DESC);

GRANT SELECT, INSERT, UPDATE ON public.orcamento_notificacoes TO authenticated;
GRANT ALL ON public.orcamento_notificacoes TO service_role;
ALTER TABLE public.orcamento_notificacoes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "notificacoes leitura empresa" ON public.orcamento_notificacoes;
CREATE POLICY "notificacoes leitura empresa" ON public.orcamento_notificacoes
  FOR SELECT TO authenticated
  USING (
    empresa_id = public.usuario_empresa_id()
    AND (
      usuario_destino_id IS NULL
      OR usuario_destino_id = auth.uid()
      OR public.has_role(auth.uid(), 'admin'::public.app_role)
    )
  );

DROP POLICY IF EXISTS "notificacoes atualizacao leitura" ON public.orcamento_notificacoes;
CREATE POLICY "notificacoes atualizacao leitura" ON public.orcamento_notificacoes
  FOR UPDATE TO authenticated
  USING (empresa_id = public.usuario_empresa_id())
  WITH CHECK (empresa_id = public.usuario_empresa_id());

DROP POLICY IF EXISTS "notificacoes insercao empresa" ON public.orcamento_notificacoes;
CREATE POLICY "notificacoes insercao empresa" ON public.orcamento_notificacoes
  FOR INSERT TO authenticated
  WITH CHECK (empresa_id = public.usuario_empresa_id());

-- 14. Estruturas de conversão: Vendas, Itens da Venda, Contas a Receber e vínculo na OS
CREATE TABLE IF NOT EXISTS public.vendas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001' REFERENCES public.empresa_config(id) ON DELETE RESTRICT,
  numero text NOT NULL UNIQUE DEFAULT public.gera_numero_venda(),
  orcamento_id uuid UNIQUE REFERENCES public.orcamentos(id) ON DELETE RESTRICT,
  cliente_id uuid REFERENCES public.clientes(id) ON DELETE SET NULL,
  cliente_nome text NOT NULL,
  vendedor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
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
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE ON public.vendas TO authenticated;
GRANT ALL ON public.vendas TO service_role;
ALTER TABLE public.vendas ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS vendas_updated_at ON public.vendas;
CREATE TRIGGER vendas_updated_at
  BEFORE UPDATE ON public.vendas
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP POLICY IF EXISTS "vendas leitura empresa" ON public.vendas;
CREATE POLICY "vendas leitura empresa" ON public.vendas
  FOR SELECT TO authenticated
  USING (empresa_id = public.usuario_empresa_id());

DROP POLICY IF EXISTS "vendas criacao admin_atendente" ON public.vendas;
CREATE POLICY "vendas criacao admin_atendente" ON public.vendas
  FOR INSERT TO authenticated
  WITH CHECK (empresa_id = public.usuario_empresa_id() AND public.is_admin_or_atendente(auth.uid()));

DROP POLICY IF EXISTS "vendas atualizacao admin_atendente" ON public.vendas;
CREATE POLICY "vendas atualizacao admin_atendente" ON public.vendas
  FOR UPDATE TO authenticated
  USING (empresa_id = public.usuario_empresa_id() AND public.is_admin_or_atendente(auth.uid()))
  WITH CHECK (empresa_id = public.usuario_empresa_id());

DO $$ BEGIN
  ALTER TABLE public.orcamentos
    ADD CONSTRAINT orcamentos_convertido_venda_fkey
    FOREIGN KEY (convertido_venda_id) REFERENCES public.vendas(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE public.ordens_servico
  ADD COLUMN IF NOT EXISTS orcamento_id uuid UNIQUE REFERENCES public.orcamentos(id) ON DELETE SET NULL;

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

GRANT SELECT, INSERT ON public.venda_itens TO authenticated;
GRANT ALL ON public.venda_itens TO service_role;
ALTER TABLE public.venda_itens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "venda itens empresa" ON public.venda_itens;
CREATE POLICY "venda itens empresa" ON public.venda_itens
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.vendas v
      WHERE v.id = venda_id AND v.empresa_id = public.usuario_empresa_id()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.vendas v
      WHERE v.id = venda_id AND v.empresa_id = public.usuario_empresa_id()
    )
  );

CREATE TABLE IF NOT EXISTS public.contas_receber (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001' REFERENCES public.empresa_config(id) ON DELETE RESTRICT,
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
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS contas_receber_empresa_status_idx ON public.contas_receber (empresa_id, status, data_vencimento);
CREATE INDEX IF NOT EXISTS contas_receber_orcamento_idx ON public.contas_receber (orcamento_id);

GRANT SELECT, INSERT, UPDATE ON public.contas_receber TO authenticated;
GRANT ALL ON public.contas_receber TO service_role;
ALTER TABLE public.contas_receber ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS contas_receber_updated_at ON public.contas_receber;
CREATE TRIGGER contas_receber_updated_at
  BEFORE UPDATE ON public.contas_receber
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP POLICY IF EXISTS "contas receber leitura empresa" ON public.contas_receber;
CREATE POLICY "contas receber leitura empresa" ON public.contas_receber
  FOR SELECT TO authenticated
  USING (empresa_id = public.usuario_empresa_id());

DROP POLICY IF EXISTS "contas receber gerenciamento admin_atendente" ON public.contas_receber;
CREATE POLICY "contas receber gerenciamento admin_atendente" ON public.contas_receber
  FOR ALL TO authenticated
  USING (empresa_id = public.usuario_empresa_id() AND public.is_admin_or_atendente(auth.uid()))
  WITH CHECK (empresa_id = public.usuario_empresa_id());

-- ============================================================================
-- FUNÇÕES E RPCs TRANSACIONAIS (RECÁLCULO, VENCIMENTO, LINK PÚBLICO, CONVERSÃO)
-- ============================================================================

-- 15. Recálculo de totais financeiros direto no banco com precisão decimal exata
CREATE OR REPLACE FUNCTION public.recalcular_totais_orcamento(p_orcamento_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_orc public.orcamentos%ROWTYPE;
  v_sub_prod numeric(12,2) := 0;
  v_sub_serv numeric(12,2) := 0;
  v_desc_itens numeric(12,2) := 0;
  v_base_apos_itens numeric(12,2) := 0;
  v_desc_geral numeric(12,2) := 0;
  v_total numeric(12,2) := 0;
  v_entrada numeric(12,2) := 0;
  v_saldo numeric(12,2) := 0;
  v_parcela numeric(12,2) := 0;
BEGIN
  SELECT * INTO v_orc FROM public.orcamentos WHERE id = p_orcamento_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Orçamento não encontrado para recálculo';
  END IF;

  UPDATE public.orcamento_itens
  SET valor_total = GREATEST(0, ROUND((quantidade * valor_unitario) - desconto, 2))
  WHERE orcamento_id = p_orcamento_id;

  SELECT
    COALESCE(SUM(CASE WHEN tipo = 'produto' THEN ROUND(quantidade * valor_unitario, 2) ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN tipo = 'servico' THEN ROUND(quantidade * valor_unitario, 2) ELSE 0 END), 0),
    COALESCE(SUM(ROUND(LEAST(desconto, ROUND(quantidade * valor_unitario, 2)), 2)), 0)
  INTO v_sub_prod, v_sub_serv, v_desc_itens
  FROM public.orcamento_itens
  WHERE orcamento_id = p_orcamento_id;

  v_base_apos_itens := GREATEST(0, ROUND((v_sub_prod + v_sub_serv) - v_desc_itens, 2));

  IF v_orc.desconto_geral_tipo = 'percentual' THEN
    v_desc_geral := ROUND(v_base_apos_itens * LEAST(100, GREATEST(0, v_orc.desconto_geral_valor)) / 100.0, 2);
  ELSE
    v_desc_geral := LEAST(v_base_apos_itens, GREATEST(0, ROUND(v_orc.desconto_geral_valor, 2)));
  END IF;

  v_total := GREATEST(
    0,
    ROUND(
      v_base_apos_itens - v_desc_geral
      + GREATEST(0, v_orc.taxas_adicionais)
      + GREATEST(0, v_orc.frete)
      + GREATEST(0, v_orc.valor_instalacao),
      2
    )
  );

  v_entrada := LEAST(v_total, GREATEST(0, ROUND(v_orc.valor_entrada, 2)));
  v_saldo := GREATEST(0, ROUND(v_total - v_entrada, 2));
  v_parcela := ROUND(v_saldo / GREATEST(1, v_orc.numero_parcelas), 2);

  UPDATE public.orcamentos
  SET
    subtotal_produtos = v_sub_prod,
    subtotal_servicos = v_sub_serv,
    desconto_itens = v_desc_itens,
    desconto_geral_calculado = v_desc_geral,
    valor_total = v_total,
    valor_entrada = v_entrada,
    saldo_restante = v_saldo,
    valor_parcela = v_parcela
  WHERE id = p_orcamento_id;
END;
$$;

REVOKE ALL ON FUNCTION public.recalcular_totais_orcamento(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.recalcular_totais_orcamento(uuid) TO authenticated;

-- 16. Atualização automática de orçamentos vencidos
CREATE OR REPLACE FUNCTION public.atualizar_orcamentos_vencidos()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_emp uuid := public.usuario_empresa_id();
  v_count integer := 0;
  v_rec record;
BEGIN
  FOR v_rec IN
    SELECT id, status, numero, responsavel_id
    FROM public.orcamentos
    WHERE empresa_id = v_emp
      AND deleted_at IS NULL
      AND status IN ('rascunho', 'aguardando_aprovacao')
      AND data_validade < CURRENT_DATE
    FOR UPDATE SKIP LOCKED
  LOOP
    UPDATE public.orcamentos SET status = 'vencido' WHERE id = v_rec.id;

    INSERT INTO public.orcamento_historico_status (
      orcamento_id, status_anterior, status_novo, observacao, origem, usuario_nome
    ) VALUES (
      v_rec.id, v_rec.status, 'vencido', 'Prazo de validade atingido automaticamente.', 'sistema', 'Sistema'
    );

    INSERT INTO public.orcamento_notificacoes (
      empresa_id, orcamento_id, usuario_destino_id, titulo, mensagem, tipo
    ) VALUES (
      v_emp,
      v_rec.id,
      v_rec.responsavel_id,
      'Orçamento vencido: ' || v_rec.numero,
      'O orçamento ' || v_rec.numero || ' ultrapassou a data de validade e foi marcado como vencido.',
      'vencimento'
    );

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.atualizar_orcamentos_vencidos() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.atualizar_orcamentos_vencidos() TO authenticated;

-- 17. Consulta pública segura por token (sem exigir login)
CREATE OR REPLACE FUNCTION public.obter_orcamento_publico(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_hash text;
  v_tok public.orcamento_tokens%ROWTYPE;
  v_orc public.orcamentos%ROWTYPE;
  v_emp public.empresa_config%ROWTYPE;
  v_itens jsonb;
  v_aprov jsonb;
  v_motivo_indisponivel text := NULL;
BEGIN
  IF p_token IS NULL OR length(trim(p_token)) < 16 THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'Link de orçamento inválido.');
  END IF;

  v_hash := encode(sha256(convert_to(trim(p_token), 'UTF8')), 'hex');

  SELECT * INTO v_tok
  FROM public.orcamento_tokens
  WHERE token_hash = v_hash
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'Link de orçamento não encontrado ou inválido.');
  END IF;

  IF v_tok.revogado_em IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'Este link de compartilhamento foi revogado.');
  END IF;

  IF v_tok.expira_em < now() THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'Este link de compartilhamento expirou. Solicite um novo link à equipe.');
  END IF;

  SELECT * INTO v_orc
  FROM public.orcamentos
  WHERE id = v_tok.orcamento_id
  LIMIT 1;

  IF NOT FOUND OR v_orc.deleted_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'Orçamento não encontrado ou removido.');
  END IF;

  -- Atualiza status para vencido caso tenha expirado na data de validade
  IF v_orc.status IN ('rascunho', 'aguardando_aprovacao') AND v_orc.data_validade < CURRENT_DATE THEN
    UPDATE public.orcamentos SET status = 'vencido' WHERE id = v_orc.id;
    INSERT INTO public.orcamento_historico_status (
      orcamento_id, status_anterior, status_novo, observacao, origem, usuario_nome
    ) VALUES (
      v_orc.id, v_orc.status, 'vencido', 'Orçamento vencido ao ser acessado pelo cliente.', 'sistema', 'Sistema'
    );
    v_orc.status := 'vencido';
  END IF;

  UPDATE public.orcamento_tokens
  SET ultimo_acesso_em = now(), acessos_count = acessos_count + 1
  WHERE id = v_tok.id;

  IF v_orc.substituido_por_id IS NOT NULL OR v_orc.versao <> v_tok.versao_orcamento THEN
    v_motivo_indisponivel := 'Este orçamento foi substituído por uma nova versão. Solicite o link atualizado.';
  ELSIF v_orc.status = 'cancelado' THEN
    v_motivo_indisponivel := 'Este orçamento foi cancelado pela empresa e não pode mais ser aprovado.';
  ELSIF v_orc.status = 'vencido' THEN
    v_motivo_indisponivel := 'Este orçamento está vencido. Solicite uma revalidação à equipe.';
  END IF;

  SELECT * INTO v_emp FROM public.empresa_config WHERE id = v_orc.empresa_id;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', i.id,
        'ordem', i.ordem,
        'tipo', i.tipo,
        'codigo', i.codigo,
        'nome', i.nome,
        'descricao', i.descricao,
        'unidade', i.unidade,
        'quantidade', i.quantidade,
        'valor_unitario', i.valor_unitario,
        'desconto', i.desconto,
        'valor_total', i.valor_total
      ) ORDER BY i.ordem ASC, i.created_at ASC
    ),
    '[]'::jsonb
  ) INTO v_itens
  FROM public.orcamento_itens i
  WHERE i.orcamento_id = v_orc.id;

  SELECT to_jsonb(a) INTO v_aprov
  FROM (
    SELECT id, versao_orcamento, decisao, cliente_identificacao, cliente_documento, observacoes, assinatura_data_url, registrado_em
    FROM public.orcamento_aprovacoes
    WHERE orcamento_id = v_orc.id
    ORDER BY registrado_em DESC
    LIMIT 1
  ) a;

  RETURN jsonb_build_object(
    'ok', true,
    'pode_responder', (
      v_motivo_indisponivel IS NULL
      AND v_orc.status IN ('aguardando_aprovacao', 'rascunho')
    ),
    'motivo_bloqueio', v_motivo_indisponivel,
    'empresa', jsonb_build_object(
      'razao_social', v_emp.razao_social,
      'nome_fantasia', v_emp.nome_fantasia,
      'cnpj', v_emp.cnpj,
      'telefone', v_emp.telefone,
      'whatsapp', v_emp.whatsapp,
      'email', v_emp.email,
      'endereco', v_emp.endereco,
      'cidade', v_emp.cidade,
      'uf', v_emp.uf,
      'logo_url', v_emp.logo_url,
      'rodape_padrao', v_emp.rodape_padrao
    ),
    'orcamento', jsonb_build_object(
      'id', v_orc.id,
      'numero', v_orc.numero,
      'versao', v_orc.versao,
      'titulo', v_orc.titulo,
      'descricao', v_orc.descricao,
      'data_emissao', v_orc.data_emissao,
      'data_validade', v_orc.data_validade,
      'responsavel_nome', v_orc.responsavel_nome,
      'cliente_nome', v_orc.cliente_nome,
      'cliente_documento', v_orc.cliente_documento,
      'cliente_telefone', v_orc.cliente_telefone,
      'cliente_email', v_orc.cliente_email,
      'cliente_endereco', v_orc.cliente_endereco,
      'subtotal_produtos', v_orc.subtotal_produtos,
      'subtotal_servicos', v_orc.subtotal_servicos,
      'desconto_itens', v_orc.desconto_itens,
      'desconto_geral_tipo', v_orc.desconto_geral_tipo,
      'desconto_geral_valor', v_orc.desconto_geral_valor,
      'desconto_geral_calculado', v_orc.desconto_geral_calculado,
      'taxas_adicionais', v_orc.taxas_adicionais,
      'frete', v_orc.frete,
      'valor_instalacao', v_orc.valor_instalacao,
      'valor_total', v_orc.valor_total,
      'valor_entrada', v_orc.valor_entrada,
      'saldo_restante', v_orc.saldo_restante,
      'numero_parcelas', v_orc.numero_parcelas,
      'valor_parcela', v_orc.valor_parcela,
      'forma_pagamento', v_orc.forma_pagamento,
      'prazo_entrega', v_orc.prazo_entrega,
      'prazo_execucao', v_orc.prazo_execucao,
      'garantia', v_orc.garantia,
      'condicoes_instalacao', v_orc.condicoes_instalacao,
      'observacoes_gerais', v_orc.observacoes_gerais,
      'termos_condicoes', v_orc.termos_condicoes,
      'status', v_orc.status,
      'aprovado_em', v_orc.aprovado_em,
      'recusado_em', v_orc.recusado_em
    ),
    'itens', v_itens,
    'aprovacao', v_aprov
  );
END;
$$;

REVOKE ALL ON FUNCTION public.obter_orcamento_publico(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.obter_orcamento_publico(text) TO anon, authenticated;

-- 18. Registro público atômico de aprovação ou recusa pelo cliente
CREATE OR REPLACE FUNCTION public.responder_orcamento_publico(
  p_token text,
  p_decisao text,
  p_identificacao text,
  p_documento text DEFAULT NULL,
  p_observacoes text DEFAULT NULL,
  p_assinatura_data_url text DEFAULT NULL,
  p_user_agent text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_hash text;
  v_tok public.orcamento_tokens%ROWTYPE;
  v_orc public.orcamentos%ROWTYPE;
  v_novo_status public.orcamento_status;
  v_ident text := trim(COALESCE(p_identificacao, ''));
BEGIN
  IF p_token IS NULL OR length(trim(p_token)) < 16 THEN
    RAISE EXCEPTION 'Token de orçamento inválido.';
  END IF;

  IF p_decisao NOT IN ('aprovado', 'recusado') THEN
    RAISE EXCEPTION 'Decisão inválida.';
  END IF;

  IF length(v_ident) < 2 THEN
    RAISE EXCEPTION 'Informe seu nome completo ou identificação para registrar a resposta.';
  END IF;

  v_hash := encode(sha256(convert_to(trim(p_token), 'UTF8')), 'hex');

  SELECT * INTO v_tok
  FROM public.orcamento_tokens
  WHERE token_hash = v_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Link de compartilhamento não encontrado.';
  END IF;

  IF v_tok.revogado_em IS NOT NULL THEN
    RAISE EXCEPTION 'Este link foi revogado e não aceita mais respostas.';
  END IF;

  IF v_tok.expira_em < now() THEN
    RAISE EXCEPTION 'Este link de compartilhamento expirou.';
  END IF;

  SELECT * INTO v_orc
  FROM public.orcamentos
  WHERE id = v_tok.orcamento_id
  FOR UPDATE;

  IF NOT FOUND OR v_orc.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Orçamento não encontrado.';
  END IF;

  IF v_orc.substituido_por_id IS NOT NULL OR v_orc.versao <> v_tok.versao_orcamento THEN
    RAISE EXCEPTION 'Este orçamento foi substituído por uma nova versão e não pode ser aprovado por este link.';
  END IF;

  IF v_orc.status = 'cancelado' THEN
    RAISE EXCEPTION 'Orçamento cancelado não pode ser aprovado ou recusado.';
  END IF;

  IF v_orc.data_validade < CURRENT_DATE THEN
    UPDATE public.orcamentos SET status = 'vencido' WHERE id = v_orc.id;
    RAISE EXCEPTION 'Este orçamento venceu em % e não pode mais ser aprovado.', to_char(v_orc.data_validade, 'DD/MM/YYYY');
  END IF;

  IF v_orc.status = 'vencido' THEN
    RAISE EXCEPTION 'Orçamento vencido não pode ser aprovado.';
  END IF;

  IF v_orc.status NOT IN ('aguardando_aprovacao', 'rascunho') THEN
    RAISE EXCEPTION 'Este orçamento já possui uma definição registrada (%).', v_orc.status;
  END IF;

  v_novo_status := CASE WHEN p_decisao = 'aprovado' THEN 'aprovado'::public.orcamento_status ELSE 'recusado'::public.orcamento_status END;

  INSERT INTO public.orcamento_aprovacoes (
    orcamento_id,
    token_id,
    versao_orcamento,
    decisao,
    cliente_identificacao,
    cliente_documento,
    observacoes,
    assinatura_data_url,
    origem,
    user_agent
  ) VALUES (
    v_orc.id,
    v_tok.id,
    v_orc.versao,
    p_decisao,
    left(v_ident, 150),
    NULLIF(left(trim(COALESCE(p_documento, '')), 40), ''),
    NULLIF(left(trim(COALESCE(p_observacoes, '')), 1000), ''),
    p_assinatura_data_url,
    'link_publico',
    NULLIF(left(COALESCE(p_user_agent, ''), 400), '')
  );

  UPDATE public.orcamentos
  SET
    status = v_novo_status,
    aprovado_em = CASE WHEN p_decisao = 'aprovado' THEN now() ELSE aprovado_em END,
    recusado_em = CASE WHEN p_decisao = 'recusado' THEN now() ELSE recusado_em END
  WHERE id = v_orc.id;

  INSERT INTO public.orcamento_historico_status (
    orcamento_id,
    status_anterior,
    status_novo,
    observacao,
    origem,
    usuario_nome
  ) VALUES (
    v_orc.id,
    v_orc.status,
    v_novo_status,
    format(
      'Cliente "%s"%s registrou %s da versão v%s.%s',
      left(v_ident, 100),
      CASE WHEN NULLIF(trim(COALESCE(p_documento, '')), '') IS NOT NULL THEN ' (' || trim(p_documento) || ')' ELSE '' END,
      CASE WHEN p_decisao = 'aprovado' THEN 'aprovação' ELSE 'recusa' END,
      v_orc.versao,
      CASE WHEN NULLIF(trim(COALESCE(p_observacoes, '')), '') IS NOT NULL THEN ' Obs: ' || left(trim(p_observacoes), 300) ELSE '' END
    ),
    'cliente',
    'Cliente: ' || left(v_ident, 80)
  );

  INSERT INTO public.orcamento_notificacoes (
    empresa_id,
    orcamento_id,
    usuario_destino_id,
    titulo,
    mensagem,
    tipo
  ) VALUES (
    v_orc.empresa_id,
    v_orc.id,
    COALESCE(v_orc.responsavel_id, v_orc.created_by),
    CASE WHEN p_decisao = 'aprovado' THEN 'Orçamento aprovado: ' || v_orc.numero ELSE 'Orçamento recusado: ' || v_orc.numero END,
    format(
      '%s %s o orçamento %s (v%s) no valor de R$ %s.',
      left(v_ident, 100),
      CASE WHEN p_decisao = 'aprovado' THEN 'aprovou' ELSE 'recusou' END,
      v_orc.numero,
      v_orc.versao,
      replace(to_char(v_orc.valor_total, 'FM999999990.00'), '.', ',')
    ),
    CASE WHEN p_decisao = 'aprovado' THEN 'aprovacao' ELSE 'recusa' END
  );

  RETURN jsonb_build_object(
    'ok', true,
    'status', v_novo_status,
    'versao', v_orc.versao,
    'registrado_em', now()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.responder_orcamento_publico(text, text, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.responder_orcamento_publico(text, text, text, text, text, text, text) TO anon, authenticated;

-- 19. Conversão atômica de Orçamento aprovado -> Ordem de Serviço
CREATE OR REPLACE FUNCTION public.converter_orcamento_em_os(
  p_orcamento_id uuid,
  p_tecnico_id uuid DEFAULT NULL,
  p_aparelho text DEFAULT NULL,
  p_status_inicial public.os_status DEFAULT 'em_reparo',
  p_gerar_contas_receber boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_user_nome text;
  v_orc public.orcamentos%ROWTYPE;
  v_cliente_id uuid;
  v_os public.ordens_servico%ROWTYPE;
  v_valor_pecas numeric(12,2) := 0;
  v_valor_servicos numeric(12,2) := 0;
  v_resumo_itens text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado.';
  END IF;

  SELECT nome INTO v_user_nome FROM public.profiles WHERE id = v_uid;

  SELECT * INTO v_orc
  FROM public.orcamentos
  WHERE id = p_orcamento_id
    AND empresa_id = public.usuario_empresa_id()
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Orçamento não encontrado.';
  END IF;

  IF v_orc.convertido_os_id IS NOT NULL THEN
    RAISE EXCEPTION 'Este orçamento já foi convertido em Ordem de Serviço.';
  END IF;

  IF v_orc.status <> 'aprovado' THEN
    RAISE EXCEPTION 'Somente orçamentos aprovados podem ser convertidos em Ordem de Serviço (status atual: %).', v_orc.status;
  END IF;

  -- Garante vínculo com cliente cadastrado
  v_cliente_id := v_orc.cliente_id;
  IF v_cliente_id IS NULL THEN
    INSERT INTO public.clientes (nome, telefone, email, documento, endereco, created_by)
    VALUES (
      v_orc.cliente_nome,
      COALESCE(NULLIF(v_orc.cliente_telefone, ''), ''),
      v_orc.cliente_email,
      v_orc.cliente_documento,
      v_orc.cliente_endereco,
      v_uid
    )
    RETURNING id INTO v_cliente_id;
  END IF;

  -- Proporciona peças e mão de obra respeitando o valor total líquido
  v_valor_pecas := GREATEST(0, ROUND(
    (SELECT COALESCE(SUM(valor_total), 0) FROM public.orcamento_itens WHERE orcamento_id = v_orc.id AND tipo = 'produto'),
    2
  ));
  IF v_valor_pecas > v_orc.valor_total THEN
    v_valor_pecas := v_orc.valor_total;
  END IF;
  v_valor_servicos := GREATEST(0, ROUND(v_orc.valor_total - v_valor_pecas, 2));

  SELECT string_agg(
    format('- [%s] %s (Qtd: %s x R$ %s)', upper(tipo::text), nome, trim(trailing '0' from trim(trailing '.' from quantidade::text)), to_char(valor_unitario, 'FM999999990.00')),
    E'\n'
    ORDER BY ordem
  ) INTO v_resumo_itens
  FROM public.orcamento_itens
  WHERE orcamento_id = v_orc.id;

  INSERT INTO public.ordens_servico (
    cliente_id,
    orcamento_id,
    aparelho,
    defeito_relatado,
    diagnostico,
    valor_pecas,
    valor_mao_obra,
    prazo,
    tecnico_id,
    status,
    garantia_dias,
    created_by
  ) VALUES (
    v_cliente_id,
    v_orc.id,
    COALESCE(NULLIF(trim(p_aparelho), ''), left(v_orc.titulo, 60)),
    COALESCE(NULLIF(v_orc.descricao, ''), v_orc.titulo),
    left(concat_ws(E'\n\n', 'Gerado a partir do Orçamento ' || v_orc.numero || ' (v' || v_orc.versao || '):', v_resumo_itens, NULLIF(v_orc.observacoes_gerais, '')), 1000),
    v_valor_pecas,
    v_valor_servicos,
    CURRENT_DATE + 3,
    COALESCE(p_tecnico_id, v_orc.responsavel_id),
    p_status_inicial,
    90,
    v_uid
  )
  RETURNING * INTO v_os;

  INSERT INTO public.os_historico (os_id, status, observacao, usuario_id, usuario_nome)
  VALUES (
    v_os.id,
    v_os.status,
    'OS criada automaticamente pela conversão do orçamento aprovado ' || v_orc.numero || '.',
    v_uid,
    COALESCE(v_user_nome, 'Equipe')
  );

  IF p_gerar_contas_receber AND v_orc.valor_total > 0 AND public.is_admin_or_atendente(v_uid) THEN
    INSERT INTO public.contas_receber (
      empresa_id, orcamento_id, os_id, cliente_id, cliente_nome,
      descricao, parcela_numero, total_parcelas, valor, valor_pago,
      data_vencimento, forma_pagamento, status, created_by
    ) VALUES (
      v_orc.empresa_id,
      v_orc.id,
      v_os.id,
      v_cliente_id,
      v_orc.cliente_nome,
      'OS ' || v_os.numero || ' (Orçamento ' || v_orc.numero || ')',
      1,
      1,
      v_orc.valor_total,
      0,
      CURRENT_DATE + 7,
      v_orc.forma_pagamento,
      'pendente',
      v_uid
    );
  END IF;

  UPDATE public.orcamentos
  SET
    status = 'convertido',
    convertido_em = now(),
    convertido_os_id = v_os.id,
    cliente_id = v_cliente_id,
    updated_by = v_uid
  WHERE id = v_orc.id;

  INSERT INTO public.orcamento_historico_status (
    orcamento_id, status_anterior, status_novo, observacao, origem, usuario_id, usuario_nome
  ) VALUES (
    v_orc.id, 'aprovado', 'convertido', 'Convertido na OS ' || v_os.numero || '.', 'usuario', v_uid, COALESCE(v_user_nome, 'Equipe')
  );

  INSERT INTO public.orcamento_historico_alteracoes (
    orcamento_id, versao, tipo_acao, campo_resumo, dados_novos, usuario_id, usuario_nome
  ) VALUES (
    v_orc.id,
    v_orc.versao,
    'conversao_os',
    'Orçamento convertido na Ordem de Serviço ' || v_os.numero,
    jsonb_build_object('os_id', v_os.id, 'os_numero', v_os.numero, 'gerar_contas_receber', p_gerar_contas_receber),
    v_uid,
    COALESCE(v_user_nome, 'Equipe')
  );

  RETURN jsonb_build_object('ok', true, 'os_id', v_os.id, 'os_numero', v_os.numero);
END;
$$;

REVOKE ALL ON FUNCTION public.converter_orcamento_em_os(uuid, uuid, text, public.os_status, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.converter_orcamento_em_os(uuid, uuid, text, public.os_status, boolean) TO authenticated;

-- 20. Conversão atômica de Orçamento aprovado -> Venda + Contas a Receber + Baixa de Estoque
CREATE OR REPLACE FUNCTION public.converter_orcamento_em_venda(
  p_orcamento_id uuid,
  p_gerar_contas_receber boolean DEFAULT true,
  p_marcar_entrada_paga boolean DEFAULT false,
  p_baixar_estoque boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_user_nome text;
  v_orc public.orcamentos%ROWTYPE;
  v_venda public.vendas%ROWTYPE;
  v_item record;
  v_peca public.pecas%ROWTYPE;
  v_val_prod numeric(12,2) := 0;
  v_val_serv numeric(12,2) := 0;
  v_desc_total numeric(12,2) := 0;
  v_acrescimos numeric(12,2) := 0;
  v_restante_cents integer;
  v_parcelas integer;
  v_base_cents integer;
  v_sobra_cents integer;
  v_i integer;
  v_valor_parc numeric(12,2);
  v_vencimento date;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado.';
  END IF;

  IF NOT public.is_admin_or_atendente(v_uid) THEN
    RAISE EXCEPTION 'Apenas Administradores ou Atendentes podem converter orçamentos em venda financeira.';
  END IF;

  SELECT nome INTO v_user_nome FROM public.profiles WHERE id = v_uid;

  SELECT * INTO v_orc
  FROM public.orcamentos
  WHERE id = p_orcamento_id
    AND empresa_id = public.usuario_empresa_id()
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Orçamento não encontrado.';
  END IF;

  IF v_orc.convertido_venda_id IS NOT NULL THEN
    RAISE EXCEPTION 'Este orçamento já foi convertido em venda.';
  END IF;

  IF v_orc.status <> 'aprovado' THEN
    RAISE EXCEPTION 'Somente orçamentos aprovados podem ser convertidos em venda (status atual: %).', v_orc.status;
  END IF;

  -- Verifica e baixa estoque somente nesta etapa se solicitado
  IF p_baixar_estoque THEN
    FOR v_item IN
      SELECT * FROM public.orcamento_itens
      WHERE orcamento_id = v_orc.id AND tipo = 'produto' AND peca_id IS NOT NULL
    LOOP
      SELECT * INTO v_peca FROM public.pecas WHERE id = v_item.peca_id FOR UPDATE;
      IF FOUND THEN
        IF v_peca.quantidade < CEIL(v_item.quantidade) THEN
          RAISE EXCEPTION 'Estoque insuficiente para "%" (disponível: %, necessário: %).',
            v_peca.nome, v_peca.quantidade, CEIL(v_item.quantidade);
        END IF;
        UPDATE public.pecas
        SET quantidade = quantidade - CEIL(v_item.quantidade)::integer
        WHERE id = v_peca.id;
      END IF;
    END LOOP;
  END IF;

  v_val_prod := v_orc.subtotal_produtos;
  v_val_serv := v_orc.subtotal_servicos;
  v_desc_total := ROUND(v_orc.desconto_itens + v_orc.desconto_geral_calculado, 2);
  v_acrescimos := ROUND(v_orc.taxas_adicionais + v_orc.frete + v_orc.valor_instalacao, 2);

  INSERT INTO public.vendas (
    empresa_id,
    orcamento_id,
    cliente_id,
    cliente_nome,
    vendedor_id,
    vendedor_nome,
    valor_produtos,
    valor_servicos,
    desconto,
    taxas_frete_instalacao,
    valor_total,
    forma_pagamento,
    status,
    estoque_baixado,
    observacoes,
    created_by
  ) VALUES (
    v_orc.empresa_id,
    v_orc.id,
    v_orc.cliente_id,
    v_orc.cliente_nome,
    v_orc.responsavel_id,
    v_orc.responsavel_nome,
    v_val_prod,
    v_val_serv,
    v_desc_total,
    v_acrescimos,
    v_orc.valor_total,
    v_orc.forma_pagamento,
    CASE WHEN p_marcar_entrada_paga AND v_orc.saldo_restante = 0 THEN 'concluida' ELSE 'pendente' END,
    p_baixar_estoque,
    'Convertido a partir do orçamento ' || v_orc.numero || ' (v' || v_orc.versao || ').',
    v_uid
  )
  RETURNING * INTO v_venda;

  INSERT INTO public.venda_itens (
    venda_id, tipo, peca_id, codigo, nome, quantidade, valor_unitario, desconto, valor_total
  )
  SELECT
    v_venda.id, tipo, peca_id, codigo, nome, quantidade, valor_unitario, desconto, valor_total
  FROM public.orcamento_itens
  WHERE orcamento_id = v_orc.id
  ORDER BY ordem;

  -- Geração de lançamentos no Contas a Receber
  IF p_gerar_contas_receber AND v_orc.valor_total > 0 THEN
    IF v_orc.valor_entrada > 0 THEN
      INSERT INTO public.contas_receber (
        empresa_id, orcamento_id, venda_id, cliente_id, cliente_nome,
        descricao, parcela_numero, total_parcelas, valor, valor_pago,
        data_vencimento, data_pagamento, forma_pagamento, status, created_by
      ) VALUES (
        v_orc.empresa_id,
        v_orc.id,
        v_venda.id,
        v_orc.cliente_id,
        v_orc.cliente_nome,
        'Entrada — ' || v_orc.numero || ' (' || v_venda.numero || ')',
        1,
        1,
        v_orc.valor_entrada,
        CASE WHEN p_marcar_entrada_paga THEN v_orc.valor_entrada ELSE 0 END,
        CURRENT_DATE,
        CASE WHEN p_marcar_entrada_paga THEN now() ELSE NULL END,
        v_orc.forma_pagamento,
        CASE WHEN p_marcar_entrada_paga THEN 'pago' ELSE 'pendente' END,
        v_uid
      );
    END IF;

    IF v_orc.saldo_restante > 0 THEN
      v_parcelas := GREATEST(1, v_orc.numero_parcelas);
      v_restante_cents := ROUND(v_orc.saldo_restante * 100)::integer;
      v_base_cents := v_restante_cents / v_parcelas;
      v_sobra_cents := v_restante_cents - (v_base_cents * v_parcelas);

      FOR v_i IN 1..v_parcelas LOOP
        v_valor_parc := (v_base_cents + CASE WHEN v_i = 1 THEN v_sobra_cents ELSE 0 END) / 100.0;
        v_vencimento := CASE WHEN v_orc.valor_entrada > 0 THEN CURRENT_DATE + (v_i * 30) ELSE CURRENT_DATE + ((v_i - 1) * 30) END;

        INSERT INTO public.contas_receber (
          empresa_id, orcamento_id, venda_id, cliente_id, cliente_nome,
          descricao, parcela_numero, total_parcelas, valor, valor_pago,
          data_vencimento, data_pagamento, forma_pagamento, status, created_by
        ) VALUES (
          v_orc.empresa_id,
          v_orc.id,
          v_venda.id,
          v_orc.cliente_id,
          v_orc.cliente_nome,
          format('Parcela %s/%s — %s (%s)', v_i, v_parcelas, v_orc.numero, v_venda.numero),
          v_i,
          v_parcelas,
          v_valor_parc,
          CASE WHEN v_orc.valor_entrada = 0 AND v_parcelas = 1 AND p_marcar_entrada_paga THEN v_valor_parc ELSE 0 END,
          v_vencimento,
          CASE WHEN v_orc.valor_entrada = 0 AND v_parcelas = 1 AND p_marcar_entrada_paga THEN now() ELSE NULL END,
          v_orc.forma_pagamento,
          CASE WHEN v_orc.valor_entrada = 0 AND v_parcelas = 1 AND p_marcar_entrada_paga THEN 'pago' ELSE 'pendente' END,
          v_uid
        );
      END LOOP;
    END IF;
  END IF;

  UPDATE public.orcamentos
  SET
    status = 'convertido',
    convertido_em = now(),
    convertido_venda_id = v_venda.id,
    updated_by = v_uid
  WHERE id = v_orc.id;

  INSERT INTO public.orcamento_historico_status (
    orcamento_id, status_anterior, status_novo, observacao, origem, usuario_id, usuario_nome
  ) VALUES (
    v_orc.id, 'aprovado', 'convertido', 'Convertido na venda ' || v_venda.numero || '.', 'usuario', v_uid, COALESCE(v_user_nome, 'Equipe')
  );

  INSERT INTO public.orcamento_historico_alteracoes (
    orcamento_id, versao, tipo_acao, campo_resumo, dados_novos, usuario_id, usuario_nome
  ) VALUES (
    v_orc.id,
    v_orc.versao,
    'conversao_venda',
    'Orçamento convertido na venda ' || v_venda.numero,
    jsonb_build_object(
      'venda_id', v_venda.id,
      'venda_numero', v_venda.numero,
      'gerou_contas_receber', p_gerar_contas_receber,
      'baixou_estoque', p_baixar_estoque
    ),
    v_uid,
    COALESCE(v_user_nome, 'Equipe')
  );

  RETURN jsonb_build_object(
    'ok', true,
    'venda_id', v_venda.id,
    'venda_numero', v_venda.numero
  );
END;
$$;

REVOKE ALL ON FUNCTION public.converter_orcamento_em_venda(uuid, boolean, boolean, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.converter_orcamento_em_venda(uuid, boolean, boolean, boolean) TO authenticated;


-- 21. Exclusão lógica segura (restrita a administradores + trilha de auditoria)
CREATE OR REPLACE FUNCTION public.excluir_orcamento_logico(p_orcamento_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_user_nome text;
  v_orc public.orcamentos%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado.';
  END IF;

  IF NOT public.has_role(v_uid, 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Apenas administradores possuem permissão para excluir orçamentos.';
  END IF;

  SELECT nome INTO v_user_nome FROM public.profiles WHERE id = v_uid;

  SELECT * INTO v_orc
  FROM public.orcamentos
  WHERE id = p_orcamento_id
    AND empresa_id = public.usuario_empresa_id()
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Orçamento não encontrado ou já excluído.';
  END IF;

  IF v_orc.status = 'convertido' THEN
    RAISE EXCEPTION 'Orçamentos já convertidos em venda ou OS não podem ser excluídos.';
  END IF;

  UPDATE public.orcamentos
  SET
    deleted_at = now(),
    deleted_by = v_uid,
    updated_by = v_uid
  WHERE id = v_orc.id;

  UPDATE public.orcamento_tokens
  SET revogado_em = COALESCE(revogado_em, now()),
      revogado_por = COALESCE(revogado_por, v_uid)
  WHERE orcamento_id = v_orc.id;

  INSERT INTO public.orcamento_historico_alteracoes (
    orcamento_id, versao, tipo_acao, campo_resumo, dados_anteriores, usuario_id, usuario_nome
  ) VALUES (
    v_orc.id,
    v_orc.versao,
    'exclusao_logica',
    'Orçamento excluído logicamente (' || v_orc.numero || ')',
    jsonb_build_object('status', v_orc.status, 'valor_total', v_orc.valor_total),
    v_uid,
    COALESCE(v_user_nome, 'Administrador')
  );

  RETURN jsonb_build_object('ok', true, 'id', v_orc.id, 'numero', v_orc.numero);
END;
$$;

REVOKE ALL ON FUNCTION public.excluir_orcamento_logico(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.excluir_orcamento_logico(uuid) TO authenticated;
