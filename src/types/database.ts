export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5";
  };
  public: {
    Tables: {
      clientes: {
        Row: {
          created_at: string;
          created_by: string | null;
          documento: string | null;
          email: string | null;
          endereco: string | null;
          id: string;
          nome: string;
          observacoes: string | null;
          telefone: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          documento?: string | null;
          email?: string | null;
          endereco?: string | null;
          id?: string;
          nome: string;
          observacoes?: string | null;
          telefone?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          documento?: string | null;
          email?: string | null;
          endereco?: string | null;
          id?: string;
          nome?: string;
          observacoes?: string | null;
          telefone?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      ordens_servico: {
        Row: {
          acessorios: string | null;
          aparelho: string;
          cliente_id: string;
          created_at: string;
          created_by: string | null;
          defeito_relatado: string;
          diagnostico: string | null;
          entregue_em: string | null;
          estado_fisico: string | null;
          garantia_dias: number;
          id: string;
          imei: string | null;
          marca: string | null;
          modelo: string | null;
          numero: string;
          orcamento_id: string | null;
          prazo: string | null;
          status: Database["public"]["Enums"]["os_status"];
          tecnico_id: string | null;
          updated_at: string;
          valor_mao_obra: number;
          valor_pecas: number;
        };
        Insert: {
          acessorios?: string | null;
          aparelho?: string;
          cliente_id: string;
          created_at?: string;
          created_by?: string | null;
          defeito_relatado?: string;
          diagnostico?: string | null;
          entregue_em?: string | null;
          estado_fisico?: string | null;
          garantia_dias?: number;
          id?: string;
          imei?: string | null;
          marca?: string | null;
          modelo?: string | null;
          numero?: string;
          orcamento_id?: string | null;
          prazo?: string | null;
          status?: Database["public"]["Enums"]["os_status"];
          tecnico_id?: string | null;
          updated_at?: string;
          valor_mao_obra?: number;
          valor_pecas?: number;
        };
        Update: {
          acessorios?: string | null;
          aparelho?: string;
          cliente_id?: string;
          created_at?: string;
          created_by?: string | null;
          defeito_relatado?: string;
          diagnostico?: string | null;
          entregue_em?: string | null;
          estado_fisico?: string | null;
          garantia_dias?: number;
          id?: string;
          imei?: string | null;
          marca?: string | null;
          modelo?: string | null;
          numero?: string;
          orcamento_id?: string | null;
          prazo?: string | null;
          status?: Database["public"]["Enums"]["os_status"];
          tecnico_id?: string | null;
          updated_at?: string;
          valor_mao_obra?: number;
          valor_pecas?: number;
        };
        Relationships: [
          {
            foreignKeyName: "ordens_servico_cliente_id_fkey";
            columns: ["cliente_id"];
            isOneToOne: false;
            referencedRelation: "clientes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ordens_servico_tecnico_id_fkey";
            columns: ["tecnico_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      os_historico: {
        Row: {
          created_at: string;
          id: string;
          observacao: string | null;
          os_id: string;
          status: Database["public"]["Enums"]["os_status"];
          usuario_id: string | null;
          usuario_nome: string | null;
        };
        Insert: {
          created_at?: string;
          id?: string;
          observacao?: string | null;
          os_id: string;
          status: Database["public"]["Enums"]["os_status"];
          usuario_id?: string | null;
          usuario_nome?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          observacao?: string | null;
          os_id?: string;
          status?: Database["public"]["Enums"]["os_status"];
          usuario_id?: string | null;
          usuario_nome?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "os_historico_os_id_fkey";
            columns: ["os_id"];
            isOneToOne: false;
            referencedRelation: "ordens_servico";
            referencedColumns: ["id"];
          },
        ];
      };
      pecas: {
        Row: {
          codigo: string | null;
          created_at: string;
          custo: number;
          id: string;
          nome: string;
          preco: number;
          quantidade: number;
          quantidade_minima: number;
          updated_at: string;
        };
        Insert: {
          codigo?: string | null;
          created_at?: string;
          custo?: number;
          id?: string;
          nome: string;
          preco?: number;
          quantidade?: number;
          quantidade_minima?: number;
          updated_at?: string;
        };
        Update: {
          codigo?: string | null;
          created_at?: string;
          custo?: number;
          id?: string;
          nome?: string;
          preco?: number;
          quantidade?: number;
          quantidade_minima?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          assinatura_atualizada_em: string | null;
          assinatura_digital: string | null;
          assinatura_tipo: string | null;
          ativo: boolean;
          created_at: string;
          email: string;
          empresa_id: string;
          id: string;
          nome: string;
          telefone: string | null;
          updated_at: string;
        };
        Insert: {
          assinatura_atualizada_em?: string | null;
          assinatura_digital?: string | null;
          assinatura_tipo?: string | null;
          ativo?: boolean;
          created_at?: string;
          email?: string;
          empresa_id?: string;
          id: string;
          nome?: string;
          telefone?: string | null;
          updated_at?: string;
        };
        Update: {
          assinatura_atualizada_em?: string | null;
          assinatura_digital?: string | null;
          assinatura_tipo?: string | null;
          ativo?: boolean;
          created_at?: string;
          email?: string;
          empresa_id?: string;
          id?: string;
          nome?: string;
          telefone?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      user_roles: {
        Row: {
          created_at: string;
          id: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          user_id?: string;
        };
        Relationships: [];
      };
      empresa_config: {
        Row: {
          cep: string | null;
          cidade: string;
          cnpj: string | null;
          created_at: string;
          email: string | null;
          endereco: string | null;
          id: string;
          inscricao_estadual: string | null;
          logo_url: string | null;
          nome_fantasia: string;
          razao_social: string;
          rodape_padrao: string | null;
          telefone: string | null;
          uf: string;
          updated_at: string;
          whatsapp: string | null;
        };
        Insert: {
          cep?: string | null;
          cidade?: string;
          cnpj?: string | null;
          created_at?: string;
          email?: string | null;
          endereco?: string | null;
          id?: string;
          inscricao_estadual?: string | null;
          logo_url?: string | null;
          nome_fantasia: string;
          razao_social: string;
          rodape_padrao?: string | null;
          telefone?: string | null;
          uf?: string;
          updated_at?: string;
          whatsapp?: string | null;
        };
        Update: {
          cep?: string | null;
          cidade?: string;
          cnpj?: string | null;
          created_at?: string;
          email?: string | null;
          endereco?: string | null;
          id?: string;
          inscricao_estadual?: string | null;
          logo_url?: string | null;
          nome_fantasia?: string;
          razao_social?: string;
          rodape_padrao?: string | null;
          telefone?: string | null;
          uf?: string;
          updated_at?: string;
          whatsapp?: string | null;
        };
        Relationships: [];
      };
      servicos_catalogo: {
        Row: {
          ativo: boolean;
          codigo: string | null;
          created_at: string;
          descricao: string | null;
          empresa_id: string;
          garantia_padrao: string | null;
          id: string;
          nome: string;
          unidade: string;
          updated_at: string;
          valor_padrao: number;
        };
        Insert: {
          ativo?: boolean;
          codigo?: string | null;
          created_at?: string;
          descricao?: string | null;
          empresa_id?: string;
          garantia_padrao?: string | null;
          id?: string;
          nome: string;
          unidade?: string;
          updated_at?: string;
          valor_padrao?: number;
        };
        Update: {
          ativo?: boolean;
          codigo?: string | null;
          created_at?: string;
          descricao?: string | null;
          empresa_id?: string;
          garantia_padrao?: string | null;
          id?: string;
          nome?: string;
          unidade?: string;
          updated_at?: string;
          valor_padrao?: number;
        };
        Relationships: [];
      };
      orcamento_condicoes_modelos: {
        Row: {
          condicoes_instalacao: string | null;
          created_at: string;
          created_by: string | null;
          empresa_id: string;
          forma_pagamento: Database["public"]["Enums"]["forma_pagamento_comercial"];
          garantia: string | null;
          id: string;
          nome: string;
          numero_parcelas: number;
          observacoes_gerais: string | null;
          padrao: boolean;
          prazo_entrega: string | null;
          prazo_execucao: string | null;
          termos_condicoes: string | null;
          updated_at: string;
        };
        Insert: {
          condicoes_instalacao?: string | null;
          created_at?: string;
          created_by?: string | null;
          empresa_id?: string;
          forma_pagamento?: Database["public"]["Enums"]["forma_pagamento_comercial"];
          garantia?: string | null;
          id?: string;
          nome: string;
          numero_parcelas?: number;
          observacoes_gerais?: string | null;
          padrao?: boolean;
          prazo_entrega?: string | null;
          prazo_execucao?: string | null;
          termos_condicoes?: string | null;
          updated_at?: string;
        };
        Update: {
          condicoes_instalacao?: string | null;
          created_at?: string;
          created_by?: string | null;
          empresa_id?: string;
          forma_pagamento?: Database["public"]["Enums"]["forma_pagamento_comercial"];
          garantia?: string | null;
          id?: string;
          nome?: string;
          numero_parcelas?: number;
          observacoes_gerais?: string | null;
          padrao?: boolean;
          prazo_entrega?: string | null;
          prazo_execucao?: string | null;
          termos_condicoes?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      orcamentos: {
        Row: {
          aprovado_em: string | null;
          cancelado_em: string | null;
          cliente_documento: string | null;
          cliente_email: string | null;
          cliente_endereco: string | null;
          cliente_id: string | null;
          cliente_nome: string;
          cliente_telefone: string | null;
          condicao_comercial_modelo_id: string | null;
          condicoes_instalacao: string | null;
          convertido_em: string | null;
          convertido_os_id: string | null;
          convertido_venda_id: string | null;
          created_at: string;
          created_by: string | null;
          data_emissao: string;
          data_validade: string;
          deleted_at: string | null;
          deleted_by: string | null;
          desconto_geral_calculado: number;
          desconto_geral_tipo: Database["public"]["Enums"]["desconto_geral_tipo"];
          desconto_geral_valor: number;
          desconto_itens: number;
          descricao: string | null;
          empresa_id: string;
          enviado_em: string | null;
          forma_pagamento: Database["public"]["Enums"]["forma_pagamento_comercial"];
          frete: number;
          garantia: string | null;
          id: string;
          numero: string;
          numero_parcelas: number;
          observacoes_gerais: string | null;
          orcamento_origem_id: string | null;
          prazo_entrega: string | null;
          prazo_execucao: string | null;
          recusado_em: string | null;
          responsavel_id: string | null;
          responsavel_nome: string;
          saldo_restante: number;
          status: Database["public"]["Enums"]["orcamento_status"];
          substituido_por_id: string | null;
          subtotal_produtos: number;
          subtotal_servicos: number;
          taxas_adicionais: number;
          termos_condicoes: string | null;
          titulo: string;
          updated_at: string;
          updated_by: string | null;
          valor_entrada: number;
          valor_instalacao: number;
          valor_parcela: number;
          valor_total: number;
          versao: number;
        };
        Insert: {
          aprovado_em?: string | null;
          cancelado_em?: string | null;
          cliente_documento?: string | null;
          cliente_email?: string | null;
          cliente_endereco?: string | null;
          cliente_id?: string | null;
          cliente_nome: string;
          cliente_telefone?: string | null;
          condicao_comercial_modelo_id?: string | null;
          condicoes_instalacao?: string | null;
          convertido_em?: string | null;
          convertido_os_id?: string | null;
          convertido_venda_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          data_emissao?: string;
          data_validade: string;
          deleted_at?: string | null;
          deleted_by?: string | null;
          desconto_geral_calculado?: number;
          desconto_geral_tipo?: Database["public"]["Enums"]["desconto_geral_tipo"];
          desconto_geral_valor?: number;
          desconto_itens?: number;
          descricao?: string | null;
          empresa_id?: string;
          enviado_em?: string | null;
          forma_pagamento?: Database["public"]["Enums"]["forma_pagamento_comercial"];
          frete?: number;
          garantia?: string | null;
          id?: string;
          numero?: string;
          numero_parcelas?: number;
          observacoes_gerais?: string | null;
          orcamento_origem_id?: string | null;
          prazo_entrega?: string | null;
          prazo_execucao?: string | null;
          recusado_em?: string | null;
          responsavel_id?: string | null;
          responsavel_nome?: string;
          saldo_restante?: number;
          status?: Database["public"]["Enums"]["orcamento_status"];
          substituido_por_id?: string | null;
          subtotal_produtos?: number;
          subtotal_servicos?: number;
          taxas_adicionais?: number;
          termos_condicoes?: string | null;
          titulo: string;
          updated_at?: string;
          updated_by?: string | null;
          valor_entrada?: number;
          valor_instalacao?: number;
          valor_parcela?: number;
          valor_total?: number;
          versao?: number;
        };
        Update: {
          aprovado_em?: string | null;
          cancelado_em?: string | null;
          cliente_documento?: string | null;
          cliente_email?: string | null;
          cliente_endereco?: string | null;
          cliente_id?: string | null;
          cliente_nome?: string;
          cliente_telefone?: string | null;
          condicao_comercial_modelo_id?: string | null;
          condicoes_instalacao?: string | null;
          convertido_em?: string | null;
          convertido_os_id?: string | null;
          convertido_venda_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          data_emissao?: string;
          data_validade?: string;
          deleted_at?: string | null;
          deleted_by?: string | null;
          desconto_geral_calculado?: number;
          desconto_geral_tipo?: Database["public"]["Enums"]["desconto_geral_tipo"];
          desconto_geral_valor?: number;
          desconto_itens?: number;
          descricao?: string | null;
          empresa_id?: string;
          enviado_em?: string | null;
          forma_pagamento?: Database["public"]["Enums"]["forma_pagamento_comercial"];
          frete?: number;
          garantia?: string | null;
          id?: string;
          numero?: string;
          numero_parcelas?: number;
          observacoes_gerais?: string | null;
          orcamento_origem_id?: string | null;
          prazo_entrega?: string | null;
          prazo_execucao?: string | null;
          recusado_em?: string | null;
          responsavel_id?: string | null;
          responsavel_nome?: string;
          saldo_restante?: number;
          status?: Database["public"]["Enums"]["orcamento_status"];
          substituido_por_id?: string | null;
          subtotal_produtos?: number;
          subtotal_servicos?: number;
          taxas_adicionais?: number;
          termos_condicoes?: string | null;
          titulo?: string;
          updated_at?: string;
          updated_by?: string | null;
          valor_entrada?: number;
          valor_instalacao?: number;
          valor_parcela?: number;
          valor_total?: number;
          versao?: number;
        };
        Relationships: [
          {
            foreignKeyName: "orcamentos_cliente_id_fkey";
            columns: ["cliente_id"];
            isOneToOne: false;
            referencedRelation: "clientes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "orcamentos_responsavel_id_fkey";
            columns: ["responsavel_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      orcamento_itens: {
        Row: {
          codigo: string | null;
          created_at: string;
          desconto: number;
          descricao: string | null;
          id: string;
          nome: string;
          orcamento_id: string;
          ordem: number;
          peca_id: string | null;
          quantidade: number;
          servico_id: string | null;
          tipo: Database["public"]["Enums"]["orcamento_item_tipo"];
          unidade: string;
          updated_at: string;
          valor_total: number;
          valor_unitario: number;
        };
        Insert: {
          codigo?: string | null;
          created_at?: string;
          desconto?: number;
          descricao?: string | null;
          id?: string;
          nome: string;
          orcamento_id: string;
          ordem?: number;
          peca_id?: string | null;
          quantidade?: number;
          servico_id?: string | null;
          tipo?: Database["public"]["Enums"]["orcamento_item_tipo"];
          unidade?: string;
          updated_at?: string;
          valor_total?: number;
          valor_unitario?: number;
        };
        Update: {
          codigo?: string | null;
          created_at?: string;
          desconto?: number;
          descricao?: string | null;
          id?: string;
          nome?: string;
          orcamento_id?: string;
          ordem?: number;
          peca_id?: string | null;
          quantidade?: number;
          servico_id?: string | null;
          tipo?: Database["public"]["Enums"]["orcamento_item_tipo"];
          unidade?: string;
          updated_at?: string;
          valor_total?: number;
          valor_unitario?: number;
        };
        Relationships: [];
      };
      orcamento_historico_alteracoes: {
        Row: {
          campo_resumo: string;
          created_at: string;
          dados_anteriores: Json | null;
          dados_novos: Json | null;
          id: string;
          orcamento_id: string;
          tipo_acao: string;
          usuario_id: string | null;
          usuario_nome: string | null;
          versao: number;
        };
        Insert: {
          campo_resumo: string;
          created_at?: string;
          dados_anteriores?: Json | null;
          dados_novos?: Json | null;
          id?: string;
          orcamento_id: string;
          tipo_acao: string;
          usuario_id?: string | null;
          usuario_nome?: string | null;
          versao?: number;
        };
        Update: {
          campo_resumo?: string;
          created_at?: string;
          dados_anteriores?: Json | null;
          dados_novos?: Json | null;
          id?: string;
          orcamento_id?: string;
          tipo_acao?: string;
          usuario_id?: string | null;
          usuario_nome?: string | null;
          versao?: number;
        };
        Relationships: [];
      };
      orcamento_historico_status: {
        Row: {
          created_at: string;
          id: string;
          observacao: string | null;
          orcamento_id: string;
          origem: string;
          status_anterior: Database["public"]["Enums"]["orcamento_status"] | null;
          status_novo: Database["public"]["Enums"]["orcamento_status"];
          usuario_id: string | null;
          usuario_nome: string | null;
        };
        Insert: {
          created_at?: string;
          id?: string;
          observacao?: string | null;
          orcamento_id: string;
          origem?: string;
          status_anterior?: Database["public"]["Enums"]["orcamento_status"] | null;
          status_novo: Database["public"]["Enums"]["orcamento_status"];
          usuario_id?: string | null;
          usuario_nome?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          observacao?: string | null;
          orcamento_id?: string;
          origem?: string;
          status_anterior?: Database["public"]["Enums"]["orcamento_status"] | null;
          status_novo?: Database["public"]["Enums"]["orcamento_status"];
          usuario_id?: string | null;
          usuario_nome?: string | null;
        };
        Relationships: [];
      };
      orcamento_tokens: {
        Row: {
          acessos_count: number;
          created_at: string;
          criado_por: string | null;
          expira_em: string;
          id: string;
          orcamento_id: string;
          revogado_em: string | null;
          revogado_por: string | null;
          token: string;
          token_hash: string;
          ultimo_acesso_em: string | null;
          versao_orcamento: number;
        };
        Insert: {
          acessos_count?: number;
          created_at?: string;
          criado_por?: string | null;
          expira_em: string;
          id?: string;
          orcamento_id: string;
          revogado_em?: string | null;
          revogado_por?: string | null;
          token: string;
          token_hash: string;
          ultimo_acesso_em?: string | null;
          versao_orcamento: number;
        };
        Update: {
          acessos_count?: number;
          created_at?: string;
          criado_por?: string | null;
          expira_em?: string;
          id?: string;
          orcamento_id?: string;
          revogado_em?: string | null;
          revogado_por?: string | null;
          token?: string;
          token_hash?: string;
          ultimo_acesso_em?: string | null;
          versao_orcamento?: number;
        };
        Relationships: [];
      };
      orcamento_aprovacoes: {
        Row: {
          assinatura_data_url: string | null;
          cliente_documento: string | null;
          cliente_identificacao: string;
          decisao: string;
          id: string;
          observacoes: string | null;
          orcamento_id: string;
          origem: string;
          registrado_em: string;
          registrado_por: string | null;
          token_id: string | null;
          user_agent: string | null;
          versao_orcamento: number;
        };
        Insert: {
          assinatura_data_url?: string | null;
          cliente_documento?: string | null;
          cliente_identificacao: string;
          decisao: string;
          id?: string;
          observacoes?: string | null;
          orcamento_id: string;
          origem?: string;
          registrado_em?: string;
          registrado_por?: string | null;
          token_id?: string | null;
          user_agent?: string | null;
          versao_orcamento: number;
        };
        Update: {
          assinatura_data_url?: string | null;
          cliente_documento?: string | null;
          cliente_identificacao?: string;
          decisao?: string;
          id?: string;
          observacoes?: string | null;
          orcamento_id?: string;
          origem?: string;
          registrado_em?: string;
          registrado_por?: string | null;
          token_id?: string | null;
          user_agent?: string | null;
          versao_orcamento?: number;
        };
        Relationships: [];
      };
      orcamento_notificacoes: {
        Row: {
          created_at: string;
          empresa_id: string;
          id: string;
          lida: boolean;
          lida_em: string | null;
          mensagem: string;
          orcamento_id: string;
          tipo: string;
          titulo: string;
          usuario_destino_id: string | null;
        };
        Insert: {
          created_at?: string;
          empresa_id?: string;
          id?: string;
          lida?: boolean;
          lida_em?: string | null;
          mensagem: string;
          orcamento_id: string;
          tipo?: string;
          titulo: string;
          usuario_destino_id?: string | null;
        };
        Update: {
          created_at?: string;
          empresa_id?: string;
          id?: string;
          lida?: boolean;
          lida_em?: string | null;
          mensagem?: string;
          orcamento_id?: string;
          tipo?: string;
          titulo?: string;
          usuario_destino_id?: string | null;
        };
        Relationships: [];
      };
      vendas: {
        Row: {
          cliente_id: string | null;
          cliente_nome: string;
          created_at: string;
          created_by: string | null;
          desconto: number;
          empresa_id: string;
          estoque_baixado: boolean;
          forma_pagamento: Database["public"]["Enums"]["forma_pagamento_comercial"];
          id: string;
          numero: string;
          observacoes: string | null;
          orcamento_id: string | null;
          status: string;
          taxas_frete_instalacao: number;
          updated_at: string;
          valor_produtos: number;
          valor_servicos: number;
          valor_total: number;
          vendedor_id: string | null;
          vendedor_nome: string | null;
        };
        Insert: {
          cliente_id?: string | null;
          cliente_nome: string;
          created_at?: string;
          created_by?: string | null;
          desconto?: number;
          empresa_id?: string;
          estoque_baixado?: boolean;
          forma_pagamento?: Database["public"]["Enums"]["forma_pagamento_comercial"];
          id?: string;
          numero?: string;
          observacoes?: string | null;
          orcamento_id?: string | null;
          status?: string;
          taxas_frete_instalacao?: number;
          updated_at?: string;
          valor_produtos?: number;
          valor_servicos?: number;
          valor_total?: number;
          vendedor_id?: string | null;
          vendedor_nome?: string | null;
        };
        Update: {
          cliente_id?: string | null;
          cliente_nome?: string;
          created_at?: string;
          created_by?: string | null;
          desconto?: number;
          empresa_id?: string;
          estoque_baixado?: boolean;
          forma_pagamento?: Database["public"]["Enums"]["forma_pagamento_comercial"];
          id?: string;
          numero?: string;
          observacoes?: string | null;
          orcamento_id?: string | null;
          status?: string;
          taxas_frete_instalacao?: number;
          updated_at?: string;
          valor_produtos?: number;
          valor_servicos?: number;
          valor_total?: number;
          vendedor_id?: string | null;
          vendedor_nome?: string | null;
        };
        Relationships: [];
      };
      venda_itens: {
        Row: {
          codigo: string | null;
          created_at: string;
          desconto: number;
          id: string;
          nome: string;
          peca_id: string | null;
          quantidade: number;
          tipo: Database["public"]["Enums"]["orcamento_item_tipo"];
          valor_total: number;
          valor_unitario: number;
          venda_id: string;
        };
        Insert: {
          codigo?: string | null;
          created_at?: string;
          desconto?: number;
          id?: string;
          nome: string;
          peca_id?: string | null;
          quantidade?: number;
          tipo?: Database["public"]["Enums"]["orcamento_item_tipo"];
          valor_total?: number;
          valor_unitario?: number;
          venda_id: string;
        };
        Update: {
          codigo?: string | null;
          created_at?: string;
          desconto?: number;
          id?: string;
          nome?: string;
          peca_id?: string | null;
          quantidade?: number;
          tipo?: Database["public"]["Enums"]["orcamento_item_tipo"];
          valor_total?: number;
          valor_unitario?: number;
          venda_id?: string;
        };
        Relationships: [];
      };
      contas_receber: {
        Row: {
          cliente_id: string | null;
          cliente_nome: string;
          created_at: string;
          created_by: string | null;
          data_pagamento: string | null;
          data_vencimento: string;
          descricao: string;
          empresa_id: string;
          forma_pagamento: Database["public"]["Enums"]["forma_pagamento_comercial"];
          id: string;
          observacoes: string | null;
          orcamento_id: string | null;
          os_id: string | null;
          parcela_numero: number;
          status: string;
          total_parcelas: number;
          updated_at: string;
          valor: number;
          valor_pago: number;
          venda_id: string | null;
        };
        Insert: {
          cliente_id?: string | null;
          cliente_nome: string;
          created_at?: string;
          created_by?: string | null;
          data_pagamento?: string | null;
          data_vencimento?: string;
          descricao: string;
          empresa_id?: string;
          forma_pagamento?: Database["public"]["Enums"]["forma_pagamento_comercial"];
          id?: string;
          observacoes?: string | null;
          orcamento_id?: string | null;
          os_id?: string | null;
          parcela_numero?: number;
          status?: string;
          total_parcelas?: number;
          updated_at?: string;
          valor?: number;
          valor_pago?: number;
          venda_id?: string | null;
        };
        Update: {
          cliente_id?: string | null;
          cliente_nome?: string;
          created_at?: string;
          created_by?: string | null;
          data_pagamento?: string | null;
          data_vencimento?: string;
          descricao?: string;
          empresa_id?: string;
          forma_pagamento?: Database["public"]["Enums"]["forma_pagamento_comercial"];
          id?: string;
          observacoes?: string | null;
          orcamento_id?: string | null;
          os_id?: string | null;
          parcela_numero?: number;
          status?: string;
          total_parcelas?: number;
          updated_at?: string;
          valor?: number;
          valor_pago?: number;
          venda_id?: string | null;
        };
        Relationships: [];
      };
      recibos_avulsos: {
        Row: {
          cidade: string;
          cliente_documento: string | null;
          cliente_id: string | null;
          cliente_nome: string;
          cliente_telefone: string | null;
          created_at: string;
          created_by: string | null;
          data_emissao: string;
          emitente_cargo: string | null;
          emitente_nome: string;
          empresa_id: string;
          forma_pagamento: string;
          id: string;
          legacy_local_id: string | null;
          modelo_impressao: string;
          numero: string;
          observacoes: string | null;
          os_id: string | null;
          referente: string;
          updated_at: string;
          valor: number;
          valor_extenso: string;
        };
        Insert: {
          cidade?: string;
          cliente_documento?: string | null;
          cliente_id?: string | null;
          cliente_nome: string;
          cliente_telefone?: string | null;
          created_at?: string;
          created_by?: string | null;
          data_emissao?: string;
          emitente_cargo?: string | null;
          emitente_nome?: string;
          empresa_id?: string;
          forma_pagamento: string;
          id?: string;
          legacy_local_id?: string | null;
          modelo_impressao?: string;
          numero?: string;
          observacoes?: string | null;
          os_id?: string | null;
          referente: string;
          updated_at?: string;
          valor: number;
          valor_extenso: string;
        };
        Update: {
          cidade?: string;
          cliente_documento?: string | null;
          cliente_id?: string | null;
          cliente_nome?: string;
          cliente_telefone?: string | null;
          created_at?: string;
          created_by?: string | null;
          data_emissao?: string;
          emitente_cargo?: string | null;
          emitente_nome?: string;
          empresa_id?: string;
          forma_pagamento?: string;
          id?: string;
          legacy_local_id?: string | null;
          modelo_impressao?: string;
          numero?: string;
          observacoes?: string | null;
          os_id?: string | null;
          referente?: string;
          updated_at?: string;
          valor?: number;
          valor_extenso?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      atualizar_orcamentos_vencidos: { Args: never; Returns: number };
      converter_orcamento_em_os: {
        Args: {
          p_aparelho?: string | null;
          p_gerar_contas_receber?: boolean;
          p_orcamento_id: string;
          p_status_inicial?: Database["public"]["Enums"]["os_status"];
          p_tecnico_id?: string | null;
        };
        Returns: Json;
      };
      converter_orcamento_em_venda: {
        Args: {
          p_baixar_estoque?: boolean;
          p_gerar_contas_receber?: boolean;
          p_marcar_entrada_paga?: boolean;
          p_orcamento_id: string;
        };
        Returns: Json;
      };
      excluir_orcamento_logico: { Args: { p_orcamento_id: string }; Returns: Json };
      gera_numero_orcamento: { Args: never; Returns: string };
      gera_numero_os: { Args: never; Returns: string };
      gera_numero_recibo: { Args: never; Returns: string };
      gera_numero_venda: { Args: never; Returns: string };
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"];
          _user_id: string;
        };
        Returns: boolean;
      };
      is_admin_or_atendente: { Args: { _user_id: string }; Returns: boolean };
      obter_orcamento_publico: { Args: { p_token: string }; Returns: Json };
      obter_os_aprovacao_publica: { Args: { p_os_id: string }; Returns: Json };
      recalcular_totais_orcamento: { Args: { p_orcamento_id: string }; Returns: undefined };
      responder_orcamento_publico: {
        Args: {
          p_assinatura_data_url?: string | null;
          p_decisao: string;
          p_documento?: string | null;
          p_identificacao: string;
          p_observacoes?: string | null;
          p_token: string;
          p_user_agent?: string | null;
        };
        Returns: Json;
      };
      responder_os_aprovacao_publica: {
        Args: {
          p_decisao: string;
          p_estado_fisico: string;
          p_observacao: string;
          p_os_id: string;
          p_usuario_nome: string;
        };
        Returns: Json;
      };
      usuario_empresa_id: { Args: never; Returns: string };
    };
    Enums: {
      app_role: "admin" | "atendente" | "tecnico";
      desconto_geral_tipo: "valor" | "percentual";
      forma_pagamento_comercial:
        | "pix"
        | "dinheiro"
        | "cartao_credito"
        | "cartao_debito"
        | "boleto"
        | "transferencia"
        | "a_combinar";
      orcamento_item_tipo: "produto" | "servico";
      orcamento_status:
        | "rascunho"
        | "aguardando_aprovacao"
        | "aprovado"
        | "recusado"
        | "vencido"
        | "cancelado"
        | "convertido";
      os_status:
        | "recebida"
        | "em_diagnostico"
        | "orcamento_enviado"
        | "aguardando_aprovacao"
        | "em_reparo"
        | "pronta"
        | "entregue"
        | "orcamento_recusado"
        | "cancelada";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "atendente", "tecnico"],
      desconto_geral_tipo: ["valor", "percentual"],
      forma_pagamento_comercial: [
        "pix",
        "dinheiro",
        "cartao_credito",
        "cartao_debito",
        "boleto",
        "transferencia",
        "a_combinar",
      ],
      orcamento_item_tipo: ["produto", "servico"],
      orcamento_status: [
        "rascunho",
        "aguardando_aprovacao",
        "aprovado",
        "recusado",
        "vencido",
        "cancelado",
        "convertido",
      ],
      os_status: [
        "recebida",
        "em_diagnostico",
        "orcamento_enviado",
        "aguardando_aprovacao",
        "em_reparo",
        "pronta",
        "entregue",
        "orcamento_recusado",
        "cancelada",
      ],
    },
  },
} as const;
