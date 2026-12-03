import crypto from "node:crypto";
import { ZodError } from "zod";

import {
  buildClearSessionCookie,
  buildSessionCookie,
  getAuthenticatedUser,
  hashPassword,
  jsonResponse,
  sha256Hex,
  signAdminVerifyToken,
  signSessionToken,
  verifyAdminVerifyToken,
  verifyPassword,
  verifySessionToken,
  type AppRole,
  type AuthUser,
} from "./auth";
import { dbOne, dbQuery, dbTx, ensureDbReady, getDriverInfo } from "./db";
import {
  alterarStatusOrcamentoDb,
  authUserParaContexto,
  cadastrarServicoCatalogoDb,
  contarNotificacoesNaoLidasDb,
  converterOrcamentoEmOsDb,
  converterOrcamentoEmVendaDb,
  duplicarOrcamentoDb,
  excluirModeloCondicaoDb,
  excluirOrcamentoDb,
  gerarTokenCompartilhamentoDb,
  listarOrcamentosDashboardDb,
  marcarNotificacaoOrcamentoLidaDb,
  obterDadosFormularioOrcamentoDb,
  obterEmpresaConfigDb,
  obterOrcamentoDetalheDb,
  obterOrcamentoPublicoDb,
  responderOrcamentoPublicoDb,
  revogarTokenCompartilhamentoDb,
  salvarEmpresaConfigDb,
  salvarModeloCondicaoDb,
  salvarOrcamentoDb,
} from "./orcamentos-api";
import type { OsStatus } from "@/lib/br3";
import type { OrcamentoStatus } from "@/lib/orcamentos-calculos";
import type { FiltrosListagemOrcamentos } from "@/lib/orcamentos-types";
import type { Database } from "@/types/database";

const EMPRESA_PADRAO_ID = "00000000-0000-4000-8000-000000000001";
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const OS_STATUS_SET = new Set<OsStatus>([
  "recebida",
  "em_diagnostico",
  "orcamento_enviado",
  "aguardando_aprovacao",
  "em_reparo",
  "pronta",
  "entregue",
  "orcamento_recusado",
  "cancelada",
]);

const USER_PUBLIC_COLS = `
  id, empresa_id, nome, email, role, telefone, ativo,
  assinatura_digital, assinatura_atualizada_em, assinatura_tipo,
  created_at, updated_at
`;

class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

function assertUuid(value: string | undefined | null, label = "ID"): string {
  const trimmed = (value || "").trim();
  if (!UUID_REGEX.test(trimmed)) {
    throw new HttpError(400, `${label} inválido.`);
  }
  return trimmed;
}

function assertEmail(value: string | undefined | null): string {
  const normalized = (value || "").trim().toLowerCase();
  if (!EMAIL_REGEX.test(normalized)) {
    throw new HttpError(400, "Informe um endereço de e-mail válido.");
  }
  return normalized;
}

async function parseJsonBody<T extends Record<string, unknown>>(request: Request): Promise<T> {
  const raw = await request.text();
  if (!raw.trim()) return {} as T;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new HttpError(400, "Corpo da requisição deve ser um objeto JSON.");
    }
    return parsed as T;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(400, "JSON inválido no corpo da requisição.");
  }
}

async function requireAuth(request: Request): Promise<AuthUser> {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    throw new HttpError(401, "Sessão expirada ou não autenticada. Faça login novamente.");
  }
  return user;
}

async function requireAdmin(request: Request): Promise<AuthUser> {
  const user = await requireAuth(request);
  if (user.role !== "admin") {
    throw new HttpError(403, "Acesso restrito a administradores.");
  }
  return user;
}

async function requireAdminOrAtendente(request: Request): Promise<AuthUser> {
  const user = await requireAuth(request);
  if (user.role !== "admin" && user.role !== "atendente") {
    throw new HttpError(403, "Permissão insuficiente para executar esta operação.");
  }
  return user;
}

function mapErrorToResponse(err: unknown): Response {
  if (err instanceof HttpError) {
    return jsonResponse({ error: err.message }, err.status);
  }
  if (err instanceof ZodError) {
    const firstIssue = err.issues[0];
    const msg = firstIssue
      ? `${firstIssue.path.join(".") || "campo"}: ${firstIssue.message}`
      : "Dados inválidos.";
    return jsonResponse({ error: msg }, 400);
  }
  const anyErr = err as { code?: string; message?: string } | null;
  const code = anyErr?.code;
  const message = anyErr?.message || "Erro interno no servidor.";

  if (code === "23505") {
    return jsonResponse({ error: "Já existe um registro com esse identificador único." }, 409);
  }
  if (code === "22P02") {
    return jsonResponse({ error: "Identificador ou formato de dado inválido." }, 400);
  }
  if (code === "23503") {
    return jsonResponse({ error: "Não foi possível concluir pois existem registros vinculados." }, 409);
  }

  const lower = message.toLowerCase();
  if (lower.includes("sem permissão") || lower.includes("apenas administradores") || lower.includes("não tem permissão")) {
    return jsonResponse({ error: message }, 403);
  }
  if (lower.includes("não encontrado") || lower.includes("não encontrada")) {
    return jsonResponse({ error: message }, 404);
  }
  if (
    err instanceof Error &&
    (lower.includes("obrigatório") ||
      lower.includes("inválido") ||
      lower.includes("inválida") ||
      lower.includes("expir") ||
      lower.includes("revogad") ||
      lower.includes("somente") ||
      lower.includes("estoque") ||
      lower.includes("convertido") ||
      lower.includes("substituído") ||
      lower.includes("informe") ||
      lower.includes("deve "))
  ) {
    return jsonResponse({ error: message }, 400);
  }

  console.error("[BR3 API] Erro não tratado:", err);
  return jsonResponse({ error: message }, 500);
}

