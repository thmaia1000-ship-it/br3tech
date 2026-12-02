import { apiFetch, getCurrentUser } from "@/lib/api-client";

/**
 * Tipos e utilitários para Gerenciamento, Centralização e Emissão de Recibos Avulsos — BR3 Tech
 */

export type FormaPagamentoRecibo =
  | "pix"
  | "dinheiro"
  | "cartao_credito"
  | "cartao_debito"
  | "transferencia";

export type ModeloImpressaoRecibo = "duas_vias" | "pagina_unica" | "termica_80mm";

export const FORMAS_PAGAMENTO_LABELS: Record<FormaPagamentoRecibo, string> = {
  pix: "PIX",
  dinheiro: "Dinheiro em Espécie",
  cartao_credito: "Cartão de Crédito",
  cartao_debito: "Cartão de Débito",
  transferencia: "Transferência Bancária / TED",
};

export interface ReciboAvulso {
  id: string;
  numero: string;
  clienteNome: string;
  clienteDocumento?: string | undefined; // CPF ou CNPJ
  clienteTelefone?: string | undefined;
  clienteId?: string | undefined;
  osId?: string | undefined;
  valor: number;
  valorExtenso: string;
  referente: string;
  formaPagamento: FormaPagamentoRecibo;
  dataEmissao: string; // ISO
  cidade: string;
  emitenteNome: string;
  emitenteCargo?: string | undefined;
  observacoes?: string | undefined;
  modeloImpressao: ModeloImpressaoRecibo;
  criadoEm: string;
  sincronizadoNuvem?: boolean | undefined;
}

export const RECIBOS_STORAGE_KEY = "br3_recibos_avulsos_v1";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function ehTabelaRecibosAusente(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: string; message?: string; details?: string; hint?: string };
  const texto =
    `${e.code || ""} ${e.message || ""} ${e.details || ""} ${e.hint || ""}`.toLowerCase();
  return (
    e.code === "PGRST205" ||
    e.code === "42P01" ||
    texto.includes("could not find the table") ||
    texto.includes("does not exist")
  );
}

function normalizarModeloImpressao(valor?: string | null): ModeloImpressaoRecibo {
  if (valor === "pagina_unica" || valor === "termica_80mm" || valor === "duas_vias") {
    return valor;
  }
  if (valor === "padrao_a4") return "pagina_unica";
  return "duas_vias";
}

function rowParaRecibo(row: {
  id: string;
  numero: string;
  cliente_nome: string;
  cliente_documento: string | null;
  cliente_telefone: string | null;
  cliente_id: string | null;
  os_id: string | null;
  valor: number;
  valor_extenso: string;
  referente: string;
  forma_pagamento: string;
  data_emissao: string;
  cidade: string;
  emitente_nome: string;
  emitente_cargo: string | null;
  observacoes: string | null;
  modelo_impressao: string;
  created_at: string;
}): ReciboAvulso {
  return {
    id: row.id,
    numero: row.numero,
    clienteNome: row.cliente_nome,
    clienteDocumento: row.cliente_documento || undefined,
    clienteTelefone: row.cliente_telefone || undefined,
    clienteId: row.cliente_id || undefined,
    osId: row.os_id || undefined,
    valor: Number(row.valor),
    valorExtenso: row.valor_extenso,
    referente: row.referente,
    formaPagamento: (row.forma_pagamento as FormaPagamentoRecibo) || "pix",
    dataEmissao: row.data_emissao,
    cidade: row.cidade || "Manaus - AM",
    emitenteNome: row.emitente_nome || "BR3 Tech",
    emitenteCargo: row.emitente_cargo || undefined,
    observacoes: row.observacoes || undefined,
    modeloImpressao: normalizarModeloImpressao(row.modelo_impressao),
    criadoEm: row.created_at || row.data_emissao,
    sincronizadoNuvem: true,
  };
}

function salvarCacheLocal(lista: ReciboAvulso[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(RECIBOS_STORAGE_KEY, JSON.stringify(lista));
    window.dispatchEvent(new CustomEvent("br3_recibos_atualizados"));
  } catch (err) {
    console.warn("Aviso ao salvar cache local de recibos:", err);
  }
}

/**
 * Converte valor numérico em reais para texto por extenso em português do Brasil
 */
