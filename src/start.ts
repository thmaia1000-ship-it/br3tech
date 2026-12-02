import { createStart, createCsrfMiddleware, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "./lib/error-page";
import { attachSupabaseAuth } from "@/integrations/supabase/auth-attacher";

function ehRequisicaoServerFn(request: Request, pathname?: string): boolean {
  if (request.headers.get("x-tsr-serverFn") === "true") return true;
  const path = pathname ?? new URL(request.url).pathname;
  return path.startsWith("/_serverFn");
}

function obterOrigemEfetiva(request: Request): string {
  const url = new URL(request.url);
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || request.headers.get("host")?.trim();
  const proto = forwardedProto || url.protocol.replace(":", "");
  if (host) {
    return `${proto}://${host}`;
  }
  return url.origin;
}

function mesmaOrigemOuProxy(origin: string, request: Request): boolean {
  if (origin === new URL(request.url).origin) return true;
  if (origin === obterOrigemEfetiva(request)) return true;

  try {
    const parsed = new URL(origin);
    const reqUrl = new URL(request.url);
    const hostHeader = (
      request.headers.get("x-forwarded-host") ||
      request.headers.get("host") ||
      reqUrl.host
    )
      .split(",")[0]
      ?.trim()
      .toLowerCase();

    if (hostHeader && parsed.host.toLowerCase() === hostHeader) {
      return true;
    }

    // Permite acesso local entre localhost / 127.0.0.1 / 0.0.0.0 na mesma porta
    const hostsLocais = new Set(["localhost", "127.0.0.1", "0.0.0.0"]);
    if (hostsLocais.has(parsed.hostname) && hostsLocais.has(reqUrl.hostname)) {
      return (parsed.port || "80") === (reqUrl.port || "80");
    }
  } catch {
    return false;
  }

  return false;
}

function possuiTokenBearerServerFn(request: Request): boolean {
  const auth = request.headers.get("authorization");
  return (
    Boolean(auth && auth.startsWith("Bearer ")) && request.headers.get("x-tsr-serverFn") === "true"
  );
}

const errorMiddleware = createMiddleware().server(async ({ next, request, pathname }) => {
  try {
    return await next();
  } catch (error) {
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    console.error(error);

    // Nunca retornar HTML em chamadas RPC /_serverFn/ (evita quebra no seroval/fetcher)
    if (ehRequisicaoServerFn(request, pathname)) {
      const msg = error instanceof Error ? error.message : "Erro interno no servidor.";
      return new Response(msg, {
        status: 500,
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }

    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

// Proteção CSRF compatível com proxies reversos HTTPS (Render/Cloud Run), PWA, WebView e preview em iframe.
// Sempre responde com Content-Type explícito para evitar "Invariant failed" no client RPC fetcher.
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
  secFetchSite: (value, ctx) => {
    if (value === "same-origin" || value === "same-site" || value === "none") {
      return true;
    }
    const origin = ctx.request.headers.get("origin");
    if (origin && mesmaOrigemOuProxy(origin, ctx.request)) {
      return true;
    }
    return possuiTokenBearerServerFn(ctx.request);
  },
  origin: (value, ctx) =>
    mesmaOrigemOuProxy(value, ctx.request) || possuiTokenBearerServerFn(ctx.request),
  referer: (value, ctx) => {
    try {
      const refOrigin = new URL(value).origin;
      return mesmaOrigemOuProxy(refOrigin, ctx.request) || possuiTokenBearerServerFn(ctx.request);
    } catch {
      return possuiTokenBearerServerFn(ctx.request);
    }
  },
  allowRequestsWithoutOriginCheck: true,
  failureResponse: () =>
    new Response("Requisição bloqueada pela verificação de origem (CSRF).", {
      status: 403,
      headers: { "content-type": "text/plain; charset=utf-8" },
    }),
});

export const startInstance = createStart(() => ({
  functionMiddleware: [attachSupabaseAuth],
  requestMiddleware: [errorMiddleware, csrfMiddleware],
}));