function sanitizeNullableText(val: unknown): string | null {
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseFiltrosOrcamento(url: URL): FiltrosListagemOrcamentos {
  const p = url.searchParams;
  const pagina = p.get("pagina") ? Number(p.get("pagina")) : undefined;
  const porPagina = p.get("porPagina") ? Number(p.get("porPagina")) : undefined;
  return {
    busca: p.get("busca") || undefined,
    status: (p.get("status") as OrcamentoStatus | "todos" | null) || undefined,
    responsavelId: p.get("responsavelId") || undefined,
    dataInicio: p.get("dataInicio") || undefined,
    dataFim: p.get("dataFim") || undefined,
    ordenarPor: (p.get("ordenarPor") as FiltrosListagemOrcamentos["ordenarPor"]) || undefined,
    ordemDirecao: (p.get("ordemDirecao") as "asc" | "desc" | null) || undefined,
    pagina: Number.isFinite(pagina) ? pagina : undefined,
    porPagina: Number.isFinite(porPagina) ? porPagina : undefined,
  };
}

// ============================================================================
// HANDLERS POR DOMÍNIO
// ============================================================================

async function handleHealth(): Promise<Response> {
  try {
    await Promise.race([
      ensureDbReady(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("Tempo limite ao verificar conexão com PostgreSQL.")), 10_000),
      ),
    ]);
    const driver = await getDriverInfo();
    const countRow = await dbOne<{ total: number }>("SELECT count(*)::int AS total FROM public.users");
    const total = Number(countRow?.total ?? 0);
    return jsonResponse({
      ok: true,
      status: "healthy",
      driver,
      usuarios: total,
      precisaPrimeiroAdmin: total === 0,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error("[BR3 Health] Falha no banco PostgreSQL:", err);
    return jsonResponse(
      {
        ok: false,
        status: "unhealthy",
        error: err instanceof Error ? err.message : "Erro ao inicializar PostgreSQL.",
      },
      503,
    );
  }
}

async function handleAuthRoutes(request: Request, subpath: string, method: string): Promise<Response | null> {
  if (subpath === "/session" && method === "GET") {
    const [countRow, user] = await Promise.all([
      dbOne<{ total: number }>("SELECT count(*)::int AS total FROM public.users"),
      getAuthenticatedUser(request),
    ]);
    const totalUsuarios = Number(countRow?.total ?? 0);
    return jsonResponse({
      user,
      authenticated: !!user,
      precisaPrimeiroAdmin: totalUsuarios === 0,
    });
  }

  if (subpath === "/bootstrap-admin" && method === "POST") {
    const body = await parseJsonBody<{ nome?: string; email?: string; senha?: string; telefone?: string }>(request);
    const nome = (body.nome || "").trim();
    const email = assertEmail(body.email);
    const senha = typeof body.senha === "string" ? body.senha : "";

    if (nome.length < 2) {
      throw new HttpError(400, "Informe seu nome completo (mínimo 2 caracteres).");
    }
    if (senha.length < 8) {
      throw new HttpError(400, "A senha deve ter pelo menos 8 caracteres.");
    }

    const passwordHash = hashPassword(senha);
    const user = await dbTx(async (tx) => {
      await tx.query("LOCK TABLE public.users IN ACCESS EXCLUSIVE MODE");
      const countRes = await tx.query<{ total: number }>("SELECT count(*)::int AS total FROM public.users");
      if (Number(countRes.rows[0]?.total ?? 0) > 0) {
        throw new HttpError(409, "O administrador inicial já existe. Entre com seu e-mail e senha.");
      }

      const ins = await tx.query<AuthUser>(
        `INSERT INTO public.users (empresa_id, nome, email, password_hash, role, telefone, ativo)
         VALUES ($1, $2, $3, $4, 'admin', $5, true)
         RETURNING id, empresa_id, nome, email, role, telefone, ativo,
                   assinatura_digital, assinatura_atualizada_em, assinatura_tipo`,
        [EMPRESA_PADRAO_ID, nome, email, passwordHash, sanitizeNullableText(body.telefone)],
      );
      return ins.rows[0]!;
    });

    const token = signSessionToken(user);
    return jsonResponse(
      { user, authenticated: true, precisaPrimeiroAdmin: false },
      201,
      { "set-cookie": buildSessionCookie(token, request) },
    );
  }

  if (subpath === "/login" && method === "POST") {
    const body = await parseJsonBody<{ email?: string; senha?: string }>(request);
    const email = assertEmail(body.email);
    const senha = typeof body.senha === "string" ? body.senha : "";
    if (!senha) {
      throw new HttpError(400, "Informe sua senha.");
    }

    const row = await dbOne<AuthUser & { password_hash: string }>(
      `SELECT id, empresa_id, nome, email, role, telefone, ativo,
              assinatura_digital, assinatura_atualizada_em, assinatura_tipo, password_hash
       FROM public.users
       WHERE lower(email) = $1
       LIMIT 1`,
      [email],
    );

    if (!row || !verifyPassword(senha, row.password_hash)) {
      throw new HttpError(401, "E-mail ou senha incorretos.");
    }
    if (!row.ativo) {
      throw new HttpError(403, "Sua conta está desativada. Procure o administrador da BR3 Tech.");
    }

    const { password_hash: _ph, ...user } = row;
    const token = signSessionToken(user);
    return jsonResponse(
      { user, authenticated: true },
      200,
      { "set-cookie": buildSessionCookie(token, request) },
    );
  }

  if (subpath === "/logout" && method === "POST") {
    return jsonResponse(
      { ok: true },
      200,
      { "set-cookie": buildClearSessionCookie(request) },
    );
  }

  if (subpath === "/qr-token" && (method === "GET" || method === "POST")) {
    const user = await requireAuth(request);
    const token = signSessionToken(user);
    return jsonResponse({ token, nome: user.nome });
  }

  if (subpath === "/token-session" && method === "POST") {
    const body = await parseJsonBody<{ token?: string }>(request);
    const token = (body.token || "").trim();
    if (!token) {
      throw new HttpError(400, "Token de sessão ausente.");
    }
    const payload = verifySessionToken(token);
    if (!payload) {
      throw new HttpError(401, "Token de acesso rápido expirado ou inválido.");
    }

    const user = await dbOne<AuthUser>(
      `SELECT id, empresa_id, nome, email, role, telefone, ativo,
              assinatura_digital, assinatura_atualizada_em, assinatura_tipo
       FROM public.users
       WHERE id = $1
       LIMIT 1`,
      [payload.sub],
    );
    if (!user || !user.ativo) {
      throw new HttpError(401, "Usuário associado ao QR Code não está ativo.");
    }

    return jsonResponse(
      { ok: true, user },
      200,
      { "set-cookie": buildSessionCookie(token, request) },
    );
  }

  if (subpath === "/verify-admin" && method === "POST") {
    await requireAuth(request);
    const body = await parseJsonBody<{ email?: string; senha?: string }>(request);
    const email = assertEmail(body.email);
    const senha = typeof body.senha === "string" ? body.senha : "";

    const row = await dbOne<AuthUser & { password_hash: string }>(
      `SELECT id, empresa_id, nome, email, role, telefone, ativo,
              assinatura_digital, assinatura_atualizada_em, assinatura_tipo, password_hash
       FROM public.users
       WHERE lower(email) = $1
       LIMIT 1`,
      [email],
    );

    if (!row || !verifyPassword(senha, row.password_hash)) {
      throw new HttpError(401, "Credenciais do administrador inválidas.");
    }
    if (!row.ativo || row.role !== "admin") {
      throw new HttpError(403, "Este usuário não possui perfil ativo de Administrador.");
    }

    const adminToken = signAdminVerifyToken({ id: row.id, nome: row.nome, email: row.email });
    return jsonResponse({
      ok: true,
      admin: { id: row.id, nome: row.nome, email: row.email },
      adminToken,
    });
  }

  if (subpath === "/reset-password" && method === "POST") {
    const body = await parseJsonBody<{ token?: string; novaSenha?: string }>(request);
    const token = (body.token || "").trim();
    const novaSenha = typeof body.novaSenha === "string" ? body.novaSenha : "";

    if (token.length < 16) {
      throw new HttpError(400, "Link ou token de redefinição inválido.");
    }
    if (novaSenha.length < 8) {
      throw new HttpError(400, "A nova senha deve ter pelo menos 8 caracteres.");
    }

    const tokenHash = sha256Hex(token);
    const updated = await dbOne<{ id: string }>(
      `UPDATE public.users
       SET password_hash = $2,
           reset_token_hash = NULL,
           reset_token_expires_at = NULL
       WHERE reset_token_hash = $1
         AND reset_token_expires_at > now()
         AND ativo = true
       RETURNING id`,
      [tokenHash, hashPassword(novaSenha)],
    );

    if (!updated) {
      throw new HttpError(400, "Link de redefinição inválido ou expirado. Peça um novo link ao administrador.");
    }

    return jsonResponse({ ok: true });
  }

  if (subpath === "/me/assinatura" && method === "PATCH") {
    const user = await requireAuth(request);
    const body = await parseJsonBody<{
      assinatura_digital?: string | null;
      assinatura_tipo?: "desenho" | "upload" | null;
    }>(request);

    const assinaturaDigital = sanitizeNullableText(body.assinatura_digital);
    if (assinaturaDigital) {
      if (!assinaturaDigital.startsWith("data:image/")) {
        throw new HttpError(400, "Formato de assinatura inválido.");
      }
      if (assinaturaDigital.length > 600_000) {
        throw new HttpError(400, "Assinatura excede o tamanho máximo permitido.");
      }
    }

    const tipo =
      assinaturaDigital === null
        ? null
        : body.assinatura_tipo === "upload" || body.assinatura_tipo === "desenho"
          ? body.assinatura_tipo
          : "desenho";

    const updated = await dbOne<{
      id: string;
      assinatura_digital: string | null;
      assinatura_atualizada_em: string | null;
      assinatura_tipo: string | null;
    }>(
      `UPDATE public.users
       SET assinatura_digital = $2::text,
           assinatura_tipo = $3::text,
           assinatura_atualizada_em = CASE WHEN $2::text IS NULL THEN NULL ELSE now() END
       WHERE id = $1
       RETURNING id, assinatura_digital, assinatura_atualizada_em, assinatura_tipo`,
      [user.id, assinaturaDigital, tipo],
    );

    return jsonResponse({ ok: true, usuario: updated });
  }

  return null;
}

async function handleUsuariosRoutes(request: Request, subpath: string, method: string): Promise<Response | null> {
  if (subpath === "/equipe" && method === "GET") {
    const user = await requireAuth(request);
    const { rows } = await dbQuery<{
      id: string;
      nome: string;
      email: string;
      role: AppRole;
      ativo: boolean;
    }>(
      `SELECT id, nome, email, role, ativo
       FROM public.users
       WHERE empresa_id = $1
       ORDER BY nome ASC, created_at ASC`,
      [user.empresa_id],
    );
    return jsonResponse({ usuarios: rows });
  }

  if (subpath === "" && method === "GET") {
    const admin = await requireAdmin(request);
    const { rows } = await dbQuery(
      `SELECT ${USER_PUBLIC_COLS}
       FROM public.users
       WHERE empresa_id = $1
       ORDER BY created_at ASC`,
      [admin.empresa_id],
    );
    return jsonResponse({ usuarios: rows });
  }

  if (subpath === "" && method === "POST") {
    const admin = await requireAdmin(request);
    const body = await parseJsonBody<{
      nome?: string;
      email?: string;
      senha?: string;
      role?: AppRole;
      telefone?: string | null;
      ativo?: boolean;
    }>(request);

    const nome = (body.nome || "").trim();
    const email = assertEmail(body.email);
    const senha = typeof body.senha === "string" ? body.senha : "";
    const role: AppRole =
      body.role === "admin" || body.role === "tecnico" || body.role === "atendente"
        ? body.role
        : "atendente";

    if (nome.length < 2) throw new HttpError(400, "Informe o nome do usuário.");
    if (senha.length < 8) throw new HttpError(400, "A senha inicial deve ter no mínimo 8 caracteres.");

    const existing = await dbOne<{ id: string }>(
      "SELECT id FROM public.users WHERE lower(email) = $1 LIMIT 1",
      [email],
    );
    if (existing) {
      throw new HttpError(409, "Já existe um usuário cadastrado com este e-mail.");
    }

    const inserted = await dbOne(
      `INSERT INTO public.users (empresa_id, nome, email, password_hash, role, telefone, ativo)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING ${USER_PUBLIC_COLS}`,
      [
        admin.empresa_id,
        nome,
        email,
        hashPassword(senha),
        role,
        sanitizeNullableText(body.telefone),
        body.ativo ?? true,
      ],
    );

    return jsonResponse({ usuario: inserted }, 201);
  }

  const resetMatch = /^\/([^/]+)\/reset-link$/.exec(subpath);
  if (resetMatch && method === "POST") {
    const admin = await requireAdmin(request);
    const targetId = assertUuid(resetMatch[1], "ID do usuário");

    const rawToken = crypto.randomBytes(24).toString("hex");
    const tokenHash = sha256Hex(rawToken);

    const updated = await dbOne<{ id: string; nome: string; email: string }>(
      `UPDATE public.users
       SET reset_token_hash = $3,
           reset_token_expires_at = now() + interval '2 hours'
       WHERE id = $1 AND empresa_id = $2 AND ativo = true
       RETURNING id, nome, email`,
      [targetId, admin.empresa_id, tokenHash],
    );

    if (!updated) {
      throw new HttpError(404, "Usuário não encontrado ou inativo.");
    }

    return jsonResponse({
      ok: true,
      usuario: updated,
      resetPath: `/redefinir-senha?token=${rawToken}`,
      expiraEmMinutos: 120,
    });
  }

  const idMatch = /^\/([^/]+)$/.exec(subpath);
  if (idMatch && method === "PATCH") {
    const admin = await requireAdmin(request);
    const targetId = assertUuid(idMatch[1], "ID do usuário");
    const body = await parseJsonBody<{
      nome?: string;
      role?: AppRole;
      telefone?: string | null;
      ativo?: boolean;
      novaSenha?: string;
      assinatura_digital?: string | null;
      assinatura_tipo?: "desenho" | "upload" | null;
    }>(request);

    const updated = await dbTx(async (tx) => {
      const atualRes = await tx.query<{
        id: string;
        role: AppRole;
        ativo: boolean;
        nome: string;
        telefone: string | null;
        assinatura_digital: string | null;
        assinatura_tipo: string | null;
      }>(
        "SELECT id, role, ativo, nome, telefone, assinatura_digital, assinatura_tipo FROM public.users WHERE id = $1 AND empresa_id = $2 FOR UPDATE",
        [targetId, admin.empresa_id],
      );
      const atual = atualRes.rows[0];
      if (!atual) throw new HttpError(404, "Usuário não encontrado.");

      const nextRole =
        body.role === "admin" || body.role === "atendente" || body.role === "tecnico"
          ? body.role
          : atual.role;
      const nextAtivo = typeof body.ativo === "boolean" ? body.ativo : atual.ativo;

      if (atual.role === "admin" && atual.ativo && (nextRole !== "admin" || !nextAtivo)) {
        const outrosRes = await tx.query<{ total: number }>(
          "SELECT count(*)::int AS total FROM public.users WHERE empresa_id = $1 AND role = 'admin' AND ativo = true AND id <> $2",
          [admin.empresa_id, targetId],
        );
        if (Number(outrosRes.rows[0]?.total ?? 0) === 0) {
          throw new HttpError(400, "Deve existir pelo menos um administrador ativo no sistema.");
        }
      }

      const nome = body.nome !== undefined ? body.nome.trim() : atual.nome;
      if (nome.length < 2) throw new HttpError(400, "Nome deve ter pelo menos 2 caracteres.");

      const telefone = body.telefone !== undefined ? sanitizeNullableText(body.telefone) : atual.telefone;
      let passwordHashUpdateSql = "";
      const params: unknown[] = [targetId, admin.empresa_id, nome, nextRole, telefone, nextAtivo];

      if (typeof body.novaSenha === "string" && body.novaSenha.length > 0) {
        if (body.novaSenha.length < 8) {
          throw new HttpError(400, "A nova senha deve ter no mínimo 8 caracteres.");
        }
        params.push(hashPassword(body.novaSenha));
        passwordHashUpdateSql = `, password_hash = $${params.length}`;
      }

      let assinaturaSql = "";
      if (body.assinatura_digital !== undefined) {
        const sig = sanitizeNullableText(body.assinatura_digital);
        if (sig && !sig.startsWith("data:image/")) {
          throw new HttpError(400, "Formato de assinatura inválido.");
        }
        const sigType =
          sig === null
            ? null
            : body.assinatura_tipo === "upload" || body.assinatura_tipo === "desenho"
              ? body.assinatura_tipo
              : "desenho";
        params.push(sig, sigType);
        const pSig = params.length - 1;
        const pTipo = params.length;
        assinaturaSql = `, assinatura_digital = $${pSig}::text, assinatura_tipo = $${pTipo}::text, assinatura_atualizada_em = CASE WHEN $${pSig}::text IS NULL THEN NULL ELSE now() END`;
      }

      const updRes = await tx.query(
        `UPDATE public.users
         SET nome = $3,
             role = $4,
             telefone = $5,
             ativo = $6
             ${passwordHashUpdateSql}
             ${assinaturaSql}
         WHERE id = $1 AND empresa_id = $2
         RETURNING ${USER_PUBLIC_COLS}`,
        params,
      );
      return updRes.rows[0]!;
    });

    return jsonResponse({ usuario: updated });
  }

  return null;
}

async function handleClientesRoutes(request: Request, subpath: string, method: string): Promise<Response | null> {
  if (subpath === "" && method === "GET") {
    const user = await requireAuth(request);
    const { rows } = await dbQuery(
      `SELECT c.*,
              COALESCE(
                (
                  SELECT json_agg(
                    json_build_object(
                      'id', os.id,
                      'numero', os.numero,
                      'aparelho', os.aparelho,
                      'status', os.status,
                      'created_at', os.created_at
                    )
                    ORDER BY os.created_at DESC
                  )
                  FROM public.ordens_servico os
                  WHERE os.cliente_id = c.id AND os.empresa_id = $1
                ),
                '[]'::json
              ) AS ordens_servico
       FROM public.clientes c
       WHERE c.empresa_id = $1
       ORDER BY c.nome ASC`,
      [user.empresa_id],
    );
    return jsonResponse({ clientes: rows });
  }

  if (subpath === "" && method === "POST") {
    const user = await requireAuth(request);
    const body = await parseJsonBody<{
      nome?: string;
      telefone?: string;
      email?: string | null;
      documento?: string | null;
      endereco?: string | null;
      observacoes?: string | null;
    }>(request);

    const nome = (body.nome || "").trim();
    if (nome.length < 2) throw new HttpError(400, "Informe o nome do cliente.");

    const inserted = await dbOne(
      `INSERT INTO public.clientes
        (empresa_id, nome, telefone, email, documento, endereco, observacoes, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        user.empresa_id,
        nome,
        (body.telefone || "").trim(),
        sanitizeNullableText(body.email),
        sanitizeNullableText(body.documento),
        sanitizeNullableText(body.endereco),
        sanitizeNullableText(body.observacoes),
        user.id,
      ],
    );
    return jsonResponse({ cliente: inserted }, 201);
  }

  const idMatch = /^\/([^/]+)$/.exec(subpath);
  if (idMatch && method === "PATCH") {
    const user = await requireAuth(request);
    const clienteId = assertUuid(idMatch[1], "ID do cliente");
    const body = await parseJsonBody<{
      nome?: string;
      telefone?: string;
      email?: string | null;
      documento?: string | null;
      endereco?: string | null;
      observacoes?: string | null;
    }>(request);

    const atual = await dbOne<Database["public"]["Tables"]["clientes"]["Row"]>(
      "SELECT * FROM public.clientes WHERE id = $1 AND empresa_id = $2",
      [clienteId, user.empresa_id],
    );
    if (!atual) throw new HttpError(404, "Cliente não encontrado.");

    const nome = body.nome !== undefined ? body.nome.trim() : atual.nome;
    if (nome.length < 2) throw new HttpError(400, "Informe o nome do cliente.");

    const updated = await dbOne(
      `UPDATE public.clientes
       SET nome = $3,
           telefone = $4,
           email = $5,
           documento = $6,
           endereco = $7,
           observacoes = $8
       WHERE id = $1 AND empresa_id = $2
       RETURNING *`,
      [
        clienteId,
        user.empresa_id,
        nome,
        body.telefone !== undefined ? body.telefone.trim() : atual.telefone,
        body.email !== undefined ? sanitizeNullableText(body.email) : atual.email,
        body.documento !== undefined ? sanitizeNullableText(body.documento) : atual.documento,
        body.endereco !== undefined ? sanitizeNullableText(body.endereco) : atual.endereco,
        body.observacoes !== undefined ? sanitizeNullableText(body.observacoes) : atual.observacoes,
      ],
    );
    return jsonResponse({ cliente: updated });
  }

  if (idMatch && method === "DELETE") {
    const admin = await requireAdmin(request);
    const clienteId = assertUuid(idMatch[1], "ID do cliente");
    await dbQuery("DELETE FROM public.clientes WHERE id = $1 AND empresa_id = $2", [
      clienteId,
      admin.empresa_id,
    ]);
    return jsonResponse({ ok: true });
  }

  return null;
}

async function handlePecasRoutes(request: Request, subpath: string, method: string): Promise<Response | null> {
  if (subpath === "" && method === "GET") {
    const user = await requireAuth(request);
    const { rows } = await dbQuery(
      "SELECT * FROM public.pecas WHERE empresa_id = $1 ORDER BY nome ASC",
      [user.empresa_id],
    );
    return jsonResponse({ pecas: rows });
  }

  if (subpath === "" && method === "POST") {
    const user = await requireAuth(request);
    const body = await parseJsonBody<{
      nome?: string;
      codigo?: string | null;
      quantidade?: number;
      quantidade_minima?: number;
      custo?: number;
      preco?: number;
    }>(request);

    const nome = (body.nome || "").trim();
    if (nome.length < 2) throw new HttpError(400, "Informe o nome da peça ou produto.");

    const inserted = await dbOne(
      `INSERT INTO public.pecas (empresa_id, nome, codigo, quantidade, quantidade_minima, custo, preco)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [
        user.empresa_id,
        nome,
        sanitizeNullableText(body.codigo),
        Math.max(0, Math.trunc(Number(body.quantidade ?? 0))),
        Math.max(0, Math.trunc(Number(body.quantidade_minima ?? 1))),
        Math.max(0, Number(body.custo ?? 0)),
        Math.max(0, Number(body.preco ?? 0)),
      ],
    );
    return jsonResponse({ peca: inserted }, 201);
  }

  const idMatch = /^\/([^/]+)$/.exec(subpath);
  if (idMatch && method === "PATCH") {
    const user = await requireAuth(request);
    const pecaId = assertUuid(idMatch[1], "ID da peça");
    const body = await parseJsonBody<{
      nome?: string;
      codigo?: string | null;
      quantidade?: number;
      quantidade_minima?: number;
      custo?: number;
      preco?: number;
    }>(request);

    const atual = await dbOne<Database["public"]["Tables"]["pecas"]["Row"]>(
      "SELECT * FROM public.pecas WHERE id = $1 AND empresa_id = $2",
      [pecaId, user.empresa_id],
    );
    if (!atual) throw new HttpError(404, "Peça não encontrada.");

    const updated = await dbOne(
      `UPDATE public.pecas
       SET nome = $3,
           codigo = $4,
           quantidade = $5,
           quantidade_minima = $6,
           custo = $7,
           preco = $8
       WHERE id = $1 AND empresa_id = $2
       RETURNING *`,
      [
        pecaId,
        user.empresa_id,
        body.nome !== undefined ? body.nome.trim() : atual.nome,
        body.codigo !== undefined ? sanitizeNullableText(body.codigo) : atual.codigo,
        body.quantidade !== undefined ? Math.max(0, Math.trunc(Number(body.quantidade))) : atual.quantidade,
        body.quantidade_minima !== undefined
          ? Math.max(0, Math.trunc(Number(body.quantidade_minima)))
          : atual.quantidade_minima,
        body.custo !== undefined ? Math.max(0, Number(body.custo)) : atual.custo,
        body.preco !== undefined ? Math.max(0, Number(body.preco)) : atual.preco,
      ],
    );
    return jsonResponse({ peca: updated });
  }

  if (idMatch && method === "DELETE") {
    const admin = await requireAdmin(request);
    const pecaId = assertUuid(idMatch[1], "ID da peça");
    await dbQuery("DELETE FROM public.pecas WHERE id = $1 AND empresa_id = $2", [
      pecaId,
      admin.empresa_id,
    ]);
    return jsonResponse({ ok: true });
  }

  return null;
}

async function carregarOsComRelacionamentos(osId: string, empresaId: string) {
  return await dbOne(
    `SELECT os.*,
            json_build_object(
              'id', c.id,
              'nome', c.nome,
              'telefone', c.telefone,
              'email', c.email,
              'documento', c.documento,
              'endereco', c.endereco
            ) AS clientes,
            CASE
              WHEN t.id IS NOT NULL THEN json_build_object('nome', t.nome)
              WHEN cb.id IS NOT NULL THEN json_build_object('nome', cb.nome)
              ELSE NULL
            END AS profiles
     FROM public.ordens_servico os
     LEFT JOIN public.clientes c ON c.id = os.cliente_id
     LEFT JOIN public.users t ON t.id = os.tecnico_id
     LEFT JOIN public.users cb ON cb.id = os.created_by
     WHERE os.id = $1 AND os.empresa_id = $2`,
    [osId, empresaId],
  );
}

async function handleOrdensRoutes(request: Request, subpath: string, method: string): Promise<Response | null> {
  if (subpath === "" && method === "GET") {
    const user = await requireAuth(request);
    const { rows } = await dbQuery(
      `SELECT os.*,
              json_build_object('nome', c.nome, 'telefone', c.telefone) AS clientes
       FROM public.ordens_servico os
       LEFT JOIN public.clientes c ON c.id = os.cliente_id
       WHERE os.empresa_id = $1
       ORDER BY os.created_at DESC`,
      [user.empresa_id],
    );
    return jsonResponse({ ordens: rows });
  }

  if (subpath === "" && method === "POST") {
    const user = await requireAuth(request);
    const body = await parseJsonBody<{
      cliente_id?: string | null;
      novoCliente?: {
        nome?: string;
        telefone?: string;
        email?: string | null;
        documento?: string | null;
        endereco?: string | null;
      } | null;
      aparelho?: string;
      marca?: string | null;
      modelo?: string | null;
      imei?: string | null;
      acessorios?: string | null;
      defeito_relatado?: string;
      estado_fisico?: string | null;
      diagnostico?: string | null;
      valor_pecas?: number;
      valor_mao_obra?: number;
      prazo?: string | null;
      tecnico_id?: string | null;
      status?: OsStatus;
      garantia_dias?: number;
      observacao_inicial?: string | null;
    }>(request);

    const aparelho = (body.aparelho || "").trim();
    const defeitoRelatado = (body.defeito_relatado || "").trim();
    if (!aparelho) throw new HttpError(400, "Informe o equipamento / aparelho.");
    if (!defeitoRelatado) throw new HttpError(400, "Informe o defeito relatado.");

    const status: OsStatus = body.status && OS_STATUS_SET.has(body.status) ? body.status : "recebida";

    const osCriada = await dbTx(async (tx) => {
      let clienteId = body.cliente_id ? assertUuid(body.cliente_id, "ID do cliente") : null;
      if (!clienteId && body.novoCliente) {
        const nomeCli = (body.novoCliente.nome || "").trim();
        if (nomeCli.length < 2) throw new HttpError(400, "Informe o nome completo do novo cliente.");
        const cliIns = await tx.query<{ id: string }>(
          `INSERT INTO public.clientes (empresa_id, nome, telefone, email, documento, endereco, created_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING id`,
          [
            user.empresa_id,
            nomeCli,
            (body.novoCliente.telefone || "").trim(),
            sanitizeNullableText(body.novoCliente.email),
            sanitizeNullableText(body.novoCliente.documento),
            sanitizeNullableText(body.novoCliente.endereco),
            user.id,
          ],
        );
        clienteId = cliIns.rows[0]!.id;
      }

      if (!clienteId) {
        throw new HttpError(400, "Selecione um cliente existente ou informe os dados do novo cliente.");
      }

      const cliExists = await tx.query<{ id: string }>(
        "SELECT id FROM public.clientes WHERE id = $1 AND empresa_id = $2",
        [clienteId, user.empresa_id],
      );
      if (!cliExists.rows[0]) {
        throw new HttpError(404, "Cliente selecionado não foi encontrado.");
      }

      const tecnicoId = body.tecnico_id ? assertUuid(body.tecnico_id, "ID do técnico") : null;
      const osIns = await tx.query<{ id: string; numero: string; status: OsStatus }>(
        `INSERT INTO public.ordens_servico
          (empresa_id, cliente_id, aparelho, marca, modelo, imei, acessorios,
           defeito_relatado, estado_fisico, diagnostico, valor_pecas, valor_mao_obra,
           prazo, tecnico_id, status, garantia_dias, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
         RETURNING id, numero, status`,
        [
          user.empresa_id,
          clienteId,
          aparelho,
          sanitizeNullableText(body.marca),
          sanitizeNullableText(body.modelo),
          sanitizeNullableText(body.imei),
          sanitizeNullableText(body.acessorios),
          defeitoRelatado,
          sanitizeNullableText(body.estado_fisico),
          sanitizeNullableText(body.diagnostico),
          Math.max(0, Number(body.valor_pecas ?? 0)),
          Math.max(0, Number(body.valor_mao_obra ?? 0)),
          sanitizeNullableText(body.prazo),
          tecnicoId,
          status,
          Math.max(0, Math.trunc(Number(body.garantia_dias ?? 90))),
          user.id,
        ],
      );
      const os = osIns.rows[0]!;

      await tx.query(
        `INSERT INTO public.os_historico (os_id, status, observacao, usuario_id, usuario_nome)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          os.id,
          os.status,
          sanitizeNullableText(body.observacao_inicial) || "Ordem de serviço registrada na recepção.",
          user.id,
          user.nome || user.email,
        ],
      );

      return os;
    });

    const ordemCompleta = await carregarOsComRelacionamentos(osCriada.id, user.empresa_id);
    return jsonResponse({ ordem: ordemCompleta }, 201);
  }

  const reabrirMatch = /^\/([^/]+)\/reabrir$/.exec(subpath);
  if (reabrirMatch && method === "POST") {
    const user = await requireAuth(request);
    const osId = assertUuid(reabrirMatch[1], "ID da OS");
    const body = await parseJsonBody<{
      adminEmail?: string;
      adminSenha?: string;
      adminToken?: string;
      motivo?: string;
      novoStatus?: OsStatus;
      estado_fisico?: string | null;
    }>(request);

    const motivo = (body.motivo || "").trim();
    if (motivo.length < 5) {
      throw new HttpError(400, "Descreva o motivo da reabertura (mínimo 5 caracteres).");
    }

    let autorizador: { id: string; nome: string; email: string };
    if (body.adminToken) {
      const parsedAdmin = verifyAdminVerifyToken(body.adminToken);
      if (!parsedAdmin) {
        throw new HttpError(401, "Token de autorização de administrador expirado. Confirme a senha novamente.");
      }
      autorizador = parsedAdmin;
    } else if (body.adminSenha && body.adminEmail) {
      const adminEmail = assertEmail(body.adminEmail);
      const adminRow = await dbOne<AuthUser & { password_hash: string }>(
        `SELECT id, empresa_id, nome, email, role, telefone, ativo,
                assinatura_digital, assinatura_atualizada_em, assinatura_tipo, password_hash
         FROM public.users
         WHERE lower(email) = $1 AND empresa_id = $2
         LIMIT 1`,
        [adminEmail, user.empresa_id],
      );
      if (!adminRow || !verifyPassword(body.adminSenha, adminRow.password_hash)) {
        throw new HttpError(401, "Senha ou e-mail do administrador incorreto.");
      }
      if (!adminRow.ativo || adminRow.role !== "admin") {
        throw new HttpError(403, "Somente um administrador ativo pode autorizar a reabertura.");
      }
      autorizador = { id: adminRow.id, nome: adminRow.nome, email: adminRow.email };
    } else if (user.role === "admin") {
      autorizador = { id: user.id, nome: user.nome || "Administrador", email: user.email };
    } else {
      throw new HttpError(403, "Reabertura de OS exige autorização de um administrador.");
    }

    const novoStatus: OsStatus =
      body.novoStatus && OS_STATUS_SET.has(body.novoStatus) ? body.novoStatus : "em_diagnostico";

    await dbTx(async (tx) => {
      const osRes = await tx.query<{ id: string; status: OsStatus; numero: string; estado_fisico: string | null }>(
        "SELECT id, status, numero, estado_fisico FROM public.ordens_servico WHERE id = $1 AND empresa_id = $2 FOR UPDATE",
        [osId, user.empresa_id],
      );
      const os = osRes.rows[0];
      if (!os) throw new HttpError(404, "Ordem de serviço não encontrada.");

      const nextEstado = body.estado_fisico !== undefined ? body.estado_fisico : os.estado_fisico;

      await tx.query(
        `UPDATE public.ordens_servico
         SET status = $3,
             entregue_em = NULL,
             estado_fisico = $4
         WHERE id = $1 AND empresa_id = $2`,
        [osId, user.empresa_id, novoStatus, nextEstado],
      );

      await tx.query(
        `INSERT INTO public.os_historico (os_id, status, observacao, usuario_id, usuario_nome)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          osId,
          novoStatus,
          `OS reaberta de "${os.status}" para "${novoStatus}". Autorização Admin: ${autorizador.nome} (${autorizador.email}). Executado por: ${user.nome || user.email}. Motivo: ${motivo}`,
          user.id,
          autorizador.nome || autorizador.email,
        ],
      );
    });

    const ordemAtualizada = await carregarOsComRelacionamentos(osId, user.empresa_id);
    return jsonResponse({ ok: true, ordem: ordemAtualizada });
  }

  const idMatch = /^\/([^/]+)$/.exec(subpath);
  if (idMatch && method === "GET") {
    const user = await requireAuth(request);
    const osId = assertUuid(idMatch[1], "ID da OS");
    const ordem = await carregarOsComRelacionamentos(osId, user.empresa_id);
    if (!ordem) throw new HttpError(404, "Ordem de serviço não encontrada.");

    const histRes = await dbQuery(
      "SELECT * FROM public.os_historico WHERE os_id = $1 ORDER BY created_at ASC",
      [osId],
    );
    return jsonResponse({ ordem, historico: histRes.rows });
  }

  if (idMatch && method === "PATCH") {
    const user = await requireAuth(request);
    const osId = assertUuid(idMatch[1], "ID da OS");
    const body = await parseJsonBody<{
      aparelho?: string;
      marca?: string | null;
      modelo?: string | null;
      imei?: string | null;
      acessorios?: string | null;
      defeito_relatado?: string;
      estado_fisico?: string | null;
      diagnostico?: string | null;
      valor_pecas?: number;
      valor_mao_obra?: number;
      prazo?: string | null;
      tecnico_id?: string | null;
      status?: OsStatus;
      garantia_dias?: number;
      entregue_em?: string | null;
      historico?: { status?: OsStatus; observacao?: string | null } | null;
    }>(request);

    await dbTx(async (tx) => {
      const atualRes = await tx.query<Database["public"]["Tables"]["ordens_servico"]["Row"]>(
        "SELECT * FROM public.ordens_servico WHERE id = $1 AND empresa_id = $2 FOR UPDATE",
        [osId, user.empresa_id],
      );
      const atual = atualRes.rows[0];
      if (!atual) throw new HttpError(404, "Ordem de serviço não encontrada.");

      const nextStatus: OsStatus =
        body.status && OS_STATUS_SET.has(body.status) ? body.status : (atual.status as OsStatus);

      if (
        (atual.status === "entregue" || atual.status === "cancelada" || atual.status === "orcamento_recusado") &&
        nextStatus !== atual.status &&
        user.role !== "admin"
      ) {
        throw new HttpError(403, "Reabertura de OS encerrada exige autorização de um administrador.");
      }

      const deliveredAt =
        body.entregue_em !== undefined
          ? body.entregue_em
          : nextStatus === "entregue" && atual.status !== "entregue"
            ? new Date().toISOString()
            : atual.entregue_em;

      await tx.query(
        `UPDATE public.ordens_servico
         SET aparelho = $3,
             marca = $4,
             modelo = $5,
             imei = $6,
             acessorios = $7,
             defeito_relatado = $8,
             estado_fisico = $9,
             diagnostico = $10,
             valor_pecas = $11,
             valor_mao_obra = $12,
             prazo = $13,
             tecnico_id = $14,
             status = $15,
             garantia_dias = $16,
             entregue_em = $17
         WHERE id = $1 AND empresa_id = $2`,
        [
          osId,
          user.empresa_id,
          body.aparelho !== undefined ? body.aparelho.trim() : atual.aparelho,
          body.marca !== undefined ? sanitizeNullableText(body.marca) : atual.marca,
          body.modelo !== undefined ? sanitizeNullableText(body.modelo) : atual.modelo,
          body.imei !== undefined ? sanitizeNullableText(body.imei) : atual.imei,
          body.acessorios !== undefined ? sanitizeNullableText(body.acessorios) : atual.acessorios,
          body.defeito_relatado !== undefined ? body.defeito_relatado.trim() : atual.defeito_relatado,
          body.estado_fisico !== undefined ? body.estado_fisico : atual.estado_fisico,
          body.diagnostico !== undefined ? sanitizeNullableText(body.diagnostico) : atual.diagnostico,
          body.valor_pecas !== undefined ? Math.max(0, Number(body.valor_pecas)) : atual.valor_pecas,
          body.valor_mao_obra !== undefined ? Math.max(0, Number(body.valor_mao_obra)) : atual.valor_mao_obra,
          body.prazo !== undefined ? sanitizeNullableText(body.prazo) : atual.prazo,
          body.tecnico_id !== undefined
            ? body.tecnico_id
              ? assertUuid(body.tecnico_id, "ID do técnico")
              : null
            : atual.tecnico_id,
          nextStatus,
          body.garantia_dias !== undefined
            ? Math.max(0, Math.trunc(Number(body.garantia_dias)))
            : atual.garantia_dias,
          deliveredAt,
        ],
      );

      if (body.historico) {
        const histStatus =
          body.historico.status && OS_STATUS_SET.has(body.historico.status)
            ? body.historico.status
            : nextStatus;
        await tx.query(
          `INSERT INTO public.os_historico (os_id, status, observacao, usuario_id, usuario_nome)
           VALUES ($1, $2, $3, $4, $5)`,
          [
            osId,
            histStatus,
            sanitizeNullableText(body.historico.observacao) || null,
            user.id,
            user.nome || user.email,
          ],
        );
      }
    });

    const [ordem, histRes] = await Promise.all([
      carregarOsComRelacionamentos(osId, user.empresa_id),
      dbQuery("SELECT * FROM public.os_historico WHERE os_id = $1 ORDER BY created_at ASC", [osId]),
    ]);
    return jsonResponse({ ordem, historico: histRes.rows });
  }

  return null;
}

