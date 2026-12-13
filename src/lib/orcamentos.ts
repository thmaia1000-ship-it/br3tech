/**
 * Tipos, cálculos de itens, geração numérica única e persistência para Orçamentos — BR3 Tech
 */

export type StatusOrcamentoEmitido =
  | "rascunho"
  | "aguardando_aprovacao"
  | "aprovado"
  | "recusado"
  | "vencido"
  | "cancelado"
  | "convertido_venda";
export type TipoItemOrcamento = "produto" | "servico";
export type TipoDescontoGeral = "valor" | "percentual";
export type MeioPagamentoOrcamento = "pix" | "dinheiro" | "cartao" | "boleto" | "transferencia";

export const MEIOS_PAGAMENTO_ORCAMENTO: ReadonlyArray<{
  id: MeioPagamentoOrcamento;
  label: string;
  descricaoCurta: string;
}> = [
  { id: "pix", label: "Pix", descricaoCurta: "Pagamento instantâneo" },
  { id: "dinheiro", label: "Dinheiro", descricaoCurta: "Espécie na loja/entrega" },
  { id: "cartao", label: "Cartão", descricaoCurta: "Crédito ou débito" },
  { id: "boleto", label: "Boleto", descricaoCurta: "Compensação bancária" },
  { id: "transferencia", label: "Transferência", descricaoCurta: "TED / DOC bancário" },
];

export const MEIOS_PAGAMENTO_LABELS: Record<MeioPagamentoOrcamento, string> = {
  pix: "Pix",
  dinheiro: "Dinheiro",
  cartao: "Cartão",
  boleto: "Boleto",
  transferencia: "Transferência",
};

export interface CondicoesComerciaisOrcamento {
  formaPagamento: string;
  meiosPagamento: MeioPagamentoOrcamento[];
  prazoEntrega: string;
  prazoExecucaoServico: string;
  garantiaProdutosServicos: string;
  condicoesInstalacao: string;
  termosComerciais: string;
}

export interface CondicoesComerciaisInput {
  formaPagamento?: string | undefined;
  meiosPagamento?: MeioPagamentoOrcamento[] | undefined;
  prazoEntrega?: string | undefined;
  prazoExecucaoServico?: string | undefined;
  garantiaProdutosServicos?: string | undefined;
  condicoesInstalacao?: string | undefined;
  termosComerciais?: string | undefined;
}

export const UNIDADES_MEDIDA_PADRAO = ["UN", "PC", "SERV", "H", "KIT", "M"] as const;

export interface ItemOrcamento {
  id: string;
  ordem: number;
  tipo: TipoItemOrcamento;
  codigo: string;
  nome: string;
  descricao: string;
  unidade: string;
  quantidade: number;
  valorUnitario: number;
  desconto: number;
  valorTotal: number;
  custoUnitario?: number | null | undefined;
  fotoUrl?: string | null | undefined;
  pecaId?: string | null;
  estoqueDisponivel?: number | null;
}

export interface ValoresOrcamentoForm {
  descontoGeralTipo: TipoDescontoGeral;
  descontoGeralValor: number;
  taxasAdicionais: number;
  freteDeslocamento: number;
  valorInstalacao: number;
  valorEntrada: number;
  quantidadeParcelas: number;
}

export interface ValoresOrcamentoInput {
  descontoGeralTipo?: TipoDescontoGeral | undefined;
  descontoGeralValor?: number | undefined;
  taxasAdicionais?: number | undefined;
  freteDeslocamento?: number | undefined;
  valorInstalacao?: number | undefined;
  valorEntrada?: number | undefined;
  quantidadeParcelas?: number | undefined;
}

export interface ResumoValoresOrcamento {
  quantidadeItens: number;
  subtotalProdutos: number;
  subtotalServicos: number;
  subtotalProdutosLiquido: number;
  subtotalServicosLiquido: number;
  subtotalBruto: number;
  descontosIndividuais: number;
  subtotalAposDescontosIndividuais: number;
  descontoGeralTipo: TipoDescontoGeral;
  descontoGeralValor: number;
  descontoGeralAplicado: number;
  taxasAdicionais: number;
  freteDeslocamento: number;
  valorInstalacao: number;
  totalAcrescimos: number;
  totalDescontos: number;
  valorTotalFinal: number;
  valorEntrada: number;
  saldoRestante: number;
  quantidadeParcelas: number;
  valorParcela: number;
  diferencaCentavosParcelas: number;
}

export interface OrcamentoEmitido {
  id: string;
  numero: string;
  titulo: string;
  clienteId?: string | null | undefined;
  clienteNome: string;
  clienteTelefone?: string | undefined;
  clienteEmail?: string | undefined;
  dataEmissao: string; // YYYY-MM-DD
  dataValidade: string; // YYYY-MM-DD
  responsavelId: string | null;
  responsavelNome: string;
  responsavelEmail: string;
  status: StatusOrcamentoEmitido;
  itens: ItemOrcamento[];
  valores: ResumoValoresOrcamento;
  condicoesComerciais: CondicoesComerciaisOrcamento;
  subtotalBruto: number;
  totalDescontos: number;
  totalGeral: number;
  observacoes?: string | undefined;
  convertidoEmTipo?: "venda" | "os" | null | undefined;
  convertidoEmId?: string | null | undefined;
  convertidoEmNumero?: string | null | undefined;
  convertidoEmData?: string | null | undefined;
  criadoEm: string;
  atualizadoEm: string;
}

export const STATUS_ORCAMENTO_EMITIDO_ORDEM: readonly StatusOrcamentoEmitido[] = [
  "rascunho",
  "aguardando_aprovacao",
  "aprovado",
  "recusado",
  "vencido",
  "cancelado",
  "convertido_venda",
];

export const STATUS_ORCAMENTO_EMITIDO_LABEL: Record<StatusOrcamentoEmitido, string> = {
  rascunho: "Rascunho",
  aguardando_aprovacao: "Aguardando aprovação",
  aprovado: "Aprovado",
  recusado: "Recusado",
  vencido: "Vencido",
  cancelado: "Cancelado",
  convertido_venda: "Convertido em venda",
};

export const STATUS_ORCAMENTO_EMITIDO_CLASS: Record<StatusOrcamentoEmitido, string> = {
  rascunho: "bg-zinc-500/15 text-zinc-300 border border-zinc-500/35",
  aguardando_aprovacao: "bg-orange-500/15 text-orange-400 border border-orange-500/35",
  aprovado: "bg-emerald-500/15 text-emerald-400 border border-emerald-500/35",
  recusado: "bg-red-500/15 text-red-400 border border-red-500/35",
  vencido: "bg-yellow-500/15 text-yellow-300 border border-yellow-500/35",
  cancelado: "bg-neutral-800 text-neutral-300 border border-neutral-600/70",
  convertido_venda: "bg-blue-500/15 text-blue-400 border border-blue-500/35",
};

export const STATUS_ORCAMENTO_DOT_CLASS: Record<StatusOrcamentoEmitido, string> = {
  rascunho: "bg-zinc-400",
  aguardando_aprovacao: "bg-orange-400",
  aprovado: "bg-emerald-400",
  recusado: "bg-red-400",
  vencido: "bg-yellow-400",
  cancelado: "bg-neutral-500",
  convertido_venda: "bg-blue-400",
};