export function converterParaExtenso(valor: number): string {
  if (!valor || isNaN(valor) || valor <= 0) return "Zero reais";

  const centavos = Math.round((valor % 1) * 100);
  const reais = Math.floor(valor);

  const unidades = [
    "",
    "um",
    "dois",
    "três",
    "quatro",
    "cinco",
    "seis",
    "sete",
    "oito",
    "nove",
    "dez",
    "onze",
    "doze",
    "treze",
    "quatorze",
    "quinze",
    "dezesseis",
    "dezessete",
    "dezoito",
    "dezenove",
  ];

  const dezenas = [
    "",
    "",
    "vinte",
    "trinta",
    "quarenta",
    "cinquenta",
    "sessenta",
    "setenta",
    "oitenta",
    "noventa",
  ];

  const centenas = [
    "",
    "cento",
    "duzentos",
    "trezentos",
    "quatrocentos",
    "quinhentos",
    "seiscentos",
    "setecentos",
    "oitocentos",
    "novecentos",
  ];

  function tresDigitos(num: number): string {
    if (num === 0) return "";
    if (num === 100) return "cem";

    const c = Math.floor(num / 100);
    const d = Math.floor((num % 100) / 10);
    const u = num % 10;
    const partes: string[] = [];

    if (c > 0) partes.push(centenas[c]);

    const resto = num % 100;
    if (resto > 0 && resto < 20) {
      partes.push(unidades[resto]);
    } else {
      if (d > 0) partes.push(dezenas[d]);
      if (u > 0) partes.push(unidades[u]);
    }

    return partes.join(" e ");
  }

  const partesReais: string[] = [];

  const milhoes = Math.floor(reais / 1000000);
  const milhares = Math.floor((reais % 1000000) / 1000);
  const unidadesCentena = reais % 1000;

  if (milhoes > 0) {
    partesReais.push(`${tresDigitos(milhoes)} ${milhoes === 1 ? "milhão" : "milhões"}`);
  }

  if (milhares > 0) {
    if (milhares === 1) {
      partesReais.push("mil");
    } else {
      partesReais.push(`${tresDigitos(milhares)} mil`);
    }
  }

  if (unidadesCentena > 0) {
    partesReais.push(tresDigitos(unidadesCentena));
  }

  let textoReais = "";
  if (reais > 0) {
    const pluralOuSingular = reais === 1 ? "real" : "reais";
    textoReais = `${partesReais.join(" e ")} ${pluralOuSingular}`;
  }

  let textoCentavos = "";
  if (centavos > 0) {
    const cExtenso = tresDigitos(centavos);
    const pluralOuSingular = centavos === 1 ? "centavo" : "centavos";
    textoCentavos = `${cExtenso} ${pluralOuSingular}`;
  }

  let resultado = "";
  if (textoReais && textoCentavos) {
    resultado = `${textoReais} e ${textoCentavos}`;
  } else if (textoReais) {
    resultado = textoReais;
  } else if (textoCentavos) {
    resultado = textoCentavos;
  } else {
    resultado = "Zero reais";
  }

  return resultado.charAt(0).toUpperCase() + resultado.slice(1);
}

/**
 * Gera próximo número sequencial de recibo
 */
export function gerarProximoNumeroRecibo(): string {
  const recibos = listarRecibos();
  const ano = new Date().getFullYear();

  const prefixo = `REC-${ano}-`;
  let maiorNumero = 0;

  for (const r of recibos) {
    if (r.numero?.startsWith(prefixo)) {
      const parteNum = parseInt(r.numero.replace(prefixo, ""), 10);
      if (!isNaN(parteNum) && parteNum > maiorNumero) {
        maiorNumero = parteNum;
      }
    }
  }

  const proximo = maiorNumero + 1;
  return `${prefixo}${String(proximo).padStart(4, "0")}`;
}

/**
 * Lista todos os recibos emitidos ordenados pelo mais recente (cache local imediato)
 */
export function listarRecibos(): ReciboAvulso[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(RECIBOS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.error("Erro ao carregar recibos:", err);
    return [];
  }
}

async function persistirReciboNoSupabase(recibo: ReciboAvulso): Promise<void> {
  try {
    const user = await getCurrentUser();
    if (!user) return;

    const { recibo: inserido } = await apiFetch<{ recibo: Parameters<typeof rowParaRecibo>[0] }>(
      "/api/recibos",
      {
        method: "POST",
        json: {
          legacy_local_id: UUID_RE.test(recibo.id) ? recibo.id : recibo.id,
          numero: recibo.numero,
          cliente_id: recibo.clienteId && UUID_RE.test(recibo.clienteId) ? recibo.clienteId : null,
          os_id: recibo.osId && UUID_RE.test(recibo.osId) ? recibo.osId : null,
          cliente_nome: recibo.clienteNome,
          cliente_documento: recibo.clienteDocumento || null,
          cliente_telefone: recibo.clienteTelefone || null,
          valor: recibo.valor,
          valor_extenso: recibo.valorExtenso,
          referente: recibo.referente,
          forma_pagamento: recibo.formaPagamento,
          data_emissao: recibo.dataEmissao,
          cidade: recibo.cidade || "Manaus - AM",
          emitente_nome: recibo.emitenteNome || "BR3 Tech",
          emitente_cargo: recibo.emitenteCargo || null,
          observacoes: recibo.observacoes || null,
          modelo_impressao: recibo.modeloImpressao || "duas_vias",
        },
      },
    );

    if (inserido) {
      const sincronizado = rowParaRecibo(inserido);
      const atuais = listarRecibos();
      const atualizados = atuais.map((item) =>
        item.id === recibo.id || item.numero === recibo.numero ? sincronizado : item,
      );
      salvarCacheLocal(atualizados);
    }
  } catch (err) {
    console.warn("Aviso ao sincronizar recibo avulso:", err);
  }
}