async function handleRecibosRoutes(request: Request, subpath: string, method: string): Promise<Response | null> {
  if (subpath === "" && method === "GET") {
    const user = await requireAuth(request);
    const { rows } = await dbQuery(
      `SELECT * FROM public.recibos_avulsos
       WHERE empresa_id = $1
       ORDER BY data_emissao DESC, created_at DESC`,
      [user.empresa_id],
    );
    return jsonResponse({ recibos: rows });
  }

  if (subpath === "" && method === "POST") {
    const user = await requireAuth(request);
    const body = await parseJsonBody<{
      cliente_nome?: string;
      referente?: string;
      numero?: string | null;
      legacy_local_id?: string | null;
      cliente_id?: string | null;
      os_id?: string | null;
      cliente_documento?: string | null;
      cliente_telefone?: string | null;
      valor?: number;
      valor_extenso?: string | null;
      forma_pagamento?: string | null;
      data_emissao?: string | null;
      cidade?: string | null;
      emitente_nome?: string | null;
      emitente_cargo?: string | null;
      observacoes?: string | null;
      modelo_impressao?: string | null;
    }>(request);
    const clienteNome = String(body.cliente_nome || "").trim();
    const referente = String(body.referente || "").trim();
    if (!clienteNome) throw new HttpError(400, "Informe o nome do pagador/cliente.");
    if (!referente) throw new HttpError(400, "Informe a descrição referente ao recibo.");

    const numeroInput = sanitizeNullableText(body.numero);
    const legacyId = sanitizeNullableText(body.legacy_local_id);

    const row = await dbOne(
      `INSERT INTO public.recibos_avulsos
        (empresa_id, legacy_local_id, numero, cliente_id, os_id, cliente_nome, cliente_documento,
         cliente_telefone, valor, valor_extenso, referente, forma_pagamento, data_emissao,
         cidade, emitente_nome, emitente_cargo, observacoes, modelo_impressao, created_by)
       VALUES (
         $1, $2, COALESCE($3, public.gera_numero_recibo()), $4, $5, $6, $7,
         $8, $9, $10, $11, $12, COALESCE($13::timestamptz, now()),
         $14, $15, $16, $17, $18, $19
       )
       RETURNING *`,
      [
        user.empresa_id,
        legacyId,
        numeroInput,
        body.cliente_id ? assertUuid(String(body.cliente_id), "ID do cliente") : null,
        body.os_id ? assertUuid(String(body.os_id), "ID da OS") : null,
        clienteNome,
        sanitizeNullableText(body.cliente_documento),
        sanitizeNullableText(body.cliente_telefone),
        Math.max(0, Number(body.valor ?? 0)),
        String(body.valor_extenso || "").trim() || "zero reais",
        referente,
        String(body.forma_pagamento || "pix"),
        sanitizeNullableText(body.data_emissao),
        String(body.cidade || "Manaus - AM").trim(),
        String(body.emitente_nome || "BR3 Tech").trim(),
        sanitizeNullableText(body.emitente_cargo),
        sanitizeNullableText(body.observacoes),
        String(body.modelo_impressao || "duas_vias"),
        user.id,
      ],
    );
    return jsonResponse({ recibo: row }, 201);
  }

  if (subpath === "/sincronizar" && method === "POST") {
    const user = await requireAuth(request);
    interface SyncReciboBody {
      id?: string;
      legacy_local_id?: string;
      numero?: string;
      clienteId?: string;
      osId?: string;
      clienteNome?: string;
      cliente_nome?: string;
      clienteDocumento?: string;
      cliente_documento?: string;
      clienteTelefone?: string;
      cliente_telefone?: string;
      valor?: number;
      valorExtenso?: string;
      valor_extenso?: string;
      referente?: string;
      formaPagamento?: string;
      forma_pagamento?: string;
      dataEmissao?: string;
      data_emissao?: string;
      cidade?: string;
      emitenteNome?: string;
      emitente_nome?: string;
      emitenteCargo?: string;
      emitente_cargo?: string;
      observacoes?: string;
      modeloImpressao?: string;
      modelo_impressao?: string;
    }
    const body = await parseJsonBody<{ locais?: SyncReciboBody[] }>(request);
    const locais = Array.isArray(body.locais) ? body.locais : [];

    await dbTx(async (tx) => {
      for (const item of locais) {
        if (!item || typeof item !== "object") continue;
        const clienteNome = String(item.clienteNome || item.cliente_nome || "").trim();
        const referente = String(item.referente || "").trim();
        if (!clienteNome || !referente) continue;

        const legacyId = sanitizeNullableText(item.id || item.legacy_local_id);
        const numero = sanitizeNullableText(item.numero);
        if (!legacyId && !numero) continue;

        await tx.query(
          `INSERT INTO public.recibos_avulsos
            (empresa_id, legacy_local_id, numero, cliente_id, os_id, cliente_nome, cliente_documento,
             cliente_telefone, valor, valor_extenso, referente, forma_pagamento, data_emissao,
             cidade, emitente_nome, emitente_cargo, observacoes, modelo_impressao, created_by)
           VALUES (
             $1, $2, COALESCE($3, public.gera_numero_recibo()), $4, $5, $6, $7,
             $8, $9, $10, $11, $12, COALESCE($13::timestamptz, now()),
             $14, $15, $16, $17, $18, $19
           )
           ON CONFLICT DO NOTHING`,
          [
            user.empresa_id,
            legacyId,
            numero,
            item.clienteId && UUID_REGEX.test(String(item.clienteId)) ? String(item.clienteId) : null,
            item.osId && UUID_REGEX.test(String(item.osId)) ? String(item.osId) : null,
            clienteNome,
            sanitizeNullableText(item.clienteDocumento || item.cliente_documento),
            sanitizeNullableText(item.clienteTelefone || item.cliente_telefone),
            Math.max(0, Number(item.valor ?? 0)),
            String(item.valorExtenso || item.valor_extenso || "zero reais"),
            referente,
            String(item.formaPagamento || item.forma_pagamento || "pix"),
            sanitizeNullableText(item.dataEmissao || item.data_emissao),
            String(item.cidade || "Manaus - AM"),
            String(item.emitenteNome || item.emitente_nome || "BR3 Tech"),
            sanitizeNullableText(item.emitenteCargo || item.emitente_cargo),
            sanitizeNullableText(item.observacoes),
            String(item.modeloImpressao || item.modelo_impressao || "duas_vias"),
            user.id,
          ],
        );
      }
    });

    const { rows } = await dbQuery(
      `SELECT * FROM public.recibos_avulsos
       WHERE empresa_id = $1
       ORDER BY data_emissao DESC, created_at DESC`,
      [user.empresa_id],
    );
    return jsonResponse({ recibos: rows });
  }

  const idMatch = /^\/([^/]+)$/.exec(subpath);
  if (idMatch && method === "DELETE") {
    const user = await requireAdminOrAtendente(request);
    const reciboId = assertUuid(idMatch[1], "ID do recibo");
    await dbQuery("DELETE FROM public.recibos_avulsos WHERE id = $1 AND empresa_id = $2", [
      reciboId,
      user.empresa_id,
    ]);
    return jsonResponse({ ok: true });
  }

  return null;
}

