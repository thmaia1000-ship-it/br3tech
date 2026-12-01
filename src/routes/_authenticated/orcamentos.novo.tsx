import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Database, Loader2 } from "lucide-react";

import { AppShell } from "@/components/AppShell";
import { OrcamentoFormulario } from "@/components/OrcamentoFormulario";
import { Button } from "@/components/ui/button";
import { obterDadosFormularioOrcamentoFn } from "@/lib/orcamentos.functions";

export const Route = createFileRoute("/_authenticated/orcamentos/novo")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Novo orçamento — BR3 Tech" },
      { name: "description", content: "Criação de novo orçamento comercial na BR3 Tech." },
      { property: "og:title", content: "Novo orçamento — BR3 Tech" },
      { property: "og:description", content: "Criação de novo orçamento comercial na BR3 Tech." },
    ],
  }),
  component: NovoOrcamentoPage,
});

function NovoOrcamentoPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["orcamentos-form", "novo"],
    queryFn: () => obterDadosFormularioOrcamentoFn({ data: {} }),
  });

  return (
    <AppShell
      title="Novo orçamento"
      actions={
        <Button asChild variant="outline" size="sm" className="gap-1.5 text-xs">
          <Link to="/orcamentos">
            <ArrowLeft className="h-3.5 w-3.5" /> Voltar
          </Link>
        </Button>
      }
    >
      {isLoading ? (
        <div className="flex items-center gap-2 p-8 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          Carregando clientes, produtos, serviços e condições comerciais...
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-destructive/40 bg-destructive/10 p-5 text-sm text-destructive">
          {error instanceof Error ? error.message : "Erro ao carregar formulário."}
        </div>
      ) : data ? (
        <div className="space-y-4">
          {data.migrationPendente && (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 flex items-start gap-3 text-xs">
              <Database className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
              <span className="text-muted-foreground">
                Atenção: execute{" "}
                <code className="font-mono text-amber-300">
                  supabase/migrations/20261201185000_modulo_orcamentos.sql
                </code>{" "}
                no Supabase antes de salvar novos orçamentos.
              </span>
            </div>
          )}

          <OrcamentoFormulario
            modo="criar"
            usuarioAtualId={data.contextoUsuario.userId}
            usuarioAtualPapel={data.contextoUsuario.papel}
            clientes={data.clientes}
            pecas={data.pecas}
            servicos={data.servicos}
            responsaveis={data.responsaveis}
            modelosCondicoes={data.modelosCondicoes}
          />
        </div>
      ) : null}
    </AppShell>
  );
}
