import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import {
  EMPRESA_BR3_FALLBACK,
  EMPRESA_PADRAO_ID,
  calcularIndicadoresOrcamentos,
  calcularTotaisOrcamento,
  condicaoComercialModeloSchema,
  empresaConfigSchema,
  obterPermissoesOrcamento,
  orcamentoInputSchema,
  statusEfetivoOrcamento,
  type AppRole,
  type CondicaoComercialModeloInput,
  type EmpresaConfigInput,
  type OrcamentoInput,
  type OrcamentoStatus,
} from "@/lib/orcamentos-calculos";

export type DbClient = SupabaseClient<Database>;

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

const DEFAULT_SUPABASE_URL = "https://wfugtqltzfmisynurfil.supabase.co";
const DEFAULT_SUPABASE_KEY = "sb_publishable_7kYdbVZuWRUcV74lWkL_0g_f3JHaWUd";

function isNewSupabaseApiKey(value: string): boolean {
  return value.startsWith("sb_publishable_") || value.startsWith("sb_secret_");
}

function criarSupabasePublicServerClient(): DbClient {
  const env = typeof process !== "undefined" ? process.env : {};
  const url = env["SUPABASE_URL"] || env["VITE_SUPABASE_URL"] || DEFAULT_SUPABASE_URL;
  const key =
    env["SUPABASE_PUBLISHABLE_KEY"] ||
    env["VITE_SUPABASE_PUBLISHABLE_KEY"] ||
    env["SUPABASE_ANON_KEY"] ||
    env["VITE_SUPABASE_ANON_KEY"] ||
    DEFAULT_SUPABASE_KEY;

  return createClient<Database>(url, key, {
    global: {
      fetch: (input, init) => {
        const headers = new Headers(
          typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined,
        );
        if (init?.headers) {
          new Headers(init.headers).forEach((value, k) => headers.set(k, value));
        }
        if (isNewSupabaseApiKey(key) && headers.get("Authorization") === `Bearer ${key}`) {
          headers.delete("Authorization");
        }
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
    },
    auth: {
      storage: undefined,
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export function ehErroTabelaAusente(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: string; message?: string; details?: string; hint?: string };
  const texto =
    `${e.code || ""} ${e.message || ""} ${e.details || ""} ${e.hint || ""}`.toLowerCase();
  return (
    e.code === "PGRST205" ||
    e.code === "PGRST202" ||
    e.code === "42P01" ||
    e.code === "42883" ||
    texto.includes("could not find the table") ||
    texto.includes("could not find the function") ||
    texto.includes("does not exist")
  );
}

export function normalizarErroBackend(
  err: unknown,
  fallback = "Erro inesperado no servidor.",
): Error {
  if (ehErroTabelaAusente(err)) {
    return new Error(
      "MIGRATION_PENDENTE: As estruturas do módulo de Orçamentos ainda não foram aplicadas no banco Supabase. Execute a migration supabase/migrations/20261201185000_modulo_orcamentos.sql.",
    );
  }
  if (err instanceof Error) return err;
  if (err && typeof err === "object" && "message" in err) {
    return new Error(String((err as { message: unknown }).message));
  }
  return new Error(fallback);
}

export async function obterContextoUsuarioServer(
  supabase: DbClient,
  userId: string,
): Promise<ContextoUsuario> {
  const [profileRes, roleRes] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, nome, email, ativo, empresa_id")
      .eq("id", userId)
      .maybeSingle(),
    supabase.from("user_roles").select("role").eq("user_id", userId),
  ]);

  // Se migration ainda não adicionou empresa_id em profiles, tenta consulta básica sem empresa_id
  let profileData = profileRes.data as {
    id: string;
    nome: string;
    email: string;
    ativo: boolean;
    empresa_id?: string;
  } | null;
  if (profileRes.error && ehErroTabelaAusente(profileRes.error)) {
    const basic = await supabase
      .from("profiles")
      .select("id, nome, email, ativo")
      .eq("id", userId)
      .maybeSingle();
    profileData = basic.data;
  }

  if (profileData && profileData.ativo === false) {
    throw new Error("Seu usuário está desativado. Procure um administrador.");
  }

  const roles = (roleRes.data ?? []).map((r) => r.role);
  let papel: AppRole = "tecnico";
  if (roles.includes("admin")) {
    papel = "admin";
  } else if (roles.includes("atendente")) {
    papel = "atendente";
  } else if (roles.includes("tecnico")) {
    papel = "tecnico";
  } else {
    const { count } = await supabase.from("user_roles").select("*", { count: "exact", head: true });
    if (!count || count === 0) {
      papel = "admin";
    }
  }

  return {
    userId,
    empresaId: profileData?.empresa_id || EMPRESA_PADRAO_ID,
    nome: profileData?.nome || profileData?.email?.split("@")[0] || "Usuário",
    email: profileData?.email || "",
    papel,
  };
}

export async function obterEmpresaConfigServer(supabase: DbClient) {
  const { data, error } = await supabase.from("empresa_config").select("*").limit(1).maybeSingle();

  if (error) {
    if (ehErroTabelaAusente(error)) {
      return EMPRESA_BR3_FALLBACK;
    }
    throw error;
  }

  return data ?? EMPRESA_BR3_FALLBACK;
}

export async function salvarEmpresaConfigServer(
  supabase: DbClient,
  userId: string,
  rawInput: EmpresaConfigInput,
) {
  const ctx = await obterContextoUsuarioServer(supabase, userId);
  if (ctx.papel !== "admin") {
    throw new Error("Apenas administradores podem alterar os dados da empresa.");
  }

  const dados = empresaConfigSchema.parse(rawInput);

  const { data, error } = await supabase
    .from("empresa_config")
    .upsert({
      id: ctx.empresaId,
      razao_social: dados.razao_social,
      nome_fantasia: dados.nome_fantasia,
      cnpj: dados.cnpj?.trim() || null,
      inscricao_estadual: dados.inscricao_estadual?.trim() || null,
      telefone: dados.telefone?.trim() || null,
      whatsapp: dados.whatsapp?.trim() || null,
      email: dados.email?.trim() || null,
      endereco: dados.endereco?.trim() || null,
      cidade: dados.cidade,
      uf: dados.uf.toUpperCase(),
      cep: dados.cep?.trim() || null,
      logo_url: dados.logo_url?.trim() || "/images/logo3d.jpg",
      rodape_padrao: dados.rodape_padrao?.trim() || null,
    })
    .select("*")
    .single();

  if (error) throw normalizarErroBackend(error);
  return data;
}

export async function listarOrcamentosDashboardServer(
  supabase: DbClient,
  userId: string,
  filtros: FiltrosListagemOrcamentos = {},
) {
  const ctx = await obterContextoUsuarioServer(supabase, userId);

  // Atualiza vencidos no banco antes de consolidar os indicadores
  try {
    await supabase.rpc("atualizar_orcamentos_vencidos");
  } catch {
    // Segue se RPC ainda não existir
  }

  const { data: todosBrutos, error } = await supabase
    .from("orcamentos")
    .select(
      "id, numero, versao, titulo, descricao, data_emissao, data_validade, responsavel_id, responsavel_nome, cliente_id, cliente_nome, cliente_documento, cliente_telefone, valor_total, subtotal_produtos, subtotal_servicos, status, substituido_por_id, convertido_os_id, convertido_venda_id, created_by, created_at, updated_at",
    )
    .is("deleted_at", null)
    .order("created_at", { ascending: false });

  if (error) {
    if (ehErroTabelaAusente(error)) {
      return {
        migrationPendente: true,
        contextoUsuario: ctx,
        indicadores: calcularIndicadoresOrcamentos([]),
        itens: [],
        totalFiltrado: 0,
        pagina: 1,
        porPagina: 15,
        totalPaginas: 1,
        responsaveis: [] as Array<{ id: string; nome: string }>,
        notificacoes: [] as Database["public"]["Tables"]["orcamento_notificacoes"]["Row"][],
      };
    }
    throw normalizarErroBackend(error);
  }

  const hojeIso = new Date().toISOString().slice(0, 10);
  const listaNormalizada = (todosBrutos ?? []).map((o) => ({
    ...o,
    statusEfetivo: statusEfetivoOrcamento(o.status, o.data_validade, hojeIso),
  }));

  // 1. Filtra por período primeiro para calcular os indicadores do dashboard no recorte escolhido
  const listaPeriodo = listaNormalizada.filter((o) => {
    if (filtros.dataInicio && o.data_emissao < filtros.dataInicio) return false;
    if (filtros.dataFim && o.data_emissao > filtros.dataFim) return false;
    return true;
  });

  const indicadores = calcularIndicadoresOrcamentos(listaPeriodo, hojeIso);

  // 2. Filtra por busca, status e responsável para a listagem/tabela
  const busca = filtros.busca?.trim().toLowerCase() ?? "";
  let filtrados = listaPeriodo.filter((o) => {
    if (filtros.status && filtros.status !== "todos" && o.statusEfetivo !== filtros.status) {
      return false;
    }
    if (filtros.responsavelId && o.responsavel_id !== filtros.responsavelId) {
      return false;
    }
    if (busca) {
      const campos = [o.numero, o.cliente_nome, o.cliente_documento, o.titulo, o.descricao];
      return campos.some((c) => c && c.toLowerCase().includes(busca));
    }
    return true;
  });

  // 3. Ordenação
  const ordenarPor = filtros.ordenarPor ?? "created_at";
  const dir = filtros.ordemDirecao === "asc" ? 1 : -1;
  filtrados = [...filtrados].sort((a, b) => {
    if (ordenarPor === "valor_total") {
      return (Number(a.valor_total) - Number(b.valor_total)) * dir;
    }
    const va = String(
      ordenarPor === "status" ? a.statusEfetivo : (a[ordenarPor] ?? ""),
    ).toLowerCase();
    const vb = String(
      ordenarPor === "status" ? b.statusEfetivo : (b[ordenarPor] ?? ""),
    ).toLowerCase();
    return va.localeCompare(vb, "pt-BR") * dir;
  });

  // 4. Paginação
  const porPagina = Math.min(100, Math.max(5, filtros.porPagina ?? 15));
  const totalFiltrado = filtrados.length;
  const totalPaginas = Math.max(1, Math.ceil(totalFiltrado / porPagina));
  const pagina = Math.min(totalPaginas, Math.max(1, filtros.pagina ?? 1));
  const inicio = (pagina - 1) * porPagina;
  const itens = filtrados.slice(inicio, inicio + porPagina);

  // Carrega responsáveis e notificações não lidas em paralelo
  const [perfisRes, notifRes] = await Promise.all([
    supabase.from("profiles").select("id, nome").eq("ativo", true).order("nome"),
    supabase
      .from("orcamento_notificacoes")
      .select("*")
      .eq("lida", false)
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  return {
    migrationPendente: false,
    contextoUsuario: ctx,
    indicadores,
    itens,
    totalFiltrado,
    pagina,
    porPagina,
    totalPaginas,
    responsaveis: perfisRes.data ?? [],
    notificacoes: notifRes.data ?? [],
  };
}

export async function obterDadosFormularioOrcamentoServer(
  supabase: DbClient,
  userId: string,
  orcamentoId?: string,
) {
  const ctx = await obterContextoUsuarioServer(supabase, userId);

  const [empresa, clientesRes, pecasRes, servicosRes, perfisRes, modelosRes] = await Promise.all([
    obterEmpresaConfigServer(supabase),
    supabase
      .from("clientes")
      .select("id, nome, telefone, email, documento, endereco")
      .order("nome"),
    supabase
      .from("pecas")
      .select("id, nome, codigo, quantidade, quantidade_minima, preco, custo")
      .order("nome"),
    supabase.from("servicos_catalogo").select("*").eq("ativo", true).order("nome"),
    supabase.from("profiles").select("id, nome, email, ativo").eq("ativo", true).order("nome"),
    supabase
      .from("orcamento_condicoes_modelos")
      .select("*")
      .order("padrao", { ascending: false })
      .order("nome"),
  ]);

  const migrationPendente =
    ehErroTabelaAusente(servicosRes.error) || ehErroTabelaAusente(modelosRes.error);

  let orcamentoExistente: Database["public"]["Tables"]["orcamentos"]["Row"] | null = null;
  let itensExistentes: Database["public"]["Tables"]["orcamento_itens"]["Row"][] = [];

  if (orcamentoId) {
    const [orcRes, itensRes] = await Promise.all([
      supabase
        .from("orcamentos")
        .select("*")
        .eq("id", orcamentoId)
        .is("deleted_at", null)
        .maybeSingle(),
      supabase
        .from("orcamento_itens")
        .select("*")
        .eq("orcamento_id", orcamentoId)
        .order("ordem", { ascending: true }),
    ]);
    if (orcRes.error) throw normalizarErroBackend(orcRes.error);
    if (!orcRes.data) throw new Error("Orçamento não encontrado.");
    orcamentoExistente = orcRes.data;
    itensExistentes = itensRes.data ?? [];
  }

  return {
    migrationPendente,
    contextoUsuario: ctx,
    empresa,
    clientes: clientesRes.data ?? [],
    pecas: pecasRes.data ?? [],
    servicos: servicosRes.error ? [] : (servicosRes.data ?? []),
    responsaveis: perfisRes.data ?? [],
    modelosCondicoes: modelosRes.error ? [] : (modelosRes.data ?? []),
    orcamento: orcamentoExistente,
    itens: itensExistentes,
  };
}

export async function salvarOrcamentoServer(
  supabase: DbClient,
  userId: string,
  rawInput: OrcamentoInput,
) {
  const ctx = await obterContextoUsuarioServer(supabase, userId);
  const dados = orcamentoInputSchema.parse(rawInput);

  // Recalcula todos os valores no backend sem confiar nos cálculos do frontend
  const totais = calcularTotaisOrcamento({
    itens: dados.itens,
    desconto_geral_tipo: dados.desconto_geral_tipo,
    desconto_geral_valor: dados.desconto_geral_valor,
    taxas_adicionais: dados.taxas_adicionais,
    frete: dados.frete,
    valor_instalacao: dados.valor_instalacao,
    valor_entrada: dados.valor_entrada,
    numero_parcelas: dados.numero_parcelas,
  });

  // Resolve cliente: cria novo registro em clientes se solicitado
  let clienteIdFinal = dados.cliente_id ?? null;
  if (dados.criar_cliente_cadastro && !clienteIdFinal) {
    const { data: novoCli, error: errCli } = await supabase
      .from("clientes")
      .insert({
        nome: dados.cliente_nome,
        telefone: dados.cliente_telefone?.trim() || "",
        email: dados.cliente_email?.trim() || null,
        documento: dados.cliente_documento?.trim() || null,
        endereco: dados.cliente_endereco?.trim() || null,
        created_by: userId,
      })
      .select("id")
      .single();
    if (errCli) throw normalizarErroBackend(errCli);
    clienteIdFinal = novoCli.id;
  }

  // Resolve snapshot do responsável
  const respId = dados.responsavel_id ?? userId;
  let respNome = dados.responsavel_nome?.trim() || ctx.nome;
  if (respId) {
    const { data: respProf } = await supabase
      .from("profiles")
      .select("nome")
      .eq("id", respId)
      .maybeSingle();
    if (respProf?.nome) respNome = respProf.nome;
  }

  const hojeIso = new Date().toISOString().slice(0, 10);
  const novoStatusEfetivo: OrcamentoStatus =
    dados.data_validade < hojeIso && dados.status === "aguardando_aprovacao"
      ? "vencido"
      : dados.status;

  if (dados.id) {
    // Atualização de orçamento existente
    const { data: atual, error: errAtual } = await supabase
      .from("orcamentos")
      .select("*")
      .eq("id", dados.id)
      .is("deleted_at", null)
      .maybeSingle();

    if (errAtual) throw normalizarErroBackend(errAtual);
    if (!atual) throw new Error("Orçamento não encontrado para edição.");

    const perms = obterPermissoesOrcamento(ctx.papel, userId, atual);
    if (!perms.podeEditar) {
      throw new Error(
        "Você não tem permissão para editar este orçamento ou ele já foi finalizado.",
      );
    }

    const { data: itensAnteriores } = await supabase
      .from("orcamento_itens")
      .select("nome, quantidade, valor_unitario, desconto, valor_total")
      .eq("orcamento_id", atual.id)
      .order("ordem");

    const assinaturaItensAntigos = JSON.stringify(
      (itensAnteriores ?? []).map((i) => ({
        nome: i.nome,
        quantidade: Number(i.quantidade),
        valor_unitario: Number(i.valor_unitario),
        desconto: Number(i.desconto),
      })),
    );
    const assinaturaItensNovos = JSON.stringify(
      totais.itens.map((i) => ({
        nome: i.nome,
        quantidade: Number(i.quantidade),
        valor_unitario: Number(i.valor_unitario),
        desconto: Number(i.desconto),
      })),
    );

    const precisaSubirVersao =
      dados.criar_nova_versao ||
      (atual.status === "aguardando_aprovacao" &&
        (Number(atual.valor_total) !== totais.valor_total ||
          assinaturaItensAntigos !== assinaturaItensNovos));

    const novaVersao = precisaSubirVersao ? atual.versao + 1 : atual.versao;

    const { data: atualizado, error: errUpdate } = await supabase
      .from("orcamentos")
      .update({
        versao: novaVersao,
        titulo: dados.titulo,
        descricao: dados.descricao?.trim() || null,
        data_emissao: dados.data_emissao,
        data_validade: dados.data_validade,
        responsavel_id: respId,
        responsavel_nome: respNome,
        cliente_id: clienteIdFinal,
        cliente_nome: dados.cliente_nome,
        cliente_documento: dados.cliente_documento?.trim() || null,
        cliente_telefone: dados.cliente_telefone?.trim() || null,
        cliente_email: dados.cliente_email?.trim() || null,
        cliente_endereco: dados.cliente_endereco?.trim() || null,
        subtotal_produtos: totais.subtotal_produtos,
        subtotal_servicos: totais.subtotal_servicos,
        desconto_itens: totais.desconto_itens,
        desconto_geral_tipo: totais.desconto_geral_tipo,
        desconto_geral_valor: totais.desconto_geral_valor,
        desconto_geral_calculado: totais.desconto_geral_calculado,
        taxas_adicionais: totais.taxas_adicionais,
        frete: totais.frete,
        valor_instalacao: totais.valor_instalacao,
        valor_total: totais.valor_total,
        valor_entrada: totais.valor_entrada,
        saldo_restante: totais.saldo_restante,
        numero_parcelas: totais.numero_parcelas,
        valor_parcela: totais.valor_parcela,
        condicao_comercial_modelo_id: dados.condicao_comercial_modelo_id ?? null,
        forma_pagamento: dados.forma_pagamento,
        prazo_entrega: dados.prazo_entrega?.trim() || null,
        prazo_execucao: dados.prazo_execucao?.trim() || null,
        garantia: dados.garantia?.trim() || null,
        condicoes_instalacao: dados.condicoes_instalacao?.trim() || null,
        observacoes_gerais: dados.observacoes_gerais?.trim() || null,
        termos_condicoes: dados.termos_condicoes?.trim() || null,
        status: novoStatusEfetivo,
        enviado_em:
          novoStatusEfetivo === "aguardando_aprovacao" && !atual.enviado_em
            ? new Date().toISOString()
            : atual.enviado_em,
        updated_by: userId,
      })
      .eq("id", atual.id)
      .select("*")
      .single();

    if (errUpdate) throw normalizarErroBackend(errUpdate);

    // Substitui itens na ordem atualizada
    const { error: errDelItens } = await supabase
      .from("orcamento_itens")
      .delete()
      .eq("orcamento_id", atual.id);
    if (errDelItens) throw normalizarErroBackend(errDelItens);

    const { error: errInsItens } = await supabase.from("orcamento_itens").insert(
      totais.itens.map((it, idx) => ({
        orcamento_id: atual.id,
        ordem: idx,
        tipo: it.tipo,
        peca_id: it.peca_id,
        servico_id: it.servico_id,
        codigo: it.codigo,
        nome: it.nome,
        descricao: it.descricao,
        unidade: it.unidade,
        quantidade: it.quantidade,
        valor_unitario: it.valor_unitario,
        desconto: it.desconto,
        valor_total: it.valor_total,
      })),
    );
    if (errInsItens) throw normalizarErroBackend(errInsItens);

    // Recálculo de dupla verificação direto no Postgres
    await supabase.rpc("recalcular_totais_orcamento", { p_orcamento_id: atual.id });

    // Se subiu versão, revoga links anteriores para garantir que apenas a versão atual seja aprovada
    if (precisaSubirVersao) {
      await supabase
        .from("orcamento_tokens")
        .update({ revogado_em: new Date().toISOString(), revogado_por: userId })
        .eq("orcamento_id", atual.id)
        .is("revogado_em", null)
        .lt("versao_orcamento", novaVersao);
    }

    if (atual.status !== novoStatusEfetivo) {
      await supabase.from("orcamento_historico_status").insert({
        orcamento_id: atual.id,
        status_anterior: atual.status,
        status_novo: novoStatusEfetivo,
        observacao:
          novoStatusEfetivo === "aguardando_aprovacao"
            ? "Orçamento finalizado e enviado para aprovação."
            : "Status ajustado durante edição.",
        origem: "usuario",
        usuario_id: userId,
        usuario_nome: ctx.nome,
      });
    }

    await supabase.from("orcamento_historico_alteracoes").insert({
      orcamento_id: atual.id,
      versao: novaVersao,
      tipo_acao: precisaSubirVersao ? "nova_versao" : "edicao",
      campo_resumo:
        dados.resumo_alteracao?.trim() ||
        (precisaSubirVersao
          ? `Nova versão v${novaVersao} salva (total ${totais.valor_total.toFixed(2)})`
          : `Orçamento atualizado (${totais.itens.length} item(ns), total R$ ${totais.valor_total.toFixed(2)})`),
      dados_anteriores: {
        titulo: atual.titulo,
        valor_total: atual.valor_total,
        versao: atual.versao,
        itens: itensAnteriores ?? [],
      } as unknown as Json,
      dados_novos: {
        titulo: atualizado.titulo,
        valor_total: totais.valor_total,
        versao: novaVersao,
        itens_count: totais.itens.length,
      } as unknown as Json,
      usuario_id: userId,
      usuario_nome: ctx.nome,
    });

    return atualizado;
  }

  // Criação de novo orçamento (numeração gerada automaticamente pelo DEFAULT gera_numero_orcamento())
  const { data: criado, error: errCriacao } = await supabase
    .from("orcamentos")
    .insert({
      empresa_id: ctx.empresaId,
      versao: 1,
      titulo: dados.titulo,
      descricao: dados.descricao?.trim() || null,
      data_emissao: dados.data_emissao,
      data_validade: dados.data_validade,
      responsavel_id: respId,
      responsavel_nome: respNome,
      cliente_id: clienteIdFinal,
      cliente_nome: dados.cliente_nome,
      cliente_documento: dados.cliente_documento?.trim() || null,
      cliente_telefone: dados.cliente_telefone?.trim() || null,
      cliente_email: dados.cliente_email?.trim() || null,
      cliente_endereco: dados.cliente_endereco?.trim() || null,
      subtotal_produtos: totais.subtotal_produtos,
      subtotal_servicos: totais.subtotal_servicos,
      desconto_itens: totais.desconto_itens,
      desconto_geral_tipo: totais.desconto_geral_tipo,
      desconto_geral_valor: totais.desconto_geral_valor,
      desconto_geral_calculado: totais.desconto_geral_calculado,
      taxas_adicionais: totais.taxas_adicionais,
      frete: totais.frete,
      valor_instalacao: totais.valor_instalacao,
      valor_total: totais.valor_total,
      valor_entrada: totais.valor_entrada,
      saldo_restante: totais.saldo_restante,
      numero_parcelas: totais.numero_parcelas,
      valor_parcela: totais.valor_parcela,
      condicao_comercial_modelo_id: dados.condicao_comercial_modelo_id ?? null,
      forma_pagamento: dados.forma_pagamento,
      prazo_entrega: dados.prazo_entrega?.trim() || null,
      prazo_execucao: dados.prazo_execucao?.trim() || null,
      garantia: dados.garantia?.trim() || null,
      condicoes_instalacao: dados.condicoes_instalacao?.trim() || null,
      observacoes_gerais: dados.observacoes_gerais?.trim() || null,
      termos_condicoes: dados.termos_condicoes?.trim() || null,
      status: novoStatusEfetivo,
      enviado_em: novoStatusEfetivo === "aguardando_aprovacao" ? new Date().toISOString() : null,
      created_by: userId,
      updated_by: userId,
    })
    .select("*")
    .single();

  if (errCriacao) throw normalizarErroBackend(errCriacao);

  const { error: errItens } = await supabase.from("orcamento_itens").insert(
    totais.itens.map((it, idx) => ({
      orcamento_id: criado.id,
      ordem: idx,
      tipo: it.tipo,
      peca_id: it.peca_id,
      servico_id: it.servico_id,
      codigo: it.codigo,
      nome: it.nome,
      descricao: it.descricao,
      unidade: it.unidade,
      quantidade: it.quantidade,
      valor_unitario: it.valor_unitario,
      desconto: it.desconto,
      valor_total: it.valor_total,
    })),
  );
  if (errItens) throw normalizarErroBackend(errItens);

  await supabase.rpc("recalcular_totais_orcamento", { p_orcamento_id: criado.id });

  await Promise.all([
    supabase.from("orcamento_historico_status").insert({
      orcamento_id: criado.id,
      status_anterior: null,
      status_novo: novoStatusEfetivo,
      observacao:
        novoStatusEfetivo === "rascunho"
          ? "Orçamento criado e salvo como rascunho."
          : "Orçamento criado e disponibilizado para aprovação.",
      origem: "usuario",
      usuario_id: userId,
      usuario_nome: ctx.nome,
    }),
    supabase.from("orcamento_historico_alteracoes").insert({
      orcamento_id: criado.id,
      versao: 1,
      tipo_acao: "criacao",
      campo_resumo: `Orçamento ${criado.numero} criado com ${totais.itens.length} item(ns) · Total R$ ${totais.valor_total.toFixed(2)}`,
      dados_novos: {
        numero: criado.numero,
        valor_total: totais.valor_total,
        itens_count: totais.itens.length,
      } as unknown as Json,
      usuario_id: userId,
      usuario_nome: ctx.nome,
    }),
  ]);

  return criado;
}

export async function obterOrcamentoDetalheServer(
  supabase: DbClient,
  userId: string,
  orcamentoId: string,
) {
  const ctx = await obterContextoUsuarioServer(supabase, userId);

  try {
    await supabase.rpc("atualizar_orcamentos_vencidos");
  } catch {
    // Segue normalmente
  }

  const [
    orcRes,
    itensRes,
    histAltRes,
    histStatusRes,
    aprovRes,
    tokensRes,
    empresa,
    vendaRes,
    osRes,
    contasRes,
    tecnicosRes,
  ] = await Promise.all([
    supabase
      .from("orcamentos")
      .select("*")
      .eq("id", orcamentoId)
      .is("deleted_at", null)
      .maybeSingle(),
    supabase
      .from("orcamento_itens")
      .select("*")
      .eq("orcamento_id", orcamentoId)
      .order("ordem", { ascending: true }),
    supabase
      .from("orcamento_historico_alteracoes")
      .select("*")
      .eq("orcamento_id", orcamentoId)
      .order("created_at", { ascending: false }),
    supabase
      .from("orcamento_historico_status")
      .select("*")
      .eq("orcamento_id", orcamentoId)
      .order("created_at", { ascending: false }),
    supabase
      .from("orcamento_aprovacoes")
      .select("*")
      .eq("orcamento_id", orcamentoId)
      .order("registrado_em", { ascending: false }),
    supabase
      .from("orcamento_tokens")
      .select(
        "id, orcamento_id, token, versao_orcamento, expira_em, revogado_em, ultimo_acesso_em, acessos_count, created_at",
      )
      .eq("orcamento_id", orcamentoId)
      .order("created_at", { ascending: false }),
    obterEmpresaConfigServer(supabase),
    supabase.from("vendas").select("*").eq("orcamento_id", orcamentoId).maybeSingle(),
    supabase
      .from("ordens_servico")
      .select("id, numero, status, created_at, valor_pecas, valor_mao_obra")
      .eq("orcamento_id", orcamentoId)
      .maybeSingle(),
    supabase
      .from("contas_receber")
      .select("*")
      .eq("orcamento_id", orcamentoId)
      .order("parcela_numero", { ascending: true }),
    supabase.from("profiles").select("id, nome").eq("ativo", true).order("nome"),
  ]);

  if (orcRes.error) throw normalizarErroBackend(orcRes.error);
  if (!orcRes.data) throw new Error("Orçamento não encontrado.");

  const permissoes = obterPermissoesOrcamento(ctx.papel, userId, orcRes.data);

  return {
    contextoUsuario: ctx,
    permissoes,
    empresa,
    orcamento: orcRes.data,
    itens: itensRes.data ?? [],
    historicoAlteracoes: histAltRes.data ?? [],
    historicoStatus: histStatusRes.data ?? [],
    aprovacoes: aprovRes.data ?? [],
    tokens: tokensRes.data ?? [],
    vendaVinculada: vendaRes.data ?? null,
    osVinculada: osRes.data ?? null,
    contasReceber: contasRes.data ?? [],
    equipe: tecnicosRes.data ?? [],
  };
}

export async function duplicarOrcamentoServer(
  supabase: DbClient,
  userId: string,
  orcamentoId: string,
  modo: "copia" | "nova_versao",
) {
  const ctx = await obterContextoUsuarioServer(supabase, userId);

  const { data: origem, error: errOrig } = await supabase
    .from("orcamentos")
    .select("*")
    .eq("id", orcamentoId)
    .is("deleted_at", null)
    .maybeSingle();

  if (errOrig) throw normalizarErroBackend(errOrig);
  if (!origem) throw new Error("Orçamento de origem não encontrado.");

  if (modo === "nova_versao") {
    const perms = obterPermissoesOrcamento(ctx.papel, userId, origem);
    if (!perms.podeDuplicar) {
      throw new Error("Sem permissão para criar nova versão.");
    }
    if (origem.status === "convertido") {
      throw new Error(
        "Orçamentos já convertidos não podem ser substituídos por nova versão; use Duplicar.",
      );
    }
  }

  const { data: itensOrig } = await supabase
    .from("orcamento_itens")
    .select("*")
    .eq("orcamento_id", origem.id)
    .order("ordem", { ascending: true });

  const hojeIso = new Date().toISOString().slice(0, 10);
  const dtValidade = new Date();
  dtValidade.setDate(dtValidade.getDate() + 15);
  const validadeIso = dtValidade.toISOString().slice(0, 10);

  const novaVersao = modo === "nova_versao" ? origem.versao + 1 : 1;

  const { data: novo, error: errIns } = await supabase
    .from("orcamentos")
    .insert({
      empresa_id: origem.empresa_id,
      versao: novaVersao,
      orcamento_origem_id: origem.id,
      titulo: modo === "nova_versao" ? origem.titulo : `${origem.titulo} (Cópia)`,
      descricao: origem.descricao,
      data_emissao: hojeIso,
      data_validade: validadeIso,
      responsavel_id: userId,
      responsavel_nome: ctx.nome,
      cliente_id: origem.cliente_id,
      cliente_nome: origem.cliente_nome,
      cliente_documento: origem.cliente_documento,
      cliente_telefone: origem.cliente_telefone,
      cliente_email: origem.cliente_email,
      cliente_endereco: origem.cliente_endereco,
      subtotal_produtos: origem.subtotal_produtos,
      subtotal_servicos: origem.subtotal_servicos,
      desconto_itens: origem.desconto_itens,
      desconto_geral_tipo: origem.desconto_geral_tipo,
      desconto_geral_valor: origem.desconto_geral_valor,
      desconto_geral_calculado: origem.desconto_geral_calculado,
      taxas_adicionais: origem.taxas_adicionais,
      frete: origem.frete,
      valor_instalacao: origem.valor_instalacao,
      valor_total: origem.valor_total,
      valor_entrada: origem.valor_entrada,
      saldo_restante: origem.saldo_restante,
      numero_parcelas: origem.numero_parcelas,
      valor_parcela: origem.valor_parcela,
      condicao_comercial_modelo_id: origem.condicao_comercial_modelo_id,
      forma_pagamento: origem.forma_pagamento,
      prazo_entrega: origem.prazo_entrega,
      prazo_execucao: origem.prazo_execucao,
      garantia: origem.garantia,
      condicoes_instalacao: origem.condicoes_instalacao,
      observacoes_gerais: origem.observacoes_gerais,
      termos_condicoes: origem.termos_condicoes,
      status: "rascunho",
      created_by: userId,
      updated_by: userId,
    })
    .select("*")
    .single();

  if (errIns) throw normalizarErroBackend(errIns);

  if (itensOrig && itensOrig.length > 0) {
    await supabase.from("orcamento_itens").insert(
      itensOrig.map((it, idx) => ({
        orcamento_id: novo.id,
        ordem: idx,
        tipo: it.tipo,
        peca_id: it.peca_id,
        servico_id: it.servico_id,
        codigo: it.codigo,
        nome: it.nome,
        descricao: it.descricao,
        unidade: it.unidade,
        quantidade: it.quantidade,
        valor_unitario: it.valor_unitario,
        desconto: it.desconto,
        valor_total: it.valor_total,
      })),
    );
  }

  await supabase.rpc("recalcular_totais_orcamento", { p_orcamento_id: novo.id });

  if (modo === "nova_versao") {
    await Promise.all([
      supabase
        .from("orcamentos")
        .update({ substituido_por_id: novo.id, updated_by: userId })
        .eq("id", origem.id),
      supabase
        .from("orcamento_tokens")
        .update({ revogado_em: new Date().toISOString(), revogado_por: userId })
        .eq("orcamento_id", origem.id)
        .is("revogado_em", null),
      supabase.from("orcamento_historico_alteracoes").insert({
        orcamento_id: origem.id,
        versao: origem.versao,
        tipo_acao: "substituido",
        campo_resumo: `Substituído pela nova versão no orçamento ${novo.numero} (v${novaVersao})`,
        dados_novos: { substituido_por_id: novo.id, novo_numero: novo.numero } as unknown as Json,
        usuario_id: userId,
        usuario_nome: ctx.nome,
      }),
    ]);
  }

  await Promise.all([
    supabase.from("orcamento_historico_status").insert({
      orcamento_id: novo.id,
      status_anterior: null,
      status_novo: "rascunho",
      observacao:
        modo === "nova_versao"
          ? `Nova versão v${novaVersao} gerada a partir de ${origem.numero}.`
          : `Duplicado a partir de ${origem.numero}.`,
      origem: "usuario",
      usuario_id: userId,
      usuario_nome: ctx.nome,
    }),
    supabase.from("orcamento_historico_alteracoes").insert({
      orcamento_id: novo.id,
      versao: novaVersao,
      tipo_acao: modo === "nova_versao" ? "nova_versao" : "duplicacao",
      campo_resumo:
        modo === "nova_versao"
          ? `Nova versão v${novaVersao} criada a partir de ${origem.numero}`
          : `Criado por duplicação de ${origem.numero}`,
      usuario_id: userId,
      usuario_nome: ctx.nome,
    }),
  ]);

  return novo;
}

export async function alterarStatusOrcamentoServer(
  supabase: DbClient,
  userId: string,
  params: {
    orcamentoId: string;
    novoStatus: "aguardando_aprovacao" | "aprovado" | "recusado" | "cancelado";
    observacao?: string | undefined;
    identificacaoCliente?: string | undefined;
  },
) {
  const ctx = await obterContextoUsuarioServer(supabase, userId);

  const { data: atual, error } = await supabase
    .from("orcamentos")
    .select("*")
    .eq("id", params.orcamentoId)
    .is("deleted_at", null)
    .maybeSingle();

  if (error) throw normalizarErroBackend(error);
  if (!atual) throw new Error("Orçamento não encontrado.");

  const perms = obterPermissoesOrcamento(ctx.papel, userId, atual);

  if (atual.substituido_por_id) {
    throw new Error("Este orçamento foi substituído por uma nova versão.");
  }
  if (atual.status === "convertido") {
    throw new Error("Orçamentos já convertidos em venda ou OS não podem alterar status.");
  }
  if (params.novoStatus === "aprovado" && !perms.podeAprovarManual) {
    throw new Error("Você não tem permissão para aprovar este orçamento.");
  }
  if (params.novoStatus === "recusado" && !perms.podeRecusarManual) {
    throw new Error("Você não tem permissão para recusar este orçamento.");
  }
  if (params.novoStatus === "cancelado" && !perms.podeCancelar) {
    throw new Error("Você não tem permissão para cancelar este orçamento.");
  }
  if (
    params.novoStatus === "aguardando_aprovacao" &&
    !perms.podeEditar &&
    ctx.papel === "tecnico"
  ) {
    throw new Error("Você não tem permissão para enviar este orçamento.");
  }

  const agora = new Date().toISOString();
  const hojeIso = agora.slice(0, 10);
  if (params.novoStatus === "aprovado" && atual.data_validade < hojeIso) {
    throw new Error("Não é possível aprovar um orçamento com data de validade vencida.");
  }

  const updateFields: Database["public"]["Tables"]["orcamentos"]["Update"] = {
    status: params.novoStatus,
    updated_by: userId,
  };
  if (params.novoStatus === "aguardando_aprovacao" && !atual.enviado_em) {
    updateFields.enviado_em = agora;
  }
  if (params.novoStatus === "aprovado") {
    updateFields.aprovado_em = agora;
  }
  if (params.novoStatus === "recusado") {
    updateFields.recusado_em = agora;
  }
  if (params.novoStatus === "cancelado") {
    updateFields.cancelado_em = agora;
  }

  const { data: atualizado, error: errUpd } = await supabase
    .from("orcamentos")
    .update(updateFields)
    .eq("id", atual.id)
    .select("*")
    .single();

  if (errUpd) throw normalizarErroBackend(errUpd);

  if (params.novoStatus === "cancelado") {
    await supabase
      .from("orcamento_tokens")
      .update({ revogado_em: agora, revogado_por: userId })
      .eq("orcamento_id", atual.id)
      .is("revogado_em", null);
  }

  if (params.novoStatus === "aprovado" || params.novoStatus === "recusado") {
    await supabase.from("orcamento_aprovacoes").insert({
      orcamento_id: atual.id,
      versao_orcamento: atual.versao,
      decisao: params.novoStatus,
      cliente_identificacao: params.identificacaoCliente?.trim() || atual.cliente_nome,
      cliente_documento: atual.cliente_documento,
      observacoes: params.observacao?.trim() || null,
      origem: "manual_interno",
      registrado_por: userId,
    });
  }

  await supabase.from("orcamento_historico_status").insert({
    orcamento_id: atual.id,
    status_anterior: atual.status,
    status_novo: params.novoStatus,
    observacao: params.observacao?.trim() || null,
    origem: "usuario",
    usuario_id: userId,
    usuario_nome: ctx.nome,
  });

  await supabase.from("orcamento_historico_alteracoes").insert({
    orcamento_id: atual.id,
    versao: atual.versao,
    tipo_acao: "status",
    campo_resumo: `Status alterado de "${atual.status}" para "${params.novoStatus}"`,
    dados_anteriores: { status: atual.status } as unknown as Json,
    dados_novos: {
      status: params.novoStatus,
      observacao: params.observacao?.trim() || null,
    } as unknown as Json,
    usuario_id: userId,
    usuario_nome: ctx.nome,
  });

  return atualizado;
}

export async function gerarTokenCompartilhamentoServer(
  supabase: DbClient,
  userId: string,
  params: {
    orcamentoId: string;
    diasValidade?: number;
    revogarAnteriores?: boolean;
  },
) {
  const ctx = await obterContextoUsuarioServer(supabase, userId);

  const { data: orc, error } = await supabase
    .from("orcamentos")
    .select("*")
    .eq("id", params.orcamentoId)
    .is("deleted_at", null)
    .maybeSingle();

  if (error) throw normalizarErroBackend(error);
  if (!orc) throw new Error("Orçamento não encontrado.");

  const perms = obterPermissoesOrcamento(ctx.papel, userId, orc);
  if (!perms.podeGerarLink) {
    throw new Error("Não é permitido gerar link para este orçamento.");
  }

  if (params.revogarAnteriores) {
    await supabase
      .from("orcamento_tokens")
      .update({ revogado_em: new Date().toISOString(), revogado_por: userId })
      .eq("orcamento_id", orc.id)
      .is("revogado_em", null);
  }

  // Se ainda estiver em rascunho ao gerar link para o cliente, promove para aguardando aprovação
  if (orc.status === "rascunho") {
    await supabase
      .from("orcamentos")
      .update({
        status: "aguardando_aprovacao",
        enviado_em: orc.enviado_em || new Date().toISOString(),
        updated_by: userId,
      })
      .eq("id", orc.id);

    await supabase.from("orcamento_historico_status").insert({
      orcamento_id: orc.id,
      status_anterior: "rascunho",
      status_novo: "aguardando_aprovacao",
      observacao: "Link público de compartilhamento gerado para o cliente.",
      origem: "usuario",
      usuario_id: userId,
      usuario_nome: ctx.nome,
    });
  }

  const tokenBytes = new Uint8Array(24);
  globalThis.crypto.getRandomValues(tokenBytes);
  let tokenBin = "";
  for (const byte of tokenBytes) {
    tokenBin += String.fromCharCode(byte);
  }
  const token = btoa(tokenBin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const tokenHash = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  const dias = Math.min(90, Math.max(1, params.diasValidade ?? 15));
  const expira = new Date();
  expira.setDate(expira.getDate() + dias);

  const { data: registro, error: errTok } = await supabase
    .from("orcamento_tokens")
    .insert({
      orcamento_id: orc.id,
      token,
      token_hash: tokenHash,
      versao_orcamento: orc.versao,
      expira_em: expira.toISOString(),
      criado_por: userId,
    })
    .select("*")
    .single();

  if (errTok) throw normalizarErroBackend(errTok);

  await supabase.from("orcamento_historico_alteracoes").insert({
    orcamento_id: orc.id,
    versao: orc.versao,
    tipo_acao: "compartilhamento",
    campo_resumo: `Link público v${orc.versao} gerado (válido por ${dias} dia(s))`,
    usuario_id: userId,
    usuario_nome: ctx.nome,
  });

  return registro;
}

export async function revogarTokenCompartilhamentoServer(
  supabase: DbClient,
  userId: string,
  tokenId: string,
) {
  const ctx = await obterContextoUsuarioServer(supabase, userId);

  const { data: tok, error: errFind } = await supabase
    .from("orcamento_tokens")
    .select("id, orcamento_id")
    .eq("id", tokenId)
    .maybeSingle();
  if (errFind) throw normalizarErroBackend(errFind);
  if (!tok) throw new Error("Token não encontrado.");

  const { error } = await supabase
    .from("orcamento_tokens")
    .update({ revogado_em: new Date().toISOString(), revogado_por: userId })
    .eq("id", tokenId);

  if (error) throw normalizarErroBackend(error);

  await supabase.from("orcamento_historico_alteracoes").insert({
    orcamento_id: tok.orcamento_id,
    versao: 1,
    tipo_acao: "revogacao_link",
    campo_resumo: "Link público de compartilhamento revogado manualmente",
    usuario_id: userId,
    usuario_nome: ctx.nome,
  });

  return { ok: true };
}

export async function converterOrcamentoEmOSServer(
  supabase: DbClient,
  userId: string,
  params: {
    orcamentoId: string;
    tecnicoId?: string | null;
    aparelho?: string | null;
    statusInicial?: Database["public"]["Enums"]["os_status"];
    gerarContasReceber?: boolean;
  },
) {
  const ctx = await obterContextoUsuarioServer(supabase, userId);
  const { data: orc } = await supabase
    .from("orcamentos")
    .select(
      "id, status, created_by, responsavel_id, substituido_por_id, convertido_os_id, convertido_venda_id",
    )
    .eq("id", params.orcamentoId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!orc) throw new Error("Orçamento não encontrado.");
  const perms = obterPermissoesOrcamento(ctx.papel, userId, orc);
  if (!perms.podeConverterOS) {
    throw new Error("Este orçamento não pode ser convertido em Ordem de Serviço no estado atual.");
  }

  const { data, error } = await supabase.rpc("converter_orcamento_em_os", {
    p_orcamento_id: params.orcamentoId,
    p_tecnico_id: params.tecnicoId ?? null,
    p_aparelho: params.aparelho?.trim() || null,
    p_status_inicial: params.statusInicial ?? "em_reparo",
    p_gerar_contas_receber: Boolean(params.gerarContasReceber && perms.podeConverterVenda),
  });

  if (error) throw normalizarErroBackend(error);
  return data as { ok: boolean; os_id?: string; os_numero?: string };
}

export async function converterOrcamentoEmVendaServer(
  supabase: DbClient,
  userId: string,
  params: {
    orcamentoId: string;
    gerarContasReceber?: boolean;
    marcarEntradaPaga?: boolean;
    baixarEstoque?: boolean;
  },
) {
  const ctx = await obterContextoUsuarioServer(supabase, userId);
  const { data: orc } = await supabase
    .from("orcamentos")
    .select(
      "id, status, created_by, responsavel_id, substituido_por_id, convertido_os_id, convertido_venda_id",
    )
    .eq("id", params.orcamentoId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!orc) throw new Error("Orçamento não encontrado.");
  const perms = obterPermissoesOrcamento(ctx.papel, userId, orc);
  if (!perms.podeConverterVenda) {
    throw new Error(
      "Apenas Administradores ou Atendentes podem converter orçamentos aprovados em venda.",
    );
  }

  const { data, error } = await supabase.rpc("converter_orcamento_em_venda", {
    p_orcamento_id: params.orcamentoId,
    p_gerar_contas_receber: params.gerarContasReceber ?? true,
    p_marcar_entrada_paga: params.marcarEntradaPaga ?? false,
    p_baixar_estoque: params.baixarEstoque ?? true,
  });

  if (error) throw normalizarErroBackend(error);
  return data as { ok: boolean; venda_id?: string; venda_numero?: string };
}

export async function excluirOrcamentoServer(
  supabase: DbClient,
  userId: string,
  orcamentoId: string,
) {
  const ctx = await obterContextoUsuarioServer(supabase, userId);
  if (ctx.papel !== "admin") {
    throw new Error("Apenas administradores podem excluir orçamentos.");
  }

  const { data, error } = await supabase.rpc("excluir_orcamento_logico", {
    p_orcamento_id: orcamentoId,
  });
  if (error) throw normalizarErroBackend(error);
  return data as { ok: boolean; id?: string; numero?: string };
}

export async function salvarModeloCondicaoComercialServer(
  supabase: DbClient,
  userId: string,
  rawInput: CondicaoComercialModeloInput,
) {
  const ctx = await obterContextoUsuarioServer(supabase, userId);
  if (ctx.papel !== "admin" && ctx.papel !== "atendente") {
    throw new Error("Sem permissão para gerenciar modelos de condições comerciais.");
  }

  const dados = condicaoComercialModeloSchema.parse(rawInput);

  if (dados.padrao) {
    await supabase
      .from("orcamento_condicoes_modelos")
      .update({ padrao: false })
      .eq("empresa_id", ctx.empresaId);
  }

  if (dados.id) {
    const { data, error } = await supabase
      .from("orcamento_condicoes_modelos")
      .update({
        nome: dados.nome,
        forma_pagamento: dados.forma_pagamento,
        numero_parcelas: dados.numero_parcelas,
        prazo_entrega: dados.prazo_entrega?.trim() || null,
        prazo_execucao: dados.prazo_execucao?.trim() || null,
        garantia: dados.garantia?.trim() || null,
        condicoes_instalacao: dados.condicoes_instalacao?.trim() || null,
        observacoes_gerais: dados.observacoes_gerais?.trim() || null,
        termos_condicoes: dados.termos_condicoes?.trim() || null,
        padrao: dados.padrao,
      })
      .eq("id", dados.id)
      .select("*")
      .single();
    if (error) throw normalizarErroBackend(error);
    return data;
  }

  const { data, error } = await supabase
    .from("orcamento_condicoes_modelos")
    .insert({
      empresa_id: ctx.empresaId,
      nome: dados.nome,
      forma_pagamento: dados.forma_pagamento,
      numero_parcelas: dados.numero_parcelas,
      prazo_entrega: dados.prazo_entrega?.trim() || null,
      prazo_execucao: dados.prazo_execucao?.trim() || null,
      garantia: dados.garantia?.trim() || null,
      condicoes_instalacao: dados.condicoes_instalacao?.trim() || null,
      observacoes_gerais: dados.observacoes_gerais?.trim() || null,
      termos_condicoes: dados.termos_condicoes?.trim() || null,
      padrao: dados.padrao,
      created_by: userId,
    })
    .select("*")
    .single();
  if (error) throw normalizarErroBackend(error);
  return data;
}

export async function excluirModeloCondicaoComercialServer(
  supabase: DbClient,
  userId: string,
  modeloId: string,
) {
  const ctx = await obterContextoUsuarioServer(supabase, userId);
  if (ctx.papel !== "admin" && ctx.papel !== "atendente") {
    throw new Error("Sem permissão para excluir modelos de condições comerciais.");
  }
  const { error } = await supabase.from("orcamento_condicoes_modelos").delete().eq("id", modeloId);
  if (error) throw normalizarErroBackend(error);
  return { ok: true };
}

export async function cadastrarServicoCatalogoServer(
  supabase: DbClient,
  userId: string,
  params: {
    nome: string;
    codigo?: string | null | undefined;
    descricao?: string | null | undefined;
    unidade?: string | undefined;
    valor_padrao: number;
    garantia_padrao?: string | null | undefined;
  },
) {
  const ctx = await obterContextoUsuarioServer(supabase, userId);
  const { data, error } = await supabase
    .from("servicos_catalogo")
    .insert({
      empresa_id: ctx.empresaId,
      nome: params.nome.trim(),
      codigo: params.codigo?.trim() || null,
      descricao: params.descricao?.trim() || null,
      unidade: params.unidade?.trim() || "SERV",
      valor_padrao: Math.max(0, Number(params.valor_padrao || 0)),
      garantia_padrao: params.garantia_padrao?.trim() || null,
      ativo: true,
    })
    .select("*")
    .single();

  if (error) throw normalizarErroBackend(error);
  return data;
}

export async function marcarNotificacaoOrcamentoLidaServer(
  supabase: DbClient,
  notificacaoId?: string,
) {
  let query = supabase
    .from("orcamento_notificacoes")
    .update({ lida: true, lida_em: new Date().toISOString() });

  if (notificacaoId) {
    query = query.eq("id", notificacaoId);
  } else {
    query = query.eq("lida", false);
  }

  const { error } = await query;
  if (error && !ehErroTabelaAusente(error)) throw normalizarErroBackend(error);
  return { ok: true };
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

export async function obterOrcamentoPublicoServer(
  token: string,
  client?: DbClient,
): Promise<OrcamentoPublicoResponse> {
  const pubClient = client ?? criarSupabasePublicServerClient();
  const { data, error } = await pubClient.rpc("obter_orcamento_publico", {
    p_token: token,
  });

  if (error) throw normalizarErroBackend(error);
  return data as unknown as OrcamentoPublicoResponse;
}

export async function responderOrcamentoPublicoServer(params: {
  token: string;
  decisao: "aprovado" | "recusado";
  identificacao: string;
  documento?: string | null;
  observacoes?: string | null;
  assinaturaDataUrl?: string | null;
  userAgent?: string | null;
  client?: DbClient;
}) {
  const pubClient = params.client ?? criarSupabasePublicServerClient();
  const { data, error } = await pubClient.rpc("responder_orcamento_publico", {
    p_token: params.token,
    p_decisao: params.decisao,
    p_identificacao: params.identificacao,
    p_documento: params.documento?.trim() || null,
    p_observacoes: params.observacoes?.trim() || null,
    p_assinatura_data_url: params.assinaturaDataUrl || null,
    p_user_agent: params.userAgent || null,
  });

  if (error) throw normalizarErroBackend(error);
  return data as { ok: boolean; status: OrcamentoStatus; versao: number; registrado_em: string };
}