async function handleFinanceiroRoutes(request: Request, pathname: string, method: string): Promise<Response | null> {
  if (pathname === "/api/financeiro" && method === "GET") {
    const user = await requireAuth(request);
    const [ordensRes, clientesRes, vendasRes, contasRes, recibosRes] = await Promise.all([
      dbQuery(
        `SELECT os.*,
                json_build_object('nome', c.nome, 'telefone', c.telefone) AS clientes
         FROM public.ordens_servico os
         LEFT JOIN public.clientes c ON c.id = os.cliente_id
         WHERE os.empresa_id = $1
         ORDER BY os.created_at DESC`,
        [user.empresa_id],
      ),
      dbQuery(
        "SELECT id, nome, documento, telefone, email, endereco FROM public.clientes WHERE empresa_id = $1 ORDER BY nome ASC",
        [user.empresa_id],
      ),
      dbQuery(
        "SELECT * FROM public.vendas WHERE empresa_id = $1 ORDER BY created_at DESC",
        [user.empresa_id],
      ),
      dbQuery(
        "SELECT * FROM public.contas_receber WHERE empresa_id = $1 ORDER BY data_vencimento ASC, created_at DESC",
        [user.empresa_id],
      ),
      dbQuery(
        "SELECT * FROM public.recibos_avulsos WHERE empresa_id = $1 ORDER BY data_emissao DESC, created_at DESC",
        [user.empresa_id],
      ),
    ]);

    return jsonResponse({
      ordens: ordensRes.rows,
      clientes: clientesRes.rows,
      vendas: vendasRes.rows,
      contasReceber: contasRes.rows,
      recibos: recibosRes.rows,
    });
  }

  const pagarMatch = /^\/api\/contas-receber\/([^/]+)\/pagar$/.exec(pathname);
  if (pagarMatch && method === "POST") {
    const user = await requireAdminOrAtendente(request);
    const contaId = assertUuid(pagarMatch[1], "ID da conta a receber");
    const body = await parseJsonBody<{
      valor_pago?: number;
      forma_pagamento?: string;
      observacoes?: string;
    }>(request);

    const updated = await dbOne(
      `UPDATE public.contas_receber
       SET status = 'pago',
           valor_pago = COALESCE($3, valor),
           forma_pagamento = COALESCE($4::public.forma_pagamento_comercial, forma_pagamento),
           data_pagamento = now(),
           observacoes = COALESCE($5, observacoes)
       WHERE id = $1 AND empresa_id = $2
       RETURNING *`,
      [
        contaId,
        user.empresa_id,
        body.valor_pago !== undefined ? Math.max(0, Number(body.valor_pago)) : null,
        sanitizeNullableText(body.forma_pagamento),
        sanitizeNullableText(body.observacoes),
      ],
    );

    if (!updated) throw new HttpError(404, "Conta a receber não encontrada.");
    return jsonResponse({ conta: updated });
  }

  return null;
}

