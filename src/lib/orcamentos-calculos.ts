import { z } from "zod";
import { moeda, somenteDigitos } from "@/lib/br3";
import type { Database } from "@/integrations/supabase/types";

export type AppRole = Database["public"]["Enums"]["app_role"];
export type OrcamentoStatus = Database["public"]["Enums"]["orcamento_status"];
export type OrcamentoItemTipo = Database["public"]["Enums"]["orcamento_item_tipo"];
export type DescontoGeralTipo = Database["public"]["Enums"]["desconto_geral_tipo"];
export type FormaPagamentoComercial = Database["public"]["Enums"]["forma_pagamento_comercial"];

export const ORCAMENTO_STATUS_LIST: OrcamentoStatus[] = [
  "rascunho",
  "aguardando_aprovacao",
  "aprovado",
  "recusado",
  "vencido",
  "cancelado",
  "convertido",
];

export const ORCAMENTO_STATUS_LABEL: Record<OrcamentoStatus, string> = {
  rascunho: "Rascunho",
  aguardando_aprovacao: "Aguardando aprovação",
  aprovado: "Aprovado",
  recusado: "Recusado",
  vencido: "Vencido",
  cancelado: "Cancelado",
  convertido: "Convertido em venda",
};

/** Cores exatas especificadas para cada status do orçamento */
export const ORCAMENTO_STATUS_CLASS: Record<OrcamentoStatus, string> = {
  rascunho: "bg-zinc-500/15 text-zinc-700 dark:text-zinc-300 border-zinc-500/35",
  aguardando_aprovacao:
    "bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/40",
  aprovado: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40",
  recusado: "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/40",
  vencido: "bg-yellow-500/15 text-yellow-800 dark:text-yellow-300 border-yellow-500/40",
  cancelado:
    "bg-slate-700/20 text-slate-700 dark:bg-slate-800/90 dark:text-slate-300 border-slate-500/45",
  convertido: "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/40",
};

export const FORMAS_PAGAMENTO_COMERCIAL_LABEL: Record<FormaPagamentoComercial, string> = {
  pix: "Pix",
  dinheiro: "Dinheiro",
  cartao_credito: "Cartão de Crédito",
  cartao_debito: "Cartão de Débito",
  boleto: "Boleto Bancário",
  transferencia: "Transferência Bancária",
  a_combinar: "A combinar",
};

export const UNIDADES_MEDIDA_PADRAO = ["UN", "PC", "SERV", "HR", "KIT", "M", "CX"] as const;

export const EMPRESA_PADRAO_ID = "00000000-0000-4000-8000-000000000001";

export const EMPRESA_BR3_FALLBACK = {
  id: EMPRESA_PADRAO_ID,
  razao_social: "BR3 Tech Laboratório de Tecnologia Ltda",
  nome_fantasia: "BR3 Tech",
  cnpj: "00.000.000/0001-00",
  inscricao_estadual: null as string | null,
  telefone: "(92) 99236-5757",
  whatsapp: "5592992365757",
  email: "br3tech.am@gmail.com",
  endereco: "Manaus - Amazonas",
  cidade: "Manaus",
  uf: "AM",
  cep: null as string | null,
  logo_url: "/images/logo3d.jpg",
  rodape_padrao:
    "BR3 Tech — Laboratório de Tecnologia · Orçamento válido mediante aprovação formal dentro do prazo estipulado.",
};

/** Converte número decimal para centavos inteiros com arredondamento comercial seguro */
export function paraCentavos(valor: number | string | null | undefined): number {
  const num = Number(valor ?? 0);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100);
}

/** Converte centavos inteiros para valor BRL de 2 casas decimais */
export function deCentavos(centavos: number): number {
  if (!Number.isFinite(centavos)) return 0;
  return Math.round(centavos) / 100;
}

export function arredondarMoeda(valor: number | string | null | undefined): number {
  return deCentavos(paraCentavos(valor));
}

