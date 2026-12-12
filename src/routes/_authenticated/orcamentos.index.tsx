import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  Lock,
  MessageCircle,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Wrench,
  XCircle,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";

import { AppShell } from "@/components/AppShell";
import { OrcamentoGerenciamentoTabela } from "@/components/OrcamentoGerenciamentoTabela";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import {
  STATUS_CLASS,
  STATUS_LABEL,
  dataCurta,
  linkWhatsApp,
  moeda,
  type OsStatus,
} from "@/lib/br3";
import {
  listarOrcamentosEmitidos,
  obterStatusEfetivoOrcamento,
  type OrcamentoEmitido,
} from "@/lib/orcamentos";
import { ROLE_INFO, obterAcessoUsuarioAtual, obterPermissoesOrcamento } from "@/lib/permissoes";

const searchSchema = z.object({
  aba: z
    .enum(["emitidos", "pendentes", "diagnostico", "aprovados", "recusados", "todos"])
    .optional()
    .catch(undefined),
});

export const Route = createFileRoute("/_authenticated/orcamentos/")({
  ssr: false,
  validateSearch: searchSchema,
  head: () => ({
    meta: [
      { title: "Orçamentos — BR3 Tech" },
      {
        name: "description",
        content:
          "Central de orçamentos técnicos, envio para aprovação e acompanhamento por nível de acesso.",
      },
      { property: "og:title", content: "Orçamentos — BR3 Tech" },
      {
        property: "og:description",
        content:
          "Central de orçamentos técnicos, envio para aprovação e acompanhamento por nível de acesso.",
      },
    ],
  }),
  component: OrcamentosPage,
});

type AbaOrcamentos = "emitidos" | "pendentes" | "diagnostico" | "aprovados" | "recusados" | "todos";

interface OrdemOrcamentoItem {
  id: string;
  numero: string;
  status: OsStatus;
  aparelho: string;
  marca: string | null;
  modelo: string | null;
  defeito_relatado: string;
  diagnostico: string | null;
  valor_pecas: number;
  valor_mao_obra: number;
  prazo: string | null;
  created_at: string;
  clientes: {
    id: string;
    nome: string;
    telefone: string;
  } | null;
}

const STATUS_DIAGNOSTICO: readonly OsStatus[] = ["recebida", "em_diagnostico"];
const STATUS_PENDENTES: readonly OsStatus[] = ["orcamento_enviado", "aguardando_aprovacao"];
const STATUS_APROVADOS: readonly OsStatus[] = ["em_reparo", "pronta", "entregue"];