async function handleOrcamentosRoutes(
  request: Request,
  url: URL,
  subpath: string,
  method: string,
): Promise<Response | null> {
  if (subpath === "" && method === "GET") {
    const user = await requireAuth(request);
    const data = await listarOrcamentosDashboardDb(authUserParaContexto(user), parseFiltrosOrcamento(url));
    return jsonResponse(data);
  }

  if (subpath === "/formulario" && method === "GET") {
    const user = await requireAuth(request);
    const orcIdParam = url.searchParams.get("id") || undefined;
    const orcId = orcIdParam ? assertUuid(orcIdParam, "ID do orçamento") : undefined;
    const data = await obterDadosFormularioOrcamentoDb(authUserParaContexto(user), orcId);
    return jsonResponse(data);
  }

  if (subpath === "/salvar" && method === "POST") {
    const user = await requireAuth(request);
    const body = await parseJsonBody<Record<string, unknown>>(request);
    const data = await salvarOrcamentoDb(authUserParaContexto(user), body as never);
    return jsonResponse(data);
  }

  if (subpath === "/empresa-config" && method === "GET") {
    const user = await requireAuth(request);
    const empresa = await obterEmpresaConfigDb(user.empresa_id);
    return jsonResponse({ empresa });
  }

  if (subpath === "/empresa-config" && (method === "PUT" || method === "POST")) {
    const user = await requireAuth(request);
    const body = await parseJsonBody<Record<string, unknown>>(request);
    const empresa = await salvarEmpresaConfigDb(authUserParaContexto(user), body as never);
    return jsonResponse({ empresa });
  }

  if (subpath === "/modelos-condicao" && method === "POST") {
    const user = await requireAuth(request);
    const body = await parseJsonBody<Record<string, unknown>>(request);
    const modelo = await salvarModeloCondicaoDb(authUserParaContexto(user), body as never);
    return jsonResponse({ modelo });
  }

  const delModeloMatch = /^\/modelos-condicao\/([^/]+)$/.exec(subpath);
  if (delModeloMatch && method === "DELETE") {
    const user = await requireAuth(request);
    const res = await excluirModeloCondicaoDb(authUserParaContexto(user), assertUuid(delModeloMatch[1], "ID do modelo"));
    return jsonResponse(res);
  }

  if (subpath === "/servicos" && method === "POST") {
    const user = await requireAuth(request);
    const body = await parseJsonBody<Record<string, unknown>>(request);
    const servico = await cadastrarServicoCatalogoDb(authUserParaContexto(user), body as never);
    return jsonResponse({ servico }, 201);
  }

  if (subpath === "/notificacoes/nao-lidas" && method === "GET") {
    const user = await requireAuth(request);
    const total = await contarNotificacoesNaoLidasDb(authUserParaContexto(user));
    return jsonResponse({ total });
  }

  if (subpath === "/notificacoes/lida" && method === "POST") {
    const user = await requireAuth(request);
    const body = await parseJsonBody<{ notificacaoId?: string }>(request);
    const res = await marcarNotificacaoOrcamentoLidaDb(
      authUserParaContexto(user),
      body.notificacaoId ? assertUuid(body.notificacaoId, "ID da notificação") : undefined,
    );
    return jsonResponse(res);
  }

  const revokeTokenMatch = /^\/tokens\/([^/]+)$/.exec(subpath);
  if (revokeTokenMatch && method === "DELETE") {
    const user = await requireAuth(request);
    const res = await revogarTokenCompartilhamentoDb(
      authUserParaContexto(user),
      assertUuid(revokeTokenMatch[1], "ID do token"),
    );
    return jsonResponse(res);
  }

  const actionMatch = /^\/([^/]+)\/(duplicar|status|token|converter-os|converter-venda)$/.exec(subpath);
  if (actionMatch && method === "POST") {
    const user = await requireAuth(request);
    const orcId = assertUuid(actionMatch[1], "ID do orçamento");
    const action = actionMatch[2];
    const ctx = authUserParaContexto(user);
    const body = await parseJsonBody<{
      modo?: string;
      novoStatus?: string;
      observacao?: string;
      identificacaoCliente?: string;
      diasValidade?: number;
      revogarAnteriores?: boolean;
      tecnicoId?: string | null;
      aparelho?: string | null;
      statusInicial?: OsStatus;
      gerarContasReceber?: boolean;
      marcarEntradaPaga?: boolean;
      baixarEstoque?: boolean;
    }>(request);

    if (action === "duplicar") {
      const modo = body.modo === "nova_versao" ? "nova_versao" : "copia";
      return jsonResponse(await duplicarOrcamentoDb(ctx, orcId, modo));
    }
    if (action === "status") {
      return jsonResponse(
        await alterarStatusOrcamentoDb(ctx, {
          orcamentoId: orcId,
          novoStatus: body.novoStatus as never,
          observacao: sanitizeNullableText(body.observacao) || undefined,
          identificacaoCliente: sanitizeNullableText(body.identificacaoCliente) || undefined,
        }),
      );
    }
    if (action === "token") {
      const tokenParams: {
        orcamentoId: string;
        diasValidade?: number;
        revogarAnteriores?: boolean;
      } = {
        orcamentoId: orcId,
        revogarAnteriores: Boolean(body.revogarAnteriores),
      };
      if (body.diasValidade !== undefined) {
        tokenParams.diasValidade = Number(body.diasValidade);
      }
      return jsonResponse(await gerarTokenCompartilhamentoDb(ctx, tokenParams));
    }
    if (action === "converter-os") {
      const convOsParams: {
        orcamentoId: string;
        tecnicoId?: string | null;
        aparelho?: string | null;
        statusInicial?: OsStatus;
        gerarContasReceber?: boolean;
      } = {
        orcamentoId: orcId,
        tecnicoId: body.tecnicoId ? assertUuid(String(body.tecnicoId), "ID do técnico") : null,
        aparelho: sanitizeNullableText(body.aparelho),
      };
      if (body.statusInicial) convOsParams.statusInicial = body.statusInicial;
      if (body.gerarContasReceber !== undefined) {
        convOsParams.gerarContasReceber = Boolean(body.gerarContasReceber);
      }
      return jsonResponse(await converterOrcamentoEmOsDb(ctx, convOsParams));
    }
    if (action === "converter-venda") {
      const convVendaParams: {
        orcamentoId: string;
        gerarContasReceber?: boolean;
        marcarEntradaPaga?: boolean;
        baixarEstoque?: boolean;
      } = { orcamentoId: orcId };
      if (body.gerarContasReceber !== undefined) {
        convVendaParams.gerarContasReceber = Boolean(body.gerarContasReceber);
      }
      if (body.marcarEntradaPaga !== undefined) {
        convVendaParams.marcarEntradaPaga = Boolean(body.marcarEntradaPaga);
      }
      if (body.baixarEstoque !== undefined) {
        convVendaParams.baixarEstoque = Boolean(body.baixarEstoque);
      }
      return jsonResponse(await converterOrcamentoEmVendaDb(ctx, convVendaParams));
    }
  }

  const idMatch = /^\/([^/]+)$/.exec(subpath);
  if (idMatch && method === "GET") {
    const user = await requireAuth(request);
    const data = await obterOrcamentoDetalheDb(authUserParaContexto(user), assertUuid(idMatch[1], "ID do orçamento"));
    return jsonResponse(data);
  }
  if (idMatch && method === "DELETE") {
    const user = await requireAuth(request);
    const data = await excluirOrcamentoDb(authUserParaContexto(user), assertUuid(idMatch[1], "ID do orçamento"));
    return jsonResponse(data);
  }

  return null;
}

