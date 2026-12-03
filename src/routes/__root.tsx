import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  isRedirect,
} from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { Toaster } from "@/components/ui/sonner";
import { subscribeAuth } from "@/lib/api-client";

const PRELOAD_RELOAD_KEY = "br3_vite_preload_reloaded_at";

if (typeof window !== "undefined") {
  window.addEventListener("vite:preloadError", (event) => {
    try {
      const last = Number(window.sessionStorage.getItem(PRELOAD_RELOAD_KEY) || "0");
      if (!Number.isFinite(last) || Date.now() - last > 15_000) {
        window.sessionStorage.setItem(PRELOAD_RELOAD_KEY, String(Date.now()));
        event.preventDefault();
        window.location.reload();
      }
    } catch {
      // ignora erro de storage em navegação restrita
    }
  });
}

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-transparent px-4">
      <div className="max-w-md text-center rounded-2xl border border-border/70 bg-card/85 backdrop-blur-2xl p-8 shadow-2xl shadow-black/60">
        <h1 className="text-7xl font-bold text-primary drop-shadow-md">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Página não encontrada</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          O endereço acessado não existe ou foi movido.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-lg shadow-primary/25 transition-colors hover:bg-primary/90"
          >
            Ir para o início
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: any; reset: () => void }) {
  const router = useRouter();
  const redirectError = isRedirect(error);

  useEffect(() => {
    if (!redirectError) {
      reportLovableError(error, { boundary: "tanstack_root_error_component" });
    }
  }, [error, redirectError]);

  if (redirectError) {
    if (typeof window !== "undefined") {
      const base = error?.options?.to || "/auth";
      const searchObj = error?.options?.search as Record<string, unknown> | undefined;
      const params = new URLSearchParams();
      if (searchObj && typeof searchObj === "object") {
        for (const [k, v] of Object.entries(searchObj)) {
          if (v !== undefined && v !== null) params.set(k, String(v));
        }
      }
      const query = params.toString();
      window.location.href = query ? `${base}?${query}` : base;
      return null;
    }
    throw error;
  }

  console.error(error);

  return (
    <div className="flex min-h-screen items-center justify-center bg-transparent px-4">
      <div className="max-w-md text-center rounded-2xl border border-border/70 bg-card/85 backdrop-blur-2xl p-8 shadow-2xl shadow-black/60">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Esta página não carregou
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Algo deu errado. Tente novamente ou volte para o início.
        </p>
        {error && (
          <div className="mt-4 p-3 rounded-lg bg-red-950/40 border border-red-500/30 text-left overflow-auto max-h-40 text-xs font-mono text-red-200">
            <p className="font-bold text-red-400">{error.name || "Error"}: {error.message}</p>
            {error.stack && <pre className="mt-1 whitespace-pre-wrap text-[10px] text-red-300/70">{error.stack}</pre>}
          </div>
        )}
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-lg shadow-primary/25 transition-colors hover:bg-primary/90"
          >
            Tentar de novo
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-card/80 px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Ir para o início
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      {
        name: "viewport",
        content:
          "width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover",
      },
      { title: "BR3 Tech — Gestão de assistência técnica" },
      {
        name: "description",
        content:
          "Sistema de gestão da BR3 Tech para ordens de serviço de celulares e computadores.",
      },
      { property: "og:title", content: "BR3 Tech — Gestão de assistência técnica" },
      {
        property: "og:description",
        content: "Controle de ordens de serviço, clientes, estoque e prazos da BR3 Tech.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "theme-color", content: "#090d16" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      { name: "application-name", content: "BR3 Tech" },
      { name: "apple-mobile-web-app-title", content: "BR3 Tech" },
      { name: "msapplication-TileColor", content: "#090d16" },
      { name: "msapplication-TileImage", content: "/pwa-192x192.png" },
      { name: "msapplication-navbutton-color", content: "#090d16" },
    ],
    links: [
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "alternate", type: "application/json", href: "/manifest.json" },
      { rel: "stylesheet", href: appCss },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700&family=Sora:wght@600;700;800&display=swap",
      },
      { rel: "icon", href: "/favicon.png", type: "image/png" },
      { rel: "apple-touch-icon", sizes: "180x180", href: "/apple-touch-icon.png" },
      { rel: "icon", type: "image/png", sizes: "192x192", href: "/pwa-192x192.png" },
      { rel: "icon", type: "image/png", sizes: "512x512", href: "/pwa-512x512.png" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR" className="dark" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body suppressHydrationWarning>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    let onControllerChange: (() => void) | undefined;
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      const hadController = Boolean(navigator.serviceWorker.controller);
      let swReloaded = false;
      onControllerChange = () => {
        if (!hadController || swReloaded) return;
        swReloaded = true;
        window.location.reload();
      };
      navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);
      navigator.serviceWorker
        .register("/sw.js")
        .then((reg) => reg.update().catch(() => {}))
        .catch(() => {});
    }

    const unsubscribe = subscribeAuth((event) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      router.invalidate();
      if (event !== "SIGNED_OUT") queryClient.invalidateQueries();
    });
    return () => {
      unsubscribe();
      if (onControllerChange && typeof window !== "undefined" && "serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      }
    };
  }, [router, queryClient]);

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
      {mounted && <Toaster richColors position="top-center" />}
    </QueryClientProvider>
  );
}