export const orcamentoItemInputSchema = z.object({
  id: z.string().uuid().optional(),
  ordem: z.number().int().min(0).default(0),
  tipo: z.enum(["produto", "servico"]).default("produto"),
  peca_id: z.string().uuid().nullable().optional(),
  servico_id: z.string().uuid().nullable().optional(),
  codigo: z.string().trim().max(60).nullable().optional(),
  nome: z.string().trim().min(1, "Informe o nome do item").max(160),
  descricao: z.string().trim().max(1500).nullable().optional(),
  unidade: z.string().trim().min(1, "Informe a unidade").max(20).default("UN"),
  quantidade: z
    .number()
    .finite("Quantidade inválida")
    .positive("A quantidade deve ser maior que zero")
    .max(999999, "Quantidade muito alta"),
  valor_unitario: z
    .number()
    .finite("Valor unitário inválido")
    .min(0, "Valor unitário não pode ser negativo")
    .max(99999999, "Valor unitário excede o limite"),
  desconto: z
    .number()
    .finite("Desconto do item inválido")
    .min(0, "Desconto não pode ser negativo")
    .max(99999999)
    .default(0),
});

export type OrcamentoItemInput = z.infer<typeof orcamentoItemInputSchema>;

export const orcamentoInputSchema = z
  .object({
    id: z.string().uuid().optional(),
    numero: z.string().trim().max(40).optional(),
    titulo: z.string().trim().min(3, "Informe o título do orçamento").max(180),
    descricao: z.string().trim().max(4000).nullable().optional(),
    data_emissao: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data de emissão inválida"),
    data_validade: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data de validade inválida"),
    responsavel_id: z.string().uuid().nullable().optional(),
    responsavel_nome: z.string().trim().max(120).optional(),

    // Dados do cliente
    cliente_id: z.string().uuid().nullable().optional(),
    criar_cliente_cadastro: z.boolean().default(false),
    cliente_nome: z.string().trim().min(2, "Informe o nome ou razão social do cliente").max(150),
    cliente_documento: z.string().trim().max(30).nullable().optional(),
    cliente_telefone: z.string().trim().max(30).nullable().optional(),
    cliente_email: z
      .string()
      .trim()
      .email("E-mail do cliente inválido")
      .max(255)
      .nullable()
      .optional()
      .or(z.literal("")),
    cliente_endereco: z.string().trim().max(300).nullable().optional(),

    // Financeiro
    desconto_geral_tipo: z.enum(["valor", "percentual"]).default("valor"),
    desconto_geral_valor: z.number().finite().min(0).max(99999999).default(0),
    taxas_adicionais: z.number().finite().min(0).max(99999999).default(0),
    frete: z.number().finite().min(0).max(99999999).default(0),
    valor_instalacao: z.number().finite().min(0).max(99999999).default(0),
    valor_entrada: z.number().finite().min(0).max(99999999).default(0),
    numero_parcelas: z.number().int().min(1).max(36).default(1),

    // Condições comerciais
    condicao_comercial_modelo_id: z.string().uuid().nullable().optional(),
    forma_pagamento: z
      .enum([
        "pix",
        "dinheiro",
        "cartao_credito",
        "cartao_debito",
        "boleto",
        "transferencia",
        "a_combinar",
      ])
      .default("pix"),
    prazo_entrega: z.string().trim().max(240).nullable().optional(),
    prazo_execucao: z.string().trim().max(240).nullable().optional(),
    garantia: z.string().trim().max(400).nullable().optional(),
    condicoes_instalacao: z.string().trim().max(600).nullable().optional(),
    observacoes_gerais: z.string().trim().max(2000).nullable().optional(),
    termos_condicoes: z.string().trim().max(4000).nullable().optional(),

    // Ação de salvamento e versionamento
    status: z.enum(["rascunho", "aguardando_aprovacao"]).default("rascunho"),
    criar_nova_versao: z.boolean().default(false),
    resumo_alteracao: z.string().trim().max(300).optional(),

    // Itens obrigatórios (pelo menos 1 ao enviar; rascunho também exige pelo menos 1 item válido ou permite lista validada)
    itens: z
      .array(orcamentoItemInputSchema)
      .min(1, "Adicione pelo menos um produto ou serviço ao orçamento"),
  })
  .superRefine((val, ctx) => {
    if (val.data_validade < val.data_emissao) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["data_validade"],
        message: "A data de validade não pode ser anterior à data de emissão.",
      });
    }
    if (val.desconto_geral_tipo === "percentual" && val.desconto_geral_valor > 100) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["desconto_geral_valor"],
        message: "O desconto percentual não pode ultrapassar 100%.",
      });
    }
  });