async function handlePublicRoutes(request: Request, subpath: string, method: string): Promise<Response | null> {
  const orcGetMatch = /^\/orcamento\/([^/]+)$/.exec(subpath);
  if (orcGetMatch && method === "GET") {
    const data = await obterOrcamentoPublicoDb(decodeURIComponent(orcGetMatch[1] || ""));
    return jsonResponse(data);
  }

  const orcRespMatch = /^\/orcamento\/([^/]+)\/responder$/.exec(subpath);
  if (orcRespMatch && method === "POST") {
    const body = await parseJsonBody<{
      decisao?: "aprovado" | "recusado";
      identificacao?: string;
      documento?: string | null;
      observacoes?: string | null;
      assinaturaDataUrl?: string | null;
    }>(request);

    if (body.decisao !== "aprovado" && body.decisao !== "recusado") {
      throw new HttpError(400, "Decisão deve ser 'aprovado' ou 'recusado'.");
    }

    const res = await responderOrcamentoPublicoDb({
      token: decodeURIComponent(orcRespMatch[1] || ""),
      decisao: body.decisao,
      identificacao: String(body.identificacao || ""),
      documento: sanitizeNullableText(body.documento),
      observacoes: sanitizeNullableText(body.observacoes),
      assinaturaDataUrl: sanitizeNullableText(body.assinaturaDataUrl),
      userAgent: request.headers.get("user-agent"),
    });
    return jsonResponse(res);
  }

  const aprovMatch = /^\/aprovacao\/([^/]+)$/.exec(subpath);
  if (aprovMatch && method === "GET") {
    const osId = assertUuid(aprovMatch[1], "ID da OS");
    const ordem = await dbOne<{
      id: string;
      empresa_id: string;
      numero: string;
      aparelho: string;
      marca: string | null;
      modelo: string | null;
      defeito_relatado: string;
      estado_fisico: string | null;
      diagnostico: string | null;
      valor_pecas: number;
      valor_mao_obra: number;
      prazo: string | null;
      status: OsStatus;
      garantia_dias: number;
      created_at: string;
      cliente_id: string | null;
      cliente_nome: string | null;
      cliente_documento: string | null;
      responsavel_nome: string | null;
    }>(
      `SELECT os.id, os.empresa_id, os.numero, os.aparelho, os.marca, os.modelo,
              os.defeito_relatado, os.estado_fisico, os.diagnostico, os.valor_pecas, os.valor_mao_obra,
              os.prazo, os.status, os.garantia_dias, os.created_at,
              c.id AS cliente_id, c.nome AS cliente_nome, c.documento AS cliente_documento,
              COALESCE(t.nome, cb.nome) AS responsavel_nome
       FROM public.ordens_servico os
       LEFT JOIN public.clientes c ON c.id = os.cliente_id
       LEFT JOIN public.users t ON t.id = os.tecnico_id
       LEFT JOIN public.users cb ON cb.id = os.created_by
       WHERE os.id = $1`,
      [osId],
    );
    if (!ordem) throw new HttpError(404, "Ordem de serviço não encontrada.");

    const empresa = await obterEmpresaConfigDb(ordem.empresa_id);
    const { cliente_id, cliente_nome, cliente_documento, responsavel_nome, ...rest } = ordem;
    return jsonResponse({
      ordem: {
        ...rest,
        clientes: {
          id: cliente_id,
          nome: cliente_nome || "Cliente",
          documento: cliente_documento,
        },
        profiles: responsavel_nome ? { nome: responsavel_nome } : null,
      },
      empresa: {
        nome_fantasia: empresa.nome_fantasia,
        telefone: empresa.telefone,
        whatsapp: empresa.whatsapp,
      },
    });
  }

  if (aprovMatch && method === "POST") {
    const osId = assertUuid(aprovMatch[1], "ID da OS");
    const body = await parseJsonBody<{
      decisao?: "aprovado" | "recusado";
      identificacao?: string | null;
      observacao?: string | null;
      estado_fisico?: string | null;
      usuario_nome?: string | null;
    }>(request);

    if (body.decisao !== "aprovado" && body.decisao !== "recusado") {
      throw new HttpError(400, "Decisão inválida.");
    }

    const novoStatus: OsStatus = body.decisao === "aprovado" ? "em_reparo" : "orcamento_recusado";
    const ident = sanitizeNullableText(body.identificacao);
    const obsExtra = sanitizeNullableText(body.observacao);
    const usuarioNomeInput = sanitizeNullableText(body.usuario_nome);

    const ordem = await dbTx(async (tx) => {
      const atualRes = await tx.query<{ id: string; status: OsStatus; estado_fisico: string | null }>(
        "SELECT id, status, estado_fisico FROM public.ordens_servico WHERE id = $1 FOR UPDATE",
        [osId],
      );
      const atual = atualRes.rows[0];
      if (!atual) throw new HttpError(404, "Ordem de serviço não encontrada.");

      const statusesPermitidos = new Set<OsStatus>([
        "recebida",
        "em_diagnostico",
        "orcamento_enviado",
        "aguardando_aprovacao",
      ]);
      if (!statusesPermitidos.has(atual.status)) {
        throw new HttpError(
          409,
          `Esta OS já foi processada anteriormente (status atual: ${atual.status}).`,
        );
      }

      const nextEstado = body.estado_fisico !== undefined ? body.estado_fisico : atual.estado_fisico;
      const upd = await tx.query(
        `UPDATE public.ordens_servico
         SET status = $2,
             estado_fisico = $3
         WHERE id = $1
         RETURNING id, numero, aparelho, status, estado_fisico`,
        [osId, novoStatus, nextEstado],
      );

      const obs =
        obsExtra ||
        (body.decisao === "aprovado"
          ? `Orçamento aprovado pelo cliente via link público.${ident ? ` Identificação: ${ident}.` : ""}`
          : `Orçamento recusado pelo cliente via link público.${ident ? ` Identificação: ${ident}.` : ""}`);

      await tx.query(
        `INSERT INTO public.os_historico (os_id, status, observacao, usuario_nome)
         VALUES ($1, $2, $3, $4)`,
        [
          osId,
          novoStatus,
          obs,
          usuarioNomeInput || (ident ? `Cliente: ${ident}` : "Cliente (Aprovação Digital)"),
        ],
      );

      return upd.rows[0]!;
    });

    return jsonResponse({ ok: true, ordem });
  }

  return null;
}

