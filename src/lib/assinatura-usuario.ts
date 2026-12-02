import { apiFetch, getCurrentUser, getSessionInfo, notifyAuthChange } from "@/lib/api-client";

export interface AssinaturaUsuarioRegistro {
  userId: string;
  nome: string;
  dataUrl: string;
  atualizadoEm: string;
  tipo?: "desenho" | "upload";
}

export const ASSINATURAS_STORAGE_KEY = "br3_assinaturas_digitais_usuarios_v1";
export const MINHA_ASSINATURA_KEY = "br3_minha_assinatura_digital_v1";

/**
 * Retorna o mapa completo de todas as assinaturas de usuários registradas no cache local
 */
export function listarTodasAssinaturas(): Record<string, AssinaturaUsuarioRegistro> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(ASSINATURAS_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw);
  } catch (err) {
    console.error("Erro ao carregar mapa de assinaturas:", err);
    return {};
  }
}

/**
 * Obtém a assinatura digital cadastrada para um usuário específico
 */
export function obterAssinaturaUsuario(userId?: string | null): string | null {
  if (!userId || typeof window === "undefined") return null;
  const mapa = listarTodasAssinaturas();
  if (mapa[userId]?.dataUrl) {
    return mapa[userId].dataUrl;
  }
  return null;
}

/**
 * Obtém a assinatura digital do usuário atualmente logado ou a assinatura padrão de fallback
 */
