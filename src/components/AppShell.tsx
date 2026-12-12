import { Link, useNavigate, useRouteContext } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LogOut, Menu, Download, Plus, X } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";

import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { ModalDownloads } from "@/components/ModalDownloads";
import { supabase } from "@/integrations/supabase/client";
import { limparMotivoInatividade, limparRegistroInatividade } from "@/lib/inatividade";
import { MENUS_PRINCIPAIS } from "@/lib/navegacao";
import { obterAcessoUsuarioAtual, podeAcessarRota, type UsuarioAcesso } from "@/lib/permissoes";

export function AppShell({
  title,
  actions,
  children,
}: {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [aberto, setAberto] = useState(false);
  const [modalDownloadsAberto, setModalDownloadsAberto] = useState(false);

  const routeContext = useRouteContext({
    strict: false,
  }) as { user?: { id?: string } | null; acesso?: UsuarioAcesso | null } | undefined;

  const { data: acesso } = useQuery({
    queryKey: ["usuario-acesso", routeContext?.user?.id ?? "atual"],
    queryFn: () => obterAcessoUsuarioAtual(),
    initialData: routeContext?.acesso ?? undefined,
    staleTime: 60_000,
  });

  // Fallback conservador ("tecnico") caso o papel ainda não tenha sido carregado
  const roleEfetiva = acesso?.role ?? "tecnico";
  const navPermitida = useMemo(
    () => MENUS_PRINCIPAIS.filter((item) => podeAcessarRota(roleEfetiva, item.to)),
    [roleEfetiva],
  );
  const quickLinks = useMemo(
    () => navPermitida.filter((item) => item.to !== "/usuarios"),
    [navPermitida],
  );
  const quickSplit = quickLinks.length > 4 ? 3 : Math.floor(quickLinks.length / 2);
  const quickLeft = quickLinks.slice(0, quickSplit);
  const quickRight = quickLinks.slice(quickSplit);

  async function sair() {
    limparRegistroInatividade();
    limparMotivoInatividade();
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="min-h-screen bg-transparent">
      <header className="sticky top-0 z-30 border-b border-border/60 bg-card/75 backdrop-blur-xl print:hidden">
        <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
          <Link to="/painel" className="min-w-0">
            <Logo />
          </Link>
          <div className="flex shrink-0 items-center gap-1.5">
            {/* Menus no Computador */}
            <nav
              aria-label="Menu principal"
              className="hidden items-center gap-0.5 lg:flex xl:gap-1"
            >
              {navPermitida.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary/80 hover:text-foreground xl:px-2.5 xl:text-sm"
                  activeProps={{
                    className:
                      "bg-secondary text-foreground shadow-sm shadow-black/20 font-semibold",
                  }}
                >
                  <item.icon className="h-3.5 w-3.5 shrink-0 xl:h-4 xl:w-4" />
                  <span>{item.label}</span>
                </Link>
              ))}
            </nav>

            <Button
              variant="outline"
              size="sm"
              onClick={() => setModalDownloadsAberto(true)}
              className="gap-1.5 text-xs text-primary border-primary/40 hover:bg-primary/10 shadow-sm cursor-pointer"
              title="Central de Downloads — Aplicativos para Android e Windows"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Downloads</span>
            </Button>

            <Button
              variant="ghost"
              size="icon"
              onClick={sair}
              aria-label="Sair"
              title="Sair do sistema"
            >
              <LogOut className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              onClick={() => setAberto((v) => !v)}
              aria-label="Abrir menu"
              aria-expanded={aberto}
            >
              {aberto ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </Button>
          </div>
        </div>

        {/* Drawer Dropdown para Dispositivos Móveis e Tablets */}
        {aberto && (
          <nav
            aria-label="Menu completo"
            className="grid gap-1 border-t border-border/60 bg-card/95 backdrop-blur-xl px-4 py-2.5 lg:hidden shadow-xl animate-in slide-in-from-top-2"
          >
            <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground px-2 py-1">
              Todos os Menus do Sistema
            </span>
            {navPermitida.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setAberto(false)}
                className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-secondary/60"
                activeProps={{ className: "bg-secondary text-primary font-bold" }}
              >
                <item.icon className="h-4 w-4 shrink-0 text-primary" />
                {item.label}
              </Link>
            ))}
            <div className="border-t border-border/60 my-1 pt-1">
              <button
                type="button"
                onClick={() => {
                  setAberto(false);
                  setModalDownloadsAberto(true);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-primary hover:bg-primary/10 transition-colors cursor-pointer"
              >
                <Download className="h-4 w-4 shrink-0" />
                Downloads (Android & Windows)
              </button>
            </div>
          </nav>
        )}
      </header>

      {/* Conteúdo Principal com padding inferior para a barra mobile/tablet */}
      <main className="mx-auto max-w-6xl px-4 py-6 pb-24 lg:pb-8">
        <div className="mb-6 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <h1 className="truncate text-2xl font-bold">{title}</h1>
          {actions}
        </div>
        {children}
      </main>

      {/* BARRA INFERIOR FIXA DE NAVEGAÇÃO NO MOBILE E TABLET */}
      <nav
        aria-label="Navegação móvel rápida"
        className="fixed bottom-0 left-0 right-0 z-40 flex items-center justify-around border-t border-border/80 bg-card/95 py-1.5 px-1 sm:px-3 backdrop-blur-xl lg:hidden shadow-lg shadow-black/50 print:hidden"
      >
        {quickLeft.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            className="flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 sm:gap-1 rounded-xl px-0.5 sm:px-2 py-1 text-[10px] sm:text-[11px] font-semibold text-muted-foreground transition-all hover:text-foreground active:scale-95"
            activeProps={{ className: "text-primary font-bold" }}
          >
            <item.icon className="h-4 w-4 sm:h-5 sm:w-5 shrink-0" />
            <span className="max-w-full truncate">{item.mobileLabel}</span>
          </Link>
        ))}

        {/* Botão de Destaque central para Nova Ordem de Serviço */}
        {podeAcessarRota(roleEfetiva, "/ordens") && (
          <Link
            to="/ordens/nova"
            className="-mt-5 mx-1 flex h-11 w-11 sm:h-12 sm:w-12 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/30 transition-transform hover:scale-105 active:scale-90"
            title="Nova Ordem de Serviço"
            aria-label="Nova Ordem de Serviço"
          >
            <Plus className="h-5 w-5 sm:h-6 sm:w-6 stroke-[2.5]" />
          </Link>
        )}

        {quickRight.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            className="flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 sm:gap-1 rounded-xl px-0.5 sm:px-2 py-1 text-[10px] sm:text-[11px] font-semibold text-muted-foreground transition-all hover:text-foreground active:scale-95"
            activeProps={{ className: "text-primary font-bold" }}
          >
            <item.icon className="h-4 w-4 sm:h-5 sm:w-5 shrink-0" />
            <span className="max-w-full truncate">{item.mobileLabel}</span>
          </Link>
        ))}
      </nav>

      <ModalDownloads open={modalDownloadsAberto} onClose={() => setModalDownloadsAberto(false)} />
    </div>
  );
}