async function handleAdminBackup(request: Request): Promise<Response> {
  const admin = await requireAdmin(request);
  const eid = admin.empresa_id;

  const [
    empresaRes,
    usuariosRes,
    clientesRes,
    pecasRes,
    servicosRes,
    modelosRes,
    ordensRes,
    osHistRes,
    orcamentosRes,
    orcItensRes,
    vendasRes,
    vendaItensRes,
    contasRes,
    recibosRes,
  ] = await Promise.all([
    dbQuery("SELECT * FROM public.empresa_config WHERE id = $1", [eid]),
    dbQuery(`SELECT ${USER_PUBLIC_COLS} FROM public.users WHERE empresa_id = $1 ORDER BY created_at ASC`, [eid]),
    dbQuery("SELECT * FROM public.clientes WHERE empresa_id = $1 ORDER BY created_at ASC", [eid]),
    dbQuery("SELECT * FROM public.pecas WHERE empresa_id = $1 ORDER BY nome ASC", [eid]),
    dbQuery("SELECT * FROM public.servicos_catalogo WHERE empresa_id = $1 ORDER BY nome ASC", [eid]),
    dbQuery("SELECT * FROM public.orcamento_condicoes_modelos WHERE empresa_id = $1 ORDER BY created_at ASC", [eid]),
    dbQuery("SELECT * FROM public.ordens_servico WHERE empresa_id = $1 ORDER BY created_at ASC", [eid]),
    dbQuery(
      `SELECT h.* FROM public.os_historico h
       INNER JOIN public.ordens_servico os ON os.id = h.os_id
       WHERE os.empresa_id = $1
       ORDER BY h.created_at ASC`,
      [eid],
    ),
    dbQuery("SELECT * FROM public.orcamentos WHERE empresa_id = $1 ORDER BY created_at ASC", [eid]),
    dbQuery(
      `SELECT i.* FROM public.orcamento_itens i
       INNER JOIN public.orcamentos o ON o.id = i.orcamento_id
       WHERE o.empresa_id = $1
       ORDER BY i.ordem ASC`,
      [eid],
    ),
    dbQuery("SELECT * FROM public.vendas WHERE empresa_id = $1 ORDER BY created_at ASC", [eid]),
    dbQuery(
      `SELECT vi.* FROM public.venda_itens vi
       INNER JOIN public.vendas v ON v.id = vi.venda_id
       WHERE v.empresa_id = $1
       ORDER BY vi.created_at ASC`,
      [eid],
    ),
    dbQuery("SELECT * FROM public.contas_receber WHERE empresa_id = $1 ORDER BY created_at ASC", [eid]),
    dbQuery("SELECT * FROM public.recibos_avulsos WHERE empresa_id = $1 ORDER BY created_at ASC", [eid]),
  ]);

  return jsonResponse({
    sistema: "BR3 Tech / MasterTech (Render PostgreSQL)",
    gerado_em: new Date().toISOString(),
    empresa_id: eid,
    tabelas: {
      empresa_config: empresaRes.rows,
      users: usuariosRes.rows,
      clientes: clientesRes.rows,
      pecas: pecasRes.rows,
      servicos_catalogo: servicosRes.rows,
      orcamento_condicoes_modelos: modelosRes.rows,
      ordens_servico: ordensRes.rows,
      os_historico: osHistRes.rows,
      orcamentos: orcamentosRes.rows,
      orcamento_itens: orcItensRes.rows,
      vendas: vendasRes.rows,
      venda_itens: vendaItensRes.rows,
      contas_receber: contasRes.rows,
      recibos_avulsos: recibosRes.rows,
    },
  });
}