export const SERVICOS_PADRAO_CATALOGO: ReadonlyArray<{
  codigo: string;
  nome: string;
  descricao: string;
  unidade: string;
  valorSugerido: number;
}> = [
  {
    codigo: "SRV-001",
    nome: "Manutenção preventiva e limpeza técnica",
    descricao: "Limpeza interna completa, inspeção de conectores e troca de pasta térmica.",
    unidade: "SERV",
    valorSugerido: 140,
  },
  {
    codigo: "SRV-002",
    nome: "Troca de tela / display touch",
    descricao: "Substituição de módulo frontal com testes completos de toque, brilho e sensores.",
    unidade: "SERV",
    valorSugerido: 150,
  },
  {
    codigo: "SRV-003",
    nome: "Substituição de bateria",
    descricao: "Remoção segura de bateria antiga, instalação, vedação e calibração de carga.",
    unidade: "SERV",
    valorSugerido: 90,
  },
  {
    codigo: "SRV-004",
    nome: "Reparo em placa-mãe / microssolda",
    descricao: "Diagnóstico eletrônico de linha de alimentação e reparo em componentes SMD.",
    unidade: "SERV",
    valorSugerido: 280,
  },
  {
    codigo: "SRV-005",
    nome: "Formatação, sistema e backup",
    descricao:
      "Reinstalação limpa de sistema operacional, drivers oficiais e preservação de dados.",
    unidade: "SERV",
    valorSugerido: 120,
  },
  {
    codigo: "SRV-006",
    nome: "Desoxidação química ultrassônica",
    descricao: "Tratamento químico e secagem controlada após contato com líquidos.",
    unidade: "SERV",
    valorSugerido: 180,
  },
];

const STORAGE_ORCAMENTOS_KEY = "br3_orcamentos_emitidos_v1";
const STORAGE_SEQUENCIA_KEY = "br3_orcamentos_seq_v1";
const STORAGE_SERVICOS_CATALOGO_KEY = "br3_catalogo_servicos_v1";

export interface ServicoCatalogoCustom {
  id: string;
  codigo: string;
  nome: string;
  descricao: string;
  unidade: string;
  valorUnitario: number;
  custoUnitario: number | null;
  fotoUrl: string | null;
}

export function listarCatalogoServicosCustom(): ServicoCatalogoCustom[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_SERVICOS_CATALOGO_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((it) => it && typeof it.nome === "string" && it.nome.trim().length >= 2)
      .map((it) => ({
        id: typeof it.id === "string" && it.id ? it.id : gerarIdUnico(),
        codigo: typeof it.codigo === "string" ? it.codigo.trim() : "",
        nome: String(it.nome).trim().slice(0, 140),
        descricao: typeof it.descricao === "string" ? it.descricao.trim().slice(0, 600) : "",
        unidade: typeof it.unidade === "string" && it.unidade.trim() ? it.unidade.trim() : "SERV",
        valorUnitario: arredondarMoeda(Math.max(0, Number(it.valorUnitario ?? 0))),
        custoUnitario:
          typeof it.custoUnitario === "number" && Number.isFinite(it.custoUnitario)
            ? arredondarMoeda(Math.max(0, it.custoUnitario))
            : null,
        fotoUrl: typeof it.fotoUrl === "string" && it.fotoUrl ? it.fotoUrl : null,
      }));
  } catch {
    return [];
  }
}

export function adicionarServicoCatalogoCustom(
  entrada: Omit<ServicoCatalogoCustom, "id">,
): ServicoCatalogoCustom {
  const existentes = listarCatalogoServicosCustom();
  const novo: ServicoCatalogoCustom = {
    id: gerarIdUnico(),
    codigo: entrada.codigo.trim().slice(0, 40),
    nome: entrada.nome.trim().slice(0, 140),
    descricao: entrada.descricao.trim().slice(0, 600),
    unidade: (entrada.unidade.trim() || "SERV").slice(0, 16),
    valorUnitario: arredondarMoeda(Math.max(0, Number(entrada.valorUnitario || 0))),
    custoUnitario:
      typeof entrada.custoUnitario === "number" && Number.isFinite(entrada.custoUnitario)
        ? arredondarMoeda(Math.max(0, entrada.custoUnitario))
        : null,
    fotoUrl: entrada.fotoUrl || null,
  };

  const semDuplicado = existentes.filter(
    (s) => s.nome.trim().toLowerCase() !== novo.nome.toLowerCase(),
  );
  const lista = [novo, ...semDuplicado];
  if (typeof window !== "undefined") {
    localStorage.setItem(STORAGE_SERVICOS_CATALOGO_KEY, JSON.stringify(lista));
    window.dispatchEvent(new CustomEvent("br3_servicos_catalogo_atualizados"));
  }
  return novo;
}

