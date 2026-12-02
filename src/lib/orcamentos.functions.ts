import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { OS_STATUS } from "@/lib/br3";
import {
  condicaoComercialModeloSchema,
  empresaConfigSchema,
  orcamentoInputSchema,
  ORCAMENTO_STATUS_LIST,
} from "@/lib/orcamentos-calculos";
import {
  alterarStatusOrcamentoServer,
  cadastrarServicoCatalogoServer,
  converterOrcamentoEmOSServer,
  converterOrcamentoEmVendaServer,
  duplicarOrcamentoServer,
  excluirModeloCondicaoComercialServer,
  excluirOrcamentoServer,
  gerarTokenCompartilhamentoServer,
  listarOrcamentosDashboardServer,
  marcarNotificacaoOrcamentoLidaServer,
  obterDadosFormularioOrcamentoServer,
  obterOrcamentoDetalheServer,
  obterOrcamentoPublicoServer,
  responderOrcamentoPublicoServer,
  revogarTokenCompartilhamentoServer,
  salvarEmpresaConfigServer,
  salvarModeloCondicaoComercialServer,
  salvarOrcamentoServer,
} from "@/lib/orcamentos-service";

function parseInput<T extends z.ZodTypeAny>(schema: T, input: unknown): z.output<T> {
  const res = schema.safeParse(input);
  if (!res.success) {
    const msg = res.error.issues
      .map((i) => i.message)
      .filter(Boolean)
      .join(" · ");
    throw new Error(msg || "Dados inválidos informados.");
  }
  return res.data;
}

async function obterSessaoAutenticada() {
  const { data: sessData } = await supabase.auth.getSession();
  const userSess = sessData?.session?.user;
  if (userSess?.id) {
    return { client: supabase, userId: userSess.id };
  }

  const { data, error } = await supabase.auth.getUser();
  if (error || !data?.user?.id) {
    throw new Error("Sessão expirada ou não autenticada. Faça login novamente.");
  }

  return { client: supabase, userId: data.user.id };
}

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

