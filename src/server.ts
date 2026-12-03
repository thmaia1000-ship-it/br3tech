import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
function ehRequisicaoServerFn(request: Request): boolean {
  if (request.headers.get("x-tsr-serverFn") === "true") return true;
  try {
    return new URL(request.url).pathname.startsWith("/_serverFn");
  } catch {
    return false;
  }
}

async function normalizeCatastrophicSsrResponse(
  response: Response,
  request: Request,
): Promise<Response> {
  if (response.status < 500) return response;

  // Nunca substituir respostas de serverFn (incluindo erros serializados pelo Start) por página HTML
  if (ehRequisicaoServerFn(request) || response.headers.get("x-tss-serialized") === "true") {
    if (!response.headers.get("content-type")) {
      const msg = await response
        .clone()
        .text()
        .catch(() => "Erro interno ao executar função do servidor.");
      return new Response(msg || "Erro interno ao executar função do servidor.", {
        status: response.status,
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }
    return response;
  }

  let body = "";
  try {
    body = await response.clone().text();
  } catch {
    body = "";
  }

  const isInternalServerError =
    body.includes("Internal Server Error") ||
    isH3SwallowedErrorBody(body) ||
    response.status === 500;

  if (isInternalServerError) {
    const captured = consumeLastCapturedError();
    const errorMsg =
      captured instanceof Error
        ? captured.stack || captured.message
        : String(captured || `SSR Error: ${body}`);
    console.error(captured ?? new Error(`SSR 500 error: ${body}`));
    return new Response(renderErrorPage(errorMsg), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }

  return response;
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      const url = new URL(request.url);
      if (url.pathname === "/_health" || url.pathname === "/healthz") {
        return new Response("OK", {
          status: 200,
          headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
        });
      }

      if (url.pathname.startsWith("/api/")) {
        const { handleApiRequest } = await import("./server/api");
        return await handleApiRequest(request);
      }

      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      return await normalizeCatastrophicSsrResponse(response, request);
    } catch (error) {
      console.error(error);
      const errorMsg = error instanceof Error ? error.stack || error.message : String(error);
      if (ehRequisicaoServerFn(request)) {
        return new Response(error instanceof Error ? error.message : "Erro interno no servidor.", {
          status: 500,
          headers: { "content-type": "text/plain; charset=utf-8" },
        });
      }
      return new Response(renderErrorPage(errorMsg), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