// ============================================================================
// ENTRYPOINT PRINCIPAL
// ============================================================================

export async function handleApiRequest(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const pathname = url.pathname;
  const method = request.method.toUpperCase();

  if (pathname === "/api/health" && method === "GET") {
    return await handleHealth();
  }

  try {
    await ensureDbReady();

    if (pathname.startsWith("/api/auth")) {
      const res = await handleAuthRoutes(request, pathname.slice("/api/auth".length), method);
      if (res) return res;
    }

    if (pathname.startsWith("/api/usuarios")) {
      const res = await handleUsuariosRoutes(request, pathname.slice("/api/usuarios".length), method);
      if (res) return res;
    }

    if (pathname === "/api/painel" && method === "GET") {
      const user = await requireAuth(request);
      const [ordensRes, pecasRes, orcamentosRes] = await Promise.all([
        dbQuery(
          `SELECT os.id, os.numero, os.aparelho, os.status, os.prazo,
                  os.valor_pecas, os.valor_mao_obra, os.entregue_em, os.created_at,
                  json_build_object('nome', c.nome) AS clientes
           FROM public.ordens_servico os
           LEFT JOIN public.clientes c ON c.id = os.cliente_id
           WHERE os.empresa_id = $1
           ORDER BY os.created_at DESC`,
          [user.empresa_id],
        ),
        dbQuery(
          "SELECT id, nome, codigo, quantidade, quantidade_minima, preco FROM public.pecas WHERE empresa_id = $1 ORDER BY nome ASC",
          [user.empresa_id],
        ),
        dbQuery(
          "SELECT id, status, valor_total, data_validade, substituido_por_id, created_at FROM public.orcamentos WHERE empresa_id = $1 AND deleted_at IS NULL",
          [user.empresa_id],
        ),
      ]);
      return jsonResponse({
        ordens: ordensRes.rows,
        pecas: pecasRes.rows,
        orcamentos: orcamentosRes.rows,
      });
    }

    if (pathname.startsWith("/api/clientes")) {
      const res = await handleClientesRoutes(request, pathname.slice("/api/clientes".length), method);
      if (res) return res;
    }

    if (pathname.startsWith("/api/pecas")) {
      const res = await handlePecasRoutes(request, pathname.slice("/api/pecas".length), method);
      if (res) return res;
    }

    if (pathname.startsWith("/api/ordens")) {
      const res = await handleOrdensRoutes(request, pathname.slice("/api/ordens".length), method);
      if (res) return res;
    }

    if (pathname.startsWith("/api/recibos")) {
      const res = await handleRecibosRoutes(request, pathname.slice("/api/recibos".length), method);
      if (res) return res;
    }

    if (pathname === "/api/financeiro" || pathname.startsWith("/api/contas-receber/")) {
      const res = await handleFinanceiroRoutes(request, pathname, method);
      if (res) return res;
    }

    if (pathname.startsWith("/api/orcamentos")) {
      const res = await handleOrcamentosRoutes(request, url, pathname.slice("/api/orcamentos".length), method);
      if (res) return res;
    }

    if (pathname.startsWith("/api/public")) {
      const res = await handlePublicRoutes(request, pathname.slice("/api/public".length), method);
      if (res) return res;
    }

    if (pathname === "/api/admin/backup-json" && method === "GET") {
      return await handleAdminBackup(request);
    }

    return jsonResponse({ error: `Rota de API não encontrada: ${method} ${pathname}` }, 404);
  } catch (err) {
    return mapErrorToResponse(err);
  }
}