export async function listarOrcamentosDashboardFn(opts?: {
  data?: z.input<typeof filtrosDashboardSchema>;
}) {
  const { client, userId } = await obterSessaoAutenticada();
  const filtros = parseInput(filtrosDashboardSchema, opts?.data) ?? {};
  return listarOrcamentosDashboardServer(client, userId, {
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
}

const idOpcionalSchema = z.object({ orcamentoId: z.string().uuid().optional() }).optional();

export async function obterDadosFormularioOrcamentoFn(opts?: {
  data?: z.input<typeof idOpcionalSchema>;
}) {
  const { client, userId } = await obterSessaoAutenticada();
  const data = parseInput(idOpcionalSchema, opts?.data);
  return obterDadosFormularioOrcamentoServer(client, userId, data?.orcamentoId);
}

export async function salvarOrcamentoFn(opts: { data: z.input<typeof orcamentoInputSchema> }) {
  const { client, userId } = await obterSessaoAutenticada();
  const data = parseInput(orcamentoInputSchema, opts.data);
  return salvarOrcamentoServer(client, userId, data);
}

const orcamentoIdSchema = z.object({ id: z.string().uuid("ID de orçamento inválido") });

export async function obterOrcamentoDetalheFn(opts: { data: z.input<typeof orcamentoIdSchema> }) {
  const { client, userId } = await obterSessaoAutenticada();
  const data = parseInput(orcamentoIdSchema, opts.data);
  return obterOrcamentoDetalheServer(client, userId, data.id);
}

const duplicarSchema = z.object({
  orcamentoId: z.string().uuid(),
  modo: z.enum(["copia", "nova_versao"]).default("copia"),
});

export async function duplicarOrcamentoFn(opts: { data: z.input<typeof duplicarSchema> }) {
  const { client, userId } = await obterSessaoAutenticada();
  const data = parseInput(duplicarSchema, opts.data);
  return duplicarOrcamentoServer(client, userId, data.orcamentoId, data.modo);
}

const alterarStatusSchema = z.object({
  orcamentoId: z.string().uuid(),
  novoStatus: z.enum(["aguardando_aprovacao", "aprovado", "recusado", "cancelado"]),
  observacao: z.string().trim().max(500).optional(),
  identificacaoCliente: z.string().trim().max(150).optional(),
});

export async function alterarStatusOrcamentoFn(opts: {
  data: z.input<typeof alterarStatusSchema>;
}) {
  const { client, userId } = await obterSessaoAutenticada();
  const data = parseInput(alterarStatusSchema, opts.data);
  return alterarStatusOrcamentoServer(client, userId, {
    orcamentoId: data.orcamentoId,
    novoStatus: data.novoStatus,
    observacao: data.observacao,
    identificacaoCliente: data.identificacaoCliente,
  });
}

const gerarTokenSchema = z.object({
  orcamentoId: z.string().uuid(),
  diasValidade: z.number().int().min(1).max(90).default(15),
  revogarAnteriores: z.boolean().default(false),
});

export async function gerarTokenCompartilhamentoFn(opts: {
  data: z.input<typeof gerarTokenSchema>;
}) {
  const { client, userId } = await obterSessaoAutenticada();
  const data = parseInput(gerarTokenSchema, opts.data);
  return gerarTokenCompartilhamentoServer(client, userId, data);
}

const revogarTokenSchema = z.object({ tokenId: z.string().uuid() });

export async function revogarTokenCompartilhamentoFn(opts: {
  data: z.input<typeof revogarTokenSchema>;
}) {
  const { client, userId } = await obterSessaoAutenticada();
  const data = parseInput(revogarTokenSchema, opts.data);
  return revogarTokenCompartilhamentoServer(client, userId, data.tokenId);
}

const converterOSSchema = z.object({
  orcamentoId: z.string().uuid(),
  tecnicoId: z.string().uuid().nullable().optional(),
  aparelho: z.string().trim().max(80).nullable().optional(),
  statusInicial: z.enum(OS_STATUS).default("em_reparo"),
  gerarContasReceber: z.boolean().default(false),
});

export async function converterOrcamentoEmOSFn(opts: { data: z.input<typeof converterOSSchema> }) {
  const { client, userId } = await obterSessaoAutenticada();
  const data = parseInput(converterOSSchema, opts.data);
  return converterOrcamentoEmOSServer(client, userId, {
    orcamentoId: data.orcamentoId,
    tecnicoId: data.tecnicoId ?? null,
    aparelho: data.aparelho ?? null,
    statusInicial: data.statusInicial,
    gerarContasReceber: data.gerarContasReceber,
  });
}

const converterVendaSchema = z.object({
  orcamentoId: z.string().uuid(),
  gerarContasReceber: z.boolean().default(true),
  marcarEntradaPaga: z.boolean().default(false),
  baixarEstoque: z.boolean().default(true),
});

export async function converterOrcamentoEmVendaFn(opts: {
  data: z.input<typeof converterVendaSchema>;
}) {
  const { client, userId } = await obterSessaoAutenticada();
  const data = parseInput(converterVendaSchema, opts.data);
  return converterOrcamentoEmVendaServer(client, userId, data);
}

const excluirOrcamentoSchema = z.object({ orcamentoId: z.string().uuid() });

export async function excluirOrcamentoFn(opts: { data: z.input<typeof excluirOrcamentoSchema> }) {
  const { client, userId } = await obterSessaoAutenticada();
  const data = parseInput(excluirOrcamentoSchema, opts.data);
  return excluirOrcamentoServer(client, userId, data.orcamentoId);
}

export async function salvarModeloCondicaoComercialFn(opts: {
  data: z.input<typeof condicaoComercialModeloSchema>;
}) {
  const { client, userId } = await obterSessaoAutenticada();
  const data = parseInput(condicaoComercialModeloSchema, opts.data);
  return salvarModeloCondicaoComercialServer(client, userId, data);
}

const excluirModeloSchema = z.object({ modeloId: z.string().uuid() });

export async function excluirModeloCondicaoComercialFn(opts: {
  data: z.input<typeof excluirModeloSchema>;
}) {
  const { client, userId } = await obterSessaoAutenticada();
  const data = parseInput(excluirModeloSchema, opts.data);
  return excluirModeloCondicaoComercialServer(client, userId, data.modeloId);
}

const cadastrarServicoSchema = z.object({
  nome: z.string().trim().min(2).max(160),
  codigo: z.string().trim().max(40).nullable().optional(),
  descricao: z.string().trim().max(600).nullable().optional(),
  unidade: z.string().trim().max(20).default("SERV"),
  valor_padrao: z.number().finite().min(0).max(99999999),
  garantia_padrao: z.string().trim().max(120).nullable().optional(),
});

export async function cadastrarServicoCatalogoFn(opts: {
  data: z.input<typeof cadastrarServicoSchema>;
}) {
  const { client, userId } = await obterSessaoAutenticada();
  const data = parseInput(cadastrarServicoSchema, opts.data);
  return cadastrarServicoCatalogoServer(client, userId, {
    nome: data.nome,
    codigo: data.codigo ?? null,
    descricao: data.descricao ?? null,
    unidade: data.unidade,
    valor_padrao: data.valor_padrao,
    garantia_padrao: data.garantia_padrao ?? null,
  });
}

export async function salvarEmpresaConfigFn(opts: { data: z.input<typeof empresaConfigSchema> }) {
  const { client, userId } = await obterSessaoAutenticada();
  const data = parseInput(empresaConfigSchema, opts.data);
  return salvarEmpresaConfigServer(client, userId, data);
}

const notifSchema = z.object({ notificacaoId: z.string().uuid().optional() }).optional();

export async function marcarNotificacaoOrcamentoLidaFn(opts?: {
  data?: z.input<typeof notifSchema>;
}) {
  const { client } = await obterSessaoAutenticada();
  const data = parseInput(notifSchema, opts?.data);
  return marcarNotificacaoOrcamentoLidaServer(client, data?.notificacaoId);
}

const tokenPublicoSchema = z.object({ token: z.string().trim().min(10).max(200) });

export async function obterOrcamentoPublicoFn(opts: { data: z.input<typeof tokenPublicoSchema> }) {
  const data = parseInput(tokenPublicoSchema, opts.data);
  return obterOrcamentoPublicoServer(data.token, supabase);
}

const responderPublicoSchema = z.object({
  token: z.string().trim().min(10).max(200),
  decisao: z.enum(["aprovado", "recusado"]),
  identificacao: z.string().trim().min(2, "Informe seu nome ou identificação").max(150),
  documento: z.string().trim().max(40).nullable().optional(),
  observacoes: z.string().trim().max(1000).nullable().optional(),
  assinaturaDataUrl: z.string().max(500000).nullable().optional(),
});

export async function responderOrcamentoPublicoFn(opts: {
  data: z.input<typeof responderPublicoSchema>;
}) {
  const data = parseInput(responderPublicoSchema, opts.data);
  const userAgent = typeof navigator !== "undefined" ? navigator.userAgent : null;
  return responderOrcamentoPublicoServer({
    token: data.token,
    decisao: data.decisao,
    identificacao: data.identificacao,
    documento: data.documento ?? null,
    observacoes: data.observacoes ?? null,
    assinaturaDataUrl: data.assinaturaDataUrl ?? null,
    userAgent,
    client: supabase,
  });
}