export function arredondarMoeda(valor: number): number {
  const n = Number(valor);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function calcularValoresItem(
  quantidade: number,
  valorUnitario: number,
  desconto: number,
): {
  subtotalBruto: number;
  descontoAplicado: number;
  valorTotal: number;
} {
  const qtd = Number.isFinite(quantidade) && quantidade > 0 ? quantidade : 0;
  const unit = Number.isFinite(valorUnitario) && valorUnitario >= 0 ? valorUnitario : 0;
  const descBruto = Number.isFinite(desconto) && desconto >= 0 ? desconto : 0;

  const subtotalBruto = arredondarMoeda(qtd * unit);
  const descontoAplicado = arredondarMoeda(Math.min(descBruto, subtotalBruto));
  const valorTotal = arredondarMoeda(Math.max(0, subtotalBruto - descontoAplicado));

  return { subtotalBruto, descontoAplicado, valorTotal };
}

export function calcularTotaisOrcamento(itens: ItemOrcamento[]): {
  quantidadeItens: number;
  totalProdutos: number;
  totalServicos: number;
  subtotalBruto: number;
  totalDescontos: number;
  totalGeral: number;
} {
  let totalProdutos = 0;
  let totalServicos = 0;
  let subtotalBruto = 0;
  let totalDescontos = 0;
  let totalGeral = 0;

  for (const item of itens) {
    const calc = calcularValoresItem(item.quantidade, item.valorUnitario, item.desconto);
    subtotalBruto += calc.subtotalBruto;
    totalDescontos += calc.descontoAplicado;
    totalGeral += calc.valorTotal;
    if (item.tipo === "produto") {
      totalProdutos += calc.valorTotal;
    } else {
      totalServicos += calc.valorTotal;
    }
  }

  return {
    quantidadeItens: itens.length,
    totalProdutos: arredondarMoeda(totalProdutos),
    totalServicos: arredondarMoeda(totalServicos),
    subtotalBruto: arredondarMoeda(subtotalBruto),
    totalDescontos: arredondarMoeda(totalDescontos),
    totalGeral: arredondarMoeda(totalGeral),
  };
}

export const VALORES_ORCAMENTO_INICIAIS: ValoresOrcamentoForm = {
  descontoGeralTipo: "valor",
  descontoGeralValor: 0,
  taxasAdicionais: 0,
  freteDeslocamento: 0,
  valorInstalacao: 0,
  valorEntrada: 0,
  quantidadeParcelas: 1,
};

export const FORMAS_PAGAMENTO_SUGESTOES = [
  "À vista",
  "Parcelado",
  "Entrada + saldo parcelado",
  "Na entrega / retirada",
  "Faturado / Sob acordo",
] as const;

export const PRAZOS_ENTREGA_SUGESTOES = [
  "Imediato",
  "1 a 3 dias úteis",
  "5 dias úteis",
  "7 a 10 dias úteis",
  "Sob encomenda",
] as const;

export const PRAZOS_EXECUCAO_SUGESTOES = [
  "No mesmo dia",
  "1 a 2 dias úteis",
  "3 a 5 dias úteis",
  "Após aprovação e chegada da peça",
] as const;

export const GARANTIAS_SUGESTOES = [
  "90 dias (garantia legal) para peças substituídas e serviços executados.",
  "6 meses para produtos/peças e 90 dias para mão de obra técnica.",
  "12 meses (fabricante) para equipamentos e 90 dias para serviços.",
  "Sem garantia adicional (serviço paliativo / equipamento com oxidação prévia).",
] as const;

export const CONDICOES_INSTALACAO_SUGESTOES = [
  "Instalação técnica realizada em bancada especializada com testes completos.",
  "Instalação no local do cliente com pontos de energia/rede previamente preparados.",
  "Não se aplica (fornecimento de produto / retirada em balcão).",
] as const;

export const TERMO_COMERCIAL_PADRAO =
  "1. Proposta válida até a data indicada acima, sujeita à confirmação de disponibilidade de peças/estoque na aprovação.\n" +
  "2. O início da execução ou reserva de produtos ocorre mediante aprovação formal e pagamento da entrada acordada (quando aplicável).\n" +
  "3. Serviços adicionais identificados após desmontagem ou testes avançados serão comunicados previamente para autorização.";

export const CONDICOES_COMERCIAIS_PADRAO: CondicoesComerciaisOrcamento = {
  formaPagamento: "À vista",
  meiosPagamento: ["pix"],
  prazoEntrega: "",
  prazoExecucaoServico: "",
  garantiaProdutosServicos:
    "90 dias (garantia legal) para peças substituídas e serviços executados.",
  condicoesInstalacao: "",
  termosComerciais: "",
};

const MEIOS_PAGAMENTO_VALIDOS = new Set<MeioPagamentoOrcamento>([
  "pix",
  "dinheiro",
  "cartao",
  "boleto",
  "transferencia",
]);

function normalizarMeiosPagamento(meios: unknown, fallbackPadrao = true): MeioPagamentoOrcamento[] {
  if (!Array.isArray(meios)) {
    return fallbackPadrao ? [...CONDICOES_COMERCIAIS_PADRAO.meiosPagamento] : [];
  }
  const vistos = new Set<MeioPagamentoOrcamento>();
  for (const m of meios) {
    if (typeof m === "string" && MEIOS_PAGAMENTO_VALIDOS.has(m as MeioPagamentoOrcamento)) {
      vistos.add(m as MeioPagamentoOrcamento);
    }
  }
  const lista = Array.from(vistos);
  if (lista.length === 0 && fallbackPadrao) {
    return [...CONDICOES_COMERCIAIS_PADRAO.meiosPagamento];
  }
  return lista;
}

export function normalizarCondicoesComerciais(
  entrada?: CondicoesComerciaisInput | null,
  quantidadeParcelas = 1,
): CondicoesComerciaisOrcamento {
  const formaDefault = quantidadeParcelas > 1 ? "Parcelado" : "À vista";
  const formaBruta =
    typeof entrada?.formaPagamento === "string" ? entrada.formaPagamento.trim() : "";

  return {
    formaPagamento: (formaBruta || formaDefault).slice(0, 120),
    meiosPagamento: normalizarMeiosPagamento(entrada?.meiosPagamento, true),
    prazoEntrega:
      typeof entrada?.prazoEntrega === "string" ? entrada.prazoEntrega.trim().slice(0, 140) : "",
    prazoExecucaoServico:
      typeof entrada?.prazoExecucaoServico === "string"
        ? entrada.prazoExecucaoServico.trim().slice(0, 140)
        : "",
    garantiaProdutosServicos:
      typeof entrada?.garantiaProdutosServicos === "string"
        ? entrada.garantiaProdutosServicos.trim().slice(0, 400)
        : "",
    condicoesInstalacao:
      typeof entrada?.condicoesInstalacao === "string"
        ? entrada.condicoesInstalacao.trim().slice(0, 600)
        : "",
    termosComerciais:
      typeof entrada?.termosComerciais === "string"
        ? entrada.termosComerciais.trim().slice(0, 2500)
        : "",
  };
}

/**
 * Calcula todos os subtotais, descontos, acréscimos, entrada, saldo restante e parcelas
 * em tempo real para o orçamento.
 */
export function calcularResumoValoresOrcamento(
  itens: ItemOrcamento[],
  entrada?: ValoresOrcamentoInput | null,
): ResumoValoresOrcamento {
  let subtotalProdutos = 0;
  let subtotalServicos = 0;
  let subtotalProdutosLiquido = 0;
  let subtotalServicosLiquido = 0;
  let descontosIndividuais = 0;

  for (const item of itens) {
    const calc = calcularValoresItem(item.quantidade, item.valorUnitario, item.desconto);
    descontosIndividuais += calc.descontoAplicado;
    if (item.tipo === "produto") {
      subtotalProdutos += calc.subtotalBruto;
      subtotalProdutosLiquido += calc.valorTotal;
    } else {
      subtotalServicos += calc.subtotalBruto;
      subtotalServicosLiquido += calc.valorTotal;
    }
  }

  subtotalProdutos = arredondarMoeda(subtotalProdutos);
  subtotalServicos = arredondarMoeda(subtotalServicos);
  subtotalProdutosLiquido = arredondarMoeda(subtotalProdutosLiquido);
  subtotalServicosLiquido = arredondarMoeda(subtotalServicosLiquido);
  descontosIndividuais = arredondarMoeda(descontosIndividuais);

  const subtotalBruto = arredondarMoeda(subtotalProdutos + subtotalServicos);
  const subtotalAposDescontosIndividuais = arredondarMoeda(
    Math.max(0, subtotalBruto - descontosIndividuais),
  );

  const descontoGeralTipo: TipoDescontoGeral =
    entrada?.descontoGeralTipo === "percentual" ? "percentual" : "valor";
  const descontoGeralValorBruto = Number(entrada?.descontoGeralValor ?? 0);
  const descontoGeralValor =
    Number.isFinite(descontoGeralValorBruto) && descontoGeralValorBruto >= 0
      ? arredondarMoeda(descontoGeralValorBruto)
      : 0;

  const descontoGeralAplicado =
    descontoGeralTipo === "percentual"
      ? arredondarMoeda(
          subtotalAposDescontosIndividuais * (Math.min(descontoGeralValor, 100) / 100),
        )
      : arredondarMoeda(Math.min(descontoGeralValor, subtotalAposDescontosIndividuais));

  const naoNegativo = (v: unknown) => {
    const n = Number(v ?? 0);
    return Number.isFinite(n) && n >= 0 ? arredondarMoeda(n) : 0;
  };

  const taxasAdicionais = naoNegativo(entrada?.taxasAdicionais);
  const freteDeslocamento = naoNegativo(entrada?.freteDeslocamento);
  const valorInstalacao = naoNegativo(entrada?.valorInstalacao);
  const totalAcrescimos = arredondarMoeda(taxasAdicionais + freteDeslocamento + valorInstalacao);

  const totalDescontos = arredondarMoeda(descontosIndividuais + descontoGeralAplicado);
  const valorTotalFinal = arredondarMoeda(
    Math.max(0, subtotalAposDescontosIndividuais - descontoGeralAplicado) + totalAcrescimos,
  );

  const valorEntradaInformada = naoNegativo(entrada?.valorEntrada);
  const valorEntrada = arredondarMoeda(Math.min(valorEntradaInformada, valorTotalFinal));
  const saldoRestante = arredondarMoeda(Math.max(0, valorTotalFinal - valorEntrada));

  const parcelasBruto = Math.trunc(Number(entrada?.quantidadeParcelas ?? 1));
  const quantidadeParcelas =
    Number.isFinite(parcelasBruto) && parcelasBruto >= 1 ? Math.min(parcelasBruto, 36) : 1;

  const valorParcela = saldoRestante <= 0 ? 0 : arredondarMoeda(saldoRestante / quantidadeParcelas);
  const diferencaCentavosParcelas =
    saldoRestante <= 0
      ? 0
      : arredondarMoeda(saldoRestante - arredondarMoeda(valorParcela * quantidadeParcelas));

  return {
    quantidadeItens: itens.length,
    subtotalProdutos,
    subtotalServicos,
    subtotalProdutosLiquido,
    subtotalServicosLiquido,
    subtotalBruto,
    descontosIndividuais,
    subtotalAposDescontosIndividuais,
    descontoGeralTipo,
    descontoGeralValor,
    descontoGeralAplicado,
    taxasAdicionais,
    freteDeslocamento,
    valorInstalacao,
    totalAcrescimos,
    totalDescontos,
    valorTotalFinal,
    valorEntrada,
    saldoRestante,
    quantidadeParcelas,
    valorParcela,
    diferencaCentavosParcelas,
  };
}

export function criarItemVazio(
  tipo: TipoItemOrcamento,
  ordem: number,
  sugestaoCodigo?: string,
): ItemOrcamento {
  return {
    id: gerarIdUnico(),
    ordem,
    tipo,
    codigo: sugestaoCodigo ?? "",
    nome: "",
    descricao: "",
    unidade: tipo === "produto" ? "UN" : "SERV",
    quantidade: 1,
    valorUnitario: 0,
    desconto: 0,
    valorTotal: 0,
    custoUnitario: null,
    fotoUrl: null,
    pecaId: null,
    estoqueDisponivel: null,
  };
}

export function hojeIsoLocal(): string {
  const d = new Date();
  const ano = d.getFullYear();
  const mes = String(d.getMonth() + 1).padStart(2, "0");
  const dia = String(d.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

export function somarDiasIsoLocal(dataIso: string, dias: number): string {
  const partes = dataIso.split("-");
  if (partes.length !== 3) return hojeIsoLocal();
  const anoNum = Number(partes[0]);
  const mesNum = Number(partes[1]);
  const diaNum = Number(partes[2]);
  const base = new Date(anoNum, mesNum - 1, diaNum, 12, 0, 0);
  if (Number.isNaN(base.getTime())) return hojeIsoLocal();
  base.setDate(base.getDate() + dias);
  const ano = base.getFullYear();
  const mes = String(base.getMonth() + 1).padStart(2, "0");
  const dia = String(base.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

export function normalizarStatusOrcamentoEmitido(raw: unknown): StatusOrcamentoEmitido {
  if (raw === "enviado" || raw === "aguardando_aprovacao") return "aguardando_aprovacao";
  if (raw === "aprovado") return "aprovado";
  if (raw === "recusado") return "recusado";
  if (raw === "vencido") return "vencido";
  if (raw === "cancelado") return "cancelado";
  if (raw === "convertido_venda") return "convertido_venda";
  return "rascunho";
}

export function orcamentoEstaVencido(
  dataValidade: string,
  status: StatusOrcamentoEmitido,
): boolean {
  if (status === "vencido") return true;
  if (
    status === "aprovado" ||
    status === "recusado" ||
    status === "cancelado" ||
    status === "convertido_venda"
  ) {
    return false;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataValidade)) return false;
  return dataValidade < hojeIsoLocal();
}

export function obterStatusEfetivoOrcamento(
  item: Pick<OrcamentoEmitido, "status" | "dataValidade">,
): StatusOrcamentoEmitido {
  if (orcamentoEstaVencido(item.dataValidade, item.status)) {
    return "vencido";
  }
  return item.status;
}

function normalizarOrcamentoLido(raw: Partial<OrcamentoEmitido>): OrcamentoEmitido {
  const itensNormalizados: ItemOrcamento[] = Array.isArray(raw.itens)
    ? raw.itens.map((it, idx) => {
        const calc = calcularValoresItem(
          Number(it?.quantidade ?? 1),
          Number(it?.valorUnitario ?? 0),
          Number(it?.desconto ?? 0),
        );
        return {
          id: typeof it?.id === "string" && it.id ? it.id : gerarIdUnico(),
          ordem: typeof it?.ordem === "number" ? it.ordem : idx + 1,
          tipo: it?.tipo === "servico" ? "servico" : "produto",
          codigo: typeof it?.codigo === "string" ? it.codigo : "",
          nome: typeof it?.nome === "string" ? it.nome : "",
          descricao: typeof it?.descricao === "string" ? it.descricao : "",
          unidade: typeof it?.unidade === "string" && it.unidade ? it.unidade : "UN",
          quantidade: Number(it?.quantidade ?? 1),
          valorUnitario: Number(it?.valorUnitario ?? 0),
          desconto: calc.descontoAplicado,
          valorTotal: calc.valorTotal,
          custoUnitario:
            typeof it?.custoUnitario === "number" && Number.isFinite(it.custoUnitario)
              ? arredondarMoeda(Math.max(0, it.custoUnitario))
              : null,
          fotoUrl: typeof it?.fotoUrl === "string" && it.fotoUrl ? it.fotoUrl : null,
          pecaId: it?.pecaId ?? null,
          estoqueDisponivel:
            typeof it?.estoqueDisponivel === "number" ? it.estoqueDisponivel : null,
        };
      })
    : [];

  const valoresCalculados = calcularResumoValoresOrcamento(itensNormalizados, raw.valores);
  const condicoesNormalizadas = normalizarCondicoesComerciais(
    raw.condicoesComerciais,
    valoresCalculados.quantidadeParcelas,
  );
  const clienteNomeLimpo =
    typeof raw.clienteNome === "string" && raw.clienteNome.trim()
      ? raw.clienteNome.trim()
      : "Cliente não informado";

  return {
    id: raw.id || gerarIdUnico(),
    numero: raw.numero || "",
    titulo: raw.titulo || "",
    clienteId: raw.clienteId ?? null,
    clienteNome: clienteNomeLimpo,
    ...(typeof raw.clienteTelefone === "string" && raw.clienteTelefone.trim()
      ? { clienteTelefone: raw.clienteTelefone.trim() }
      : {}),
    ...(typeof raw.clienteEmail === "string" && raw.clienteEmail.trim()
      ? { clienteEmail: raw.clienteEmail.trim() }
      : {}),
    dataEmissao: raw.dataEmissao || hojeIsoLocal(),
    dataValidade: raw.dataValidade || hojeIsoLocal(),
    responsavelId: raw.responsavelId ?? null,
    responsavelNome: raw.responsavelNome || "",
    responsavelEmail: raw.responsavelEmail || "",
    status: normalizarStatusOrcamentoEmitido(raw.status),
    itens: itensNormalizados,
    valores: valoresCalculados,
    condicoesComerciais: condicoesNormalizadas,
    subtotalBruto:
      typeof raw.subtotalBruto === "number" ? raw.subtotalBruto : valoresCalculados.subtotalBruto,
    totalDescontos:
      typeof raw.totalDescontos === "number"
        ? raw.totalDescontos
        : valoresCalculados.totalDescontos,
    totalGeral:
      typeof raw.totalGeral === "number" ? raw.totalGeral : valoresCalculados.valorTotalFinal,
    ...(raw.observacoes ? { observacoes: raw.observacoes } : {}),
    ...(raw.convertidoEmTipo ? { convertidoEmTipo: raw.convertidoEmTipo } : {}),
    ...(raw.convertidoEmId ? { convertidoEmId: raw.convertidoEmId } : {}),
    ...(raw.convertidoEmNumero ? { convertidoEmNumero: raw.convertidoEmNumero } : {}),
    ...(raw.convertidoEmData ? { convertidoEmData: raw.convertidoEmData } : {}),
    criadoEm: raw.criadoEm || new Date().toISOString(),
    atualizadoEm: raw.atualizadoEm || new Date().toISOString(),
  };
}

export function listarOrcamentosEmitidos(): OrcamentoEmitido[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_ORCAMENTOS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map((o) => normalizarOrcamentoLido(o)) : [];
  } catch (err) {
    console.error("Erro ao carregar orçamentos emitidos:", err);
    return [];
  }
}

export function obterOrcamentoEmitidoPorId(id: string): OrcamentoEmitido | null {
  return listarOrcamentosEmitidos().find((item) => item.id === id) ?? null;
}

function lerMapaSequencia(): Record<string, number> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(STORAGE_SEQUENCIA_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, number>)
      : {};
  } catch {
    return {};
  }
}

function salvarMapaSequencia(mapa: Record<string, number>): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(STORAGE_SEQUENCIA_KEY, JSON.stringify(mapa));
}