export type OrcamentoInput = z.infer<typeof orcamentoInputSchema>;

export const condicaoComercialModeloSchema = z.object({
  id: z.string().uuid().optional(),
  nome: z.string().trim().min(2, "Informe um nome para o modelo").max(120),
  forma_pagamento: z
    .enum([
      "pix",
      "dinheiro",
      "cartao_credito",
      "cartao_debito",
      "boleto",
      "transferencia",
      "a_combinar",
    ])
    .default("pix"),
  numero_parcelas: z.number().int().min(1).max(36).default(1),
  prazo_entrega: z.string().trim().max(240).nullable().optional(),
  prazo_execucao: z.string().trim().max(240).nullable().optional(),
  garantia: z.string().trim().max(400).nullable().optional(),
  condicoes_instalacao: z.string().trim().max(600).nullable().optional(),
  observacoes_gerais: z.string().trim().max(2000).nullable().optional(),
  termos_condicoes: z.string().trim().max(4000).nullable().optional(),
  padrao: z.boolean().default(false),
});

export type CondicaoComercialModeloInput = z.infer<typeof condicaoComercialModeloSchema>;

export const empresaConfigSchema = z.object({
  razao_social: z.string().trim().min(2, "Informe a razão social").max(180),
  nome_fantasia: z.string().trim().min(2, "Informe o nome fantasia").max(120),
  cnpj: z.string().trim().max(30).nullable().optional(),
  inscricao_estadual: z.string().trim().max(40).nullable().optional(),
  telefone: z.string().trim().max(30).nullable().optional(),
  whatsapp: z.string().trim().max(30).nullable().optional(),
  email: z
    .string()
    .trim()
    .email("E-mail inválido")
    .max(255)
    .nullable()
    .optional()
    .or(z.literal("")),
  endereco: z.string().trim().max(300).nullable().optional(),
  cidade: z.string().trim().min(2).max(100).default("Manaus"),
  uf: z.string().trim().min(2).max(4).default("AM"),
  cep: z.string().trim().max(20).nullable().optional(),
  logo_url: z.string().trim().max(500).nullable().optional(),
  rodape_padrao: z.string().trim().max(400).nullable().optional(),
});

export type EmpresaConfigInput = z.infer<typeof empresaConfigSchema>;

export interface ItemCalculado {
  ordem: number;
  tipo: OrcamentoItemTipo;
  peca_id: string | null;
  servico_id: string | null;
  codigo: string | null;
  nome: string;
  descricao: string | null;
  unidade: string;
  quantidade: number;
  valor_unitario: number;
  subtotal_bruto: number;
  desconto: number;
  valor_total: number;
}

export interface TotaisOrcamentoCalculado {
  itens: ItemCalculado[];
  subtotal_produtos: number;
  subtotal_servicos: number;
  subtotal_bruto: number;
  desconto_itens: number;
  base_apos_itens: number;
  desconto_geral_tipo: DescontoGeralTipo;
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
  parcelas_detalhadas: number[];
}

export interface ParametrosCalculoOrcamento {
  itens: Array<{
    ordem?: number | undefined;
    tipo: OrcamentoItemTipo;
    peca_id?: string | null | undefined;
    servico_id?: string | null | undefined;
    codigo?: string | null | undefined;
    nome: string;
    descricao?: string | null | undefined;
    unidade?: string | undefined;
    quantidade: number;
    valor_unitario: number;
    desconto?: number | undefined;
  }>;
  desconto_geral_tipo: DescontoGeralTipo;
  desconto_geral_valor: number;
  taxas_adicionais: number;
  frete: number;
  valor_instalacao: number;
  valor_entrada: number;
  numero_parcelas: number;
}

/**
 * Calcula item individual com aritmética em centavos inteiros.
 */
