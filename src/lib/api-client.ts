import type { AppRole } from "@/lib/orcamentos-calculos";

export interface AuthUser {
  id: string;
  empresa_id: string;
  nome: string;
  email: string;
  role: AppRole;
  telefone: string | null;
  ativo: boolean;
  assinatura_digital: string | null;
  assinatura_atualizada_em: string | null;
  assinatura_tipo: string | null;
}

export interface SessionInfo {
  user: AuthUser | null;
  authenticated: boolean;
  precisaPrimeiroAdmin: boolean;
}

export type AuthChangeEvent = "SIGNED_IN" | "SIGNED_OUT" | "USER_UPDATED";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const listeners = new Set<(event: AuthChangeEvent) => void>();

export function subscribeAuth(listener: (event: AuthChangeEvent) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function notifyAuthChange(event: AuthChangeEvent): void {
  for (const listener of listeners) {
    try {
      listener(event);
    } catch {
      // ignora erro isolado de listener
    }
  }
}

export async function apiFetch<T = unknown>(
  path: string,
  init: RequestInit & { json?: unknown } = {},
): Promise<T> {
  const { json, headers: rawHeaders, ...rest } = init;
  const headers = new Headers(rawHeaders);

  let body = rest.body;
  if (json !== undefined) {
    body = JSON.stringify(json);
    if (!headers.has("content-type")) {
      headers.set("content-type", "application/json");
    }
  } else if (typeof body === "string" && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }

  const fetchInit: RequestInit = {
    ...rest,
    headers,
    credentials: "include",
  };
  if (body !== undefined) {
    fetchInit.body = body;
  }

  const response = await fetch(path, fetchInit);

  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { error: text };
    }
  }

  if (!response.ok) {
    const errMsg =
      parsed && typeof parsed === "object" && "error" in parsed && typeof (parsed as { error?: unknown }).error === "string"
        ? (parsed as { error: string }).error
        : `Erro HTTP ${response.status}`;

    if (
      response.status === 401 &&
      !path.startsWith("/api/auth/session") &&
      !path.startsWith("/api/auth/login") &&
      !path.startsWith("/api/auth/bootstrap-admin") &&
      !path.startsWith("/api/auth/verify-admin")
    ) {
      notifyAuthChange("SIGNED_OUT");
    }

    throw new ApiError(response.status, errMsg);
  }

  return parsed as T;
}

export async function getSessionInfo(): Promise<SessionInfo> {
  return await apiFetch<SessionInfo>("/api/auth/session", { method: "GET" });
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  try {
    const info = await getSessionInfo();
    return info.user;
  } catch {
    return null;
  }
}

export async function loginWithPassword(email: string, senha: string): Promise<{ user: AuthUser }> {
  const res = await apiFetch<{ user: AuthUser; authenticated: boolean }>("/api/auth/login", {
    method: "POST",
    json: { email, senha },
  });
  notifyAuthChange("SIGNED_IN");
  return { user: res.user };
}

export async function bootstrapFirstAdmin(params: {
  nome: string;
  email: string;
  senha: string;
  telefone?: string;
}): Promise<{ user: AuthUser }> {
  const res = await apiFetch<{ user: AuthUser; authenticated: boolean }>("/api/auth/bootstrap-admin", {
    method: "POST",
    json: params,
  });
  notifyAuthChange("SIGNED_IN");
  return { user: res.user };
}

export async function logoutSession(): Promise<void> {
  await apiFetch("/api/auth/logout", { method: "POST" }).catch(() => {});
  notifyAuthChange("SIGNED_OUT");
}

export async function getQrLoginToken(): Promise<{ token: string; nome: string }> {
  return await apiFetch<{ token: string; nome: string }>("/api/auth/qr-token", { method: "POST" });
}

export async function exchangeQrToken(token: string): Promise<{ ok: boolean; user: AuthUser }> {
  const res = await apiFetch<{ ok: boolean; user: AuthUser }>("/api/auth/token-session", {
    method: "POST",
    json: { token },
  });
  notifyAuthChange("SIGNED_IN");
  return res;
}
