import { z } from "zod";
import { apiFetch } from "@/lib/api-client";
import type { OsStatus } from "@/lib/br3";
import {
  condicaoComercialModeloSchema,
  empresaConfigSchema,
  orcamentoInputSchema,
  type OrcamentoStatus,
} from "@/lib/orcamentos-calculos";
import type {
  FiltrosListagemOrcamentos,
  OrcamentoPublicoResponse,
} from "@/lib/orcamentos-types";
import type {
  alterarStatusOrcamentoDb,
  cadastrarServicoCatalogoDb,
  converterOrcamentoEmOsDb,
  converterOrcamentoEmVendaDb,
  duplicarOrcamentoDb,
  excluirModeloCondicaoDb,
  excluirOrcamentoDb,
  gerarTokenCompartilhamentoDb,
  listarOrcamentosDashboardDb,
  marcarNotificacaoOrcamentoLidaDb,
  obterDadosFormularioOrcamentoDb,
  obterOrcamentoDetalheDb,
  responderOrcamentoPublicoDb,
  revogarTokenCompartilhamentoDb,
  salvarEmpresaConfigDb,
  salvarModeloCondicaoDb,
  salvarOrcamentoDb,
} from "@/server/orcamentos-api";
import type { Database } from "@/types/database";

function parseInput<T extends z.ZodTypeAny>(schema: T, input: unknown): z.output<T> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const primeiroErro = parsed.error.issues[0];
    const msg = primeiroErro
      ? `${primeiroErro.path.join(".") || "dados"}: ${primeiroErro.message}`
      : "Dados inválidos na requisição.";
    throw new Error(msg);
  }
  return parsed.data;
}

const filtrosDashboardSchema = z
  .object({
    busca: z.string().trim().max(120).optional(),
    status: z
      .enum([
        "todos",
        "rascunho",
        "aguardando_aprovacao",
        "aprovado",
        "recusado",
        "vencido",
        "cancelado",
        "convertido",
      ])
      .optional(),
    responsavelId: z.string().uuid().optional().or(z.literal("")),
    dataInicio: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
    dataFim: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
    ordenarPor: z
      .enum(["numero", "cliente_nome", "data_emissao", "data_validade", "valor_total", "status", "created_at"])
      .optional(),
    ordemDirecao: z.enum(["asc", "desc"]).optional(),
    pagina: z.number().int().min(1).max(500).optional(),
    porPagina: z.number().int().min(5).max(100).optional(),
  })
  .optional();

export async function listarOrcamentosDashboardFn(opts?: {
  data?: z.input<typeof filtrosDashboardSchema>;
}): ReturnType<typeof listarOrcamentosDashboardDb> {
  const filtros = (parseInput(filtrosDashboardSchema, opts?.data) ?? {}) as FiltrosListagemOrcamentos;
  const qs = new URLSearchParams();
  if (filtros.busca) qs.set("busca", filtros.busca);
  if (filtros.status) qs.set("status", filtros.status);
  if (filtros.responsavelId) qs.set("responsavelId", filtros.responsavelId);
  if (filtros.dataInicio) qs.set("dataInicio", filtros.dataInicio);
  if (filtros.dataFim) qs.set("dataFim", filtros.dataFim);
  if (filtros.ordenarPor) qs.set("ordenarPor", filtros.ordenarPor);
  if (filtros.ordemDirecao) qs.set("ordemDirecao", filtros.ordemDirecao);
  if (filtros.pagina !== undefined) qs.set("pagina", String(filtros.pagina));
  if (filtros.porPagina !== undefined) qs.set("porPagina", String(filtros.porPagina));
  const query = qs.toString();
  return await apiFetch<Awaited<ReturnType<typeof listarOrcamentosDashboardDb>>>(
    `/api/orcamentos${query ? `?${query}` : ""}`,
  );
}

const idOpcionalSchema = z.object({ orcamentoId: z.string().uuid().optional() }).optional();

