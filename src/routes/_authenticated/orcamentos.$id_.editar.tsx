import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Loader2 } from "lucide-react";

import { AppShell } from "@/components/AppShell";
import { OrcamentoFormulario } from "@/components/OrcamentoFormulario";
import { Button } from "@/components/ui/button";
import { obterDadosFormularioOrcamentoFn } from "@/lib/orcamentos.functions";
import { obterPermissoesOrcamento } from "@/lib/orcamentos-calculos";

export const Route = createFileRoute("/_authenticated/orcamentos/$id_/editar")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Editar orçamento — BR3 Tech" },
      { name: "description", content: "Edição de orçamento comercial na BR3 Tech." },
    ],
  }),
  component: EditarOrcamentoPage,
});

function EditarOrcamentoPage() {
  const { id } = Route.useParams();

  const { data, isLoading, error } = useQuery({
    queryKey: ["orcamentos-form", id],
    queryFn: () => obterDadosFormularioOrcamentoFn({ data: { orcamentoId: id } }),
  });

  const permissoes =
    data && data.orcamento
      ? obterPermissoesOrcamento(
          data.contextoUsuario.papel,
          data.contextoUsuario.userId,
          data.orcamento,
        )
      : null;

  return (
    <AppShell
      title={data?.orcamento ? `Editar ${data.orcamento.numero}` : "Editar orçamento"}
      actions={
        <Button asChild variant="outline" size="sm" className="gap-1.5 text-xs">
          <Link to="/orcamentos/$id" params={{ id }}>
            <ArrowLeft className="h-3.5 w-3.5" /> Voltar para Detalhes
          </Link>
        </Button>
      }
    >
      {isLoading ? (
        <div className="flex items-center gap-2 p-8 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          Carregando orçamento...
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-destructive/40 bg-destructive/10 p-5 text-sm text-destructive">
          {error instanceof Error ? error.message : "Erro ao carregar orçamento."}
        </div>
      ) : data && data.orcamento ? (
        permissoes && !permissoes.podeEditar ? (
          <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-6 space-y-3 text-sm">
            <p className="font-bold text-foreground">Edição bloqueada para este orçamento</p>
            <p className="text-xs text-muted-foreground">
              Orçamentos aprovados, cancelados, substituídos por nova versão, já convertidos ou sem
              permissão de edição para seu perfil não podem ser modificados diretamente. Você pode
              duplicar ou criar uma nova versão na tela de detalhes.
            </p>
            <Button asChild size="sm">
              <Link to="/orcamentos/$id" params={{ id }}>
                Ir para Detalhes do Orçamento
              </Link>
            </Button>
          </div>
        ) : (
          <OrcamentoFormulario
            modo="editar"
            usuarioAtualId={data.contextoUsuario.userId}
            usuarioAtualPapel={data.contextoUsuario.papel}
            clientes={data.clientes}
            pecas={data.pecas}
            servicos={data.servicos}
            responsaveis={data.responsaveis}
            modelosCondicoes={data.modelosCondicoes}
            orcamentoInicial={data.orcamento}
            itensIniciais={data.itens}
          />
        )
      ) : null}
    </AppShell>
  );
}
