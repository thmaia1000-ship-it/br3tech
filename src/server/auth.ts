import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { dbOne } from "./db";

export type AppRole = "admin" | "atendente" | "tecnico";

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

interface TokenPayload {
  sub: string;
  empresaId: string;
  role: AppRole;
  exp: number;
}

const SESSION_COOKIE_NAME = "br3_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 dias (regra de 30min inatividade continua ativa no app)

let cachedSecret: string | null = null;

function getAuthSecret(): string {
  if (cachedSecret) return cachedSecret;
  const fromEnv = process.env["AUTH_SECRET"]?.trim();
  if (fromEnv && fromEnv.length >= 16) {
    cachedSecret = fromEnv;
    return cachedSecret;
  }

  const secretPath = path.resolve(process.cwd(), ".data", ".auth_secret");
  try {
    if (fs.existsSync(secretPath)) {
      const existing = fs.readFileSync(secretPath, "utf8").trim();
      if (existing.length >= 32) {
        cachedSecret = existing;
        return cachedSecret;
      }
    }
    fs.mkdirSync(path.dirname(secretPath), { recursive: true });
    const generated = crypto.randomBytes(32).toString("hex");
    fs.writeFileSync(secretPath, generated, { mode: 0o600 });
    cachedSecret = generated;
    return cachedSecret;
  } catch {
    cachedSecret = crypto.randomBytes(32).toString("hex");
    return cachedSecret;
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hashHex] = parts;
  if (!salt || !hashHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hashHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

export function signSessionToken(user: Pick<AuthUser, "id" | "empresa_id" | "role">): string {
  const payload: TokenPayload = {
    sub: user.id,
    empresaId: user.empresa_id,
    role: user.role,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", getAuthSecret()).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function verifySessionToken(token: string): TokenPayload | null {
  try {
    const dot = token.indexOf(".");
    if (dot <= 0) return null;
    const body = token.slice(0, dot);
    const sig = token.slice(dot + 1);
    const expectedSig = crypto.createHmac("sha256", getAuthSecret()).update(body).digest("base64url");
    const sigBuf = Buffer.from(sig, "utf8");
    const expBuf = Buffer.from(expectedSig, "utf8");
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as TokenPayload;
    if (!payload?.sub || typeof payload.exp !== "number") return null;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function parseCookieHeader(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function extractTokenFromRequest(request: Request): string | null {
  const auth = request.headers.get("authorization");
  if (auth) {
    const match = /^Bearer\s+([^\s,]+)$/i.exec(auth.trim());
    if (match?.[1]) return match[1];
  }
  const cookies = parseCookieHeader(request.headers.get("cookie"));
  return cookies[SESSION_COOKIE_NAME] || null;
}

function isHttpsRequest(request: Request): boolean {
  const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  if (proto) return proto === "https";
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return false;
  }
}

export function buildSessionCookie(token: string, request: Request): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ];
  if (isHttpsRequest(request)) parts.push("Secure");
  return parts.join("; ");
}

export function buildClearSessionCookie(request: Request): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
  ];
  if (isHttpsRequest(request)) parts.push("Secure");
  return parts.join("; ");
}

export async function getAuthenticatedUser(request: Request): Promise<AuthUser | null> {
  const token = extractTokenFromRequest(request);
  if (!token) return null;
  const payload = verifySessionToken(token);
  if (!payload) return null;

  const user = await dbOne<AuthUser>(
    `SELECT id, empresa_id, nome, email, role, telefone, ativo,
            assinatura_digital, assinatura_atualizada_em, assinatura_tipo
     FROM public.users
     WHERE id = $1
     LIMIT 1`,
    [payload.sub],
  );
  if (!user || !user.ativo) return null;
  return user;
}

export function signAdminVerifyToken(admin: { id: string; email: string; nome: string }): string {
  const payload = {
    purpose: "os_reopen",
    id: admin.id,
    email: admin.email,
    nome: admin.nome,
    exp: Math.floor(Date.now() / 1000) + 300,
  };
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", getAuthSecret()).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function verifyAdminVerifyToken(
  token: string,
): { id: string; email: string; nome: string } | null {
  try {
    const dot = token.indexOf(".");
    if (dot <= 0) return null;
    const body = token.slice(0, dot);
    const sig = token.slice(dot + 1);
    const expectedSig = crypto.createHmac("sha256", getAuthSecret()).update(body).digest("base64url");
    const sigBuf = Buffer.from(sig, "utf8");
    const expBuf = Buffer.from(expectedSig, "utf8");
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as {
      purpose?: string;
      id?: string;
      email?: string;
      nome?: string;
      exp?: number;
    };
    if (
      payload?.purpose !== "os_reopen" ||
      !payload.id ||
      !payload.email ||
      typeof payload.exp !== "number" ||
      payload.exp < Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return { id: payload.id, email: payload.email, nome: payload.nome || "Administrador" };
  } catch {
    return null;
  }
}

export function jsonResponse(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...headers,
    },
  });
}

export function errorResponse(message: string, status = 400): Response {
  return jsonResponse({ error: message, message }, status);
}
