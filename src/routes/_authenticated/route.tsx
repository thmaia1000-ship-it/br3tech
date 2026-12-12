import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

import { useMonitorInatividade } from "@/hooks/use-inatividade";
import { supabase } from "@/integrations/supabase/client";
import {
  desconectarSeSessaoExpirou,
  limparRegistroInatividade,
  obterUltimaInteracao,
  registrarInteracao,
} from "@/lib/inatividade";
import { obterAcessoUsuarioAtual, podeAcessarRota } from "@/lib/permissoes";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    // Se for execução de SSR no servidor (Node), não bloqueia aqui; a validação da sessão ocorre no browser
    if (typeof window === "undefined") {
      return { user: null, acesso: null };
    }

    // Checa sessão local rápida no browser
    const { data: sessData } = await supabase.auth.getSession();
    let user = sessData?.session?.user ?? null;

    if (!user) {
      // Validate the saved session with the auth service instead of trusting a stale token.
      let { data, error } = await supabase.auth.getUser();

      // The preview session can arrive asynchronously through the storage broker.
      if (error || !data?.user) {
        await new Promise((resolve) => setTimeout(resolve, 350));
        const retry = await supabase.auth.getUser();
        data = retry.data;
        error = retry.error;
      }

      if (error || !data?.user) {
        limparRegistroInatividade();
        throw redirect({ to: "/auth" });
      }

      user = data.user;
    }

    if (await desconectarSeSessaoExpirou()) {
      throw redirect({ to: "/auth", search: { motivo: "inatividade" } });
    }

    if (obterUltimaInteracao() === null) {
      registrarInteracao(true);
    }

    let acesso = null;
    try {
      acesso = await obterAcessoUsuarioAtual({
        id: user.id,
        email: user.email,
        user_metadata: user.user_metadata,
      });
    } catch {
      acesso = null;
    }

    if (acesso && !acesso.ativo) {
      await supabase.auth.signOut().catch(() => {});
      limparRegistroInatividade();
      throw redirect({ to: "/auth" });
    }

    if (acesso && !podeAcessarRota(acesso.role, location.pathname)) {
      throw redirect({ to: "/painel" });
    }

    return { user, acesso };
  },
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  useMonitorInatividade();
  return <Outlet />;
}
