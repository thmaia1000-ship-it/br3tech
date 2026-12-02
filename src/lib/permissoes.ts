import { apiFetch, getCurrentUser } from "@/lib/api-client";
import type { OsStatus } from "@/lib/br3";
import {
  deserializarEstadoEConferencia,
  serializarEstadoEConferencia,
} from "@/lib/conferencia-aparelho";
import type { Database } from "@/types/database";

export type AppRole = Database["public"]["Enums"]["app_role"];

export interface ReaberturaRegistro {
  dataHora: string;
  autorizadoPorAdminNome: string;
  autorizadoPorAdminEmail: string;
  autorizadoPorAdminId?: string | undefined;
  solicitanteNome?: string | undefined;
  solicitanteId?: string | undefined;
  motivo: string;
  statusAnterior: string;
  novoStatus: string;
}

let ultimoAdminAutorizado: { email: string; token: string; exp: number } | null = null;

/**
 * Busca a lista de usuários com perfil Administrador para seleção na autorização
 */
export async function buscarAdministradores(): Promise<
  Array<{ id: string; nome: string; email: string }>
> {
  try {
    const res = await apiFetch<{
      usuarios: Array<{ id: string; nome: string; email: string; role: AppRole; ativo: boolean }>;
    }>("/api/usuarios/equipe");

    const admins = (res.usuarios ?? []).filter((u) => u.ativo && u.role === "admin");
    const lista = admins.length > 0 ? admins : (res.usuarios ?? []).filter((u) => u.ativo);

    return lista.map((u) => ({
      id: u.id,
      nome: u.nome || u.email || "Administrador BR3",
      email: u.email || "",
    }));
  } catch (err) {
    console.error("Erro ao buscar lista de administradores:", err);
    return [];
  }
}

/**
 * Valida a senha real do Administrador no backend antes de autorizar operação sensível
 */
export async function validarSenhaAdmin(
  email: string,
  senhaDigitada: string,
): Promise<{
  valido: boolean;
  admin?: { id: string; nome: string; email: string };
  adminId?: string;
  adminNome?: string;
  adminEmail?: string;
  erro?: string;
}> {
  const emailLimpo = email.trim().toLowerCase();
  if (!emailLimpo || !senhaDigitada) {
    return { valido: false, erro: "Selecione o administrador e informe a senha." };
  }

  try {
    const current = await getCurrentUser();
    if (!current) {
      return { valido: false, erro: "Sessão expirada. Faça login novamente." };
    }

    const res = await apiFetch<{
      ok: boolean;
      admin: { id: string; nome: string; email: string };
      adminToken?: string;
    }>("/api/auth/verify-admin", {
      method: "POST",
      json: { email: emailLimpo, senha: senhaDigitada },
    });

    if (res.adminToken) {
      ultimoAdminAutorizado = {
        email: res.admin.email.toLowerCase(),
        token: res.adminToken,
        exp: Date.now() + 280_000,
      };
    }

    const adminNome = res.admin.nome || emailLimpo.split("@")[0] || "Administrador";
    return {
      valido: true,
      admin: { id: res.admin.id, nome: adminNome, email: res.admin.email },
      adminId: res.admin.id,
      adminNome,
      adminEmail: res.admin.email,
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Falha na validação das credenciais do administrador.";
    return { valido: false, erro: message };
  }
}

/**
 * Executa a reabertura oficial da Ordem de Serviço com registro de auditoria no PostgreSQL
 */
export async function reabrirOrdemServico({
  osId,
  numeroOS: _numeroOS,
  statusAnterior,
  novoStatus,
  motivo,
  adminNome,
  adminEmail,
  adminId: _adminId,
  solicitanteNome: _solicitanteNome,
  solicitanteId: _solicitanteId,
}: {
  osId: string;
  numeroOS: string;
  statusAnterior: string;
  novoStatus: OsStatus;
  motivo: string;
  adminNome: string;
  adminEmail: string;
  adminId?: string | undefined;
  solicitanteNome: string;
  solicitanteId?: string | undefined;
}) {
  const detalhe = await apiFetch<{ ordem: { estado_fisico: string | null } }>(
    `/api/ordens/${encodeURIComponent(osId)}`,
  );
  if (!detalhe?.ordem) {
    throw new Error("Ordem de serviço não encontrada para reabertura.");
  }

  const { conferencia, observacoes, midias, assinaturaAutorizacao, encerramento } =
    deserializarEstadoEConferencia(detalhe.ordem.estado_fisico);

  const agoraIso = new Date().toISOString();
  const encerramentoAtualizado = encerramento
    ? {
        ...encerramento,
        reabertoEm: agoraIso,
        reabertoPor: adminNome,
        motivoReabertura: motivo.trim(),
      }
    : null;

  const novoEstadoFisico = serializarEstadoEConferencia(
    conferencia,
    observacoes,
    midias,
    assinaturaAutorizacao,
    encerramentoAtualizado,
  );

  const tokenValido =
    ultimoAdminAutorizado &&
    ultimoAdminAutorizado.email === adminEmail.trim().toLowerCase() &&
    ultimoAdminAutorizado.exp > Date.now()
      ? ultimoAdminAutorizado.token
      : undefined;

  await apiFetch(`/api/ordens/${encodeURIComponent(osId)}/reabrir`, {
    method: "POST",
    json: {
      adminEmail,
      adminToken: tokenValido,
      motivo: motivo.trim() || `Reabertura de ${statusAnterior} para ${novoStatus}`,
      novoStatus,
      estado_fisico: novoEstadoFisico,
    },
  });

  ultimoAdminAutorizado = null;
  return { sucesso: true, novoStatus };
}
