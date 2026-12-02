import crypto from "node:crypto";

import {
  EMPRESA_BR3_FALLBACK,
  calcularIndicadoresOrcamentos,
  calcularTotaisOrcamento,
  condicaoComercialModeloSchema,
  empresaConfigSchema,
  obterPermissoesOrcamento,
  orcamentoInputSchema,
  statusEfetivoOrcamento,
  type CondicaoComercialModeloInput,
  type EmpresaConfigInput,
  type OrcamentoInput,
  type OrcamentoStatus,
} from "@/lib/orcamentos-calculos";
import type {
  ContextoUsuario,
  FiltrosListagemOrcamentos,
  OrcamentoPublicoAprovacaoDto,
  OrcamentoPublicoDadosDto,
  OrcamentoPublicoEmpresaDto,
  OrcamentoPublicoItemDto,
  OrcamentoPublicoResponse,
} from "@/lib/orcamentos-types";
import type { Database } from "@/types/database";

import { sha256Hex, type AuthUser } from "./auth";
import { dbOne, dbQuery, dbTx, type SqlClient } from "./db";

type EmpresaRow = Database["public"]["Tables"]["empresa_config"]["Row"];
type OrcamentoRow = Database["public"]["Tables"]["orcamentos"]["Row"];
type OrcamentoItemRow = Database["public"]["Tables"]["orcamento_itens"]["Row"];
type NotificacaoRow = Database["public"]["Tables"]["orcamento_notificacoes"]["Row"];
type ModeloRow = Database["public"]["Tables"]["orcamento_condicoes_modelos"]["Row"];
type ServicoRow = Database["public"]["Tables"]["servicos_catalogo"]["Row"];
type OsStatus = Database["public"]["Enums"]["os_status"];

export function authUserParaContexto(user: AuthUser): ContextoUsuario {
  return {
    userId: user.id,
    empresaId: user.empresa_id,
    nome: user.nome || user.email.split("@")[0] || "Usuário BR3 Tech",
    email: user.email,
    papel: user.role,
  };
}