export function calcularItemOrcamento(
  item: ParametrosCalculoOrcamento["itens"][number],
  index = 0,
): ItemCalculado {
  const quantidade = Number.isFinite(Number(item.quantidade))
    ? Math.max(0, Number(Number(item.quantidade).toFixed(3)))
    : 0;
  const valorUnitarioCents = Math.max(0, paraCentavos(item.valor_unitario));
  const subtotalBrutoCents = Math.max(0, Math.round(quantidade * valorUnitarioCents));
  const descontoSolicitadoCents = Math.max(0, paraCentavos(item.desconto ?? 0));
  const descontoCents = Math.min(subtotalBrutoCents, descontoSolicitadoCents);
  const valorTotalCents = Math.max(0, subtotalBrutoCents - descontoCents);

  return {
    ordem: typeof item.ordem === "number" ? item.ordem : index,
    tipo: item.tipo === "servico" ? "servico" : "produto",
    peca_id: item.peca_id ?? null,
    servico_id: item.servico_id ?? null,
    codigo: item.codigo?.trim() || null,
    nome: item.nome.trim(),
    descricao: item.descricao?.trim() || null,
    unidade: item.unidade?.trim() || (item.tipo === "servico" ? "SERV" : "UN"),
    quantidade,
    valor_unitario: deCentavos(valorUnitarioCents),
    subtotal_bruto: deCentavos(subtotalBrutoCents),
    desconto: deCentavos(descontoCents),
    valor_total: deCentavos(valorTotalCents),
  };
}

/**
 * Calcula todos os totais do orçamento evitando imprecisões de ponto flutuante (IEEE 754).
 * Executada tanto no frontend (tempo real) quanto no backend (validação autoritativa).
 */
export function calcularTotaisOrcamento(
  params: ParametrosCalculoOrcamento,
): TotaisOrcamentoCalculado {
  let subtotalProdutosCents = 0;
  let subtotalServicosCents = 0;
  let descontoItensCents = 0;

  const itens = params.itens.map((item, idx) => {
    const calc = calcularItemOrcamento(item, idx);
    const brutoCents = paraCentavos(calc.subtotal_bruto);
    const descCents = paraCentavos(calc.desconto);

    if (calc.tipo === "produto") {
      subtotalProdutosCents += brutoCents;
    } else {
      subtotalServicosCents += brutoCents;
    }
    descontoItensCents += descCents;
    return calc;
  });

  const subtotalBrutoCents = subtotalProdutosCents + subtotalServicosCents;
  const baseAposItensCents = Math.max(0, subtotalBrutoCents - descontoItensCents);

  const descontoTipo: DescontoGeralTipo =
    params.desconto_geral_tipo === "percentual" ? "percentual" : "valor";

  let descontoGeralInformado = Math.max(0, Number(params.desconto_geral_valor || 0));
  if (!Number.isFinite(descontoGeralInformado)) descontoGeralInformado = 0;

  let descontoGeralCents = 0;
  if (descontoTipo === "percentual") {
    const pctClamped = Math.min(100, Math.max(0, descontoGeralInformado));
    descontoGeralInformado = Number(pctClamped.toFixed(2));
    // Multiplicação com centésimos de percentual para precisão absoluta
    const pctBasisPoints = Math.round(pctClamped * 100);
    descontoGeralCents = Math.round((baseAposItensCents * pctBasisPoints) / 10000);
  } else {
    const valorCents = paraCentavos(descontoGeralInformado);
    descontoGeralCents = Math.min(baseAposItensCents, valorCents);
    descontoGeralInformado = deCentavos(valorCents);
  }

  const taxasCents = Math.max(0, paraCentavos(params.taxas_adicionais));
  const freteCents = Math.max(0, paraCentavos(params.frete));
  const instalacaoCents = Math.max(0, paraCentavos(params.valor_instalacao));

  const valorTotalCents = Math.max(
    0,
    baseAposItensCents - descontoGeralCents + taxasCents + freteCents + instalacaoCents,
  );

  const entradaSolicitadaCents = Math.max(0, paraCentavos(params.valor_entrada));
  const valorEntradaCents = Math.min(valorTotalCents, entradaSolicitadaCents);
  const saldoRestanteCents = Math.max(0, valorTotalCents - valorEntradaCents);

  const parcelas = Math.min(36, Math.max(1, Math.trunc(Number(params.numero_parcelas || 1))));
  const valorBaseParcelaCents = Math.floor(saldoRestanteCents / parcelas);
  const sobraCents = saldoRestanteCents - valorBaseParcelaCents * parcelas;

  const parcelas_detalhadas: number[] = [];
  for (let i = 0; i < parcelas; i++) {
    const parcelaCents = valorBaseParcelaCents + (i === 0 ? sobraCents : 0);
    parcelas_detalhadas.push(deCentavos(parcelaCents));
  }

  const valorParcelaCents = Math.round(saldoRestanteCents / parcelas);

  return {
    itens,
    subtotal_produtos: deCentavos(subtotalProdutosCents),
    subtotal_servicos: deCentavos(subtotalServicosCents),
    subtotal_bruto: deCentavos(subtotalBrutoCents),
    desconto_itens: deCentavos(descontoItensCents),
    base_apos_itens: deCentavos(baseAposItensCents),
    desconto_geral_tipo: descontoTipo,
    desconto_geral_valor: descontoGeralInformado,
    desconto_geral_calculado: deCentavos(descontoGeralCents),
    taxas_adicionais: deCentavos(taxasCents),
    frete: deCentavos(freteCents),
    valor_instalacao: deCentavos(instalacaoCents),
    valor_total: deCentavos(valorTotalCents),
    valor_entrada: deCentavos(valorEntradaCents),
    saldo_restante: deCentavos(saldoRestanteCents),
    numero_parcelas: parcelas,
    valor_parcela: deCentavos(valorParcelaCents),
    parcelas_detalhadas,
  };
}

