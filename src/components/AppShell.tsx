import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  LogOut,
  LayoutDashboard,
  Wrench,
  Users,
  ShieldCheck,
  Menu,
  Banknote,
  Download,
  Plus,
  X,
  FileSpreadsheet,
} from "lucide-react";
import { useState, type ReactNode } from "react";

import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { ModalDownloads } from "@/components/ModalDownloads";
import { supabase } from "@/integrations/supabase/client";
import { limparMotivoInatividade, limparRegistroInatividade } from "@/lib/inatividade";

const NAV = [
  { to: "/painel", label: "Painel", mobileLabel: "Painel", icon: LayoutDashboard },
  { to: "/ordens", label: "Ordens de serviço", mobileLabel: "Ordens", icon: Wrench },
  { to: "/orcamentos", label: "Orçamentos", mobileLabel: "Orçamentos", icon: FileSpreadsheet },
  { to: "/clientes", label: "Clientes", mobileLabel: "Clientes", icon: Users },
  { to: "/financeiro", label: "Financeiro", mobileLabel: "Financeiro", icon: Banknote },
  { to: "/usuarios", label: "Administração", mobileLabel: "Admin", icon: ShieldCheck },
] as const;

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

  const { data: infoMenu } = useQuery({
    queryKey: ["appshell-permissoes-notificacoes"],
    staleTime: 1000 * 60,
    queryFn: async () => {
      const { data: userRes } = await supabase.auth.getUser();
      const uid = userRes.user?.id;
      if (!uid) return { papel: "tecnico" as const, notificacoesNaoLidas: 0 };

      const [roleRes, notifRes] = await Promise.all([
        supabase.from("user_roles").select("role").eq("user_id", uid),
        supabase
          .from("orcamento_notificacoes")
          .select("id", { count: "exact", head: true })
          .eq("lida", false),
      ]);

      const roles = (roleRes.data ?? []).map((r) => r.role);
      const papel = roles.includes("admin")
        ? ("admin" as const)
        : roles.includes("atendente")
          ? ("atendente" as const)
          : ("tecnico" as const);

      const notificacoesNaoLidas = notifRes.error ? 0 : (notifRes.count ?? 0);
      return { papel, notificacoesNaoLidas };
    },
  });

  const notificacoesOrcamentos = infoMenu?.notificacoesNaoLidas ?? 0;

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
            {/* Menus no Desktop e Tablet */}
            <nav className="hidden items-center gap-0.5 md:flex" aria-label="Menu principal">
              {NAV.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 lg:px-3 py-2 text-xs lg:text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary/80 hover:text-foreground"
                  activeProps={{
                    className:
                      "bg-secondary text-foreground shadow-sm shadow-black/20 font-semibold",
                  }}
                >
                  <item.icon className="h-3.5 w-3.5 shrink-0 text-primary" />
                  <span>{item.label}</span>
                  {item.to === "/orcamentos" && notificacoesOrcamentos > 0 && (
                    <span
                      className="ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground"
                      title={`${notificacoesOrcamentos} atualização(ões) de orçamento`}
                    >
                      {notificacoesOrcamentos}
                    </span>
                  )}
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
              <span className="hidden xl:inline">Downloads</span>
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
              className="md:hidden"
              onClick={() => setAberto((v) => !v)}
              aria-label="Abrir menu"
            >
              {aberto ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </Button>
          </div>
        </div>

        {/* Drawer Dropdown Mobile */}
        {aberto && (
          <nav className="grid gap-1 border-t border-border/60 bg-card/95 backdrop-blur-xl px-4 py-2.5 md:hidden shadow-xl animate-in slide-in-from-top-2">
            <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground px-2 py-1">
              Todos os Menus do Sistema
            </span>
            {NAV.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setAberto(false)}
                className="flex items-center justify-between gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-secondary/60"
                activeProps={{ className: "bg-secondary text-primary font-bold" }}
              >
                <span className="flex items-center gap-2.5">
                  <item.icon className="h-4 w-4 shrink-0 text-primary" />
                  {item.label}
                </span>
                {item.to === "/orcamentos" && notificacoesOrcamentos > 0 && (
                  <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[10px] font-bold text-primary-foreground">
                    {notificacoesOrcamentos}
                  </span>
                )}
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

      {/* Conteúdo Principal com padding inferior para a barra mobile */}
      <main className="mx-auto max-w-6xl px-4 py-6 pb-24 md:pb-8">
        <div className="mb-6 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <h1 className="truncate text-2xl font-bold">{title}</h1>
          {actions}
        </div>
        {children}
      </main>

      {/* BARRA INFERIOR FIXA DE NAVEGAÇÃO NO MOBILE (Android / PWA) */}
      <nav
        aria-label="Navegação móvel rápida"
        className="fixed bottom-0 left-0 right-0 z-40 grid grid-cols-6 items-center border-t border-border/80 bg-card/95 py-1.5 px-1 backdrop-blur-xl md:hidden shadow-lg shadow-black/50 print:hidden"
      >
        <Link
          to="/painel"
          className="flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[10px] font-semibold text-muted-foreground transition-all hover:text-foreground active:scale-95"
          activeProps={{ className: "text-primary font-bold" }}
        >
          <LayoutDashboard className="h-4 w-4" />
          <span>Painel</span>
        </Link>

        <Link
          to="/ordens"
          className="flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[10px] font-semibold text-muted-foreground transition-all hover:text-foreground active:scale-95"
          activeProps={{ className: "text-primary font-bold" }}
        >
          <Wrench className="h-4 w-4" />
          <span>Ordens</span>
        </Link>

        <div className="flex justify-center">
          <Link
            to="/ordens/nova"
            className="-mt-5 flex h-11 w-11 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/30 transition-transform hover:scale-105 active:scale-90"
            title="Nova Ordem de Serviço"
            aria-label="Nova Ordem de Serviço"
          >
            <Plus className="h-5 w-5 stroke-[2.5]" />
          </Link>
        </div>

        <Link
          to="/orcamentos"
          className="relative flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[10px] font-semibold text-muted-foreground transition-all hover:text-foreground active:scale-95"
          activeProps={{ className: "text-primary font-bold" }}
        >
          <FileSpreadsheet className="h-4 w-4" />
          <span className="truncate">Orçamentos</span>
          {notificacoesOrcamentos > 0 && (
            <span className="absolute right-2 top-0.5 h-2 w-2 rounded-full bg-primary" />
          )}
        </Link>

        <Link
          to="/clientes"
          className="flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[10px] font-semibold text-muted-foreground transition-all hover:text-foreground active:scale-95"
          activeProps={{ className: "text-primary font-bold" }}
        >
          <Users className="h-4 w-4" />
          <span>Clientes</span>
        </Link>

        <Link
          to="/financeiro"
          className="flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[10px] font-semibold text-muted-foreground transition-all hover:text-foreground active:scale-95"
          activeProps={{ className: "text-primary font-bold" }}
        >
          <Banknote className="h-4 w-4" />
          <span>Financeiro</span>
        </Link>
      </nav>

      <ModalDownloads open={modalDownloadsAberto} onClose={() => setModalDownloadsAberto(false)} />
    </div>
  );
}