/**
 * Salva um novo recibo avulso (imediato em cache local + persistência assíncrona no Supabase)
 */
export function salvarRecibo(dados: Omit<ReciboAvulso, "id" | "criadoEm">): ReciboAvulso {
  const recibos = listarRecibos();
  const idLocal =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `rec_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

  const novo: ReciboAvulso = {
    ...dados,
    id: idLocal,
    criadoEm: new Date().toISOString(),
    sincronizadoNuvem: false,
  };

  const listaAtualizada = [novo, ...recibos];
  salvarCacheLocal(listaAtualizada);
  void persistirReciboNoSupabase(novo);

  return novo;
}

/**
 * Exclui um recibo pelo ID (local + Supabase quando disponível)
 */
export function excluirRecibo(id: string): void {
  const recibos = listarRecibos();
  const alvo = recibos.find((r) => r.id === id);
  const filtrados = recibos.filter((r) => r.id !== id);
  salvarCacheLocal(filtrados);

  void (async () => {
    try {
      const user = await getCurrentUser();
      if (!user) return;

      if (UUID_RE.test(id)) {
        await apiFetch(`/api/recibos/${encodeURIComponent(id)}`, { method: "DELETE" });
      }
    } catch {
      // Ignora em caso de fallback offline
    }
  })();
}

/**
 * Sincroniza e centraliza automaticamente recibos do LocalStorage com public.recibos_avulsos no Supabase.
 * Mantém fallback silencioso caso a tabela ainda não exista no projeto conectado.
 */
export async function carregarESincronizarRecibosSupabase(): Promise<{
  origem: "supabase" | "local";
  recibos: ReciboAvulso[];
  migrados: number;
}> {
  const locais = listarRecibos();

  try {
    const user = await getCurrentUser();
    if (!user) {
      return { origem: "local", recibos: locais, migrados: 0 };
    }

    const res = await apiFetch<{ recibos: Array<Parameters<typeof rowParaRecibo>[0]> }>(
      "/api/recibos/sincronizar",
      {
        method: "POST",
        json: {
          locais: locais.map((item) => ({
            ...item,
            modeloImpressao: normalizarModeloImpressao(item.modeloImpressao),
            valorExtenso: item.valorExtenso || converterParaExtenso(Number(item.valor) || 0),
          })),
        },
      },
    );

    const mapeados = (res.recibos ?? []).map(rowParaRecibo);
    salvarCacheLocal(mapeados);

    return {
      origem: "supabase",
      recibos: mapeados,
      migrados: locais.filter((l) => !l.sincronizadoNuvem).length,
    };
  } catch (err) {
    console.warn("Erro na sincronização de recibos:", err);
    return { origem: "local", recibos: locais, migrados: 0 };
  }
}

/**
 * Exporta um JSON seguro com os recibos e assinaturas digitais armazenados localmente para backup.
 */
export function gerarBackupLocalRecibosJson(): string {
  const recibos = listarRecibos();
  let assinaturas: Record<string, unknown> = {};
  if (typeof window !== "undefined") {
    try {
      const rawAss = localStorage.getItem("br3_assinaturas_digitais_usuarios_v1");
      if (rawAss) assinaturas = JSON.parse(rawAss);
    } catch {
      assinaturas = {};
    }
  }
  return JSON.stringify(
    {
      versao: 2,
      exportado_em: new Date().toISOString(),
      origem_storage: RECIBOS_STORAGE_KEY,
      total: recibos.length,
      recibos,
      assinaturas,
    },
    null,
    2,
  );
}

/**
 * Formata texto amigável para envio de recibo pelo WhatsApp
 */
export function gerarTextoWhatsAppRecibo(recibo: ReciboAvulso): string {
  const dataFormatada = new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(recibo.dataEmissao));

  const valorFormatado = new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(recibo.valor);

  return (
    `*COMPROVANTE DE RECIBO DE PAGAMENTO — BR3 TECH*\n\n` +
    `📄 *Recibo:* ${recibo.numero}\n` +
    `👤 *Cliente / Pagador:* ${recibo.clienteNome}\n` +
    `💰 *Valor:* ${valorFormatado} (${recibo.valorExtenso})\n` +
    `💳 *Forma de Pagamento:* ${FORMAS_PAGAMENTO_LABELS[recibo.formaPagamento]}\n` +
    `📅 *Data de Emissão:* ${dataFormatada}\n` +
    `📝 *Referente a:* ${recibo.referente}\n\n` +
    (recibo.observacoes ? `ℹ️ *Obs:* ${recibo.observacoes}\n\n` : "") +
    `_Agradecemos pela preferência! Para qualquer dúvida, entre em contato conosco._\n` +
    `*BR3 Tech — Manaus/AM · (92) 99236-5757*`
  );
}