function OrcamentosPage() {
  const searchParams = Route.useSearch();
  const queryClient = useQueryClient();

  const routeContext = Route.useRouteContext();

  const { data: acesso } = useQuery({
    queryKey: ["usuario-acesso", routeContext?.user?.id ?? "atual"],
    queryFn: () => obterAcessoUsuarioAtual(),
    initialData: routeContext?.acesso ?? undefined,
    staleTime: 60_000,
  });

  const roleAtual = acesso?.role ?? "tecnico";
  const permissoes = useMemo(() => obterPermissoesOrcamento(roleAtual), [roleAtual]);
  const roleInfo = ROLE_INFO[roleAtual];

  const [abaAtiva, setAbaAtiva] = useState<AbaOrcamentos>(searchParams.aba ?? "emitidos");
  const [buscaOs, setBuscaOs] = useState("");
  const [atualizandoId, setAtualizandoId] = useState<string | null>(null);
  const [emitidos, setEmitidos] = useState<OrcamentoEmitido[]>(() => listarOrcamentosEmitidos());

  useEffect(() => {
    const recarregarEmitidos = () => setEmitidos(listarOrcamentosEmitidos());
    recarregarEmitidos();
    window.addEventListener("storage", recarregarEmitidos);
    window.addEventListener("br3_orcamentos_atualizados", recarregarEmitidos);
    return () => {
      window.removeEventListener("storage", recarregarEmitidos);
      window.removeEventListener("br3_orcamentos_atualizados", recarregarEmitidos);
    };
  }, []);

  const { data: ordens = [], isLoading } = useQuery<OrdemOrcamentoItem[]>({
    queryKey: ["orcamentos"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ordens_servico")
        .select(
          "id, numero, status, aparelho, marca, modelo, defeito_relatado, diagnostico, valor_pecas, valor_mao_obra, prazo, created_at, clientes(id, nome, telefone)",
        )
        .neq("status", "cancelada")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as OrdemOrcamentoItem[];
    },
  });

  const { data: equipeNomes = [] } = useQuery<string[]>({
    queryKey: ["equipe-nomes-orcamentos"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("nome")
        .eq("ativo", true)
        .order("nome");
      if (error) return [];
      return (data ?? []).map((p) => p.nome).filter(Boolean);
    },
  });

  const resumoEmitidos = useMemo(() => {
    let aguardando = 0;
    let aprovadosOuConvertidos = 0;
    let vencidosOuRecusados = 0;
    let valorEmAberto = 0;

    for (const item of emitidos) {
      const st = obterStatusEfetivoOrcamento(item);
      if (st === "aguardando_aprovacao" || st === "rascunho") {
        if (st === "aguardando_aprovacao") aguardando += 1;
        valorEmAberto += Number(item.totalGeral || 0);
      } else if (st === "aprovado" || st === "convertido_venda") {
        aprovadosOuConvertidos += 1;
      } else if (st === "vencido" || st === "recusado") {
        vencidosOuRecusados += 1;
      }
    }

    return {
      total: emitidos.length,
      aguardando,
      aprovadosOuConvertidos,
      vencidosOuRecusados,
      valorEmAberto,
    };
  }, [emitidos]);

  const resumo = useMemo(() => {
    const emDiagnostico = ordens.filter((o) => STATUS_DIAGNOSTICO.includes(o.status));
    const pendentes = ordens.filter((o) => STATUS_PENDENTES.includes(o.status));
    const aprovados = ordens.filter(
      (o) =>
        STATUS_APROVADOS.includes(o.status) &&
        Number(o.valor_pecas || 0) + Number(o.valor_mao_obra || 0) > 0,
    );
    const recusados = ordens.filter((o) => o.status === "orcamento_recusado");
    const valorPendente = pendentes.reduce(
      (acc, o) => acc + Number(o.valor_pecas || 0) + Number(o.valor_mao_obra || 0),
      0,
    );
    return {
      diagnosticoCount: emDiagnostico.length,
      pendentesCount: pendentes.length,
      aprovadosCount: aprovados.length,
      recusadosCount: recusados.length,
      valorPendente,
    };
  }, [ordens]);

  const listaFiltrada = useMemo(() => {
    if (abaAtiva === "emitidos") return [];
    const termo = buscaOs.trim().toLowerCase();
    return ordens
      .filter((o) => {
        if (abaAtiva === "pendentes") return STATUS_PENDENTES.includes(o.status);
        if (abaAtiva === "diagnostico") return STATUS_DIAGNOSTICO.includes(o.status);
        if (abaAtiva === "aprovados") return STATUS_APROVADOS.includes(o.status);
        if (abaAtiva === "recusados") return o.status === "orcamento_recusado";
        return true;
      })
      .filter((o) => {
        if (!termo) return true;
        return [
          o.numero,
          o.clientes?.nome,
          o.clientes?.telefone,
          o.aparelho,
          o.marca,
          o.modelo,
          o.diagnostico,
          o.defeito_relatado,
        ]
          .filter(Boolean)
          .some((campo) => String(campo).toLowerCase().includes(termo));
      });
  }, [ordens, abaAtiva, buscaOs]);

  async function copiarLinkAprovacao(osId: string, numeroOs: string) {
    const url = `${window.location.origin}/aprovacao/${osId}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success(`Link de aprovação da ${numeroOs} copiado.`);
    } catch {
      toast.info(`Link de aprovação: ${url}`);
    }
  }

  async function atualizarStatusOrcamento(
    item: OrdemOrcamentoItem,
    novoStatus: OsStatus,
    observacaoHistorico: string,
  ) {
    if (
      (novoStatus === "aguardando_aprovacao" && !permissoes.enviarParaAprovacao) ||
      ((novoStatus === "em_reparo" || novoStatus === "orcamento_recusado") &&
        !permissoes.alterarStatusAprovacao)
    ) {
      toast.error("Seu nível de acesso não permite alterar o status comercial deste orçamento.");
      return;
    }

    setAtualizandoId(item.id);
    try {
      const { error } = await supabase
        .from("ordens_servico")
        .update({ status: novoStatus })
        .eq("id", item.id);
      if (error) throw error;

      await supabase.from("os_historico").insert({
        os_id: item.id,
        status: novoStatus,
        observacao: observacaoHistorico,
        usuario_id: acesso?.userId ?? null,
        usuario_nome: acesso?.nome ?? "Equipe BR3 Tech",
      });

      toast.success(`Orçamento ${item.numero} atualizado para "${STATUS_LABEL[novoStatus]}".`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["orcamentos"] }),
        queryClient.invalidateQueries({ queryKey: ["ordens"] }),
        queryClient.invalidateQueries({ queryKey: ["painel"] }),
      ]);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Não foi possível atualizar o status do orçamento.",
      );
    } finally {
      setAtualizandoId(null);
    }
  }

  const abas: Array<{ id: AbaOrcamentos; label: string; count: number }> = [
    { id: "emitidos", label: "Gerenciamento de Orçamentos", count: emitidos.length },
    { id: "pendentes", label: "OS Aguardando aprovação", count: resumo.pendentesCount },
    { id: "diagnostico", label: "OS Em diagnóstico", count: resumo.diagnosticoCount },
    { id: "aprovados", label: "OS Aprovadas", count: resumo.aprovadosCount },
    { id: "recusados", label: "OS Recusadas", count: resumo.recusadosCount },
    { id: "todos", label: "Todos", count: emitidos.length + ordens.length },
  ];

  return (
    <AppShell
      title="Orçamentos"
      actions={
        permissoes.criarOuEditar ? (
          <Button asChild size="sm" className="gap-1.5 shadow-sm">
            <Link to="/orcamentos/novo">
              <Plus className="h-4 w-4" />
              <span>Novo Orçamento</span>
            </Link>
          </Button>
        ) : (
          <Button asChild variant="outline" size="sm" className="gap-1.5">
            <Link to="/ordens" search={{ status: "em_diagnostico" }}>
              <Wrench className="h-4 w-4" />
              <span className="hidden sm:inline">Fila de Diagnóstico</span>
              <span className="sm:hidden">Bancada</span>
            </Link>
          </Button>
        )
      }
    >
      <div className="space-y-5">
        {/* Faixa de nível de acesso do usuário */}
        <div className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-card/85 p-4 backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-primary">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold text-foreground">Gestão de Orçamentos</h2>
                <Badge variant="outline" className={roleInfo.badgeClass}>
                  <ShieldCheck className="mr-1 h-3 w-3" />
                  {roleInfo.label}
                </Badge>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">{roleInfo.resumo}</p>
            </div>
          </div>

          {!permissoes.verValoresFinanceiros && (
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-300">
              <Lock className="h-3.5 w-3.5 shrink-0" />
              <span>Aprovações comerciais restritas a atendente/administrador</span>
            </div>
          )}
        </div>

        {/* Cards de resumo responsivos (Mobile 2 col / Desktop 4 col) */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => setAbaAtiva("emitidos")}
            className="rounded-xl border border-border/70 bg-card/80 p-4 text-left transition-colors hover:border-primary/40"
          >
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Orçamentos em aberto</span>
              <Clock className="h-4 w-4 text-orange-400" />
            </div>
            <p className="mt-2 text-2xl font-extrabold text-foreground">{resumoEmitidos.total}</p>
            {permissoes.verValoresFinanceiros && (
              <p className="mt-1 truncate text-xs font-medium text-primary">
                {moeda(resumoEmitidos.valorEmAberto)} em negociação
              </p>
            )}
          </button>

          <button
            type="button"
            onClick={() => setAbaAtiva("emitidos")}
            className="rounded-xl border border-border/70 bg-card/80 p-4 text-left transition-colors hover:border-primary/40"
          >
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Aprovados / Convertidos</span>
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            </div>
            <p className="mt-2 text-2xl font-extrabold text-foreground">
              {resumoEmitidos.aprovadosOuConvertidos}
            </p>
            <p className="mt-1 truncate text-xs text-muted-foreground">
              {resumoEmitidos.aguardando} aguardando aprovação
            </p>
          </button>

          <button
            type="button"
            onClick={() => setAbaAtiva("emitidos")}
            className="rounded-xl border border-border/70 bg-card/80 p-4 text-left transition-colors hover:border-primary/40"
          >
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Vencidos / Recusados</span>
              <XCircle className="h-4 w-4 text-yellow-400" />
            </div>
            <p className="mt-2 text-2xl font-extrabold text-foreground">
              {resumoEmitidos.vencidosOuRecusados}
            </p>
            <p className="mt-1 truncate text-xs text-muted-foreground">
              Expirados ou não aprovados
            </p>
          </button>

          <button
            type="button"
            onClick={() => setAbaAtiva("pendentes")}
            className="rounded-xl border border-border/70 bg-card/80 p-4 text-left transition-colors hover:border-primary/40"
          >
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Orçamentos em OS</span>
              <Wrench className="h-4 w-4 text-sky-400" />
            </div>
            <p className="mt-2 text-2xl font-extrabold text-foreground">
              {resumo.pendentesCount + resumo.diagnosticoCount}
            </p>
            <p className="mt-1 truncate text-xs text-muted-foreground">
              {resumo.diagnosticoCount} em diagnóstico · {resumo.pendentesCount} aguardando
            </p>
          </button>
        </div>

        {/* Seletor de módulo / abas */}
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
            {abas.map((aba) => {
              const selecionada = abaAtiva === aba.id;
              return (
                <button
                  key={aba.id}
                  type="button"
                  onClick={() => setAbaAtiva(aba.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    selecionada
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "border border-border/70 bg-card/70 text-muted-foreground hover:bg-secondary hover:text-foreground"
                  }`}
                >
                  <span>{aba.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                      selecionada ? "bg-black/20 text-white" : "bg-secondary text-muted-foreground"
                    }`}
                  >
                    {aba.count}
                  </span>
                </button>
              );
            })}
          </div>

          {abaAtiva !== "emitidos" && (
            <div className="relative w-full md:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Buscar OS, cliente, aparelho..."
                value={buscaOs}
                onChange={(e) => setBuscaOs(e.target.value)}
                className="pl-9"
              />
            </div>
          )}
        </div>

        {/* Tabela Gerencial de Orçamentos (pesquisa, filtros, ordenação, paginação e ações) */}
        {(abaAtiva === "emitidos" || abaAtiva === "todos") && (
          <OrcamentoGerenciamentoTabela
            orcamentos={emitidos}
            permissoes={permissoes}
            usuarioAtual={{
              id: acesso?.userId ?? null,
              nome: acesso?.nome ?? "Equipe BR3 Tech",
              email: acesso?.email ?? "",
            }}
            equipeNomes={equipeNomes}
            onListaAlterada={() => setEmitidos(listarOrcamentosEmitidos())}
          />
        )}

        {/* Lista responsiva de orçamentos vinculados às OS */}
        {abaAtiva === "emitidos" ? null : isLoading ? (
          <div className="rounded-2xl border border-border/60 bg-card/70 p-8 text-center text-sm text-muted-foreground">
            Carregando orçamentos das Ordens de Serviço...
          </div>
        ) : listaFiltrada.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border/80 bg-card/50 p-8 text-center">
            <FileSpreadsheet className="mx-auto h-8 w-8 text-muted-foreground/60" />
            <p className="mt-2 text-sm font-semibold text-foreground">
              Nenhum orçamento em Ordem de Serviço encontrado neste filtro
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Ajuste o filtro ou acesse a aba Gerenciamento de Orçamentos para emitir propostas.
            </p>
          </div>
        ) : (
          <section className="space-y-3">
            {abaAtiva === "todos" && (
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Orçamentos em Ordens de Serviço ({listaFiltrada.length})
              </h3>
            )}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {listaFiltrada.map((item) => {
                const total = Number(item.valor_pecas || 0) + Number(item.valor_mao_obra || 0);
                const equipamento = [item.aparelho, item.marca, item.modelo]
                  .filter(Boolean)
                  .join(" · ");
                const podeEnviar =
                  permissoes.enviarParaAprovacao && STATUS_DIAGNOSTICO.includes(item.status);
                const podeAprovarOuRecusar =
                  permissoes.alterarStatusAprovacao && STATUS_PENDENTES.includes(item.status);
                const ocupada = atualizandoId === item.id;

                const origin = typeof window !== "undefined" ? window.location.origin : "";
                const mensagemWhatsApp =
                  `Olá, ${item.clientes?.nome || "cliente"}! Segue o orçamento da ordem de serviço ` +
                  `${item.numero} (${equipamento || "seu aparelho"}) no valor total de ${moeda(total)}.\n\n` +
                  `Acesse para revisar e aprovar digitalmente: ${origin}/aprovacao/${item.id}`;

                return (
                  <article
                    key={item.id}
                    className="flex flex-col justify-between rounded-2xl border border-border/70 bg-card/85 p-4 shadow-sm transition-colors hover:border-primary/40"
                  >
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-sm font-bold text-primary">
                              {item.numero}
                            </span>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                STATUS_CLASS[item.status]
                              }`}
                            >
                              {STATUS_LABEL[item.status]}
                            </span>
                          </div>
                          <p className="mt-1 truncate text-sm font-semibold text-foreground">
                            {item.clientes?.nome || "Cliente não informado"}
                          </p>
                        </div>

                        <div className="text-right">
                          <p className="text-base font-extrabold text-foreground">{moeda(total)}</p>
                          <p className="text-[11px] text-muted-foreground">
                            Entrada: {dataCurta(item.created_at)}
                          </p>
                        </div>
                      </div>

                      <div className="rounded-xl bg-secondary/40 p-3 text-xs space-y-1">
                        <p className="font-semibold text-foreground">
                          {equipamento || "Aparelho não especificado"}
                        </p>
                        <p className="line-clamp-2 text-muted-foreground">
                          {item.diagnostico || item.defeito_relatado || "Sem descrição registrada"}
                        </p>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-[11px] text-muted-foreground">
                          <span>Peças: {moeda(item.valor_pecas)}</span>
                          <span>Mão de obra: {moeda(item.valor_mao_obra)}</span>
                          {item.prazo && <span>Prazo: {dataCurta(item.prazo)}</span>}
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
                      <Button asChild variant="secondary" size="sm" className="gap-1.5 text-xs">
                        <Link to="/ordens/$id" params={{ id: item.id }}>
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>Abrir OS</span>
                        </Link>
                      </Button>

                      {permissoes.enviarParaAprovacao && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="gap-1.5 text-xs"
                          onClick={() => copiarLinkAprovacao(item.id, item.numero)}
                        >
                          <Copy className="h-3.5 w-3.5" />
                          <span>Link aprovação</span>
                        </Button>
                      )}

                      {permissoes.enviarParaAprovacao && item.clientes?.telefone && (
                        <Button asChild variant="outline" size="sm" className="gap-1.5 text-xs">
                          <a
                            href={linkWhatsApp(item.clientes.telefone, mensagemWhatsApp)}
                            target="_blank"
                            rel="noreferrer"
                          >
                            <MessageCircle className="h-3.5 w-3.5 text-emerald-400" />
                            <span>WhatsApp</span>
                          </a>
                        </Button>
                      )}

                      {podeEnviar && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={ocupada}
                          className="gap-1.5 text-xs"
                          onClick={() =>
                            atualizarStatusOrcamento(
                              item,
                              "aguardando_aprovacao",
                              `Orçamento liberado para aprovação do cliente (${moeda(total)}).`,
                            )
                          }
                        >
                          <Send className="h-3.5 w-3.5" />
                          <span>Enviar p/ aprovação</span>
                        </Button>
                      )}

                      {podeAprovarOuRecusar && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            disabled={ocupada}
                            className="gap-1.5 text-xs"
                            onClick={() =>
                              atualizarStatusOrcamento(
                                item,
                                "em_reparo",
                                `Orçamento aprovado (${moeda(total)}) e liberado para execução.`,
                              )
                            }
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Aprovar</span>
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={ocupada}
                            className="gap-1.5 text-xs text-destructive hover:text-destructive"
                            onClick={() =>
                              atualizarStatusOrcamento(
                                item,
                                "orcamento_recusado",
                                "Orçamento marcado como recusado pelo cliente.",
                              )
                            }
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            <span>Recusar</span>
                          </Button>
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </AppShell>
  );
}