export function obterMinhaAssinatura(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const direta = localStorage.getItem(MINHA_ASSINATURA_KEY);
    if (direta) return direta;

    const mapa = listarTodasAssinaturas();
    const chaves = Object.keys(mapa);
    const primeiraChave = chaves[0];
    if (primeiraChave) {
      return mapa[primeiraChave]?.dataUrl ?? null;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Obtém a assinatura do técnico responsável da OS, caindo para a do usuário logado se não houver
 */
export function obterAssinaturaTecnicoOuLoja(tecnicoId?: string | null): string | null {
  if (tecnicoId) {
    const assTecnico = obterAssinaturaUsuario(tecnicoId);
    if (assTecnico) return assTecnico;
  }
  return obterMinhaAssinatura();
}

/**
 * Salva a assinatura digital de um usuário (cache local + tabela profiles + user_metadata)
 */
export async function salvarAssinaturaUsuario(
  userId: string,
  dataUrl: string,
  nome = "Colaborador",
  tipo: "desenho" | "upload" = "desenho",
): Promise<void> {
  if (!userId || !dataUrl || typeof window === "undefined") return;

  const agora = new Date().toISOString();
  const mapa = listarTodasAssinaturas();
  mapa[userId] = {
    userId,
    nome,
    dataUrl,
    atualizadoEm: agora,
    tipo,
  };

  localStorage.setItem(ASSINATURAS_STORAGE_KEY, JSON.stringify(mapa));

  // Persiste centralmente no servidor (disponível para todos os dispositivos)
  try {
    const user = await getCurrentUser();
    if (user) {
      if (user.id === userId) {
        localStorage.setItem(MINHA_ASSINATURA_KEY, dataUrl);
        await apiFetch("/api/auth/me/assinatura", {
          method: "PATCH",
          json: {
            assinatura_digital: dataUrl,
            assinatura_tipo: tipo,
          },
        });
        notifyAuthChange("USER_UPDATED");
      } else if (user.role === "admin") {
        await apiFetch(`/api/usuarios/${encodeURIComponent(userId)}`, {
          method: "PATCH",
          json: {
            assinatura_digital: dataUrl,
            assinatura_tipo: tipo,
          },
        });
      }
    }
  } catch (err) {
    console.warn("Aviso ao sincronizar assinatura digital com o servidor:", err);
  }

  window.dispatchEvent(
    new CustomEvent("br3_assinatura_usuario_atualizada", {
      detail: { userId, dataUrl },
    }),
  );
}

/**
 * Remove a assinatura digital de um usuário
 */
export async function removerAssinaturaUsuario(userId: string): Promise<void> {
  if (!userId || typeof window === "undefined") return;

  const mapa = listarTodasAssinaturas();
  delete mapa[userId];
  localStorage.setItem(ASSINATURAS_STORAGE_KEY, JSON.stringify(mapa));

  try {
    const user = await getCurrentUser();
    if (user) {
      if (user.id === userId) {
        localStorage.removeItem(MINHA_ASSINATURA_KEY);
        await apiFetch("/api/auth/me/assinatura", {
          method: "PATCH",
          json: {
            assinatura_digital: null,
            assinatura_tipo: null,
          },
        });
        notifyAuthChange("USER_UPDATED");
      } else if (user.role === "admin") {
        await apiFetch(`/api/usuarios/${encodeURIComponent(userId)}`, {
          method: "PATCH",
          json: {
            assinatura_digital: null,
            assinatura_tipo: null,
          },
        });
      }
    }
  } catch {
    // Fallback offline silencioso
  }

  window.dispatchEvent(
    new CustomEvent("br3_assinatura_usuario_atualizada", {
      detail: { userId, dataUrl: null },
    }),
  );
}

/**
 * Centraliza bidirecionalmente assinaturas entre LocalStorage, user_metadata e public.profiles.
 * Silenciosa quando a coluna ainda não existe no projeto conectado.
 */
export async function sincronizarAssinaturasComSupabase(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    const sessao = await getSessionInfo();
    const user = sessao?.user;
    if (!user) return;

    const mapa = listarTodasAssinaturas();
    let alterouLocal = false;

    const aplicarPerfilNoMapa = (perfil: {
      id: string;
      nome: string;
      assinatura_digital: string | null;
      assinatura_atualizada_em: string | null;
      assinatura_tipo: string | null;
    }) => {
      if (!perfil.assinatura_digital) return false;
      const localAtual = mapa[perfil.id];
      const remotoMaisNovo =
        !localAtual ||
        (perfil.assinatura_atualizada_em &&
          localAtual.atualizadoEm &&
          perfil.assinatura_atualizada_em > localAtual.atualizadoEm);

      if (remotoMaisNovo) {
        mapa[perfil.id] = {
          userId: perfil.id,
          nome: perfil.nome || "Colaborador",
          dataUrl: perfil.assinatura_digital,
          atualizadoEm: perfil.assinatura_atualizada_em || new Date().toISOString(),
          tipo: perfil.assinatura_tipo === "upload" ? "upload" : "desenho",
        };
        alterouLocal = true;
      }
      return true;
    };

    if (user.role === "admin") {
      try {
        const res = await apiFetch<{
          usuarios: Array<{
            id: string;
            nome: string;
            assinatura_digital: string | null;
            assinatura_atualizada_em: string | null;
            assinatura_tipo: string | null;
          }>;
        }>("/api/usuarios");

        for (const perfil of res.usuarios ?? []) {
          const temRemota = aplicarPerfilNoMapa(perfil);
          if (!temRemota && mapa[perfil.id]?.dataUrl) {
            await apiFetch(`/api/usuarios/${encodeURIComponent(perfil.id)}`, {
              method: "PATCH",
              json: {
                assinatura_digital: mapa[perfil.id]!.dataUrl,
                assinatura_tipo: mapa[perfil.id]!.tipo || "desenho",
              },
            }).catch(() => {});
          }
        }
      } catch {
        // Fallback para sincronização apenas do próprio usuário
      }
    }

    const temPropriaRemota = aplicarPerfilNoMapa(user);
    if (!temPropriaRemota && mapa[user.id]?.dataUrl) {
      await apiFetch("/api/auth/me/assinatura", {
        method: "PATCH",
        json: {
          assinatura_digital: mapa[user.id]!.dataUrl,
          assinatura_tipo: mapa[user.id]!.tipo || "desenho",
        },
      }).catch(() => {});
    }

    if (mapa[user.id]?.dataUrl) {
      localStorage.setItem(MINHA_ASSINATURA_KEY, mapa[user.id]!.dataUrl);
    }

    if (alterouLocal) {
      localStorage.setItem(ASSINATURAS_STORAGE_KEY, JSON.stringify(mapa));
      window.dispatchEvent(
        new CustomEvent("br3_assinatura_usuario_atualizada", {
          detail: { userId: user.id, dataUrl: mapa[user.id]?.dataUrl ?? null },
        }),
      );
    }
  } catch {
    // Fallback silencioso
  }
}