export async function obterDadosFormularioOrcamentoFn(opts?: {
  data?: z.input<typeof idOpcionalSchema>;
}): ReturnType<typeof obterDadosFormularioOrcamentoDb> {
  const data = parseInput(idOpcionalSchema, opts?.data);
  const qs = data?.orcamentoId ? `?id=${encodeURIComponent(data.orcamentoId)}` : "";
  return await apiFetch<Awaited<ReturnType<typeof obterDadosFormularioOrcamentoDb>>>(
    `/api/orcamentos/formulario${qs}`,
  );
}

export async function salvarOrcamentoFn(opts: {
  data: z.input<typeof orcamentoInputSchema>;
}): ReturnType<typeof salvarOrcamentoDb> {
  const data = parseInput(orcamentoInputSchema, opts.data);
  return await apiFetch<Awaited<ReturnType<typeof salvarOrcamentoDb>>>("/api/orcamentos/salvar", {
    method: "POST",
    json: data,
  });
}

const orcamentoIdSchema = z.object({ id: z.string().uuid("ID de orçamento inválido") });

export async function obterOrcamentoDetalheFn(opts: {
  data: z.input<typeof orcamentoIdSchema>;
}): ReturnType<typeof obterOrcamentoDetalheDb> {
  const data = parseInput(orcamentoIdSchema, opts.data);
  return await apiFetch<Awaited<ReturnType<typeof obterOrcamentoDetalheDb>>>(
    `/api/orcamentos/${encodeURIComponent(data.id)}`,
  );
}

const duplicarSchema = z.object({
  orcamentoId: z.string().uuid(),
  modo: z.enum(["copia", "nova_versao"]).default("copia"),
});

export async function duplicarOrcamentoFn(opts: {
  data: z.input<typeof duplicarSchema>;
}): ReturnType<typeof duplicarOrcamentoDb> {
  const data = parseInput(duplicarSchema, opts.data);
  return await apiFetch<Awaited<ReturnType<typeof duplicarOrcamentoDb>>>(
    `/api/orcamentos/${encodeURIComponent(data.orcamentoId)}/duplicar`,
    {
      method: "POST",
      json: { modo: data.modo },
    },
  );
}

const alterarStatusSchema = z.object({
  orcamentoId: z.string().uuid(),
  novoStatus: z.enum(["aguardando_aprovacao", "aprovado", "recusado", "cancelado"]),
  observacao: z.string().trim().max(500).optional(),
  identificacaoCliente: z.string().trim().max(150).optional(),
});

export async function alterarStatusOrcamentoFn(opts: {
  data: z.input<typeof alterarStatusSchema>;
}): ReturnType<typeof alterarStatusOrcamentoDb> {
  const data = parseInput(alterarStatusSchema, opts.data);
  return await apiFetch<Awaited<ReturnType<typeof alterarStatusOrcamentoDb>>>(
    `/api/orcamentos/${encodeURIComponent(data.orcamentoId)}/status`,
    {
      method: "POST",
      json: data,
    },
  );
}

const gerarTokenSchema = z.object({
  orcamentoId: z.string().uuid(),
  diasValidade: z.number().int().min(1).max(180).optional(),
  revogarAnteriores: z.boolean().optional(),
});

export async function gerarTokenCompartilhamentoFn(opts: {
  data: z.input<typeof gerarTokenSchema>;
}): ReturnType<typeof gerarTokenCompartilhamentoDb> {
  const data = parseInput(gerarTokenSchema, opts.data);
  return await apiFetch<Awaited<ReturnType<typeof gerarTokenCompartilhamentoDb>>>(
    `/api/orcamentos/${encodeURIComponent(data.orcamentoId)}/token`,
    {
      method: "POST",
      json: data,
    },
  );
}

const revogarTokenSchema = z.object({ tokenId: z.string().uuid() });

export async function revogarTokenCompartilhamentoFn(opts: {
  data: z.input<typeof revogarTokenSchema>;
}): ReturnType<typeof revogarTokenCompartilhamentoDb> {
  const data = parseInput(revogarTokenSchema, opts.data);
  return await apiFetch<Awaited<ReturnType<typeof revogarTokenCompartilhamentoDb>>>(
    `/api/orcamentos/tokens/${encodeURIComponent(data.tokenId)}`,
    { method: "DELETE" },
  );
}

