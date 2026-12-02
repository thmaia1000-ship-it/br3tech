import type { AppRole, OrcamentoStatus } from "@/lib/orcamentos-calculos";
import type { Database } from "@/types/database";

export interface ContextoUsuario {
  userId: string;
  empresaId: string;
  nome: string;
  email: string;
  papel: AppRole;
}

export interface FiltrosListagemOrcamentos {
  busca?: string | undefined;
  status?: (OrcamentoStatus | "todos") | undefined;
  responsavelId?: string | undefined;
  dataInicio?: string | undefined;
  dataFim?: string | undefined;
  ordenarPor?:
    | "numero"
    | "cliente_nome"
    | "data_emissao"
    | "data_validade"
    | "valor_total"
    | "status"
    | "created_at"
    | undefined;
  ordemDirecao?: ("asc" | "desc") | undefined;
  pagina?: number | undefined;
  porPagina?: number | undefined;
}

export interface OrcamentoPublicoEmpresaDto {
  razao_social: string;
  nome_fantasia: string;
  cnpj: string | null;
  telefone: string | null;
  whatsapp: string | null;
  email: string | null;
  endereco: string | null;
  cidade: string;
  uf: string;
  logo_url: string | null;
  rodape_padrao: string | null;
}

export interface OrcamentoPublicoDadosDto {
  id: string;
  numero: string;
  versao: number;
  titulo: string;
  descricao: string | null;
  data_emissao: string;
  data_validade: string;
  responsavel_nome: string | null;
  cliente_nome: string;
  cliente_documento: string | null;
  cliente_telefone: string | null;
  cliente_email: string | null;
  cliente_endereco: string | null;
  subtotal_produtos: number;
  subtotal_servicos: number;
  desconto_itens: number;
  desconto_geral_tipo: "valor" | "percentual";
  desconto_geral_valor: number;
  desconto_geral_calculado: number;
  taxas_adicionais: number;
  frete: number;
  valor_instalacao: number;
  valor_total: number;
  valor_entrada: number;
  saldo_restante: number;
  numero_parcelas: number;
  valor_parcela: number;
  forma_pagamento: Database["public"]["Enums"]["forma_pagamento_comercial"];
  prazo_entrega: string | null;
  prazo_execucao: string | null;
  garantia: string | null;
  condicoes_instalacao: string | null;
  observacoes_gerais: string | null;
  termos_condicoes: string | null;
  status: OrcamentoStatus;
  aprovado_em: string | null;
  recusado_em: string | null;
}

export interface OrcamentoPublicoItemDto {
  id: string;
  ordem: number;
  tipo: "produto" | "servico";
  codigo: string | null;
  nome: string;
  descricao: string | null;
  unidade: string;
  quantidade: number;
  valor_unitario: number;
  desconto: number;
  valor_total: number;
}

export interface OrcamentoPublicoAprovacaoDto {
  id: string;
  versao_orcamento: number;
  decisao: string;
  cliente_identificacao: string;
  cliente_documento: string | null;
  observacoes: string | null;
  assinatura_data_url: string | null;
  registrado_em: string;
}

export interface OrcamentoPublicoResponse {
  ok: boolean;
  erro?: string | undefined;
  pode_responder?: boolean | undefined;
  motivo_bloqueio?: string | null | undefined;
  empresa?: OrcamentoPublicoEmpresaDto | undefined;
  orcamento?: OrcamentoPublicoDadosDto | undefined;
  itens?: OrcamentoPublicoItemDto[] | undefined;
  aprovacao?: OrcamentoPublicoAprovacaoDto | null | undefined;
}