function extrairSequenciaDoNumero(numero: string, ano: number): number | null {
  const match = new RegExp(`^ORC-${ano}-(\\d+)$`).exec(numero.trim().toUpperCase());
  if (!match?.[1]) return null;
  const n = Number.parseInt(match[1], 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function formatarNumeroOrcamento(ano: number, seq: number): string {
  return `ORC-${ano}-${String(seq).padStart(4, "0")}`;
}

/**
 * Gera o próximo número sequencial de orçamento (`ORC-AAAA-0001`),
 * combinando registros existentes e contador monotônico por ano para evitar duplicidades.
 */
export function gerarProximoNumeroOrcamento(anoReferencia = new Date().getFullYear()): string {
  const existentes = listarOrcamentosEmitidos();
  const mapaSeq = lerMapaSequencia();
  const chaveAno = String(anoReferencia);

  const numerosUsados = new Set(existentes.map((o) => o.numero.trim().toUpperCase()));
  let maiorSeq = Number(mapaSeq[chaveAno] || 0);

  for (const item of existentes) {
    const seqItem = extrairSequenciaDoNumero(item.numero, anoReferencia);
    if (seqItem !== null && seqItem > maiorSeq) {
      maiorSeq = seqItem;
    }
  }

  let proximo = maiorSeq + 1;
  let candidato = formatarNumeroOrcamento(anoReferencia, proximo);
  while (numerosUsados.has(candidato)) {
    proximo += 1;
    candidato = formatarNumeroOrcamento(anoReferencia, proximo);
  }

  return candidato;
}

function gerarIdUnico(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `orc_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export interface CriarOrcamentoIdentificacaoInput {
  numero?: string | undefined;
  titulo: string;
  clienteId?: string | null | undefined;
  clienteNome?: string | undefined;
  clienteTelefone?: string | undefined;
  clienteEmail?: string | undefined;
  dataEmissao: string;
  dataValidade: string;
  responsavelId?: string | null | undefined;
  responsavelNome: string;
  responsavelEmail?: string | undefined;
  itens?: ItemOrcamento[] | undefined;
  valores?: ValoresOrcamentoInput | undefined;
  condicoesComerciais?: CondicoesComerciaisInput | undefined;
  observacoes?: string | undefined;
}

function validarESanitizarDadosOrcamento(dados: CriarOrcamentoIdentificacaoInput): {
  tituloLimpo: string;
  clienteNomeLimpo: string;
  clienteTelefoneLimpo: string;
  clienteEmailLimpo: string;
  responsavelLimpo: string;
  itensValidados: ItemOrcamento[];
  valoresResumo: ResumoValoresOrcamento;
  condicoesValidas: CondicoesComerciaisOrcamento;
} {
  const tituloLimpo = dados.titulo.trim();
  if (tituloLimpo.length < 3) {
    throw new Error("Informe um título com pelo menos 3 caracteres para o orçamento.");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dados.dataEmissao)) {
    throw new Error("Informe uma data de emissão válida.");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dados.dataValidade)) {
    throw new Error("Informe uma data de validade válida.");
  }
  if (dados.dataValidade < dados.dataEmissao) {
    throw new Error("A data de validade não pode ser anterior à data de emissão.");
  }
  const responsavelLimpo = dados.responsavelNome.trim();
  if (responsavelLimpo.length < 2) {
    throw new Error("Informe o responsável pela emissão do orçamento.");
  }

  const itensBrutos = dados.itens ?? [];
  const itensValidados: ItemOrcamento[] = itensBrutos.map((item, index) => {
    const nomeItem = item.nome.trim();
    if (nomeItem.length < 2) {
      throw new Error(`Informe o nome do item #${index + 1}.`);
    }
    const qtd = Number(item.quantidade);
    if (!Number.isFinite(qtd) || qtd <= 0) {
      throw new Error(`Informe uma quantidade maior que zero para o item "${nomeItem}".`);
    }
    const unit = Number(item.valorUnitario);
    if (!Number.isFinite(unit) || unit < 0) {
      throw new Error(`Informe um valor unitário válido para o item "${nomeItem}".`);
    }
    const desc = Number(item.desconto ?? 0);
    if (!Number.isFinite(desc) || desc < 0) {
      throw new Error(`O desconto individual do item "${nomeItem}" não pode ser negativo.`);
    }
    const bruto = arredondarMoeda(qtd * unit);
    if (desc > bruto) {
      throw new Error(
        `O desconto individual do item "${nomeItem}" não pode ultrapassar o valor bruto (${bruto.toFixed(2)}).`,
      );
    }

    const calc = calcularValoresItem(qtd, unit, desc);
    const custoRaw =
      typeof item.custoUnitario === "number" && Number.isFinite(item.custoUnitario)
        ? arredondarMoeda(Math.max(0, item.custoUnitario))
        : null;
    const fotoLimpa =
      typeof item.fotoUrl === "string" && item.fotoUrl.trim() ? item.fotoUrl.trim() : null;
    return {
      id: item.id || gerarIdUnico(),
      ordem: index + 1,
      tipo: item.tipo === "servico" ? "servico" : "produto",
      codigo: item.codigo.trim().slice(0, 40),
      nome: nomeItem.slice(0, 140),
      descricao: item.descricao.trim().slice(0, 600),
      unidade: (item.unidade.trim() || (item.tipo === "produto" ? "UN" : "SERV")).slice(0, 16),
      quantidade: qtd,
      valorUnitario: arredondarMoeda(unit),
      desconto: calc.descontoAplicado,
      valorTotal: calc.valorTotal,
      custoUnitario: custoRaw,
      fotoUrl: fotoLimpa,
      pecaId: item.pecaId ?? null,
      estoqueDisponivel: typeof item.estoqueDisponivel === "number" ? item.estoqueDisponivel : null,
    };
  });

  const valoresIn = dados.valores ?? VALORES_ORCAMENTO_INICIAIS;
  const checkNaoNegativo = (valor: unknown, rotulo: string) => {
    const n = Number(valor ?? 0);
    if (!Number.isFinite(n) || n < 0) {
      throw new Error(`O campo "${rotulo}" não pode ser negativo.`);
    }
    return n;
  };

  const descGeralVal = checkNaoNegativo(valoresIn.descontoGeralValor, "Desconto geral");
  const descGeralTipo: TipoDescontoGeral =
    valoresIn.descontoGeralTipo === "percentual" ? "percentual" : "valor";
  checkNaoNegativo(valoresIn.taxasAdicionais, "Taxas adicionais");
  checkNaoNegativo(valoresIn.freteDeslocamento, "Frete ou deslocamento");
  checkNaoNegativo(valoresIn.valorInstalacao, "Valor de instalação");
  const entradaInformada = checkNaoNegativo(valoresIn.valorEntrada, "Valor de entrada");

  const parcelasRaw = Number(valoresIn.quantidadeParcelas ?? 1);
  if (!Number.isFinite(parcelasRaw) || parcelasRaw < 1 || !Number.isInteger(parcelasRaw)) {
    throw new Error("A quantidade de parcelas deve ser um número inteiro maior ou igual a 1.");
  }

  const valoresResumo = calcularResumoValoresOrcamento(itensValidados, valoresIn);

  if (descGeralTipo === "percentual" && descGeralVal > 100) {
    throw new Error("O desconto geral em percentual não pode ultrapassar 100%.");
  }
  if (descGeralTipo === "valor" && descGeralVal > valoresResumo.subtotalAposDescontosIndividuais) {
    throw new Error(
      `O desconto geral não pode ultrapassar o subtotal líquido dos itens (${valoresResumo.subtotalAposDescontosIndividuais.toFixed(2)}).`,
    );
  }
  if (entradaInformada > valoresResumo.valorTotalFinal) {
    throw new Error("O valor de entrada não pode ser maior que o valor total final do orçamento.");
  }

  const condicoesEntrada = dados.condicoesComerciais;
  if (
    condicoesEntrada?.formaPagamento !== undefined &&
    condicoesEntrada.formaPagamento.trim().length < 2
  ) {
    throw new Error("Informe a forma de pagamento do orçamento.");
  }
  if (condicoesEntrada?.meiosPagamento !== undefined) {
    const meiosValidos = normalizarMeiosPagamento(condicoesEntrada.meiosPagamento, false);
    if (meiosValidos.length === 0) {
      throw new Error(
        "Selecione pelo menos um meio de pagamento (Pix, dinheiro, cartão, boleto ou transferência).",
      );
    }
  }
  const condicoesValidas = normalizarCondicoesComerciais(
    condicoesEntrada,
    valoresResumo.quantidadeParcelas,
  );
  const clienteNomeLimpo =
    (dados.clienteNome ?? "").trim().slice(0, 120) || "Cliente não informado";
  const clienteTelefoneLimpo = (dados.clienteTelefone ?? "").trim().slice(0, 30);
  const clienteEmailLimpo = (dados.clienteEmail ?? "").trim().slice(0, 140);

  return {
    tituloLimpo,
    clienteNomeLimpo,
    clienteTelefoneLimpo,
    clienteEmailLimpo,
    responsavelLimpo,
    itensValidados,
    valoresResumo,
    condicoesValidas,
  };
}