const converterOSSchema = z.object({
  orcamentoId: z.string().uuid(),
  tecnicoId: z.string().uuid().nullable().optional(),
  aparelho: z.string().trim().max(160).nullable().optional(),
  statusInicial: z
    .enum([
      "recebida",
      "em_diagnostico",
      "orcamento_enviado",
      "aguardando_aprovacao",
      "em_reparo",
      "pronta",
      "entregue",
      "orcamento_recusado",
      "cancelada",
    ])
    .optional(),
  gerarContasReceber: z.boolean().optional(),
});

export async function converterOrcamentoEmOSFn(opts: {
  data: z.input<typeof converterOSSchema>;
}): ReturnType<typeof converterOrcamentoEmOsDb> {
  const data = parseInput(converterOSSchema, opts.data);
  return await apiFetch<Awaited<ReturnType<typeof converterOrcamentoEmOsDb>>>(
    `/api/orcamentos/${encodeURIComponent(data.orcamentoId)}/converter-os`,
    {
      method: "POST",
      json: {
        tecnicoId: data.tecnicoId ?? null,
        aparelho: data.aparelho ?? null,
        statusInicial: (data.statusInicial ?? "aguardando_aprovacao") as OsStatus,
        gerarContasReceber: data.gerarContasReceber ?? true,
      },
    },
  );
}

const converterVendaSchema = z.object({
  orcamentoId: z.string().uuid(),
  gerarContasReceber: z.boolean().optional(),
  marcarEntradaPaga: z.boolean().optional(),
  baixarEstoque: z.boolean().optional(),
});

export async function converterOrcamentoEmVendaFn(opts: {
  data: z.input<typeof converterVendaSchema>;
}): ReturnType<typeof converterOrcamentoEmVendaDb> {
  const data = parseInput(converterVendaSchema, opts.data);
  return await apiFetch<Awaited<ReturnType<typeof converterOrcamentoEmVendaDb>>>(
    `/api/orcamentos/${encodeURIComponent(data.orcamentoId)}/converter-venda`,
    {
      method: "POST",
      json: {
        gerarContasReceber: data.gerarContasReceber ?? true,
        marcarEntradaPaga: data.marcarEntradaPaga ?? true,
        baixarEstoque: data.baixarEstoque ?? true,
      },
    },
  );
}

const excluirOrcamentoSchema = z.object({ orcamentoId: z.string().uuid() });

export async function excluirOrcamentoFn(opts: {
  data: z.input<typeof excluirOrcamentoSchema>;
}): ReturnType<typeof excluirOrcamentoDb> {
  const data = parseInput(excluirOrcamentoSchema, opts.data);
  return await apiFetch<Awaited<ReturnType<typeof excluirOrcamentoDb>>>(
    `/api/orcamentos/${encodeURIComponent(data.orcamentoId)}`,
    { method: "DELETE" },
  );
}

export async function salvarModeloCondicaoComercialFn(opts: {
  data: z.input<typeof condicaoComercialModeloSchema>;
}): ReturnType<typeof salvarModeloCondicaoDb> {
  const data = parseInput(condicaoComercialModeloSchema, opts.data);
  const res = await apiFetch<{ modelo: Awaited<ReturnType<typeof salvarModeloCondicaoDb>> }>(
    "/api/orcamentos/modelos-condicao",
    {
      method: "POST",
      json: data,
    },
  );
  return res.modelo;
}

const excluirModeloSchema = z.object({ modeloId: z.string().uuid() });

export async function excluirModeloCondicaoComercialFn(opts: {
  data: z.input<typeof excluirModeloSchema>;
}): ReturnType<typeof excluirModeloCondicaoDb> {
  const data = parseInput(excluirModeloSchema, opts.data);
  return await apiFetch<Awaited<ReturnType<typeof excluirModeloCondicaoDb>>>(
    `/api/orcamentos/modelos-condicao/${encodeURIComponent(data.modeloId)}`,
    { method: "DELETE" },
  );
}