export interface IndicadoresOrcamentos {
  totalEmitidos: number;
  rascunhos: number;
  pendentes: number;
  aprovados: number;
  recusados: number;
  vencidos: number;
  cancelados: number;
  convertidos: number;
  valorEmNegociacao: number;
  valorTotalAprovado: number;
  taxaConversao: number;
}

/**
 * Resolve o status efetivo considerando expiração da validade mesmo antes do job no banco.
 */
export function statusEfetivoOrcamento(
  status: OrcamentoStatus,
  dataValidade: string,
  hojeIso = new Date().toISOString().slice(0, 10),
): OrcamentoStatus {
  if ((status === "rascunho" || status === "aguardando_aprovacao") && dataValidade < hojeIso) {
    return "vencido";
  }
  return status;
}

export function calcularIndicadoresOrcamentos(
  lista: Array<{
    status: OrcamentoStatus;
    data_validade: string;
    valor_total: number;
  }>,
  hojeIso = new Date().toISOString().slice(0, 10),
): IndicadoresOrcamentos {
  let rascunhos = 0;
  let pendentes = 0;
  let aprovados = 0;
  let recusados = 0;
  let vencidos = 0;
  let cancelados = 0;
  let convertidos = 0;
  let valorNegociacaoCents = 0;
  let valorAprovadoCents = 0;

  for (const item of lista) {
    const st = statusEfetivoOrcamento(item.status, item.data_validade, hojeIso);
    const valCents = paraCentavos(item.valor_total);

    switch (st) {
      case "rascunho":
        rascunhos += 1;
        break;
      case "aguardando_aprovacao":
        pendentes += 1;
        valorNegociacaoCents += valCents;
        break;
      case "aprovado":
        aprovados += 1;
        valorAprovadoCents += valCents;
        break;
      case "convertido":
        convertidos += 1;
        aprovados += 1; // Um orçamento convertido foi aprovado
        valorAprovadoCents += valCents;
        break;
      case "recusado":
        recusados += 1;
        break;
      case "vencido":
        vencidos += 1;
        break;
      case "cancelado":
        cancelados += 1;
        break;
    }
  }

  // Orçamentos efetivamente emitidos (exclui rascunhos não enviados ao considerar emissão formal, mas mantém total visível)
  const totalEmitidos = lista.filter((o) => o.status !== "rascunho").length;
  const baseConversao = totalEmitidos > 0 ? totalEmitidos : lista.length;
  const taxaConversao =
    baseConversao > 0 ? Number(((aprovados / baseConversao) * 100).toFixed(1)) : 0;

  return {
    totalEmitidos,
    rascunhos,
    pendentes,
    aprovados,
    recusados,
    vencidos,
    cancelados,
    convertidos,
    valorEmNegociacao: deCentavos(valorNegociacaoCents),
    valorTotalAprovado: deCentavos(valorAprovadoCents),
    taxaConversao,
  };
}