/**
 * Persiste um novo orçamento garantindo unicidade real do número gerado no instante do salvamento.
 */
export function criarOrcamentoEmitido(dados: CriarOrcamentoIdentificacaoInput): OrcamentoEmitido {
  const {
    tituloLimpo,
    clienteNomeLimpo,
    clienteTelefoneLimpo,
    clienteEmailLimpo,
    responsavelLimpo,
    itensValidados,
    valoresResumo,
    condicoesValidas,
  } = validarESanitizarDadosOrcamento(dados);

  const anoEmissao = Number.parseInt(dados.dataEmissao.slice(0, 4), 10) || new Date().getFullYear();
  const existentes = listarOrcamentosEmitidos();
  const mapaSeq = lerMapaSequencia();
  const chaveAno = String(anoEmissao);
  const maiorSeqJaEmitida = Number(mapaSeq[chaveAno] || 0);
  const numerosUsados = new Set(existentes.map((o) => o.numero.trim().toUpperCase()));

  const numeroCandidato = dados.numero?.trim().toUpperCase() || "";
  const seqCandidato = numeroCandidato
    ? extrairSequenciaDoNumero(numeroCandidato, anoEmissao)
    : null;
  const candidatoLivreESeguro =
    Boolean(numeroCandidato) &&
    !numerosUsados.has(numeroCandidato) &&
    (seqCandidato === null || seqCandidato > maiorSeqJaEmitida);

  const numeroFinal = candidatoLivreESeguro
    ? numeroCandidato
    : gerarProximoNumeroOrcamento(anoEmissao);

  const agora = new Date().toISOString();
  const novo: OrcamentoEmitido = {
    id: gerarIdUnico(),
    numero: numeroFinal,
    titulo: tituloLimpo.slice(0, 140),
    clienteId: dados.clienteId ?? null,
    clienteNome: clienteNomeLimpo,
    ...(clienteTelefoneLimpo ? { clienteTelefone: clienteTelefoneLimpo } : {}),
    ...(clienteEmailLimpo ? { clienteEmail: clienteEmailLimpo } : {}),
    dataEmissao: dados.dataEmissao,
    dataValidade: dados.dataValidade,
    responsavelId: dados.responsavelId ?? null,
    responsavelNome: responsavelLimpo.slice(0, 120),
    responsavelEmail: (dados.responsavelEmail ?? "").trim(),
    status: "rascunho",
    itens: itensValidados,
    valores: valoresResumo,
    condicoesComerciais: condicoesValidas,
    subtotalBruto: valoresResumo.subtotalBruto,
    totalDescontos: valoresResumo.totalDescontos,
    totalGeral: valoresResumo.valorTotalFinal,
    ...(dados.observacoes?.trim() ? { observacoes: dados.observacoes.trim().slice(0, 1500) } : {}),
    criadoEm: agora,
    atualizadoEm: agora,
  };

  if (typeof window !== "undefined") {
    localStorage.setItem(STORAGE_ORCAMENTOS_KEY, JSON.stringify([novo, ...existentes]));

    const seqUsada = extrairSequenciaDoNumero(numeroFinal, anoEmissao);
    if (seqUsada !== null) {
      mapaSeq[chaveAno] = Math.max(maiorSeqJaEmitida, seqUsada);
      salvarMapaSequencia(mapaSeq);
    }

    window.dispatchEvent(new CustomEvent("br3_orcamentos_atualizados"));
  }

  return novo;
}