export async function obterEmpresaConfigDb(empresaId: string, client?: SqlClient): Promise<EmpresaRow> {
  const exec = client ? client.query.bind(client) : dbQuery;
  const { rows } = await exec<EmpresaRow>(
    "SELECT * FROM public.empresa_config WHERE id = $1 LIMIT 1",
    [empresaId],
  );
  if (rows[0]) return rows[0];
  const fallback = await exec<EmpresaRow>("SELECT * FROM public.empresa_config LIMIT 1", []);
  if (fallback.rows[0]) return fallback.rows[0];
  return {
    ...EMPRESA_BR3_FALLBACK,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

export async function salvarEmpresaConfigDb(ctx: ContextoUsuario, rawInput: EmpresaConfigInput) {
  if (ctx.papel !== "admin") {
    throw new Error("Apenas administradores podem atualizar os dados da empresa.");
  }
  const dados = empresaConfigSchema.parse(rawInput);
  const res = await dbOne<EmpresaRow>(
    `UPDATE public.empresa_config
     SET razao_social = $2,
         nome_fantasia = $3,
         cnpj = $4,
         inscricao_estadual = $5,
         telefone = $6,
         whatsapp = $7,
         email = $8,
         endereco = $9,
         cidade = $10,
         uf = $11,
         cep = $12,
         logo_url = $13,
         rodape_padrao = $14
     WHERE id = $1
     RETURNING *`,
    [
      ctx.empresaId,
      dados.razao_social,
      dados.nome_fantasia,
      dados.cnpj?.trim() || null,
      dados.inscricao_estadual?.trim() || null,
      dados.telefone?.trim() || null,
      dados.whatsapp?.trim() || null,
      dados.email?.trim() || null,
      dados.endereco?.trim() || null,
      dados.cidade,
      dados.uf,
      dados.cep?.trim() || null,
      dados.logo_url?.trim() || "/images/logo3d.jpg",
      dados.rodape_padrao?.trim() || null,
    ],
  );
  if (!res) throw new Error("Empresa não encontrada.");
  return res;
}

async function atualizarOrcamentosVencidosDb(empresaId: string, client?: SqlClient): Promise<void> {
  const run = async (tx: SqlClient) => {
    const vencidos = await tx.query<{
      id: string;
      status: OrcamentoStatus;
      numero: string;
      responsavel_id: string | null;
    }>(
      `SELECT id, status, numero, responsavel_id
       FROM public.orcamentos
       WHERE empresa_id = $1
         AND deleted_at IS NULL
         AND status IN ('rascunho', 'aguardando_aprovacao')
         AND data_validade < CURRENT_DATE
       FOR UPDATE SKIP LOCKED`,
      [empresaId],
    );

    for (const rec of vencidos.rows) {
      await tx.query("UPDATE public.orcamentos SET status = 'vencido' WHERE id = $1", [rec.id]);
      await tx.query(
        `INSERT INTO public.orcamento_historico_status
          (orcamento_id, status_anterior, status_novo, observacao, origem, usuario_nome)
         VALUES ($1, $2, 'vencido', 'Prazo de validade atingido automaticamente.', 'sistema', 'Sistema')`,
        [rec.id, rec.status],
      );
      await tx.query(
        `INSERT INTO public.orcamento_notificacoes
          (empresa_id, orcamento_id, usuario_destino_id, titulo, mensagem, tipo)
         VALUES ($1, $2, $3, $4, $5, 'vencimento')`,
        [
          empresaId,
          rec.id,
          rec.responsavel_id,
          `Orçamento vencido: ${rec.numero}`,
          `O orçamento ${rec.numero} ultrapassou a data de validade e foi marcado como vencido.`,
        ],
      );
    }
  };

  if (client) {
    await run(client);
  } else {
    await dbTx(run);
  }
}

async function recalcularTotaisOrcamentoTx(tx: SqlClient, orcamentoId: string): Promise<OrcamentoRow> {
  const orcRes = await tx.query<OrcamentoRow>(
    "SELECT * FROM public.orcamentos WHERE id = $1 FOR UPDATE",
    [orcamentoId],
  );
  const orc = orcRes.rows[0];
  if (!orc) throw new Error("Orçamento não encontrado para recálculo.");

  await tx.query(
    `UPDATE public.orcamento_itens
     SET valor_total = GREATEST(0, ROUND((quantidade * valor_unitario) - desconto, 2))
     WHERE orcamento_id = $1`,
    [orcamentoId],
  );

  const aggRes = await tx.query<{
    sub_prod: number;
    sub_serv: number;
    desc_itens: number;
  }>(
    `SELECT
       COALESCE(SUM(CASE WHEN tipo = 'produto' THEN ROUND(quantidade * valor_unitario, 2) ELSE 0 END), 0) AS sub_prod,
       COALESCE(SUM(CASE WHEN tipo = 'servico' THEN ROUND(quantidade * valor_unitario, 2) ELSE 0 END), 0) AS sub_serv,
       COALESCE(SUM(ROUND(LEAST(desconto, ROUND(quantidade * valor_unitario, 2)), 2)), 0) AS desc_itens
     FROM public.orcamento_itens
     WHERE orcamento_id = $1`,
    [orcamentoId],
  );
  const agg = aggRes.rows[0] ?? { sub_prod: 0, sub_serv: 0, desc_itens: 0 };

  const subProd = Number(agg.sub_prod || 0);
  const subServ = Number(agg.sub_serv || 0);
  const descItens = Number(agg.desc_itens || 0);
  const baseAposItens = Math.max(0, Math.round((subProd + subServ - descItens) * 100) / 100);

  let descGeral = 0;
  if (orc.desconto_geral_tipo === "percentual") {
    const pct = Math.min(100, Math.max(0, Number(orc.desconto_geral_valor || 0)));
    descGeral = Math.round(((baseAposItens * pct) / 100) * 100) / 100;
  } else {
    descGeral = Math.min(baseAposItens, Math.max(0, Math.round(Number(orc.desconto_geral_valor || 0) * 100) / 100));
  }

  const valorTotal = Math.max(
    0,
    Math.round(
      (baseAposItens -
        descGeral +
        Math.max(0, Number(orc.taxas_adicionais || 0)) +
        Math.max(0, Number(orc.frete || 0)) +
        Math.max(0, Number(orc.valor_instalacao || 0))) *
        100,
    ) / 100,
  );

  const valorEntrada = Math.min(valorTotal, Math.max(0, Math.round(Number(orc.valor_entrada || 0) * 100) / 100));
  const saldoRestante = Math.max(0, Math.round((valorTotal - valorEntrada) * 100) / 100);
  const numParcelas = Math.max(1, Number(orc.numero_parcelas || 1));
  const valorParcela = Math.round((saldoRestante / numParcelas) * 100) / 100;

  const updated = await tx.query<OrcamentoRow>(
    `UPDATE public.orcamentos
     SET subtotal_produtos = $2,
         subtotal_servicos = $3,
         desconto_itens = $4,
         desconto_geral_calculado = $5,
         valor_total = $6,
         valor_entrada = $7,
         saldo_restante = $8,
         valor_parcela = $9
     WHERE id = $1
     RETURNING *`,
    [
      orcamentoId,
      subProd,
      subServ,
      descItens,
      descGeral,
      valorTotal,
      valorEntrada,
      saldoRestante,
      valorParcela,
    ],
  );
  return updated.rows[0]!;
}

export async function listarOrcamentosDashboardDb(
  ctx: ContextoUsuario,
  filtros: FiltrosListagemOrcamentos = {},
) {
  await atualizarOrcamentosVencidosDb(ctx.empresaId);

  const [todosRes, perfisRes, notifRes] = await Promise.all([
    dbQuery<{
      id: string;
      numero: string;
      versao: number;
      titulo: string;
      descricao: string | null;
      data_emissao: string;
      data_validade: string;
      responsavel_id: string | null;
      responsavel_nome: string;
      cliente_id: string | null;
      cliente_nome: string;
      cliente_documento: string | null;
      cliente_telefone: string | null;
      valor_total: number;
      subtotal_produtos: number;
      subtotal_servicos: number;
      status: OrcamentoStatus;
      substituido_por_id: string | null;
      convertido_os_id: string | null;
      convertido_venda_id: string | null;
      created_by: string | null;
      created_at: string;
      updated_at: string;
    }>(
      `SELECT id, numero, versao, titulo, descricao, data_emissao, data_validade,
              responsavel_id, responsavel_nome, cliente_id, cliente_nome, cliente_documento,
              cliente_telefone, valor_total, subtotal_produtos, subtotal_servicos, status,
              substituido_por_id, convertido_os_id, convertido_venda_id, created_by, created_at, updated_at
       FROM public.orcamentos
       WHERE empresa_id = $1 AND deleted_at IS NULL
       ORDER BY created_at DESC`,
      [ctx.empresaId],
    ),
    dbQuery<{ id: string; nome: string }>(
      "SELECT id, nome FROM public.users WHERE empresa_id = $1 AND ativo = true ORDER BY nome",
      [ctx.empresaId],
    ),
    dbQuery<NotificacaoRow>(
      `SELECT * FROM public.orcamento_notificacoes
       WHERE empresa_id = $1
         AND lida = false
         AND (usuario_destino_id IS NULL OR usuario_destino_id = $2 OR $3 = 'admin')
       ORDER BY created_at DESC
       LIMIT 10`,
      [ctx.empresaId, ctx.userId, ctx.papel],
    ),
  ]);

  const hojeIso = new Date().toISOString().slice(0, 10);
  const listaNormalizada = todosRes.rows.map((o) => ({
    ...o,
    statusEfetivo: statusEfetivoOrcamento(o.status, o.data_validade, hojeIso),
  }));

  const listaPeriodo = listaNormalizada.filter((o) => {
    if (filtros.dataInicio && o.data_emissao < filtros.dataInicio) return false;
    if (filtros.dataFim && o.data_emissao > filtros.dataFim) return false;
    return true;
  });

  const indicadores = calcularIndicadoresOrcamentos(listaPeriodo, hojeIso);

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

  const ordenarPor = filtros.ordenarPor ?? "created_at";
  const dir = filtros.ordemDirecao === "asc" ? 1 : -1;
  filtrados = [...filtrados].sort((a, b) => {
    if (ordenarPor === "valor_total") {
      return (Number(a.valor_total) - Number(b.valor_total)) * dir;
    }
    const va = String(ordenarPor === "status" ? a.statusEfetivo : (a[ordenarPor] ?? "")).toLowerCase();
    const vb = String(ordenarPor === "status" ? b.statusEfetivo : (b[ordenarPor] ?? "")).toLowerCase();
    return va.localeCompare(vb, "pt-BR") * dir;
  });

  const porPagina = Math.min(100, Math.max(5, filtros.porPagina ?? 15));
  const totalFiltrado = filtrados.length;
  const totalPaginas = Math.max(1, Math.ceil(totalFiltrado / porPagina));
  const pagina = Math.min(totalPaginas, Math.max(1, filtros.pagina ?? 1));
  const inicio = (pagina - 1) * porPagina;

  return {
    migrationPendente: false,
    contextoUsuario: ctx,
    indicadores,
    itens: filtrados.slice(inicio, inicio + porPagina),
    totalFiltrado,
    pagina,
    porPagina,
    totalPaginas,
    responsaveis: perfisRes.rows,
    notificacoes: notifRes.rows,
  };
}

export async function obterDadosFormularioOrcamentoDb(ctx: ContextoUsuario, orcamentoId?: string) {
  const [empresa, clientesRes, pecasRes, servicosRes, perfisRes, modelosRes] = await Promise.all([
    obterEmpresaConfigDb(ctx.empresaId),
    dbQuery<{
      id: string;
      nome: string;
      telefone: string;
      email: string | null;
      documento: string | null;
      endereco: string | null;
    }>("SELECT id, nome, telefone, email, documento, endereco FROM public.clientes WHERE empresa_id = $1 ORDER BY nome", [
      ctx.empresaId,
    ]),
    dbQuery<{
      id: string;
      nome: string;
      codigo: string | null;
      quantidade: number;
      quantidade_minima: number;
      preco: number;
      custo: number;
    }>("SELECT id, nome, codigo, quantidade, quantidade_minima, preco, custo FROM public.pecas WHERE empresa_id = $1 ORDER BY nome", [
      ctx.empresaId,
    ]),
    dbQuery<ServicoRow>(
      "SELECT * FROM public.servicos_catalogo WHERE empresa_id = $1 AND ativo = true ORDER BY nome",
      [ctx.empresaId],
    ),
    dbQuery<{ id: string; nome: string; email: string; ativo: boolean }>(
      "SELECT id, nome, email, ativo FROM public.users WHERE empresa_id = $1 AND ativo = true ORDER BY nome",
      [ctx.empresaId],
    ),
    dbQuery<ModeloRow>(
      "SELECT * FROM public.orcamento_condicoes_modelos WHERE empresa_id = $1 ORDER BY padrao DESC, nome",
      [ctx.empresaId],
    ),
  ]);

  let orcamentoExistente: OrcamentoRow | null = null;
  let itensExistentes: OrcamentoItemRow[] = [];

  if (orcamentoId) {
    const [orcRes, itensRes] = await Promise.all([
      dbOne<OrcamentoRow>(
        "SELECT * FROM public.orcamentos WHERE id = $1 AND empresa_id = $2 AND deleted_at IS NULL LIMIT 1",
        [orcamentoId, ctx.empresaId],
      ),
      dbQuery<OrcamentoItemRow>(
        "SELECT * FROM public.orcamento_itens WHERE orcamento_id = $1 ORDER BY ordem ASC, created_at ASC",
        [orcamentoId],
      ),
    ]);
    if (!orcRes) throw new Error("Orçamento não encontrado.");
    orcamentoExistente = orcRes;
    itensExistentes = itensRes.rows;
  }

  return {
    migrationPendente: false,
    contextoUsuario: ctx,
    empresa,
    clientes: clientesRes.rows,
    pecas: pecasRes.rows,
    servicos: servicosRes.rows,
    responsaveis: perfisRes.rows,
    modelosCondicoes: modelosRes.rows,
    orcamento: orcamentoExistente,
    itens: itensExistentes,
  };
}

export async function salvarOrcamentoDb(ctx: ContextoUsuario, rawInput: OrcamentoInput) {
  const dados = orcamentoInputSchema.parse(rawInput);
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

  return await dbTx(async (tx) => {
    let clienteIdFinal = dados.cliente_id ?? null;
    if (dados.criar_cliente_cadastro && !clienteIdFinal) {
      const cliIns = await tx.query<{ id: string }>(
        `INSERT INTO public.clientes (empresa_id, nome, telefone, email, documento, endereco, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id`,
        [
          ctx.empresaId,
          dados.cliente_nome,
          dados.cliente_telefone?.trim() || "",
          dados.cliente_email?.trim() || null,
          dados.cliente_documento?.trim() || null,
          dados.cliente_endereco?.trim() || null,
          ctx.userId,
        ],
      );
      clienteIdFinal = cliIns.rows[0]!.id;
    }

    const respId = dados.responsavel_id ?? ctx.userId;
    let respNome = dados.responsavel_nome?.trim() || ctx.nome;
    if (respId) {
      const respProf = await tx.query<{ nome: string }>(
        "SELECT nome FROM public.users WHERE id = $1 LIMIT 1",
        [respId],
      );
      if (respProf.rows[0]?.nome) respNome = respProf.rows[0].nome;
    }

    const hojeIso = new Date().toISOString().slice(0, 10);
    const novoStatusEfetivo: OrcamentoStatus =
      dados.data_validade < hojeIso && dados.status === "aguardando_aprovacao"
        ? "vencido"
        : dados.status;

    if (dados.id) {
      const atualRes = await tx.query<OrcamentoRow>(
        "SELECT * FROM public.orcamentos WHERE id = $1 AND empresa_id = $2 AND deleted_at IS NULL FOR UPDATE",
        [dados.id, ctx.empresaId],
      );
      const atual = atualRes.rows[0];
      if (!atual) throw new Error("Orçamento não encontrado para edição.");

      const perms = obterPermissoesOrcamento(ctx.papel, ctx.userId, atual);
      if (!perms.podeEditar) {
        throw new Error("Você não tem permissão para editar este orçamento ou ele já foi finalizado.");
      }

      const itensAntRes = await tx.query<Pick<OrcamentoItemRow, "nome" | "quantidade" | "valor_unitario" | "desconto" | "valor_total">>(
        "SELECT nome, quantidade, valor_unitario, desconto, valor_total FROM public.orcamento_itens WHERE orcamento_id = $1 ORDER BY ordem",
        [atual.id],
      );
      const assinaturaAnt = JSON.stringify(
        itensAntRes.rows.map((i) => ({
          nome: i.nome,
          quantidade: Number(i.quantidade),
          valor_unitario: Number(i.valor_unitario),
          desconto: Number(i.desconto),
        })),
      );
      const assinaturaNov = JSON.stringify(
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
          (Number(atual.valor_total) !== totais.valor_total || assinaturaAnt !== assinaturaNov));

      const novaVersao = precisaSubirVersao ? atual.versao + 1 : atual.versao;
      const enviadoEm =
        novoStatusEfetivo === "aguardando_aprovacao" && !atual.enviado_em
          ? new Date().toISOString()
          : atual.enviado_em;

      const updRes = await tx.query<OrcamentoRow>(
        `UPDATE public.orcamentos
         SET versao = $2, titulo = $3, descricao = $4, data_emissao = $5, data_validade = $6,
             responsavel_id = $7, responsavel_nome = $8, cliente_id = $9, cliente_nome = $10,
             cliente_documento = $11, cliente_telefone = $12, cliente_email = $13, cliente_endereco = $14,
             subtotal_produtos = $15, subtotal_servicos = $16, desconto_itens = $17,
             desconto_geral_tipo = $18, desconto_geral_valor = $19, desconto_geral_calculado = $20,
             taxas_adicionais = $21, frete = $22, valor_instalacao = $23, valor_total = $24,
             valor_entrada = $25, saldo_restante = $26, numero_parcelas = $27, valor_parcela = $28,
             condicao_comercial_modelo_id = $29, forma_pagamento = $30, prazo_entrega = $31,
             prazo_execucao = $32, garantia = $33, condicoes_instalacao = $34,
             observacoes_gerais = $35, termos_condicoes = $36, status = $37,
             enviado_em = $38, updated_by = $39
         WHERE id = $1
         RETURNING *`,
        [
          atual.id,
          novaVersao,
          dados.titulo,
          dados.descricao?.trim() || null,
          dados.data_emissao,
          dados.data_validade,
          respId,
          respNome,
          clienteIdFinal,
          dados.cliente_nome,
          dados.cliente_documento?.trim() || null,
          dados.cliente_telefone?.trim() || null,
          dados.cliente_email?.trim() || null,
          dados.cliente_endereco?.trim() || null,
          totais.subtotal_produtos,
          totais.subtotal_servicos,
          totais.desconto_itens,
          totais.desconto_geral_tipo,
          totais.desconto_geral_valor,
          totais.desconto_geral_calculado,
          totais.taxas_adicionais,
          totais.frete,
          totais.valor_instalacao,
          totais.valor_total,
          totais.valor_entrada,
          totais.saldo_restante,
          totais.numero_parcelas,
          totais.valor_parcela,
          dados.condicao_comercial_modelo_id ?? null,
          dados.forma_pagamento,
          dados.prazo_entrega?.trim() || null,
          dados.prazo_execucao?.trim() || null,
          dados.garantia?.trim() || null,
          dados.condicoes_instalacao?.trim() || null,
          dados.observacoes_gerais?.trim() || null,
          dados.termos_condicoes?.trim() || null,
          novoStatusEfetivo,
          enviadoEm,
          ctx.userId,
        ],
      );

      await tx.query("DELETE FROM public.orcamento_itens WHERE orcamento_id = $1", [atual.id]);

      for (let idx = 0; idx < totais.itens.length; idx++) {
        const it = totais.itens[idx]!;
        await tx.query(
          `INSERT INTO public.orcamento_itens
            (orcamento_id, ordem, tipo, peca_id, servico_id, codigo, nome, descricao, unidade, quantidade, valor_unitario, desconto, valor_total)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
          [
            atual.id,
            idx,
            it.tipo,
            it.peca_id,
            it.servico_id,
            it.codigo,
            it.nome,
            it.descricao,
            it.unidade,
            it.quantidade,
            it.valor_unitario,
            it.desconto,
            it.valor_total,
          ],
        );
      }

      const atualizado = await recalcularTotaisOrcamentoTx(tx, atual.id);

      if (precisaSubirVersao) {
        await tx.query(
          `UPDATE public.orcamento_tokens
           SET revogado_em = now(), revogado_por = $2
           WHERE orcamento_id = $1 AND revogado_em IS NULL AND versao_orcamento < $3`,
          [atual.id, ctx.userId, novaVersao],
        );
      }

      if (atual.status !== novoStatusEfetivo) {
        await tx.query(
          `INSERT INTO public.orcamento_historico_status
            (orcamento_id, status_anterior, status_novo, observacao, origem, usuario_id, usuario_nome)
           VALUES ($1, $2, $3, $4, 'usuario', $5, $6)`,
          [
            atual.id,
            atual.status,
            novoStatusEfetivo,
            novoStatusEfetivo === "aguardando_aprovacao"
              ? "Orçamento finalizado e enviado para aprovação."
              : "Status ajustado durante edição.",
            ctx.userId,
            ctx.nome,
          ],
        );
      }

      await tx.query(
        `INSERT INTO public.orcamento_historico_alteracoes
          (orcamento_id, versao, tipo_acao, campo_resumo, dados_anteriores, dados_novos, usuario_id, usuario_nome)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8)`,
        [
          atual.id,
          novaVersao,
          precisaSubirVersao ? "nova_versao" : "edicao",
          dados.resumo_alteracao?.trim() ||
            (precisaSubirVersao
              ? `Nova versão v${novaVersao} salva (total ${Number(atualizado.valor_total).toFixed(2)})`
              : `Orçamento atualizado (${totais.itens.length} item(ns), total R$ ${Number(atualizado.valor_total).toFixed(2)})`),
          JSON.stringify({
            titulo: atual.titulo,
            valor_total: atual.valor_total,
            versao: atual.versao,
            itens: itensAntRes.rows,
          }),
          JSON.stringify({
            titulo: atualizado.titulo,
            valor_total: atualizado.valor_total,
            versao: novaVersao,
            itens_count: totais.itens.length,
          }),
          ctx.userId,
          ctx.nome,
        ],
      );

      return atualizado || updRes.rows[0]!;
    }

    const criadoRes = await tx.query<OrcamentoRow>(
      `INSERT INTO public.orcamentos (
        empresa_id, versao, titulo, descricao, data_emissao, data_validade,
        responsavel_id, responsavel_nome, cliente_id, cliente_nome, cliente_documento,
        cliente_telefone, cliente_email, cliente_endereco,
        subtotal_produtos, subtotal_servicos, desconto_itens, desconto_geral_tipo,
        desconto_geral_valor, desconto_geral_calculado, taxas_adicionais, frete,
        valor_instalacao, valor_total, valor_entrada, saldo_restante, numero_parcelas, valor_parcela,
        condicao_comercial_modelo_id, forma_pagamento, prazo_entrega, prazo_execucao, garantia,
        condicoes_instalacao, observacoes_gerais, termos_condicoes, status, enviado_em, created_by, updated_by
      ) VALUES (
        $1, 1, $2, $3, $4, $5,
        $6, $7, $8, $9, $10,
        $11, $12, $13,
        $14, $15, $16, $17,
        $18, $19, $20, $21,
        $22, $23, $24, $25, $26, $27,
        $28, $29, $30, $31, $32,
        $33, $34, $35, $36, $37, $38, $38
      ) RETURNING *`,
      [
        ctx.empresaId,
        dados.titulo,
        dados.descricao?.trim() || null,
        dados.data_emissao,
        dados.data_validade,
        respId,
        respNome,
        clienteIdFinal,
        dados.cliente_nome,
        dados.cliente_documento?.trim() || null,
        dados.cliente_telefone?.trim() || null,
        dados.cliente_email?.trim() || null,
        dados.cliente_endereco?.trim() || null,
        totais.subtotal_produtos,
        totais.subtotal_servicos,
        totais.desconto_itens,
        totais.desconto_geral_tipo,
        totais.desconto_geral_valor,
        totais.desconto_geral_calculado,
        totais.taxas_adicionais,
        totais.frete,
        totais.valor_instalacao,
        totais.valor_total,
        totais.valor_entrada,
        totais.saldo_restante,
        totais.numero_parcelas,
        totais.valor_parcela,
        dados.condicao_comercial_modelo_id ?? null,
        dados.forma_pagamento,
        dados.prazo_entrega?.trim() || null,
        dados.prazo_execucao?.trim() || null,
        dados.garantia?.trim() || null,
        dados.condicoes_instalacao?.trim() || null,
        dados.observacoes_gerais?.trim() || null,
        dados.termos_condicoes?.trim() || null,
        novoStatusEfetivo,
        novoStatusEfetivo === "aguardando_aprovacao" ? new Date().toISOString() : null,
        ctx.userId,
      ],
    );
    const criado = criadoRes.rows[0]!;

    for (let idx = 0; idx < totais.itens.length; idx++) {
      const it = totais.itens[idx]!;
      await tx.query(
        `INSERT INTO public.orcamento_itens
          (orcamento_id, ordem, tipo, peca_id, servico_id, codigo, nome, descricao, unidade, quantidade, valor_unitario, desconto, valor_total)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [
          criado.id,
          idx,
          it.tipo,
          it.peca_id,
          it.servico_id,
          it.codigo,
          it.nome,
          it.descricao,
          it.unidade,
          it.quantidade,
          it.valor_unitario,
          it.desconto,
          it.valor_total,
        ],
      );
    }

    const recalculado = await recalcularTotaisOrcamentoTx(tx, criado.id);

    await tx.query(
      `INSERT INTO public.orcamento_historico_status
        (orcamento_id, status_anterior, status_novo, observacao, origem, usuario_id, usuario_nome)
       VALUES ($1, NULL, $2, $3, 'usuario', $4, $5)`,
      [
        criado.id,
        novoStatusEfetivo,
        novoStatusEfetivo === "rascunho"
          ? "Orçamento criado e salvo como rascunho."
          : "Orçamento criado e disponibilizado para aprovação.",
        ctx.userId,
        ctx.nome,
      ],
    );

    await tx.query(
      `INSERT INTO public.orcamento_historico_alteracoes
        (orcamento_id, versao, tipo_acao, campo_resumo, dados_novos, usuario_id, usuario_nome)
       VALUES ($1, 1, 'criacao', $2, $3::jsonb, $4, $5)`,
      [
        criado.id,
        `Orçamento ${recalculado.numero} criado com ${totais.itens.length} item(ns) · Total R$ ${Number(recalculado.valor_total).toFixed(2)}`,
        JSON.stringify({
          numero: recalculado.numero,
          valor_total: recalculado.valor_total,
          itens_count: totais.itens.length,
        }),
        ctx.userId,
        ctx.nome,
      ],
    );

    return recalculado;
  });
}

export async function obterOrcamentoDetalheDb(ctx: ContextoUsuario, orcamentoId: string) {
  await atualizarOrcamentosVencidosDb(ctx.empresaId);

  const [
    orc,
    itensRes,
    histAltRes,
    histStatusRes,
    aprovRes,
    tokensRes,
    empresa,
    venda,
    os,
    contasRes,
    equipeRes,
  ] = await Promise.all([
    dbOne<OrcamentoRow>(
      "SELECT * FROM public.orcamentos WHERE id = $1 AND empresa_id = $2 AND deleted_at IS NULL LIMIT 1",
      [orcamentoId, ctx.empresaId],
    ),
    dbQuery<OrcamentoItemRow>(
      "SELECT * FROM public.orcamento_itens WHERE orcamento_id = $1 ORDER BY ordem ASC, created_at ASC",
      [orcamentoId],
    ),
    dbQuery("SELECT * FROM public.orcamento_historico_alteracoes WHERE orcamento_id = $1 ORDER BY created_at DESC", [
      orcamentoId,
    ]),
    dbQuery("SELECT * FROM public.orcamento_historico_status WHERE orcamento_id = $1 ORDER BY created_at DESC", [
      orcamentoId,
    ]),
    dbQuery("SELECT * FROM public.orcamento_aprovacoes WHERE orcamento_id = $1 ORDER BY registrado_em DESC", [
      orcamentoId,
    ]),
    dbQuery(
      `SELECT id, orcamento_id, token, versao_orcamento, expira_em, revogado_em, ultimo_acesso_em, acessos_count, created_at
       FROM public.orcamento_tokens WHERE orcamento_id = $1 ORDER BY created_at DESC`,
      [orcamentoId],
    ),
    obterEmpresaConfigDb(ctx.empresaId),
    dbOne("SELECT * FROM public.vendas WHERE orcamento_id = $1 LIMIT 1", [orcamentoId]),
    dbOne(
      "SELECT id, numero, status, created_at, valor_pecas, valor_mao_obra FROM public.ordens_servico WHERE orcamento_id = $1 LIMIT 1",
      [orcamentoId],
    ),
    dbQuery("SELECT * FROM public.contas_receber WHERE orcamento_id = $1 ORDER BY parcela_numero ASC", [orcamentoId]),
    dbQuery<{ id: string; nome: string }>(
      "SELECT id, nome FROM public.users WHERE empresa_id = $1 AND ativo = true ORDER BY nome",
      [ctx.empresaId],
    ),
  ]);

  if (!orc) throw new Error("Orçamento não encontrado.");
  const permissoes = obterPermissoesOrcamento(ctx.papel, ctx.userId, orc);

  return {
    contextoUsuario: ctx,
    permissoes,
    empresa,
    orcamento: orc,
    itens: itensRes.rows,
    historicoAlteracoes: histAltRes.rows,
    historicoStatus: histStatusRes.rows,
    aprovacoes: aprovRes.rows,
    tokens: tokensRes.rows,
    vendaVinculada: venda,
    osVinculada: os,
    contasReceber: contasRes.rows,
    equipe: equipeRes.rows,
  };
}

export async function duplicarOrcamentoDb(
  ctx: ContextoUsuario,
  orcamentoId: string,
  modo: "copia" | "nova_versao",
) {
  return await dbTx(async (tx) => {
    const origRes = await tx.query<OrcamentoRow>(
      "SELECT * FROM public.orcamentos WHERE id = $1 AND empresa_id = $2 AND deleted_at IS NULL FOR UPDATE",
      [orcamentoId, ctx.empresaId],
    );
    const origem = origRes.rows[0];
    if (!origem) throw new Error("Orçamento de origem não encontrado.");

    if (modo === "nova_versao") {
      const perms = obterPermissoesOrcamento(ctx.papel, ctx.userId, origem);
      if (!perms.podeDuplicar) throw new Error("Sem permissão para criar nova versão.");
      if (origem.status === "convertido") {
        throw new Error("Orçamentos já convertidos não podem ser substituídos por nova versão; use Duplicar.");
      }
    }

    const itensOrigRes = await tx.query<OrcamentoItemRow>(
      "SELECT * FROM public.orcamento_itens WHERE orcamento_id = $1 ORDER BY ordem ASC",
      [origem.id],
    );

    const hojeIso = new Date().toISOString().slice(0, 10);
    const dtValidade = new Date();
    dtValidade.setDate(dtValidade.getDate() + 15);
    const validadeIso = dtValidade.toISOString().slice(0, 10);
    const novaVersao = modo === "nova_versao" ? origem.versao + 1 : 1;

    const insRes = await tx.query<OrcamentoRow>(
      `INSERT INTO public.orcamentos (
        empresa_id, versao, orcamento_origem_id, titulo, descricao, data_emissao, data_validade,
        responsavel_id, responsavel_nome, cliente_id, cliente_nome, cliente_documento,
        cliente_telefone, cliente_email, cliente_endereco,
        subtotal_produtos, subtotal_servicos, desconto_itens, desconto_geral_tipo,
        desconto_geral_valor, desconto_geral_calculado, taxas_adicionais, frete,
        valor_instalacao, valor_total, valor_entrada, saldo_restante, numero_parcelas, valor_parcela,
        condicao_comercial_modelo_id, forma_pagamento, prazo_entrega, prazo_execucao, garantia,
        condicoes_instalacao, observacoes_gerais, termos_condicoes, status, created_by, updated_by
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7,
        $8, $9, $10, $11, $12,
        $13, $14, $15,
        $16, $17, $18, $19,
        $20, $21, $22, $23,
        $24, $25, $26, $27, $28, $29,
        $30, $31, $32, $33, $34,
        $35, $36, $37, 'rascunho', $38, $38
      ) RETURNING *`,
      [
        origem.empresa_id,
        novaVersao,
        origem.id,
        modo === "nova_versao" ? origem.titulo : `${origem.titulo} (Cópia)`,
        origem.descricao,
        hojeIso,
        validadeIso,
        ctx.userId,
        ctx.nome,
        origem.cliente_id,
        origem.cliente_nome,
        origem.cliente_documento,
        origem.cliente_telefone,
        origem.cliente_email,
        origem.cliente_endereco,
        origem.subtotal_produtos,
        origem.subtotal_servicos,
        origem.desconto_itens,
        origem.desconto_geral_tipo,
        origem.desconto_geral_valor,
        origem.desconto_geral_calculado,
        origem.taxas_adicionais,
        origem.frete,
        origem.valor_instalacao,
        origem.valor_total,
        origem.valor_entrada,
        origem.saldo_restante,
        origem.numero_parcelas,
        origem.valor_parcela,
        origem.condicao_comercial_modelo_id,
        origem.forma_pagamento,
        origem.prazo_entrega,
        origem.prazo_execucao,
        origem.garantia,
        origem.condicoes_instalacao,
        origem.observacoes_gerais,
        origem.termos_condicoes,
        ctx.userId,
      ],
    );
    const novo = insRes.rows[0]!;

    for (let idx = 0; idx < itensOrigRes.rows.length; idx++) {
      const it = itensOrigRes.rows[idx]!;
      await tx.query(
        `INSERT INTO public.orcamento_itens
          (orcamento_id, ordem, tipo, peca_id, servico_id, codigo, nome, descricao, unidade, quantidade, valor_unitario, desconto, valor_total)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [
          novo.id,
          idx,
          it.tipo,
          it.peca_id,
          it.servico_id,
          it.codigo,
          it.nome,
          it.descricao,
          it.unidade,
          it.quantidade,
          it.valor_unitario,
          it.desconto,
          it.valor_total,
        ],
      );
    }

    const recalculado = await recalcularTotaisOrcamentoTx(tx, novo.id);

    if (modo === "nova_versao") {
      await tx.query(
        "UPDATE public.orcamentos SET substituido_por_id = $2, updated_by = $3 WHERE id = $1",
        [origem.id, novo.id, ctx.userId],
      );
      await tx.query(
        "UPDATE public.orcamento_tokens SET revogado_em = now(), revogado_por = $2 WHERE orcamento_id = $1 AND revogado_em IS NULL",
        [origem.id, ctx.userId],
      );
      await tx.query(
        `INSERT INTO public.orcamento_historico_alteracoes
          (orcamento_id, versao, tipo_acao, campo_resumo, dados_novos, usuario_id, usuario_nome)
         VALUES ($1, $2, 'substituido', $3, $4::jsonb, $5, $6)`,
        [
          origem.id,
          origem.versao,
          `Substituído pela nova versão no orçamento ${recalculado.numero} (v${novaVersao})`,
          JSON.stringify({ substituido_por_id: novo.id, novo_numero: recalculado.numero }),
          ctx.userId,
          ctx.nome,
        ],
      );
    }

    await tx.query(
      `INSERT INTO public.orcamento_historico_status
        (orcamento_id, status_anterior, status_novo, observacao, origem, usuario_id, usuario_nome)
       VALUES ($1, NULL, 'rascunho', $2, 'usuario', $3, $4)`,
      [
        novo.id,
        modo === "nova_versao"
          ? `Nova versão v${novaVersao} gerada a partir de ${origem.numero}.`
          : `Duplicado a partir de ${origem.numero}.`,
        ctx.userId,
        ctx.nome,
      ],
    );

    await tx.query(
      `INSERT INTO public.orcamento_historico_alteracoes
        (orcamento_id, versao, tipo_acao, campo_resumo, usuario_id, usuario_nome)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        novo.id,
        novaVersao,
        modo === "nova_versao" ? "nova_versao" : "duplicacao",
        modo === "nova_versao"
          ? `Nova versão v${novaVersao} criada a partir de ${origem.numero}`
          : `Criado por duplicação de ${origem.numero}`,
        ctx.userId,
        ctx.nome,
      ],
    );

    return recalculado;
  });
}

export async function alterarStatusOrcamentoDb(
  ctx: ContextoUsuario,
  params: {
    orcamentoId: string;
    novoStatus: "aguardando_aprovacao" | "aprovado" | "recusado" | "cancelado";
    observacao?: string | undefined;
    identificacaoCliente?: string | undefined;
  },
) {
  return await dbTx(async (tx) => {
    const atualRes = await tx.query<OrcamentoRow>(
      "SELECT * FROM public.orcamentos WHERE id = $1 AND empresa_id = $2 AND deleted_at IS NULL FOR UPDATE",
      [params.orcamentoId, ctx.empresaId],
    );
    const atual = atualRes.rows[0];
    if (!atual) throw new Error("Orçamento não encontrado.");

    const perms = obterPermissoesOrcamento(ctx.papel, ctx.userId, atual);
    if (atual.substituido_por_id) throw new Error("Este orçamento foi substituído por uma nova versão.");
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
    if (params.novoStatus === "aguardando_aprovacao" && !perms.podeEditar && ctx.papel === "tecnico") {
      throw new Error("Você não tem permissão para enviar este orçamento.");
    }

    const agora = new Date().toISOString();
    const hojeIso = agora.slice(0, 10);
    if (params.novoStatus === "aprovado" && atual.data_validade < hojeIso) {
      throw new Error("Não é possível aprovar um orçamento com data de validade vencida.");
    }

    const upd = await tx.query<OrcamentoRow>(
      `UPDATE public.orcamentos
       SET status = $2::public.orcamento_status,
           updated_by = $3,
           enviado_em = CASE WHEN $2::text = 'aguardando_aprovacao' AND enviado_em IS NULL THEN $4::timestamptz ELSE enviado_em END,
           aprovado_em = CASE WHEN $2::text = 'aprovado' THEN $4::timestamptz ELSE aprovado_em END,
           recusado_em = CASE WHEN $2::text = 'recusado' THEN $4::timestamptz ELSE recusado_em END,
           cancelado_em = CASE WHEN $2::text = 'cancelado' THEN $4::timestamptz ELSE cancelado_em END
       WHERE id = $1
       RETURNING *`,
      [atual.id, params.novoStatus, ctx.userId, agora],
    );

    if (params.novoStatus === "cancelado") {
      await tx.query(
        "UPDATE public.orcamento_tokens SET revogado_em = $2::timestamptz, revogado_por = $3 WHERE orcamento_id = $1 AND revogado_em IS NULL",
        [atual.id, agora, ctx.userId],
      );
    }

    if (params.novoStatus === "aprovado" || params.novoStatus === "recusado") {
      await tx.query(
        `INSERT INTO public.orcamento_aprovacoes
          (orcamento_id, versao_orcamento, decisao, cliente_identificacao, cliente_documento, observacoes, origem, registrado_por)
         VALUES ($1, $2, $3, $4, $5, $6, 'manual_interno', $7)`,
        [
          atual.id,
          atual.versao,
          params.novoStatus,
          params.identificacaoCliente?.trim() || atual.cliente_nome,
          atual.cliente_documento,
          params.observacao?.trim() || null,
          ctx.userId,
        ],
      );
    }

    await tx.query(
      `INSERT INTO public.orcamento_historico_status
        (orcamento_id, status_anterior, status_novo, observacao, origem, usuario_id, usuario_nome)
       VALUES ($1, $2, $3, $4, 'usuario', $5, $6)`,
      [atual.id, atual.status, params.novoStatus, params.observacao?.trim() || null, ctx.userId, ctx.nome],
    );

    await tx.query(
      `INSERT INTO public.orcamento_historico_alteracoes
        (orcamento_id, versao, tipo_acao, campo_resumo, dados_anteriores, dados_novos, usuario_id, usuario_nome)
       VALUES ($1, $2, 'status', $3, $4::jsonb, $5::jsonb, $6, $7)`,
      [
        atual.id,
        atual.versao,
        `Status alterado de "${atual.status}" para "${params.novoStatus}"`,
        JSON.stringify({ status: atual.status }),
        JSON.stringify({ status: params.novoStatus, observacao: params.observacao?.trim() || null }),
        ctx.userId,
        ctx.nome,
      ],
    );

    return upd.rows[0]!;
  });
}

export async function gerarTokenCompartilhamentoDb(
  ctx: ContextoUsuario,
  params: { orcamentoId: string; diasValidade?: number; revogarAnteriores?: boolean },
) {
  return await dbTx(async (tx) => {
    const orcRes = await tx.query<OrcamentoRow>(
      "SELECT * FROM public.orcamentos WHERE id = $1 AND empresa_id = $2 AND deleted_at IS NULL FOR UPDATE",
      [params.orcamentoId, ctx.empresaId],
    );
    const orc = orcRes.rows[0];
    if (!orc) throw new Error("Orçamento não encontrado.");

    const perms = obterPermissoesOrcamento(ctx.papel, ctx.userId, orc);
    if (!perms.podeGerarLink) {
      throw new Error("Não é permitido gerar link para este orçamento.");
    }

    if (params.revogarAnteriores) {
      await tx.query(
        "UPDATE public.orcamento_tokens SET revogado_em = now(), revogado_por = $2 WHERE orcamento_id = $1 AND revogado_em IS NULL",
        [orc.id, ctx.userId],
      );
    }

    if (orc.status === "rascunho") {
      await tx.query(
        `UPDATE public.orcamentos
         SET status = 'aguardando_aprovacao',
             enviado_em = COALESCE(enviado_em, now()),
             updated_by = $2
         WHERE id = $1`,
        [orc.id, ctx.userId],
      );
      await tx.query(
        `INSERT INTO public.orcamento_historico_status
          (orcamento_id, status_anterior, status_novo, observacao, origem, usuario_id, usuario_nome)
         VALUES ($1, 'rascunho', 'aguardando_aprovacao', 'Link público de compartilhamento gerado para o cliente.', 'usuario', $2, $3)`,
        [orc.id, ctx.userId, ctx.nome],
      );
    }

    const token = crypto.randomBytes(24).toString("base64url");
    const tokenHash = sha256Hex(token);
    const dias = Math.min(90, Math.max(1, params.diasValidade ?? 15));
    const expira = new Date();
    expira.setDate(expira.getDate() + dias);

    const tokRes = await tx.query(
      `INSERT INTO public.orcamento_tokens
        (orcamento_id, token, token_hash, versao_orcamento, expira_em, criado_por)
       VALUES ($1, $2, $3, $4, $5::timestamptz, $6)
       RETURNING *`,
      [orc.id, token, tokenHash, orc.versao, expira.toISOString(), ctx.userId],
    );

    await tx.query(
      `INSERT INTO public.orcamento_historico_alteracoes
        (orcamento_id, versao, tipo_acao, campo_resumo, usuario_id, usuario_nome)
       VALUES ($1, $2, 'compartilhamento', $3, $4, $5)`,
      [orc.id, orc.versao, `Link público v${orc.versao} gerado (válido por ${dias} dia(s))`, ctx.userId, ctx.nome],
    );

    return tokRes.rows[0]!;
  });
}

export async function revogarTokenCompartilhamentoDb(ctx: ContextoUsuario, tokenId: string) {
  return await dbTx(async (tx) => {
    const tok = await tx.query<{ id: string; orcamento_id: string }>(
      `SELECT t.id, t.orcamento_id
       FROM public.orcamento_tokens t
       JOIN public.orcamentos o ON o.id = t.orcamento_id
       WHERE t.id = $1 AND o.empresa_id = $2
       LIMIT 1`,
      [tokenId, ctx.empresaId],
    );
    const row = tok.rows[0];
    if (!row) throw new Error("Token não encontrado.");

    await tx.query(
      "UPDATE public.orcamento_tokens SET revogado_em = now(), revogado_por = $2 WHERE id = $1",
      [tokenId, ctx.userId],
    );
    await tx.query(
      `INSERT INTO public.orcamento_historico_alteracoes
        (orcamento_id, versao, tipo_acao, campo_resumo, usuario_id, usuario_nome)
       VALUES ($1, 1, 'revogacao_link', 'Link público de compartilhamento revogado manualmente', $2, $3)`,
      [row.orcamento_id, ctx.userId, ctx.nome],
    );
    return { ok: true };
  });
}

export async function converterOrcamentoEmOsDb(
  ctx: ContextoUsuario,
  params: {
    orcamentoId: string;
    tecnicoId?: string | null;
    aparelho?: string | null;
    statusInicial?: OsStatus;
    gerarContasReceber?: boolean;
  },
) {
  return await dbTx(async (tx) => {
    const orcRes = await tx.query<OrcamentoRow>(
      "SELECT * FROM public.orcamentos WHERE id = $1 AND empresa_id = $2 AND deleted_at IS NULL FOR UPDATE",
      [params.orcamentoId, ctx.empresaId],
    );
    const orc = orcRes.rows[0];
    if (!orc) throw new Error("Orçamento não encontrado.");

    const perms = obterPermissoesOrcamento(ctx.papel, ctx.userId, orc);
    if (!perms.podeConverterOS) {
      throw new Error("Este orçamento não pode ser convertido em Ordem de Serviço no estado atual.");
    }
    if (orc.convertido_os_id) throw new Error("Este orçamento já foi convertido em Ordem de Serviço.");
    if (orc.status !== "aprovado") {
      throw new Error(`Somente orçamentos aprovados podem ser convertidos em Ordem de Serviço (status atual: ${orc.status}).`);
    }

    let clienteId = orc.cliente_id;
    if (!clienteId) {
      const cliIns = await tx.query<{ id: string }>(
        `INSERT INTO public.clientes (empresa_id, nome, telefone, email, documento, endereco, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id`,
        [
          ctx.empresaId,
          orc.cliente_nome,
          orc.cliente_telefone || "",
          orc.cliente_email || null,
          orc.cliente_documento || null,
          orc.cliente_endereco || null,
          ctx.userId,
        ],
      );
      clienteId = cliIns.rows[0]!.id;
    }

    const itensRes = await tx.query<OrcamentoItemRow>(
      "SELECT * FROM public.orcamento_itens WHERE orcamento_id = $1 ORDER BY ordem ASC",
      [orc.id],
    );

    let valorPecas = Math.max(
      0,
      Math.round(
        itensRes.rows
          .filter((i) => i.tipo === "produto")
          .reduce((acc, i) => acc + Number(i.valor_total || 0), 0) * 100,
      ) / 100,
    );
    if (valorPecas > Number(orc.valor_total)) {
      valorPecas = Number(orc.valor_total);
    }
    const valorServicos = Math.max(0, Math.round((Number(orc.valor_total) - valorPecas) * 100) / 100);

    const resumoItens = itensRes.rows
      .map(
        (i) =>
          `- [${i.tipo.toUpperCase()}] ${i.nome} (Qtd: ${Number(i.quantidade)} x R$ ${Number(i.valor_unitario).toFixed(2)})`,
      )
      .join("\n");

    const diagText = [`Gerado a partir do Orçamento ${orc.numero} (v${orc.versao}):`, resumoItens, orc.observacoes_gerais]
      .filter(Boolean)
      .join("\n\n")
      .slice(0, 1000);

    const prazoDate = new Date();
    prazoDate.setDate(prazoDate.getDate() + 3);

    const osRes = await tx.query<{ id: string; numero: string; status: OsStatus }>(
      `INSERT INTO public.ordens_servico
        (empresa_id, cliente_id, orcamento_id, aparelho, defeito_relatado, diagnostico,
         valor_pecas, valor_mao_obra, prazo, tecnico_id, status, garantia_dias, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 90, $12)
       RETURNING id, numero, status`,
      [
        ctx.empresaId,
        clienteId,
        orc.id,
        params.aparelho?.trim().slice(0, 60) || orc.titulo.slice(0, 60),
        orc.descricao?.trim() || orc.titulo,
        diagText,
        valorPecas,
        valorServicos,
        prazoDate.toISOString().slice(0, 10),
        params.tecnicoId ?? orc.responsavel_id ?? null,
        params.statusInicial ?? "em_reparo",
        ctx.userId,
      ],
    );
    const os = osRes.rows[0]!;

    await tx.query(
      `INSERT INTO public.os_historico (os_id, status, observacao, usuario_id, usuario_nome)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        os.id,
        os.status,
        `OS criada automaticamente pela conversão do orçamento aprovado ${orc.numero}.`,
        ctx.userId,
        ctx.nome,
      ],
    );

    if (params.gerarContasReceber && Number(orc.valor_total) > 0 && perms.podeConverterVenda) {
      const venc = new Date();
      venc.setDate(venc.getDate() + 7);
      await tx.query(
        `INSERT INTO public.contas_receber
          (empresa_id, orcamento_id, os_id, cliente_id, cliente_nome, descricao,
           parcela_numero, total_parcelas, valor, valor_pago, data_vencimento, forma_pagamento, status, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, 1, 1, $7, 0, $8, $9, 'pendente', $10)`,
        [
          ctx.empresaId,
          orc.id,
          os.id,
          clienteId,
          orc.cliente_nome,
          `OS ${os.numero} (Orçamento ${orc.numero})`,
          orc.valor_total,
          venc.toISOString().slice(0, 10),
          orc.forma_pagamento,
          ctx.userId,
        ],
      );
    }

    await tx.query(
      `UPDATE public.orcamentos
       SET status = 'convertido',
           convertido_em = now(),
           convertido_os_id = $2,
           cliente_id = $3,
           updated_by = $4
       WHERE id = $1`,
      [orc.id, os.id, clienteId, ctx.userId],
    );

    await tx.query(
      `INSERT INTO public.orcamento_historico_status
        (orcamento_id, status_anterior, status_novo, observacao, origem, usuario_id, usuario_nome)
       VALUES ($1, 'aprovado', 'convertido', $2, 'usuario', $3, $4)`,
      [orc.id, `Convertido na OS ${os.numero}.`, ctx.userId, ctx.nome],
    );

    await tx.query(
      `INSERT INTO public.orcamento_historico_alteracoes
        (orcamento_id, versao, tipo_acao, campo_resumo, dados_novos, usuario_id, usuario_nome)
       VALUES ($1, $2, 'conversao_os', $3, $4::jsonb, $5, $6)`,
      [
        orc.id,
        orc.versao,
        `Orçamento convertido na Ordem de Serviço ${os.numero}`,
        JSON.stringify({ os_id: os.id, os_numero: os.numero, gerar_contas_receber: Boolean(params.gerarContasReceber) }),
        ctx.userId,
        ctx.nome,
      ],
    );

    return { ok: true, os_id: os.id, os_numero: os.numero };
  });
}

export async function converterOrcamentoEmVendaDb(
  ctx: ContextoUsuario,
  params: {
    orcamentoId: string;
    gerarContasReceber?: boolean;
    marcarEntradaPaga?: boolean;
    baixarEstoque?: boolean;
  },
) {
  if (ctx.papel !== "admin" && ctx.papel !== "atendente") {
    throw new Error("Apenas Administradores ou Atendentes podem converter orçamentos aprovados em venda.");
  }

  return await dbTx(async (tx) => {
    const orcRes = await tx.query<OrcamentoRow>(
      "SELECT * FROM public.orcamentos WHERE id = $1 AND empresa_id = $2 AND deleted_at IS NULL FOR UPDATE",
      [params.orcamentoId, ctx.empresaId],
    );
    const orc = orcRes.rows[0];
    if (!orc) throw new Error("Orçamento não encontrado.");
    if (orc.convertido_venda_id) throw new Error("Este orçamento já foi convertido em venda.");
    if (orc.status !== "aprovado") {
      throw new Error(`Somente orçamentos aprovados podem ser convertidos em venda (status atual: ${orc.status}).`);
    }

    const itensRes = await tx.query<OrcamentoItemRow>(
      "SELECT * FROM public.orcamento_itens WHERE orcamento_id = $1 ORDER BY ordem ASC",
      [orc.id],
    );

    const baixarEstoque = params.baixarEstoque ?? true;
    if (baixarEstoque) {
      for (const item of itensRes.rows) {
        if (item.tipo === "produto" && item.peca_id) {
          const pecaRes = await tx.query<{ id: string; nome: string; quantidade: number }>(
            "SELECT id, nome, quantidade FROM public.pecas WHERE id = $1 FOR UPDATE",
            [item.peca_id],
          );
          const peca = pecaRes.rows[0];
          if (peca) {
            const reqQtd = Math.ceil(Number(item.quantidade));
            if (peca.quantidade < reqQtd) {
              throw new Error(
                `Estoque insuficiente para "${peca.nome}" (disponível: ${peca.quantidade}, necessário: ${reqQtd}).`,
              );
            }
            await tx.query("UPDATE public.pecas SET quantidade = quantidade - $2 WHERE id = $1", [
              peca.id,
              reqQtd,
            ]);
          }
        }
      }
    }

    const descTotal = Math.round((Number(orc.desconto_itens) + Number(orc.desconto_geral_calculado)) * 100) / 100;
    const acrescimos =
      Math.round((Number(orc.taxas_adicionais) + Number(orc.frete) + Number(orc.valor_instalacao)) * 100) / 100;
    const statusVenda = params.marcarEntradaPaga && Number(orc.saldo_restante) === 0 ? "concluida" : "pendente";

    const vendaRes = await tx.query<{ id: string; numero: string }>(
      `INSERT INTO public.vendas
        (empresa_id, orcamento_id, cliente_id, cliente_nome, vendedor_id, vendedor_nome,
         valor_produtos, valor_servicos, desconto, taxas_frete_instalacao, valor_total,
         forma_pagamento, status, estoque_baixado, observacoes, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
       RETURNING id, numero`,
      [
        ctx.empresaId,
        orc.id,
        orc.cliente_id,
        orc.cliente_nome,
        orc.responsavel_id,
        orc.responsavel_nome,
        orc.subtotal_produtos,
        orc.subtotal_servicos,
        descTotal,
        acrescimos,
        orc.valor_total,
        orc.forma_pagamento,
        statusVenda,
        baixarEstoque,
        `Convertido a partir do orçamento ${orc.numero} (v${orc.versao}).`,
        ctx.userId,
      ],
    );
    const venda = vendaRes.rows[0]!;

    for (const it of itensRes.rows) {
      await tx.query(
        `INSERT INTO public.venda_itens
          (venda_id, tipo, peca_id, codigo, nome, quantidade, valor_unitario, desconto, valor_total)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [venda.id, it.tipo, it.peca_id, it.codigo, it.nome, it.quantidade, it.valor_unitario, it.desconto, it.valor_total],
      );
    }

    const gerarContas = params.gerarContasReceber ?? true;
    const marcarEntrada = params.marcarEntradaPaga ?? false;

    if (gerarContas && Number(orc.valor_total) > 0) {
      const hojeIso = new Date().toISOString().slice(0, 10);
      if (Number(orc.valor_entrada) > 0) {
        await tx.query(
          `INSERT INTO public.contas_receber
            (empresa_id, orcamento_id, venda_id, cliente_id, cliente_nome, descricao,
             parcela_numero, total_parcelas, valor, valor_pago, data_vencimento, data_pagamento, forma_pagamento, status, created_by)
           VALUES ($1,$2,$3,$4,$5,$6,1,1,$7,$8,$9,$10,$11,$12,$13)`,
          [
            ctx.empresaId,
            orc.id,
            venda.id,
            orc.cliente_id,
            orc.cliente_nome,
            `Entrada — ${orc.numero} (${venda.numero})`,
            orc.valor_entrada,
            marcarEntrada ? orc.valor_entrada : 0,
            hojeIso,
            marcarEntrada ? new Date().toISOString() : null,
            orc.forma_pagamento,
            marcarEntrada ? "pago" : "pendente",
            ctx.userId,
          ],
        );
      }

      if (Number(orc.saldo_restante) > 0) {
        const parcelas = Math.max(1, Number(orc.numero_parcelas || 1));
        const restanteCents = Math.round(Number(orc.saldo_restante) * 100);
        const baseCents = Math.floor(restanteCents / parcelas);
        const sobraCents = restanteCents - baseCents * parcelas;

        for (let i = 1; i <= parcelas; i++) {
          const valorParc = (baseCents + (i === 1 ? sobraCents : 0)) / 100;
          const dtVenc = new Date();
          dtVenc.setDate(dtVenc.getDate() + (Number(orc.valor_entrada) > 0 ? i * 30 : (i - 1) * 30));
          const pagarAutomatico = Number(orc.valor_entrada) === 0 && parcelas === 1 && marcarEntrada;

          await tx.query(
            `INSERT INTO public.contas_receber
              (empresa_id, orcamento_id, venda_id, cliente_id, cliente_nome, descricao,
               parcela_numero, total_parcelas, valor, valor_pago, data_vencimento, data_pagamento, forma_pagamento, status, created_by)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
            [
              ctx.empresaId,
              orc.id,
              venda.id,
              orc.cliente_id,
              orc.cliente_nome,
              `Parcela ${i}/${parcelas} — ${orc.numero} (${venda.numero})`,
              i,
              parcelas,
              valorParc,
              pagarAutomatico ? valorParc : 0,
              dtVenc.toISOString().slice(0, 10),
              pagarAutomatico ? new Date().toISOString() : null,
              orc.forma_pagamento,
              pagarAutomatico ? "pago" : "pendente",
              ctx.userId,
            ],
          );
        }
      }
    }

    await tx.query(
      `UPDATE public.orcamentos
       SET status = 'convertido',
           convertido_em = now(),
           convertido_venda_id = $2,
           updated_by = $3
       WHERE id = $1`,
      [orc.id, venda.id, ctx.userId],
    );

    await tx.query(
      `INSERT INTO public.orcamento_historico_status
        (orcamento_id, status_anterior, status_novo, observacao, origem, usuario_id, usuario_nome)
       VALUES ($1, 'aprovado', 'convertido', $2, 'usuario', $3, $4)`,
      [orc.id, `Convertido na venda ${venda.numero}.`, ctx.userId, ctx.nome],
    );

    await tx.query(
      `INSERT INTO public.orcamento_historico_alteracoes
        (orcamento_id, versao, tipo_acao, campo_resumo, dados_novos, usuario_id, usuario_nome)
       VALUES ($1, $2, 'conversao_venda', $3, $4::jsonb, $5, $6)`,
      [
        orc.id,
        orc.versao,
        `Orçamento convertido na venda ${venda.numero}`,
        JSON.stringify({
          venda_id: venda.id,
          venda_numero: venda.numero,
          gerou_contas_receber: gerarContas,
          baixou_estoque: baixarEstoque,
        }),
        ctx.userId,
        ctx.nome,
      ],
    );

    return { ok: true, venda_id: venda.id, venda_numero: venda.numero };
  });
}

export async function excluirOrcamentoDb(ctx: ContextoUsuario, orcamentoId: string) {
  if (ctx.papel !== "admin") {
    throw new Error("Apenas administradores podem excluir orçamentos.");
  }
  return await dbTx(async (tx) => {
    const res = await tx.query<OrcamentoRow>(
      "SELECT * FROM public.orcamentos WHERE id = $1 AND empresa_id = $2 AND deleted_at IS NULL FOR UPDATE",
      [orcamentoId, ctx.empresaId],
    );
    const orc = res.rows[0];
    if (!orc) throw new Error("Orçamento não encontrado ou já excluído.");
    if (orc.status === "convertido") {
      throw new Error("Orçamentos já convertidos em venda ou OS não podem ser excluídos.");
    }

    await tx.query(
      "UPDATE public.orcamentos SET deleted_at = now(), deleted_by = $2, updated_by = $2 WHERE id = $1",
      [orc.id, ctx.userId],
    );
    await tx.query(
      `UPDATE public.orcamento_tokens
       SET revogado_em = COALESCE(revogado_em, now()),
           revogado_por = COALESCE(revogado_por, $2)
       WHERE orcamento_id = $1`,
      [orc.id, ctx.userId],
    );
    await tx.query(
      `INSERT INTO public.orcamento_historico_alteracoes
        (orcamento_id, versao, tipo_acao, campo_resumo, dados_anteriores, usuario_id, usuario_nome)
       VALUES ($1, $2, 'exclusao_logica', $3, $4::jsonb, $5, $6)`,
      [
        orc.id,
        orc.versao,
        `Orçamento excluído logicamente (${orc.numero})`,
        JSON.stringify({ status: orc.status, valor_total: orc.valor_total }),
        ctx.userId,
        ctx.nome,
      ],
    );
    return { ok: true, id: orc.id, numero: orc.numero };
  });
}

export async function salvarModeloCondicaoDb(ctx: ContextoUsuario, rawInput: CondicaoComercialModeloInput) {
  if (ctx.papel !== "admin" && ctx.papel !== "atendente") {
    throw new Error("Sem permissão para gerenciar modelos de condições comerciais.");
  }
  const dados = condicaoComercialModeloSchema.parse(rawInput);

  return await dbTx(async (tx) => {
    if (dados.padrao) {
      await tx.query("UPDATE public.orcamento_condicoes_modelos SET padrao = false WHERE empresa_id = $1", [
        ctx.empresaId,
      ]);
    }
    if (dados.id) {
      const upd = await tx.query<ModeloRow>(
        `UPDATE public.orcamento_condicoes_modelos
         SET nome = $2, forma_pagamento = $3, numero_parcelas = $4, prazo_entrega = $5,
             prazo_execucao = $6, garantia = $7, condicoes_instalacao = $8,
             observacoes_gerais = $9, termos_condicoes = $10, padrao = $11
         WHERE id = $1 AND empresa_id = $12
         RETURNING *`,
        [
          dados.id,
          dados.nome,
          dados.forma_pagamento,
          dados.numero_parcelas,
          dados.prazo_entrega?.trim() || null,
          dados.prazo_execucao?.trim() || null,
          dados.garantia?.trim() || null,
          dados.condicoes_instalacao?.trim() || null,
          dados.observacoes_gerais?.trim() || null,
          dados.termos_condicoes?.trim() || null,
          dados.padrao,
          ctx.empresaId,
        ],
      );
      if (!upd.rows[0]) throw new Error("Modelo não encontrado.");
      return upd.rows[0];
    }

    const ins = await tx.query<ModeloRow>(
      `INSERT INTO public.orcamento_condicoes_modelos
        (empresa_id, nome, forma_pagamento, numero_parcelas, prazo_entrega, prazo_execucao,
         garantia, condicoes_instalacao, observacoes_gerais, termos_condicoes, padrao, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       RETURNING *`,
      [
        ctx.empresaId,
        dados.nome,
        dados.forma_pagamento,
        dados.numero_parcelas,
        dados.prazo_entrega?.trim() || null,
        dados.prazo_execucao?.trim() || null,
        dados.garantia?.trim() || null,
        dados.condicoes_instalacao?.trim() || null,
        dados.observacoes_gerais?.trim() || null,
        dados.termos_condicoes?.trim() || null,
        dados.padrao,
        ctx.userId,
      ],
    );
    return ins.rows[0]!;
  });
}

export async function excluirModeloCondicaoDb(ctx: ContextoUsuario, modeloId: string) {
  if (ctx.papel !== "admin" && ctx.papel !== "atendente") {
    throw new Error("Sem permissão para excluir modelos de condições comerciais.");
  }
  await dbQuery(
    "DELETE FROM public.orcamento_condicoes_modelos WHERE id = $1 AND empresa_id = $2",
    [modeloId, ctx.empresaId],
  );
  return { ok: true };
}

export async function cadastrarServicoCatalogoDb(
  ctx: ContextoUsuario,
  params: {
    nome: string;
    codigo?: string | null | undefined;
    descricao?: string | null | undefined;
    unidade?: string | undefined;
    valor_padrao: number;
    garantia_padrao?: string | null | undefined;
  },
) {
  const res = await dbOne<ServicoRow>(
    `INSERT INTO public.servicos_catalogo
      (empresa_id, nome, codigo, descricao, unidade, valor_padrao, garantia_padrao, ativo)
     VALUES ($1, $2, $3, $4, $5, $6, $7, true)
     RETURNING *`,
    [
      ctx.empresaId,
      params.nome.trim(),
      params.codigo?.trim() || null,
      params.descricao?.trim() || null,
      params.unidade?.trim() || "SERV",
      Math.max(0, Number(params.valor_padrao || 0)),
      params.garantia_padrao?.trim() || null,
    ],
  );
  return res!;
}

export async function marcarNotificacaoOrcamentoLidaDb(ctx: ContextoUsuario, notificacaoId?: string) {
  if (notificacaoId) {
    await dbQuery(
      "UPDATE public.orcamento_notificacoes SET lida = true, lida_em = now() WHERE id = $1 AND empresa_id = $2",
      [notificacaoId, ctx.empresaId],
    );
  } else {
    await dbQuery(
      `UPDATE public.orcamento_notificacoes
       SET lida = true, lida_em = now()
       WHERE empresa_id = $1 AND lida = false
         AND (usuario_destino_id IS NULL OR usuario_destino_id = $2 OR $3 = 'admin')`,
      [ctx.empresaId, ctx.userId, ctx.papel],
    );
  }
  return { ok: true };
}

export async function contarNotificacoesNaoLidasDb(ctx: ContextoUsuario): Promise<number> {
  const row = await dbOne<{ total: number }>(
    `SELECT count(*)::int AS total
     FROM public.orcamento_notificacoes
     WHERE empresa_id = $1
       AND lida = false
       AND (usuario_destino_id IS NULL OR usuario_destino_id = $2 OR $3 = 'admin')`,
    [ctx.empresaId, ctx.userId, ctx.papel],
  );
  return row?.total ?? 0;
}

export async function obterOrcamentoPublicoDb(token: string): Promise<OrcamentoPublicoResponse> {
  if (!token || token.trim().length < 16) {
    return { ok: false, erro: "Link de orçamento inválido." };
  }
  const hash = sha256Hex(token.trim());

  return await dbTx(async (tx) => {
    const tokRes = await tx.query<{
      id: string;
      orcamento_id: string;
      versao_orcamento: number;
      expira_em: string;
      revogado_em: string | null;
    }>("SELECT * FROM public.orcamento_tokens WHERE token_hash = $1 LIMIT 1", [hash]);
    const tok = tokRes.rows[0];
    if (!tok) return { ok: false, erro: "Link de orçamento não encontrado ou inválido." };
    if (tok.revogado_em) return { ok: false, erro: "Este link de compartilhamento foi revogado." };
    if (new Date(tok.expira_em) < new Date()) {
      return { ok: false, erro: "Este link de compartilhamento expirou. Solicite um novo link à equipe." };
    }

    const orcRes = await tx.query<OrcamentoRow>(
      "SELECT * FROM public.orcamentos WHERE id = $1 LIMIT 1",
      [tok.orcamento_id],
    );
    const orc = orcRes.rows[0];
    if (!orc || orc.deleted_at) {
      return { ok: false, erro: "Orçamento não encontrado ou removido." };
    }

    const hojeIso = new Date().toISOString().slice(0, 10);
    if ((orc.status === "rascunho" || orc.status === "aguardando_aprovacao") && orc.data_validade < hojeIso) {
      await tx.query("UPDATE public.orcamentos SET status = 'vencido' WHERE id = $1", [orc.id]);
      await tx.query(
        `INSERT INTO public.orcamento_historico_status
          (orcamento_id, status_anterior, status_novo, observacao, origem, usuario_nome)
         VALUES ($1, $2, 'vencido', 'Orçamento vencido ao ser acessado pelo cliente.', 'sistema', 'Sistema')`,
        [orc.id, orc.status],
      );
      orc.status = "vencido";
    }

    await tx.query(
      "UPDATE public.orcamento_tokens SET ultimo_acesso_em = now(), acessos_count = acessos_count + 1 WHERE id = $1",
      [tok.id],
    );

    let motivoBloqueio: string | null = null;
    if (orc.substituido_por_id || orc.versao !== tok.versao_orcamento) {
      motivoBloqueio = "Este orçamento foi substituído por uma nova versão. Solicite o link atualizado.";
    } else if (orc.status === "cancelado") {
      motivoBloqueio = "Este orçamento foi cancelado pela empresa e não pode mais ser aprovado.";
    } else if (orc.status === "vencido") {
      motivoBloqueio = "Este orçamento está vencido. Solicite uma revalidação à equipe.";
    }

    const [empresa, itensRes, aprovRes] = await Promise.all([
      obterEmpresaConfigDb(orc.empresa_id, tx),
      tx.query<OrcamentoPublicoItemDto>(
        `SELECT id, ordem, tipo, codigo, nome, descricao, unidade, quantidade, valor_unitario, desconto, valor_total
         FROM public.orcamento_itens
         WHERE orcamento_id = $1
         ORDER BY ordem ASC, created_at ASC`,
        [orc.id],
      ),
      tx.query<OrcamentoPublicoAprovacaoDto>(
        `SELECT id, versao_orcamento, decisao, cliente_identificacao, cliente_documento, observacoes, assinatura_data_url, registrado_em
         FROM public.orcamento_aprovacoes
         WHERE orcamento_id = $1
         ORDER BY registrado_em DESC
         LIMIT 1`,
        [orc.id],
      ),
    ]);

    const empDto: OrcamentoPublicoEmpresaDto = {
      razao_social: empresa.razao_social,
      nome_fantasia: empresa.nome_fantasia,
      cnpj: empresa.cnpj,
      telefone: empresa.telefone,
      whatsapp: empresa.whatsapp,
      email: empresa.email,
      endereco: empresa.endereco,
      cidade: empresa.cidade,
      uf: empresa.uf,
      logo_url: empresa.logo_url,
      rodape_padrao: empresa.rodape_padrao,
    };

    const orcDto: OrcamentoPublicoDadosDto = {
      id: orc.id,
      numero: orc.numero,
      versao: orc.versao,
      titulo: orc.titulo,
      descricao: orc.descricao,
      data_emissao: orc.data_emissao,
      data_validade: orc.data_validade,
      responsavel_nome: orc.responsavel_nome,
      cliente_nome: orc.cliente_nome,
      cliente_documento: orc.cliente_documento,
      cliente_telefone: orc.cliente_telefone,
      cliente_email: orc.cliente_email,
      cliente_endereco: orc.cliente_endereco,
      subtotal_produtos: orc.subtotal_produtos,
      subtotal_servicos: orc.subtotal_servicos,
      desconto_itens: orc.desconto_itens,
      desconto_geral_tipo: orc.desconto_geral_tipo,
      desconto_geral_valor: orc.desconto_geral_valor,
      desconto_geral_calculado: orc.desconto_geral_calculado,
      taxas_adicionais: orc.taxas_adicionais,
      frete: orc.frete,
      valor_instalacao: orc.valor_instalacao,
      valor_total: orc.valor_total,
      valor_entrada: orc.valor_entrada,
      saldo_restante: orc.saldo_restante,
      numero_parcelas: orc.numero_parcelas,
      valor_parcela: orc.valor_parcela,
      forma_pagamento: orc.forma_pagamento,
      prazo_entrega: orc.prazo_entrega,
      prazo_execucao: orc.prazo_execucao,
      garantia: orc.garantia,
      condicoes_instalacao: orc.condicoes_instalacao,
      observacoes_gerais: orc.observacoes_gerais,
      termos_condicoes: orc.termos_condicoes,
      status: orc.status,
      aprovado_em: orc.aprovado_em,
      recusado_em: orc.recusado_em,
    };

    return {
      ok: true,
      pode_responder:
        motivoBloqueio === null && (orc.status === "aguardando_aprovacao" || orc.status === "rascunho"),
      motivo_bloqueio: motivoBloqueio,
      empresa: empDto,
      orcamento: orcDto,
      itens: itensRes.rows,
      aprovacao: aprovRes.rows[0] ?? null,
    };
  });
}

export async function responderOrcamentoPublicoDb(params: {
  token: string;
  decisao: "aprovado" | "recusado";
  identificacao: string;
  documento?: string | null;
  observacoes?: string | null;
  assinaturaDataUrl?: string | null;
  userAgent?: string | null;
}) {
  if (!params.token || params.token.trim().length < 16) {
    throw new Error("Token de orçamento inválido.");
  }
  const ident = (params.identificacao || "").trim();
  if (ident.length < 2) {
    throw new Error("Informe seu nome completo ou identificação para registrar a resposta.");
  }
  const hash = sha256Hex(params.token.trim());

  return await dbTx(async (tx) => {
    const tokRes = await tx.query<{
      id: string;
      orcamento_id: string;
      versao_orcamento: number;
      expira_em: string;
      revogado_em: string | null;
    }>("SELECT * FROM public.orcamento_tokens WHERE token_hash = $1 FOR UPDATE", [hash]);
    const tok = tokRes.rows[0];
    if (!tok) throw new Error("Link de compartilhamento não encontrado.");
    if (tok.revogado_em) throw new Error("Este link foi revogado e não aceita mais respostas.");
    if (new Date(tok.expira_em) < new Date()) throw new Error("Este link de compartilhamento expirou.");

    const orcRes = await tx.query<OrcamentoRow>(
      "SELECT * FROM public.orcamentos WHERE id = $1 FOR UPDATE",
      [tok.orcamento_id],
    );
    const orc = orcRes.rows[0];
    if (!orc || orc.deleted_at) throw new Error("Orçamento não encontrado.");
    if (orc.substituido_por_id || orc.versao !== tok.versao_orcamento) {
      throw new Error("Este orçamento foi substituído por uma nova versão e não pode ser aprovado por este link.");
    }
    if (orc.status === "cancelado") {
      throw new Error("Orçamento cancelado não pode ser aprovado ou recusado.");
    }

    const hojeIso = new Date().toISOString().slice(0, 10);
    if (orc.data_validade < hojeIso) {
      await tx.query("UPDATE public.orcamentos SET status = 'vencido' WHERE id = $1", [orc.id]);
      throw new Error("Este orçamento venceu e não pode mais ser aprovado.");
    }
    if (orc.status === "vencido") throw new Error("Orçamento vencido não pode ser aprovado.");
    if (orc.status !== "aguardando_aprovacao" && orc.status !== "rascunho") {
      throw new Error(`Este orçamento já possui uma definição registrada (${orc.status}).`);
    }

    const agora = new Date().toISOString();
    await tx.query(
      `INSERT INTO public.orcamento_aprovacoes
        (orcamento_id, token_id, versao_orcamento, decisao, cliente_identificacao, cliente_documento, observacoes, assinatura_data_url, origem, user_agent)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'link_publico', $9)`,
      [
        orc.id,
        tok.id,
        orc.versao,
        params.decisao,
        ident.slice(0, 150),
        params.documento?.trim().slice(0, 40) || null,
        params.observacoes?.trim().slice(0, 1000) || null,
        params.assinaturaDataUrl || null,
        params.userAgent?.slice(0, 400) || null,
      ],
    );

    await tx.query(
      `UPDATE public.orcamentos
       SET status = $2::public.orcamento_status,
           aprovado_em = CASE WHEN $2::text = 'aprovado' THEN $3::timestamptz ELSE aprovado_em END,
           recusado_em = CASE WHEN $2::text = 'recusado' THEN $3::timestamptz ELSE recusado_em END
       WHERE id = $1`,
      [orc.id, params.decisao, agora],
    );

    const docParte = params.documento?.trim() ? ` (${params.documento.trim()})` : "";
    const obsParte = params.observacoes?.trim() ? ` Obs: ${params.observacoes.trim().slice(0, 300)}` : "";
    await tx.query(
      `INSERT INTO public.orcamento_historico_status
        (orcamento_id, status_anterior, status_novo, observacao, origem, usuario_nome)
       VALUES ($1, $2, $3, $4, 'cliente', $5)`,
      [
        orc.id,
        orc.status,
        params.decisao,
        `Cliente "${ident.slice(0, 100)}"${docParte} registrou ${params.decisao === "aprovado" ? "aprovação" : "recusa"} da versão v${orc.versao}.${obsParte}`,
        `Cliente: ${ident.slice(0, 80)}`,
      ],
    );

    await tx.query(
      `INSERT INTO public.orcamento_notificacoes
        (empresa_id, orcamento_id, usuario_destino_id, titulo, mensagem, tipo)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        orc.empresa_id,
        orc.id,
        orc.responsavel_id ?? orc.created_by ?? null,
        params.decisao === "aprovado"
          ? `Orçamento aprovado: ${orc.numero}`
          : `Orçamento recusado: ${orc.numero}`,
        `${ident.slice(0, 100)} ${params.decisao === "aprovado" ? "aprovou" : "recusou"} o orçamento ${orc.numero} (v${orc.versao}) no valor de R$ ${Number(orc.valor_total).toFixed(2).replace(".", ",")}.`,
        params.decisao === "aprovado" ? "aprovacao" : "recusa",
      ],
    );

    return { ok: true, status: params.decisao, versao: orc.versao, registrado_em: agora };
  });
}