export interface PermissoesOrcamento {
  papel: AppRole;
  podeVisualizar: boolean;
  podeCriar: boolean;
  podeEditar: boolean;
  podeDuplicar: boolean;
  podeAprovarManual: boolean;
  podeRecusarManual: boolean;
  podeCancelar: boolean;
  podeGerarLink: boolean;
  podeRevogarLink: boolean;
  podeConverterOS: boolean;
  podeConverterVenda: boolean;
  podeExcluir: boolean;
  podeGerenciarModelos: boolean;
  podeEditarEmpresa: boolean;
}

export function obterPermissoesOrcamento(
  papel: AppRole,
  usuarioId: string | null | undefined,
  orcamento?: {
    status: OrcamentoStatus;
    created_by?: string | null;
    responsavel_id?: string | null;
    substituido_por_id?: string | null;
    convertido_os_id?: string | null;
    convertido_venda_id?: string | null;
  },
): PermissoesOrcamento {
  const isAdmin = papel === "admin";
  const isAtendente = papel === "atendente";
  const isComercial = isAdmin || isAtendente;
  const ehDonoOuResp = Boolean(
    usuarioId &&
    orcamento &&
    (orcamento.created_by === usuarioId || orcamento.responsavel_id === usuarioId),
  );

  const finalizado = orcamento
    ? orcamento.status === "convertido" ||
      orcamento.status === "cancelado" ||
      Boolean(orcamento.substituido_por_id)
    : false;

  const podeEditarRegistro = orcamento
    ? !finalizado && orcamento.status !== "aprovado" && (isComercial || ehDonoOuResp)
    : isComercial || papel === "tecnico";

  const jaConvertido = Boolean(
    orcamento &&
    (orcamento.status === "convertido" ||
      orcamento.convertido_os_id ||
      orcamento.convertido_venda_id),
  );

  const estaAprovadoParaConversao = Boolean(
    orcamento && orcamento.status === "aprovado" && !jaConvertido && !orcamento.substituido_por_id,
  );

  const podeDecidir = Boolean(
    orcamento &&
    (orcamento.status === "rascunho" || orcamento.status === "aguardando_aprovacao") &&
    !orcamento.substituido_por_id &&
    isComercial,
  );

  return {
    papel,
    podeVisualizar: true,
    podeCriar: true,
    podeEditar: podeEditarRegistro,
    podeDuplicar: true,
    podeAprovarManual: podeDecidir,
    podeRecusarManual: podeDecidir,
    podeCancelar: Boolean(
      orcamento && !jaConvertido && orcamento.status !== "cancelado" && isComercial,
    ),
    podeGerarLink: Boolean(
      orcamento &&
      orcamento.status !== "cancelado" &&
      !orcamento.substituido_por_id &&
      (isComercial || ehDonoOuResp),
    ),
    podeRevogarLink: isComercial || ehDonoOuResp,
    podeConverterOS: estaAprovadoParaConversao,
    podeConverterVenda: Boolean(estaAprovadoParaConversao && isComercial),
    podeExcluir: Boolean(isAdmin && (!orcamento || !jaConvertido)),
    podeGerenciarModelos: isComercial,
    podeEditarEmpresa: isAdmin,
  };
}

