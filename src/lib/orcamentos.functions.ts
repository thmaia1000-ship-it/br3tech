import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  condicaoComercialModeloSchema,
  empresaConfigSchema,
  orcamentoInputSchema,
  ORCAMENTO_STATUS_LIST,
} from "@/lib/orcamentos-calculos";
import { OS_STATUS } from "@/lib/br3";

const filtrosDashboardSchema = z
  .object({
    busca: z.string().max(120).optional(),
    status: z.enum(["todos", ...ORCAMENTO_STATUS_LIST]).optional(),
    responsavelId: z.string().uuid().optional().or(z.literal("")),
    dataInicio: z.string().optional(),
    dataFim: z.string().optional(),
    ordenarPor: z
      .enum([
        "numero",
        "cliente_nome",
        "data_emissao",
        "data_validade",
        "valor_total",
        "status",
        "created_at",
      ])
      .optional(),
    ordemDirecao: z.enum(["asc", "desc"]).optional(),
    pagina: z.number().int().min(1).optional(),
    porPagina: z.number().int().min(5).max(100).optional(),
  })
  .optional();

export const listarOrcamentosDashboardFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: z.input<typeof filtrosDashboardSchema>) => filtrosDashboardSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { listarOrcamentosDashboardServer } = await import("@/server/orcamentos.server");
    const filtros = data ?? {};
    return listarOrcamentosDashboardServer(context.supabase, context.userId, {
      busca: filtros.busca,
      status: filtros.status,
      responsavelId: filtros.responsavelId || undefined,
      dataInicio: filtros.dataInicio || undefined,
      dataFim: filtros.dataFim || undefined,
      ordenarPor: filtros.ordenarPor,
      ordemDirecao: filtros.ordemDirecao,
      pagina: filtros.pagina,
      porPagina: filtros.porPagina,
    });
  });

const idOpcionalSchema = z.object({ orcamentoId: z.string().uuid().optional() }).optional();

export const obterDadosFormularioOrcamentoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: z.input<typeof idOpcionalSchema>) => idOpcionalSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { obterDadosFormularioOrcamentoServer } = await import("@/server/orcamentos.server");
    return obterDadosFormularioOrcamentoServer(context.supabase, context.userId, data?.orcamentoId);
  });

export const salvarOrcamentoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: z.input<typeof orcamentoInputSchema>) => orcamentoInputSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { salvarOrcamentoServer } = await import("@/server/orcamentos.server");
    return salvarOrcamentoServer(context.supabase, context.userId, data);
  });

const orcamentoIdSchema = z.object({ id: z.string().uuid("ID de orçamento inválido") });

export const obterOrcamentoDetalheFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: z.input<typeof orcamentoIdSchema>) => orcamentoIdSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { obterOrcamentoDetalheServer } = await import("@/server/orcamentos.server");
    return obterOrcamentoDetalheServer(context.supabase, context.userId, data.id);
  });

const duplicarSchema = z.object({
  orcamentoId: z.string().uuid(),
  modo: z.enum(["copia", "nova_versao"]).default("copia"),
});

export const duplicarOrcamentoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: z.input<typeof duplicarSchema>) => duplicarSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { duplicarOrcamentoServer } = await import("@/server/orcamentos.server");
    return duplicarOrcamentoServer(context.supabase, context.userId, data.orcamentoId, data.modo);
  });

const alterarStatusSchema = z.object({
  orcamentoId: z.string().uuid(),
  novoStatus: z.enum(["aguardando_aprovacao", "aprovado", "recusado", "cancelado"]),
  observacao: z.string().trim().max(500).optional(),
  identificacaoCliente: z.string().trim().max(150).optional(),
});

export const alterarStatusOrcamentoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: z.input<typeof alterarStatusSchema>) => alterarStatusSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { alterarStatusOrcamentoServer } = await import("@/server/orcamentos.server");
    return alterarStatusOrcamentoServer(context.supabase, context.userId, {
      orcamentoId: data.orcamentoId,
      novoStatus: data.novoStatus,
      observacao: data.observacao,
      identificacaoCliente: data.identificacaoCliente,
    });
  });

const gerarTokenSchema = z.object({
  orcamentoId: z.string().uuid(),
  diasValidade: z.number().int().min(1).max(90).default(15),
  revogarAnteriores: z.boolean().default(false),
});

export const gerarTokenCompartilhamentoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: z.input<typeof gerarTokenSchema>) => gerarTokenSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { gerarTokenCompartilhamentoServer } = await import("@/server/orcamentos.server");
    return gerarTokenCompartilhamentoServer(context.supabase, context.userId, data);
  });

const revogarTokenSchema = z.object({ tokenId: z.string().uuid() });

export const revogarTokenCompartilhamentoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: z.input<typeof revogarTokenSchema>) => revogarTokenSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { revogarTokenCompartilhamentoServer } = await import("@/server/orcamentos.server");
    return revogarTokenCompartilhamentoServer(context.supabase, context.userId, data.tokenId);
  });

const converterOSSchema = z.object({
  orcamentoId: z.string().uuid(),
  tecnicoId: z.string().uuid().nullable().optional(),
  aparelho: z.string().trim().max(80).nullable().optional(),
  statusInicial: z.enum(OS_STATUS).default("em_reparo"),
  gerarContasReceber: z.boolean().default(false),
});

export const converterOrcamentoEmOSFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: z.input<typeof converterOSSchema>) => converterOSSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { converterOrcamentoEmOSServer } = await import("@/server/orcamentos.server");
    return converterOrcamentoEmOSServer(context.supabase, context.userId, {
      orcamentoId: data.orcamentoId,
      tecnicoId: data.tecnicoId ?? null,
      aparelho: data.aparelho ?? null,
      statusInicial: data.statusInicial,
      gerarContasReceber: data.gerarContasReceber,
    });
  });

const converterVendaSchema = z.object({
  orcamentoId: z.string().uuid(),
  gerarContasReceber: z.boolean().default(true),
  marcarEntradaPaga: z.boolean().default(false),
  baixarEstoque: z.boolean().default(true),
});

export const converterOrcamentoEmVendaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: z.input<typeof converterVendaSchema>) => converterVendaSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { converterOrcamentoEmVendaServer } = await import("@/server/orcamentos.server");
    return converterOrcamentoEmVendaServer(context.supabase, context.userId, data);
  });

const excluirOrcamentoSchema = z.object({ orcamentoId: z.string().uuid() });

export const excluirOrcamentoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: z.input<typeof excluirOrcamentoSchema>) => excluirOrcamentoSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { excluirOrcamentoServer } = await import("@/server/orcamentos.server");
    return excluirOrcamentoServer(context.supabase, context.userId, data.orcamentoId);
  });

export const salvarModeloCondicaoComercialFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: z.input<typeof condicaoComercialModeloSchema>) =>
    condicaoComercialModeloSchema.parse(input),
  )
  .handler(async ({ data, context }) => {
    const { salvarModeloCondicaoComercialServer } = await import("@/server/orcamentos.server");
    return salvarModeloCondicaoComercialServer(context.supabase, context.userId, data);
  });

const excluirModeloSchema = z.object({ modeloId: z.string().uuid() });

export const excluirModeloCondicaoComercialFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: z.input<typeof excluirModeloSchema>) => excluirModeloSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { excluirModeloCondicaoComercialServer } = await import("@/server/orcamentos.server");
    return excluirModeloCondicaoComercialServer(context.supabase, context.userId, data.modeloId);
  });

const cadastrarServicoSchema = z.object({
  nome: z.string().trim().min(2).max(160),
  codigo: z.string().trim().max(40).nullable().optional(),
  descricao: z.string().trim().max(600).nullable().optional(),
  unidade: z.string().trim().max(20).default("SERV"),
  valor_padrao: z.number().finite().min(0).max(99999999),
  garantia_padrao: z.string().trim().max(120).nullable().optional(),
});

export const cadastrarServicoCatalogoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: z.input<typeof cadastrarServicoSchema>) => cadastrarServicoSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { cadastrarServicoCatalogoServer } = await import("@/server/orcamentos.server");
    return cadastrarServicoCatalogoServer(context.supabase, context.userId, {
      nome: data.nome,
      codigo: data.codigo ?? null,
      descricao: data.descricao ?? null,
      unidade: data.unidade,
      valor_padrao: data.valor_padrao,
      garantia_padrao: data.garantia_padrao ?? null,
    });
  });

export const salvarEmpresaConfigFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: z.input<typeof empresaConfigSchema>) => empresaConfigSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { salvarEmpresaConfigServer } = await import("@/server/orcamentos.server");
    return salvarEmpresaConfigServer(context.supabase, context.userId, data);
  });

const notifSchema = z.object({ notificacaoId: z.string().uuid().optional() }).optional();

export const marcarNotificacaoOrcamentoLidaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: z.input<typeof notifSchema>) => notifSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { marcarNotificacaoOrcamentoLidaServer } = await import("@/server/orcamentos.server");
    return marcarNotificacaoOrcamentoLidaServer(context.supabase, data?.notificacaoId);
  });

const tokenPublicoSchema = z.object({ token: z.string().trim().min(10).max(200) });

export const obterOrcamentoPublicoFn = createServerFn({ method: "POST" })
  .validator((input: z.input<typeof tokenPublicoSchema>) => tokenPublicoSchema.parse(input))
  .handler(async ({ data }) => {
    const { obterOrcamentoPublicoServer } = await import("@/server/orcamentos.server");
    return obterOrcamentoPublicoServer(data.token);
  });

const responderPublicoSchema = z.object({
  token: z.string().trim().min(10).max(200),
  decisao: z.enum(["aprovado", "recusado"]),
  identificacao: z.string().trim().min(2, "Informe seu nome ou identificação").max(150),
  documento: z.string().trim().max(40).nullable().optional(),
  observacoes: z.string().trim().max(1000).nullable().optional(),
  assinaturaDataUrl: z.string().max(500000).nullable().optional(),
});

export const responderOrcamentoPublicoFn = createServerFn({ method: "POST" })
  .validator((input: z.input<typeof responderPublicoSchema>) => responderPublicoSchema.parse(input))
  .handler(async ({ data }) => {
    const { getRequest } = await import("@tanstack/react-start/server");
    const { responderOrcamentoPublicoServer } = await import("@/server/orcamentos.server");
    const req = getRequest();
    const userAgent = req?.headers?.get("user-agent") ?? null;
    return responderOrcamentoPublicoServer({
      token: data.token,
      decisao: data.decisao,
      identificacao: data.identificacao,
      documento: data.documento ?? null,
      observacoes: data.observacoes ?? null,
      assinaturaDataUrl: data.assinaturaDataUrl ?? null,
      userAgent,
    });
  });