export function atualizarOrcamentoEmitido(
  id: string,
  dados: CriarOrcamentoIdentificacaoInput,
): OrcamentoEmitido {
  const {
    tituloLimpo,
    clienteNomeLimpo,
    clienteTelefoneLimpo,
    clienteEmailLimpo,
    responsavelLimpo,
    itensValidados,
    valoresResumo,
    condicoesValidas,
  } = validarESanitizarDadosOrcamento(dados);

  const existentes = listarOrcamentosEmitidos();
  const alvo = existentes.find((o) => o.id === id);
  if (!alvo) {
    throw new Error("Orçamento não encontrado para atualização.");
  }

  const atualizado: OrcamentoEmitido = {
    ...alvo,
    titulo: tituloLimpo.slice(0, 140),
    clienteId: dados.clienteId ?? null,
    clienteNome: clienteNomeLimpo,
    ...(clienteTelefoneLimpo
      ? { clienteTelefone: clienteTelefoneLimpo }
      : { clienteTelefone: undefined }),
    ...(clienteEmailLimpo ? { clienteEmail: clienteEmailLimpo } : { clienteEmail: undefined }),
    dataEmissao: dados.dataEmissao,
    dataValidade: dados.dataValidade,
    responsavelId: dados.responsavelId ?? null,
    responsavelNome: responsavelLimpo.slice(0, 120),
    responsavelEmail: (dados.responsavelEmail ?? "").trim(),
    itens: itensValidados,
    valores: valoresResumo,
    condicoesComerciais: condicoesValidas,
    subtotalBruto: valoresResumo.subtotalBruto,
    totalDescontos: valoresResumo.totalDescontos,
    totalGeral: valoresResumo.valorTotalFinal,
    ...(dados.observacoes?.trim()
      ? { observacoes: dados.observacoes.trim().slice(0, 1500) }
      : { observacoes: undefined }),
    atualizadoEm: new Date().toISOString(),
  };

  const lista = existentes.map((item) => (item.id === id ? atualizado : item));
  if (typeof window !== "undefined") {
    localStorage.setItem(STORAGE_ORCAMENTOS_KEY, JSON.stringify(lista));
    window.dispatchEvent(new CustomEvent("br3_orcamentos_atualizados"));
  }

  return atualizado;
}