export function gerarMensagemWhatsAppOrcamento(params: {
  numero: string;
  titulo: string;
  clienteNome: string;
  valorTotal: number;
  dataValidade: string;
  linkPublico?: string | null | undefined;
  empresaNome?: string | undefined;
  empresaTelefone?: string | null | undefined;
}): string {
  const validadeBr =
    params.dataValidade.length <= 10
      ? new Date(`${params.dataValidade}T12:00:00`).toLocaleDateString("pt-BR")
      : new Date(params.dataValidade).toLocaleDateString("pt-BR");

  const empresa = params.empresaNome || "BR3 Tech";
  const telefone = params.empresaTelefone || "(92) 99236-5757";

  return (
    `Olá, *${params.clienteNome}*! Aqui é da equipe *${empresa}*.\n\n` +
    `Preparamos o seu orçamento detalhado:\n` +
    `📄 *Orçamento:* ${params.numero}\n` +
    `🛠️ *Referência:* ${params.titulo}\n` +
    `💰 *Valor Total:* ${moeda(params.valorTotal)}\n` +
    `📅 *Validade:* ${validadeBr}\n\n` +
    (params.linkPublico
      ? `Para visualizar todos os itens, baixar o PDF ou aprovar/recusar diretamente pelo celular, acesse o link seguro:\n${params.linkPublico}\n\n`
      : "") +
    `Ficamos à disposição para dúvidas! · ${telefone}`
  );
}

export function gerarLinkMailtoOrcamento(params: {
  emailCliente?: string | null | undefined;
  numero: string;
  titulo: string;
  clienteNome: string;
  valorTotal: number;
  dataValidade: string;
  linkPublico?: string | null | undefined;
  empresaNome?: string | undefined;
}): string {
  const dest = (params.emailCliente || "").trim();
  const assunto = `Orçamento ${params.numero} — ${params.titulo} (${params.empresaNome || "BR3 Tech"})`;
  const validadeBr =
    params.dataValidade.length <= 10
      ? new Date(`${params.dataValidade}T12:00:00`).toLocaleDateString("pt-BR")
      : new Date(params.dataValidade).toLocaleDateString("pt-BR");

  const corpo =
    `Olá, ${params.clienteNome},\n\n` +
    `Segue a proposta comercial referente a "${params.titulo}" (${params.numero}).\n\n` +
    `Valor total: ${moeda(params.valorTotal)}\n` +
    `Validade da proposta: ${validadeBr}\n` +
    (params.linkPublico
      ? `\nLink seguro para visualização, download do PDF e aprovação online:\n${params.linkPublico}\n`
      : "") +
    `\nAtenciosamente,\n${params.empresaNome || "BR3 Tech — Laboratório de Tecnologia"}`;

  return `mailto:${encodeURIComponent(dest)}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`;
}

export function calcularDatasPeriodo(
  preset: "todos" | "hoje" | "7dias" | "mes_atual" | "30dias" | "ano_atual" | "personalizado",
  hoje = new Date(),
): { inicio: string; fim: string } {
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const fim = iso(hoje);

  if (preset === "todos" || preset === "personalizado") {
    return { inicio: "", fim: "" };
  }
  if (preset === "hoje") {
    return { inicio: fim, fim };
  }
  if (preset === "7dias") {
    const d = new Date(hoje);
    d.setDate(d.getDate() - 6);
    return { inicio: iso(d), fim };
  }
  if (preset === "30dias") {
    const d = new Date(hoje);
    d.setDate(d.getDate() - 29);
    return { inicio: iso(d), fim };
  }
  if (preset === "mes_atual") {
    const d = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
    return { inicio: iso(d), fim };
  }
  const d = new Date(hoje.getFullYear(), 0, 1);
  return { inicio: iso(d), fim };
}

export function formatarCpfCnpj(valor: string): string {
  const d = somenteDigitos(valor).slice(0, 14);
  if (d.length <= 11) {
    return d
      .replace(/^(\d{3})(\d)/, "$1.$2")
      .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
      .replace(/\.(\d{3})(\d)/, ".$1-$2");
  }
  return d
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2")
    .replace(/(\d{4})(\d)/, "$1-$2");
}

export function formatarTelefoneBR(valor: string): string {
  const d = somenteDigitos(valor).slice(0, 11);
  if (d.length <= 10) {
    return d.replace(/^(\d{2})(\d)/, "($1) $2").replace(/(\d{4})(\d)/, "$1-$2");
  }
  return d.replace(/^(\d{2})(\d)/, "($1) $2").replace(/(\d{5})(\d)/, "$1-$2");
}
