import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

import { useMonitorInatividade } from "@/hooks/use-inatividade";
import { getCurrentUser } from "@/lib/api-client";
import {
  desconectarSeSessaoExpirou,
  limparRegistroInatividade,
  obterUltimaInteracao,
  registrarInteracao,
} from "@/lib/inatividade";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    // Se for execução de SSR no servidor (Node), não bloqueia aqui; a validação da sessão ocorre no browser
    if (typeof window === "undefined") {
      return { user: null };
    }

    // Checa sessão autenticada no PostgreSQL do servidor via cookie HttpOnly
    const user = await getCurrentUser();

    if (!user) {
      limparRegistroInatividade();
      throw redirect({ to: "/auth" });
    }

    if (await desconectarSeSessaoExpirou()) {
      throw redirect({ to: "/auth", search: { motivo: "inatividade" } });
    }

    if (obterUltimaInteracao() === null) {
      registrarInteracao(true);
    }

    return { user };
  },
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  useMonitorInatividade();
  return <Outlet />;
}