export function atualizarStatusOrcamentoEmitido(
  id: string,
  status: StatusOrcamentoEmitido,
): OrcamentoEmitido | null {
  const statusNormalizado = normalizarStatusOrcamentoEmitido(status);
  const existentes = listarOrcamentosEmitidos();
  let atualizado: OrcamentoEmitido | null = null;
  const lista = existentes.map((item) => {
    if (item.id !== id) return item;
    atualizado = {
      ...item,
      status: statusNormalizado,
      atualizadoEm: new Date().toISOString(),
    };
    return atualizado;
  });

  if (atualizado && typeof window !== "undefined") {
    localStorage.setItem(STORAGE_ORCAMENTOS_KEY, JSON.stringify(lista));
    window.dispatchEvent(new CustomEvent("br3_orcamentos_atualizados"));
  }

  return atualizado;
}

export function duplicarOrcamentoEmitido(
  id: string,
  responsavelAtual?: {
    id?: string | null | undefined;
    nome?: string | undefined;
    email?: string | undefined;
  },
): OrcamentoEmitido {
  const origem = obterOrcamentoEmitidoPorId(id);
  if (!origem) {
    throw new Error("Orçamento original não encontrado para duplicação.");
  }

  const hoje = hojeIsoLocal();
  const inicioMs = Date.parse(`${origem.dataEmissao}T12:00:00`);
  const fimMs = Date.parse(`${origem.dataValidade}T12:00:00`);
  const diasOriginais =
    Number.isFinite(inicioMs) && Number.isFinite(fimMs) && fimMs >= inicioMs
      ? Math.max(1, Math.round((fimMs - inicioMs) / 86_400_000))
      : 7;

  const itensClonados: ItemOrcamento[] = origem.itens.map((it, idx) => ({
    ...it,
    id: gerarIdUnico(),
    ordem: idx + 1,
  }));

  return criarOrcamentoEmitido({
    numero: gerarProximoNumeroOrcamento(Number.parseInt(hoje.slice(0, 4), 10) || undefined),
    titulo: `${origem.titulo} (Cópia)`.slice(0, 140),
    clienteId: origem.clienteId ?? null,
    clienteNome: origem.clienteNome,
    clienteTelefone: origem.clienteTelefone,
    clienteEmail: origem.clienteEmail,
    dataEmissao: hoje,
    dataValidade: somarDiasIsoLocal(hoje, diasOriginais),
    responsavelId:
      responsavelAtual?.id !== undefined ? responsavelAtual.id : (origem.responsavelId ?? null),
    responsavelNome: responsavelAtual?.nome?.trim() || origem.responsavelNome,
    responsavelEmail: responsavelAtual?.email?.trim() ?? origem.responsavelEmail,
    itens: itensClonados,
    valores: {
      descontoGeralTipo: origem.valores.descontoGeralTipo,
      descontoGeralValor: origem.valores.descontoGeralValor,
      taxasAdicionais: origem.valores.taxasAdicionais,
      freteDeslocamento: origem.valores.freteDeslocamento,
      valorInstalacao: origem.valores.valorInstalacao,
      valorEntrada: origem.valores.valorEntrada,
      quantidadeParcelas: origem.valores.quantidadeParcelas,
    },
    condicoesComerciais: {
      ...origem.condicoesComerciais,
      meiosPagamento: [...origem.condicoesComerciais.meiosPagamento],
    },
    observacoes: origem.observacoes,
  });
}

export function registrarConversaoOrcamento(
  id: string,
  conversao: {
    tipo: "venda" | "os";
    destinoId?: string | null | undefined;
    destinoNumero: string;
  },
): OrcamentoEmitido | null {
  const existentes = listarOrcamentosEmitidos();
  const agora = new Date().toISOString();
  let atualizado: OrcamentoEmitido | null = null;

  const lista = existentes.map((item) => {
    if (item.id !== id) return item;
    atualizado = {
      ...item,
      status: "convertido_venda",
      convertidoEmTipo: conversao.tipo,
      convertidoEmId: conversao.destinoId ?? null,
      convertidoEmNumero: conversao.destinoNumero,
      convertidoEmData: agora,
      atualizadoEm: agora,
    };
    return atualizado;
  });

  if (atualizado && typeof window !== "undefined") {
    localStorage.setItem(STORAGE_ORCAMENTOS_KEY, JSON.stringify(lista));
    window.dispatchEvent(new CustomEvent("br3_orcamentos_atualizados"));
  }

  return atualizado;
}

export function excluirOrcamentoEmitido(id: string): void {
  const existentes = listarOrcamentosEmitidos();
  const filtrados = existentes.filter((item) => item.id !== id);
  if (typeof window !== "undefined") {
    localStorage.setItem(STORAGE_ORCAMENTOS_KEY, JSON.stringify(filtrados));
    window.dispatchEvent(new CustomEvent("br3_orcamentos_atualizados"));
  }
}

function formatarMoedaBr(valor: number): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    Number(valor || 0),
  );
}

function formatarDataBr(dataIso: string): string {
  if (!dataIso) return "—";
  const d = new Date(dataIso.length <= 10 ? `${dataIso}T12:00:00` : dataIso);
  return Number.isNaN(d.getTime()) ? dataIso : d.toLocaleDateString("pt-BR");
}