const cadastrarServicoSchema = z.object({
  nome: z.string().trim().min(2, "Informe o nome do serviço").max(160),
  codigo: z.string().trim().max(40).optional().nullable(),
  descricao: z.string().trim().max(500).optional().nullable(),
  unidade: z.string().trim().min(1).max(16).default("SERV"),
  valor_padrao: z.coerce.number().min(0).max(99_999_999.99),
  garantia_padrao: z.string().trim().max(120).optional().nullable(),
});

export async function cadastrarServicoCatalogoFn(opts: {
  data: z.input<typeof cadastrarServicoSchema>;
}): ReturnType<typeof cadastrarServicoCatalogoDb> {
  const data = parseInput(cadastrarServicoSchema, opts.data);
  const res = await apiFetch<{ servico: Awaited<ReturnType<typeof cadastrarServicoCatalogoDb>> }>(
    "/api/orcamentos/servicos",
    {
      method: "POST",
      json: data,
    },
  );
  return res.servico;
}

export async function salvarEmpresaConfigFn(opts: {
  data: z.input<typeof empresaConfigSchema>;
}): ReturnType<typeof salvarEmpresaConfigDb> {
  const data = parseInput(empresaConfigSchema, opts.data);
  const res = await apiFetch<{ empresa: Awaited<ReturnType<typeof salvarEmpresaConfigDb>> }>(
    "/api/orcamentos/empresa-config",
    {
      method: "PUT",
      json: data,
    },
  );
  return res.empresa;
}

const notifSchema = z.object({ notificacaoId: z.string().uuid().optional() }).optional();

export async function marcarNotificacaoOrcamentoLidaFn(opts?: {
  data?: z.input<typeof notifSchema>;
}): ReturnType<typeof marcarNotificacaoOrcamentoLidaDb> {
  const data = parseInput(notifSchema, opts?.data);
  return await apiFetch<Awaited<ReturnType<typeof marcarNotificacaoOrcamentoLidaDb>>>(
    "/api/orcamentos/notificacoes/lida",
    {
      method: "POST",
      json: { notificacaoId: data?.notificacaoId },
    },
  );
}

const tokenPublicoSchema = z.object({ token: z.string().trim().min(10).max(200) });

export async function obterOrcamentoPublicoFn(opts: {
  data: z.input<typeof tokenPublicoSchema>;
}): Promise<OrcamentoPublicoResponse> {
  const data = parseInput(tokenPublicoSchema, opts.data);
  return await apiFetch<OrcamentoPublicoResponse>(
    `/api/public/orcamento/${encodeURIComponent(data.token)}`,
  );
}

const responderPublicoSchema = z.object({
  token: z.string().trim().min(10).max(200),
  decisao: z.enum(["aprovado", "recusado"]),
  identificacao: z.string().trim().min(2, "Informe seu nome completo ou identificação").max(150),
  documento: z.string().trim().max(40).optional().nullable(),
  observacoes: z.string().trim().max(1000).optional().nullable(),
  assinaturaDataUrl: z.string().max(400_000).optional().nullable(),
});

export async function responderOrcamentoPublicoFn(opts: {
  data: z.input<typeof responderPublicoSchema>;
}): ReturnType<typeof responderOrcamentoPublicoDb> {
  const data = parseInput(responderPublicoSchema, opts.data);
  return await apiFetch<Awaited<ReturnType<typeof responderOrcamentoPublicoDb>>>(
    `/api/public/orcamento/${encodeURIComponent(data.token)}/responder`,
    {
      method: "POST",
      json: {
        decisao: data.decisao,
        identificacao: data.identificacao,
        documento: data.documento ?? null,
        observacoes: data.observacoes ?? null,
        assinaturaDataUrl: data.assinaturaDataUrl ?? null,
      },
    },
  );
}

export type { OrcamentoStatus, Database };