export function gerarTextoWhatsAppOrcamento(
  item: OrcamentoEmitido,
  opcoes?: { incluirValores?: boolean | undefined },
): string {
  const incluirValores = opcoes?.incluirValores ?? true;
  const statusEfetivo = obterStatusEfetivoOrcamento(item);
  const linhas: string[] = [
    `*ORÇAMENTO BR3 TECH — ${item.numero}*`,
    `Status: ${STATUS_ORCAMENTO_EMITIDO_LABEL[statusEfetivo]}`,
    `Cliente: ${item.clienteNome}`,
    `Descrição: ${item.titulo}`,
    `Emissão: ${formatarDataBr(item.dataEmissao)} | Validade: ${formatarDataBr(item.dataValidade)}`,
  ];

  if (item.itens.length > 0) {
    linhas.push("", "*Itens do Orçamento:*");
    for (const it of item.itens) {
      const tipoTxt = it.tipo === "produto" ? "Produto" : "Serviço";
      const valTxt = incluirValores ? ` — ${formatarMoedaBr(it.valorTotal)}` : "";
      linhas.push(`• [${tipoTxt}] ${it.nome} (${it.quantidade} ${it.unidade})${valTxt}`);
    }
  }

  if (incluirValores) {
    linhas.push("", `*Valor Total:* ${formatarMoedaBr(item.totalGeral)}`);
    if (item.valores.valorEntrada > 0) {
      linhas.push(`Entrada: ${formatarMoedaBr(item.valores.valorEntrada)}`);
      linhas.push(`Saldo restante: ${formatarMoedaBr(item.valores.saldoRestante)}`);
    }
    if (item.valores.saldoRestante > 0 && item.valores.quantidadeParcelas > 1) {
      linhas.push(
        `Parcelamento: ${item.valores.quantidadeParcelas}x de ${formatarMoedaBr(item.valores.valorParcela)}`,
      );
    }
  }

  const meios = item.condicoesComerciais.meiosPagamento
    .map((m) => MEIOS_PAGAMENTO_LABELS[m])
    .join(", ");
  linhas.push(
    "",
    `Pagamento: ${item.condicoesComerciais.formaPagamento}${meios ? ` (${meios})` : ""}`,
  );
  if (item.condicoesComerciais.prazoEntrega) {
    linhas.push(`Prazo de entrega: ${item.condicoesComerciais.prazoEntrega}`);
  }
  if (item.condicoesComerciais.prazoExecucaoServico) {
    linhas.push(`Execução do serviço: ${item.condicoesComerciais.prazoExecucaoServico}`);
  }
  if (item.condicoesComerciais.garantiaProdutosServicos) {
    linhas.push(`Garantia: ${item.condicoesComerciais.garantiaProdutosServicos}`);
  }
  if (item.observacoes) {
    linhas.push("", `Obs.: ${item.observacoes}`);
  }

  return linhas.join("\n");
}

export function gerarDadosEmailOrcamento(
  item: OrcamentoEmitido,
  opcoes?: { incluirValores?: boolean | undefined },
): { destinatario: string; assunto: string; corpo: string; mailtoUrl: string } {
  const assunto = `Orçamento ${item.numero} — ${item.titulo} | BR3 Tech`;
  const corpo = gerarTextoWhatsAppOrcamento(item, opcoes).replace(/\*/g, "");
  const destinatario = (item.clienteEmail ?? "").trim();
  const mailtoUrl = `mailto:${encodeURIComponent(destinatario)}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`;
  return { destinatario, assunto, corpo, mailtoUrl };
}

export type CampoOrdenacaoOrcamento =
  | "numero"
  | "clienteNome"
  | "dataEmissao"
  | "dataValidade"
  | "totalGeral"
  | "responsavelNome"
  | "status";

export type DirecaoOrdenacao = "asc" | "desc";

export interface FiltrosGerenciamentoOrcamentos {
  busca?: string | undefined;
  status?: StatusOrcamentoEmitido | "todos" | undefined;
  responsavel?: string | undefined;
  dataInicio?: string | undefined;
  dataFim?: string | undefined;
  ordenarPor?: CampoOrdenacaoOrcamento | undefined;
  direcao?: DirecaoOrdenacao | undefined;
  pagina?: number | undefined;
  porPagina?: number | undefined;
}

export interface ResultadoTabelaOrcamentos {
  itensFiltrados: OrcamentoEmitido[];
  itensPagina: OrcamentoEmitido[];
  totalFiltrados: number;
  totalPaginas: number;
  paginaAtual: number;
  porPagina: number;
  inicioIndice: number;
  fimIndice: number;
}

export function filtrarOrdenarPaginarOrcamentos(
  lista: OrcamentoEmitido[],
  filtros: FiltrosGerenciamentoOrcamentos = {},
): ResultadoTabelaOrcamentos {
  const termo = (filtros.busca ?? "").trim().toLowerCase();
  const statusFiltro = filtros.status ?? "todos";
  const responsavelFiltro = (filtros.responsavel ?? "").trim().toLowerCase();
  const dataInicio = (filtros.dataInicio ?? "").trim();
  const dataFim = (filtros.dataFim ?? "").trim();
  const ordenarPor: CampoOrdenacaoOrcamento = filtros.ordenarPor ?? "dataEmissao";
  const direcao: DirecaoOrdenacao = filtros.direcao ?? "desc";

  const filtrados = lista.filter((item) => {
    const statusEfetivo = obterStatusEfetivoOrcamento(item);
    if (statusFiltro !== "todos" && statusEfetivo !== statusFiltro) {
      return false;
    }

    if (
      responsavelFiltro &&
      responsavelFiltro !== "todos" &&
      item.responsavelNome.trim().toLowerCase() !== responsavelFiltro
    ) {
      return false;
    }

    if (dataInicio && item.dataEmissao < dataInicio) {
      return false;
    }
    if (dataFim && item.dataEmissao > dataFim) {
      return false;
    }

    if (termo) {
      const campos = [
        item.numero,
        item.clienteNome,
        item.clienteTelefone,
        item.clienteEmail,
        item.titulo,
        item.observacoes,
        item.responsavelNome,
        item.condicoesComerciais.termosComerciais,
        ...item.itens.flatMap((it) => [it.codigo, it.nome, it.descricao]),
      ];
      const encontrou = campos.some((c) => Boolean(c && String(c).toLowerCase().includes(termo)));
      if (!encontrou) return false;
    }

    return true;
  });

  const fator = direcao === "asc" ? 1 : -1;
  const comparadorTexto = (a: string, b: string) =>
    a.localeCompare(b, "pt-BR", { sensitivity: "base", numeric: true });

  const ordenados = [...filtrados].sort((a, b) => {
    let cmp = 0;
    switch (ordenarPor) {
      case "numero":
        cmp = comparadorTexto(a.numero, b.numero);
        break;
      case "clienteNome":
        cmp = comparadorTexto(a.clienteNome, b.clienteNome);
        break;
      case "dataEmissao":
        cmp = a.dataEmissao.localeCompare(b.dataEmissao) || comparadorTexto(a.numero, b.numero);
        break;
      case "dataValidade":
        cmp = a.dataValidade.localeCompare(b.dataValidade);
        break;
      case "totalGeral":
        cmp = a.totalGeral - b.totalGeral;
        break;
      case "responsavelNome":
        cmp = comparadorTexto(a.responsavelNome, b.responsavelNome);
        break;
      case "status": {
        const idxA = STATUS_ORCAMENTO_EMITIDO_ORDEM.indexOf(obterStatusEfetivoOrcamento(a));
        const idxB = STATUS_ORCAMENTO_EMITIDO_ORDEM.indexOf(obterStatusEfetivoOrcamento(b));
        cmp = idxA - idxB;
        break;
      }
    }
    return cmp * fator;
  });

  const porPagina = Math.max(1, Math.min(100, Math.trunc(filtros.porPagina ?? 10)));
  const totalFiltrados = ordenados.length;
  const totalPaginas = Math.max(1, Math.ceil(totalFiltrados / porPagina));
  const paginaAtual = Math.min(Math.max(1, Math.trunc(filtros.pagina ?? 1)), totalPaginas);
  const start = (paginaAtual - 1) * porPagina;
  const itensPagina = ordenados.slice(start, start + porPagina);

  return {
    itensFiltrados: ordenados,
    itensPagina,
    totalFiltrados,
    totalPaginas,
    paginaAtual,
    porPagina,
    inicioIndice: totalFiltrados === 0 ? 0 : start + 1,
    fimIndice: start + itensPagina.length,
  };
}
