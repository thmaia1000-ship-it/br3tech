import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  ArrowUpDown,
  Ban,
  Bell,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Database,
  DollarSign,
  Edit3,
  Eye,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  GitBranch,
  Loader2,
  Mail,
  MessageCircle,
  MoreHorizontal,
  Percent,
  Plus,
  Printer,
  Search,
  Trash2,
  TrendingUp,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { AppShell } from "@/components/AppShell";
import { EmpresaConfigModal } from "@/components/EmpresaConfigModal";
import { OrcamentoConversaoModal } from "@/components/OrcamentoConversaoModal";
import { OrcamentoPdfModal } from "@/components/OrcamentoPdfModal";
import { OrcamentoStatusBadge } from "@/components/OrcamentoStatusBadge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { dataCurta, moeda } from "@/lib/br3";
import {
  compartilharOrcamentoWhatsAppComPdf,
  type AprovacaoParaPdf,
  type DadosEmpresaPdf,
  type ItemOrcamentoPdf,
  type OrcamentoParaPdf,
} from "@/lib/orcamento-pdf";
import {
  ORCAMENTO_STATUS_LABEL,
  ORCAMENTO_STATUS_LIST,
  calcularDatasPeriodo,
  gerarLinkMailtoOrcamento,
  obterPermissoesOrcamento,
  type OrcamentoStatus,
} from "@/lib/orcamentos-calculos";
import {
  alterarStatusOrcamentoFn,
  duplicarOrcamentoFn,
  excluirOrcamentoFn,
  gerarTokenCompartilhamentoFn,
  listarOrcamentosDashboardFn,
  marcarNotificacaoOrcamentoLidaFn,
  obterOrcamentoDetalheFn,
} from "@/lib/orcamentos.functions";

export const Route = createFileRoute("/_authenticated/orcamentos/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Orçamentos — BR3 Tech" },
      {
        name: "description",
        content:
          "Dashboard e gerenciamento de orçamentos com cálculos financeiros, aprovação pública e conversão.",
      },
      { property: "og:title", content: "Orçamentos — BR3 Tech" },
      {
        property: "og:description",
        content: "Módulo completo de orçamentos da BR3 Tech.",
      },
    ],
  }),
  component: OrcamentosDashboardPage,
});

type PeriodoPreset =
  "todos" | "hoje" | "7dias" | "mes_atual" | "30dias" | "ano_atual" | "personalizado";
type ColunaOrdenacao =
  | "numero"
  | "cliente_nome"
  | "data_emissao"
  | "data_validade"
  | "valor_total"
  | "status"
  | "created_at";

const PERIODOS_PRESETS: Array<{ id: PeriodoPreset; label: string }> = [
  { id: "todos", label: "Todo período" },
  { id: "hoje", label: "Hoje" },
  { id: "7dias", label: "7 dias" },
  { id: "mes_atual", label: "Este mês" },
  { id: "30dias", label: "30 dias" },
  { id: "ano_atual", label: "Este ano" },
  { id: "personalizado", label: "Personalizado" },
];

function OrcamentosDashboardPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [busca, setBusca] = useState("");
  const [statusFiltro, setStatusFiltro] = useState<OrcamentoStatus | "todos">("todos");
  const [responsavelFiltro, setResponsavelFiltro] = useState("");
  const [periodoPreset, setPeriodoPreset] = useState<PeriodoPreset>("todos");
  const [dataInicio, setDataInicio] = useState("");
  const [dataFim, setDataFim] = useState("");
  const [ordenarPor, setOrdenarPor] = useState<ColunaOrdenacao>("created_at");
  const [ordemDirecao, setOrdemDirecao] = useState<"asc" | "desc">("desc");
  const [pagina, setPagina] = useState(1);
  const [porPagina, setPorPagina] = useState(15);

  const [carregandoAcaoId, setCarregandoAcaoId] = useState<string | null>(null);
  const [modalEmpresaAberto, setModalEmpresaAberto] = useState(false);

  // Estado do modal PDF A4
  const [pdfPreview, setPdfPreview] = useState<{
    orcamento: OrcamentoParaPdf;
    itens: ItemOrcamentoPdf[];
    empresa: DadosEmpresaPdf | null;
    aprovacao: AprovacaoParaPdf | null;
    linkPublico: string | null;
  } | null>(null);

  // Estado do modal de conversão
  const [orcamentoConversao, setOrcamentoConversao] = useState<{
    id: string;
    numero: string;
    titulo: string;
    cliente_nome: string;
    valor_total: number;
    valor_entrada: number;
    saldo_restante: number;
    numero_parcelas: number;
    responsavel_id?: string | null;
    podeConverterVenda: boolean;
    podeConverterOS: boolean;
    equipe: Array<{ id: string; nome: string }>;
  } | null>(null);

  // Confirmação de ações críticas (Aprovar, Recusar, Cancelar, Excluir)
  const [confirmacaoCritica, setConfirmacaoCritica] = useState<{
    tipo: "aprovado" | "recusado" | "cancelado" | "excluir";
    id: string;
    numero: string;
    clienteNome: string;
  } | null>(null);
  const [observacaoDecisao, setObservacaoDecisao] = useState("");
  const [processandoCritica, setProcessandoCritica] = useState(false);

  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: [
      "orcamentos-dashboard",
      busca,
      statusFiltro,
      responsavelFiltro,
      dataInicio,
      dataFim,
      ordenarPor,
      ordemDirecao,
      pagina,
      porPagina,
    ],
    queryFn: () =>
      listarOrcamentosDashboardFn({
        data: {
          busca: busca || undefined,
          status: statusFiltro,
          responsavelId: responsavelFiltro || "",
          dataInicio: dataInicio || undefined,
          dataFim: dataFim || undefined,
          ordenarPor,
          ordemDirecao,
          pagina,
          porPagina,
        },
      }),
  });

  const aplicarPresetPeriodo = (preset: PeriodoPreset) => {
    setPeriodoPreset(preset);
    setPagina(1);
    if (preset !== "personalizado") {
      const { inicio, fim } = calcularDatasPeriodo(preset);
      setDataInicio(inicio);
      setDataFim(fim);
    }
  };

  const alternarOrdenacao = (coluna: ColunaOrdenacao) => {
    setPagina(1);
    if (ordenarPor === coluna) {
      setOrdemDirecao((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setOrdenarPor(coluna);
      setOrdemDirecao(coluna === "data_emissao" || coluna === "valor_total" ? "desc" : "asc");
    }
  };

  const renderIconeOrdenacao = (coluna: ColunaOrdenacao) => {
    if (ordenarPor !== coluna) return <ArrowUpDown className="h-3 w-3 opacity-45" />;
    return ordemDirecao === "asc" ? (
      <ArrowUp className="h-3 w-3 text-primary" />
    ) : (
      <ArrowDown className="h-3 w-3 text-primary" />
    );
  };

  const abrirPreviewPdf = async (orcamentoId: string) => {
    setCarregandoAcaoId(orcamentoId);
    try {
      const det = await obterOrcamentoDetalheFn({ data: { id: orcamentoId } });
      const tokAtivo = det.tokens.find(
        (t) => !t.revogado_em && t.versao_orcamento === det.orcamento.versao,
      );
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      setPdfPreview({
        orcamento: det.orcamento as OrcamentoParaPdf,
        itens: det.itens as ItemOrcamentoPdf[],
        empresa: det.empresa as DadosEmpresaPdf,
        aprovacao: (det.aprovacoes[0] as AprovacaoParaPdf | undefined) ?? null,
        linkPublico: tokAtivo ? `${origin}/orcamento/${tokAtivo.token}` : null,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao carregar orçamento para PDF.");
    } finally {
      setCarregandoAcaoId(null);
    }
  };

  const compartilharWhatsApp = async (orcamentoId: string) => {
    setCarregandoAcaoId(orcamentoId);
    try {
      const det = await obterOrcamentoDetalheFn({ data: { id: orcamentoId } });
      let tokAtivo = det.tokens.find(
        (t) =>
          !t.revogado_em &&
          t.versao_orcamento === det.orcamento.versao &&
          new Date(t.expira_em) > new Date(),
      );
      if (!tokAtivo && det.permissoes.podeGerarLink) {
        tokAtivo = await gerarTokenCompartilhamentoFn({
          data: { orcamentoId, diasValidade: 15, revogarAnteriores: false },
        });
        await queryClient.invalidateQueries({ queryKey: ["orcamentos-dashboard"] });
      }
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      const linkPublico = tokAtivo ? `${origin}/orcamento/${tokAtivo.token}` : null;

      await compartilharOrcamentoWhatsAppComPdf({
        orcamento: det.orcamento as OrcamentoParaPdf,
        itens: det.itens as ItemOrcamentoPdf[],
        empresa: det.empresa as DadosEmpresaPdf,
        aprovacao: (det.aprovacoes[0] as AprovacaoParaPdf | undefined) ?? null,
        linkPublico,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao compartilhar orçamento.");
    } finally {
      setCarregandoAcaoId(null);
    }
  };

  const enviarPorEmail = async (orcamentoId: string) => {
    setCarregandoAcaoId(orcamentoId);
    try {
      const det = await obterOrcamentoDetalheFn({ data: { id: orcamentoId } });
      let tokAtivo = det.tokens.find(
        (t) =>
          !t.revogado_em &&
          t.versao_orcamento === det.orcamento.versao &&
          new Date(t.expira_em) > new Date(),
      );
      if (!tokAtivo && det.permissoes.podeGerarLink) {
        tokAtivo = await gerarTokenCompartilhamentoFn({
          data: { orcamentoId, diasValidade: 15, revogarAnteriores: false },
        });
      }
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      const linkPublico = tokAtivo ? `${origin}/orcamento/${tokAtivo.token}` : null;

      const mailtoUrl = gerarLinkMailtoOrcamento({
        emailCliente: det.orcamento.cliente_email,
        numero: det.orcamento.numero,
        titulo: det.orcamento.titulo,
        clienteNome: det.orcamento.cliente_nome,
        valorTotal: det.orcamento.valor_total,
        dataValidade: det.orcamento.data_validade,
        linkPublico,
        empresaNome: det.empresa.nome_fantasia,
      });
      window.location.href = mailtoUrl;
      toast.info(
        det.orcamento.cliente_email
          ? `Rascunho de e-mail aberto para ${det.orcamento.cliente_email}.`
          : "Rascunho de e-mail aberto (preencha o e-mail do destinatário).",
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao preparar e-mail.");
    } finally {
      setCarregandoAcaoId(null);
    }
  };

  const handleDuplicar = async (orcamentoId: string, modo: "copia" | "nova_versao") => {
    setCarregandoAcaoId(orcamentoId);
    try {
      const novo = await duplicarOrcamentoFn({ data: { orcamentoId, modo } });
      await queryClient.invalidateQueries({ queryKey: ["orcamentos-dashboard"] });
      toast.success(
        modo === "nova_versao"
          ? `Nova versão v${novo.versao} criada (${novo.numero})!`
          : `Orçamento duplicado (${novo.numero})!`,
      );
      navigate({ to: "/orcamentos/$id/editar", params: { id: novo.id } });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao duplicar orçamento.");
    } finally {
      setCarregandoAcaoId(null);
    }
  };

  const abrirModalConversao = async (orcamentoId: string) => {
    setCarregandoAcaoId(orcamentoId);
    try {
      const det = await obterOrcamentoDetalheFn({ data: { id: orcamentoId } });
      setOrcamentoConversao({
        id: det.orcamento.id,
        numero: det.orcamento.numero,
        titulo: det.orcamento.titulo,
        cliente_nome: det.orcamento.cliente_nome,
        valor_total: Number(det.orcamento.valor_total),
        valor_entrada: Number(det.orcamento.valor_entrada),
        saldo_restante: Number(det.orcamento.saldo_restante),
        numero_parcelas: det.orcamento.numero_parcelas,
        responsavel_id: det.orcamento.responsavel_id,
        podeConverterVenda: det.permissoes.podeConverterVenda,
        podeConverterOS: det.permissoes.podeConverterOS,
        equipe: det.equipe,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao preparar conversão.");
    } finally {
      setCarregandoAcaoId(null);
    }
  };

  const confirmarAcaoCritica = async () => {
    if (!confirmacaoCritica) return;
    setProcessandoCritica(true);
    try {
      if (confirmacaoCritica.tipo === "excluir") {
        await excluirOrcamentoFn({ data: { orcamentoId: confirmacaoCritica.id } });
        toast.success(`Orçamento ${confirmacaoCritica.numero} excluído.`);
      } else {
        await alterarStatusOrcamentoFn({
          data: {
            orcamentoId: confirmacaoCritica.id,
            novoStatus: confirmacaoCritica.tipo,
            observacao: observacaoDecisao.trim() || undefined,
            identificacaoCliente: confirmacaoCritica.clienteNome,
          },
        });
        toast.success(
          `Status de ${confirmacaoCritica.numero} atualizado para "${ORCAMENTO_STATUS_LABEL[confirmacaoCritica.tipo]}".`,
        );
      }
      setConfirmacaoCritica(null);
      setObservacaoDecisao("");
      await queryClient.invalidateQueries({ queryKey: ["orcamentos-dashboard"] });
      await queryClient.invalidateQueries({ queryKey: ["appshell-permissoes-notificacoes"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao processar ação.");
    } finally {
      setProcessandoCritica(false);
    }
  };

  const indicadores = data?.indicadores;
  const ctxUsuario = data?.contextoUsuario;
  const itens = data?.itens ?? [];
  const notificacoes = data?.notificacoes ?? [];
  const ehAdmin = ctxUsuario?.papel === "admin";

  return (
    <AppShell
      title="Orçamentos"
      actions={
        <div className="flex items-center gap-2">
          {ehAdmin && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setModalEmpresaAberto(true)}
              className="hidden sm:inline-flex gap-1.5 text-xs"
              title="Configurar Razão Social, CNPJ e dados dos PDFs"
            >
              <Building2 className="h-3.5 w-3.5 text-primary" />
              Empresa
            </Button>
          )}
          <Button asChild size="sm" className="gap-1.5 font-bold shadow-md shadow-primary/25">
            <Link to="/orcamentos/novo">
              <Plus className="h-4 w-4" /> + Novo orçamento
            </Link>
          </Button>
        </div>
      }
    >
      <div className="grid gap-5">
        {/* Aviso caso migration ainda não tenha sido aplicada no Supabase */}
        {data?.migrationPendente && (
          <div className="rounded-2xl border-2 border-amber-500/40 bg-amber-500/10 p-4 flex flex-wrap items-start gap-3">
            <Database className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs">
              <p className="font-bold text-amber-300 text-sm">
                Estrutura de banco de dados pendente de atualização
              </p>
              <p className="text-muted-foreground">
                As tabelas do módulo de Orçamentos ainda não foram aplicadas no banco Supabase.
                Execute a migration{" "}
                <code className="rounded bg-black/30 px-1.5 py-0.5 text-amber-200 font-mono">
                  supabase/migrations/20261201185000_modulo_orcamentos.sql
                </code>{" "}
                no SQL Editor do Supabase ou via Supabase CLI para habilitar salvamento, link
                público e conversões.
              </p>
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-2xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
            {error instanceof Error ? error.message : "Erro ao carregar módulo de orçamentos."}
          </div>
        )}

        {/* Faixa de Notificações Internas */}
        {notificacoes.length > 0 && (
          <div className="rounded-2xl border border-primary/35 bg-primary/5 p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-primary">
                <Bell className="h-4 w-4" />
                <span>Atualizações de Clientes ({notificacoes.length})</span>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await marcarNotificacaoOrcamentoLidaFn({ data: {} });
                  await Promise.all([
                    queryClient.invalidateQueries({ queryKey: ["orcamentos-dashboard"] }),
                    queryClient.invalidateQueries({
                      queryKey: ["appshell-permissoes-notificacoes"],
                    }),
                  ]);
                }}
                className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
              >
                Marcar todas como lidas
              </button>
            </div>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {notificacoes.slice(0, 4).map((n) => (
                <Link
                  key={n.id}
                  to="/orcamentos/$id"
                  params={{ id: n.orcamento_id }}
                  onClick={() => {
                    void marcarNotificacaoOrcamentoLidaFn({ data: { notificacaoId: n.id } });
                  }}
                  className="flex items-start gap-2 rounded-xl border border-border/70 bg-card/80 px-3 py-2 text-xs hover:border-primary/50 transition-colors"
                >
                  <span
                    className={`mt-1 h-2 w-2 rounded-full shrink-0 ${
                      n.tipo === "aprovacao"
                        ? "bg-emerald-400"
                        : n.tipo === "recusa"
                          ? "bg-red-400"
                          : "bg-amber-400"
                    }`}
                  />
                  <div className="min-w-0">
                    <p className="font-bold text-foreground truncate">{n.titulo}</p>
                    <p className="text-[11px] text-muted-foreground line-clamp-1">{n.mensagem}</p>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Filtros por Período do Dashboard */}
        <section className="rounded-2xl border border-border bg-card p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-bold text-foreground">
              <Calendar className="h-4 w-4 text-primary" />
              <span>Indicadores por Período</span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {PERIODOS_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => aplicarPresetPeriodo(p.id)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                    periodoPreset === p.id
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-secondary/40 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {periodoPreset === "personalizado" && (
            <div className="grid grid-cols-2 sm:flex items-center gap-3 pt-1">
              <div className="grid gap-1">
                <Label className="text-[11px]">Data inicial</Label>
                <Input
                  type="date"
                  value={dataInicio}
                  onChange={(e) => {
                    setDataInicio(e.target.value);
                    setPagina(1);
                  }}
                  className="h-8 text-xs"
                />
              </div>
              <div className="grid gap-1">
                <Label className="text-[11px]">Data final</Label>
                <Input
                  type="date"
                  value={dataFim}
                  onChange={(e) => {
                    setDataFim(e.target.value);
                    setPagina(1);
                  }}
                  className="h-8 text-xs"
                />
              </div>
            </div>
          )}
        </section>

        {/* 8 Cards Indicadores de Desempenho */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-border bg-card p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-muted-foreground font-semibold">
              <span>Orçamentos Emitidos</span>
              <FileSpreadsheet className="h-4 w-4 text-primary" />
            </div>
            <p className="font-display text-2xl sm:text-3xl font-extrabold">
              {indicadores?.totalEmitidos ?? 0}
            </p>
            <p className="text-[11px] text-muted-foreground">
              + {indicadores?.rascunhos ?? 0} em rascunho
            </p>
          </div>

          <div className="rounded-2xl border border-orange-500/30 bg-card p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-muted-foreground font-semibold">
              <span>Pendentes</span>
              <Clock className="h-4 w-4 text-orange-400" />
            </div>
            <p className="font-display text-2xl sm:text-3xl font-extrabold text-orange-400">
              {indicadores?.pendentes ?? 0}
            </p>
            <p className="text-[11px] text-muted-foreground">Aguardando aprovação</p>
          </div>

          <div className="rounded-2xl border border-emerald-500/30 bg-card p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-muted-foreground font-semibold">
              <span>Aprovados</span>
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            </div>
            <p className="font-display text-2xl sm:text-3xl font-extrabold text-emerald-400">
              {indicadores?.aprovados ?? 0}
            </p>
            <p className="text-[11px] text-muted-foreground">
              {indicadores?.convertidos ?? 0} convertido(s)
            </p>
          </div>

          <div className="rounded-2xl border border-red-500/25 bg-card p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-muted-foreground font-semibold">
              <span>Recusados</span>
              <XCircle className="h-4 w-4 text-red-400" />
            </div>
            <p className="font-display text-2xl sm:text-3xl font-extrabold text-red-400">
              {indicadores?.recusados ?? 0}
            </p>
            <p className="text-[11px] text-muted-foreground">Não aceitos no período</p>
          </div>

          <div className="rounded-2xl border border-yellow-500/30 bg-card p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-muted-foreground font-semibold">
              <span>Vencidos</span>
              <AlertTriangle className="h-4 w-4 text-yellow-400" />
            </div>
            <p className="font-display text-2xl sm:text-3xl font-extrabold text-yellow-400">
              {indicadores?.vencidos ?? 0}
            </p>
            <p className="text-[11px] text-muted-foreground">Prazo de validade expirado</p>
          </div>

          <div className="rounded-2xl border border-border bg-card p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-muted-foreground font-semibold">
              <span>Em Negociação</span>
              <DollarSign className="h-4 w-4 text-orange-400" />
            </div>
            <p className="font-mono text-xl sm:text-2xl font-extrabold text-foreground">
              {moeda(indicadores?.valorEmNegociacao ?? 0)}
            </p>
            <p className="text-[11px] text-muted-foreground">Soma aguardando resposta</p>
          </div>

          <div className="rounded-2xl border border-primary/35 bg-primary/5 p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-primary font-bold">
              <span>Total Aprovado</span>
              <TrendingUp className="h-4 w-4 text-primary" />
            </div>
            <p className="font-mono text-xl sm:text-2xl font-black text-primary">
              {moeda(indicadores?.valorTotalAprovado ?? 0)}
            </p>
            <p className="text-[11px] text-primary/80">Aprovados + convertidos</p>
          </div>

          <div className="rounded-2xl border border-blue-500/30 bg-card p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-muted-foreground font-semibold">
              <span>Taxa de Conversão</span>
              <Percent className="h-4 w-4 text-blue-400" />
            </div>
            <p className="font-display text-2xl sm:text-3xl font-extrabold text-blue-400">
              {(indicadores?.taxaConversao ?? 0).toFixed(1)}%
            </p>
            <p className="text-[11px] text-muted-foreground">Aprovação sobre emitidos</p>
          </div>
        </section>

        {/* Barra de Pesquisa e Filtros da Tabela */}
        <section className="rounded-2xl border border-border bg-card p-4 space-y-3">
          <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_200px_200px]">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={busca}
                onChange={(e) => {
                  setBusca(e.target.value);
                  setPagina(1);
                }}
                placeholder="Buscar por número (ORC-...), cliente, CPF/CNPJ ou título/descrição..."
                className="pl-9 text-xs"
              />
            </div>

            <select
              value={statusFiltro}
              onChange={(e) => {
                setStatusFiltro(e.target.value as OrcamentoStatus | "todos");
                setPagina(1);
              }}
              aria-label="Filtrar por status"
              className="h-9 rounded-md border border-input bg-background px-3 text-xs text-foreground"
            >
              <option value="todos">Todos os status</option>
              {ORCAMENTO_STATUS_LIST.map((st) => (
                <option key={st} value={st}>
                  {ORCAMENTO_STATUS_LABEL[st]}
                </option>
              ))}
            </select>

            <select
              value={responsavelFiltro}
              onChange={(e) => {
                setResponsavelFiltro(e.target.value);
                setPagina(1);
              }}
              aria-label="Filtrar por responsável"
              className="h-9 rounded-md border border-input bg-background px-3 text-xs text-foreground"
            >
              <option value="">Todos os responsáveis</option>
              {(data?.responsaveis ?? []).map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nome}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>
              {data?.totalFiltrado ?? 0} orçamento(s) encontrado(s)
              {isFetching && !isLoading ? " · Atualizando..." : ""}
            </span>
            <div className="flex items-center gap-2">
              <span>Nível de acesso:</span>
              <span className="rounded bg-secondary px-2 py-0.5 font-semibold text-foreground capitalize">
                {ctxUsuario?.papel || "equipe"}
              </span>
            </div>
          </div>
        </section>

        {/* Tabela Desktop & Cards Mobile */}
        <section className="rounded-2xl border border-border bg-card overflow-hidden">
          {isLoading ? (
            <div className="flex items-center justify-center gap-2 p-10 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              Carregando orçamentos...
            </div>
          ) : itens.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <FileSpreadsheet className="h-10 w-10 mx-auto text-muted-foreground opacity-40" />
              <div>
                <p className="text-sm font-bold text-foreground">Nenhum orçamento encontrado</p>
                <p className="text-xs text-muted-foreground mt-1">
                  Ajuste os filtros de busca/período ou crie o primeiro orçamento comercial.
                </p>
              </div>
              <Button asChild size="sm" className="gap-1.5">
                <Link to="/orcamentos/novo">
                  <Plus className="h-4 w-4" /> + Novo orçamento
                </Link>
              </Button>
            </div>
          ) : (
            <>
              {/* Tabela Desktop */}
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>
                        <button
                          type="button"
                          onClick={() => alternarOrdenacao("numero")}
                          className="inline-flex items-center gap-1 hover:text-foreground cursor-pointer"
                        >
                          Número {renderIconeOrdenacao("numero")}
                        </button>
                      </TableHead>
                      <TableHead>
                        <button
                          type="button"
                          onClick={() => alternarOrdenacao("cliente_nome")}
                          className="inline-flex items-center gap-1 hover:text-foreground cursor-pointer"
                        >
                          Cliente {renderIconeOrdenacao("cliente_nome")}
                        </button>
                      </TableHead>
                      <TableHead>
                        <button
                          type="button"
                          onClick={() => alternarOrdenacao("data_emissao")}
                          className="inline-flex items-center gap-1 hover:text-foreground cursor-pointer"
                        >
                          Emissão {renderIconeOrdenacao("data_emissao")}
                        </button>
                      </TableHead>
                      <TableHead>
                        <button
                          type="button"
                          onClick={() => alternarOrdenacao("data_validade")}
                          className="inline-flex items-center gap-1 hover:text-foreground cursor-pointer"
                        >
                          Validade {renderIconeOrdenacao("data_validade")}
                        </button>
                      </TableHead>
                      <TableHead className="text-right">
                        <button
                          type="button"
                          onClick={() => alternarOrdenacao("valor_total")}
                          className="inline-flex items-center gap-1 hover:text-foreground cursor-pointer ml-auto"
                        >
                          Valor Total {renderIconeOrdenacao("valor_total")}
                        </button>
                      </TableHead>
                      <TableHead>Responsável</TableHead>
                      <TableHead>
                        <button
                          type="button"
                          onClick={() => alternarOrdenacao("status")}
                          className="inline-flex items-center gap-1 hover:text-foreground cursor-pointer"
                        >
                          Status {renderIconeOrdenacao("status")}
                        </button>
                      </TableHead>
                      <TableHead className="text-right">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {itens.map((o) => {
                      const perms = obterPermissoesOrcamento(
                        ctxUsuario?.papel || "tecnico",
                        ctxUsuario?.userId,
                        o,
                      );
                      const ocupada = carregandoAcaoId === o.id;

                      return (
                        <TableRow key={o.id}>
                          <TableCell className="font-mono text-xs font-bold">
                            <Link
                              to="/orcamentos/$id"
                              params={{ id: o.id }}
                              className="text-primary hover:underline flex items-center gap-1.5"
                            >
                              <span>{o.numero}</span>
                              {o.versao > 1 && (
                                <span className="rounded bg-secondary px-1.5 py-0.5 text-[10px] text-muted-foreground">
                                  v{o.versao}
                                </span>
                              )}
                            </Link>
                          </TableCell>
                          <TableCell>
                            <div className="font-semibold text-foreground line-clamp-1">
                              {o.cliente_nome}
                            </div>
                            <div className="text-[11px] text-muted-foreground line-clamp-1">
                              {o.titulo}
                            </div>
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                            {dataCurta(o.data_emissao)}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                            {dataCurta(o.data_validade)}
                          </TableCell>
                          <TableCell className="text-right font-mono font-bold text-foreground whitespace-nowrap">
                            {moeda(o.valor_total)}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground max-w-[140px] truncate">
                            {o.responsavel_nome || "—"}
                          </TableCell>
                          <TableCell>
                            <OrcamentoStatusBadge
                              status={o.statusEfetivo}
                              dataValidade={o.data_validade}
                              convertidoOsId={o.convertido_os_id}
                            />
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="inline-flex items-center justify-end gap-1">
                              <Button
                                asChild
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8"
                                title="Visualizar orçamento"
                              >
                                <Link to="/orcamentos/$id" params={{ id: o.id }}>
                                  <Eye className="h-4 w-4" />
                                </Link>
                              </Button>

                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8"
                                title="Gerar PDF / Imprimir"
                                disabled={ocupada}
                                onClick={() => abrirPreviewPdf(o.id)}
                              >
                                {ocupada ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <Printer className="h-4 w-4" />
                                )}
                              </Button>

                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="h-8 w-8"
                                    aria-label="Mais ações"
                                  >
                                    <MoreHorizontal className="h-4 w-4" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-56">
                                  <DropdownMenuLabel className="text-xs">
                                    {o.numero} · v{o.versao}
                                  </DropdownMenuLabel>
                                  <DropdownMenuSeparator />

                                  <DropdownMenuItem
                                    onClick={() =>
                                      navigate({ to: "/orcamentos/$id", params: { id: o.id } })
                                    }
                                    className="cursor-pointer text-xs"
                                  >
                                    <Eye className="h-3.5 w-3.5" /> Visualizar detalhes
                                  </DropdownMenuItem>

                                  {perms.podeEditar && (
                                    <DropdownMenuItem
                                      onClick={() =>
                                        navigate({
                                          to: "/orcamentos/$id/editar",
                                          params: { id: o.id },
                                        })
                                      }
                                      className="cursor-pointer text-xs"
                                    >
                                      <Edit3 className="h-3.5 w-3.5" /> Editar orçamento
                                    </DropdownMenuItem>
                                  )}

                                  <DropdownMenuItem
                                    onClick={() => handleDuplicar(o.id, "copia")}
                                    className="cursor-pointer text-xs"
                                  >
                                    <Copy className="h-3.5 w-3.5" /> Duplicar orçamento
                                  </DropdownMenuItem>

                                  {o.statusEfetivo !== "convertido" && (
                                    <DropdownMenuItem
                                      onClick={() => handleDuplicar(o.id, "nova_versao")}
                                      className="cursor-pointer text-xs"
                                    >
                                      <GitBranch className="h-3.5 w-3.5" /> Criar nova versão (v
                                      {o.versao + 1})
                                    </DropdownMenuItem>
                                  )}

                                  <DropdownMenuSeparator />

                                  <DropdownMenuItem
                                    onClick={() => abrirPreviewPdf(o.id)}
                                    className="cursor-pointer text-xs"
                                  >
                                    <FileText className="h-3.5 w-3.5" /> Pré-visualizar / PDF A4
                                  </DropdownMenuItem>

                                  <DropdownMenuItem
                                    onClick={() => compartilharWhatsApp(o.id)}
                                    className="cursor-pointer text-xs text-emerald-400 focus:text-emerald-300"
                                  >
                                    <MessageCircle className="h-3.5 w-3.5" /> Compartilhar via
                                    WhatsApp
                                  </DropdownMenuItem>

                                  <DropdownMenuItem
                                    onClick={() => enviarPorEmail(o.id)}
                                    className="cursor-pointer text-xs"
                                  >
                                    <Mail className="h-3.5 w-3.5" /> Enviar por e-mail
                                  </DropdownMenuItem>

                                  {(perms.podeAprovarManual ||
                                    perms.podeRecusarManual ||
                                    perms.podeCancelar) && <DropdownMenuSeparator />}

                                  {perms.podeAprovarManual && (
                                    <DropdownMenuItem
                                      onClick={() =>
                                        setConfirmacaoCritica({
                                          tipo: "aprovado",
                                          id: o.id,
                                          numero: o.numero,
                                          clienteNome: o.cliente_nome,
                                        })
                                      }
                                      className="cursor-pointer text-xs text-emerald-400"
                                    >
                                      <Check className="h-3.5 w-3.5" /> Aprovar orçamento
                                    </DropdownMenuItem>
                                  )}

                                  {perms.podeRecusarManual && (
                                    <DropdownMenuItem
                                      onClick={() =>
                                        setConfirmacaoCritica({
                                          tipo: "recusado",
                                          id: o.id,
                                          numero: o.numero,
                                          clienteNome: o.cliente_nome,
                                        })
                                      }
                                      className="cursor-pointer text-xs text-red-400"
                                    >
                                      <XCircle className="h-3.5 w-3.5" /> Recusar orçamento
                                    </DropdownMenuItem>
                                  )}

                                  {perms.podeCancelar && (
                                    <DropdownMenuItem
                                      onClick={() =>
                                        setConfirmacaoCritica({
                                          tipo: "cancelado",
                                          id: o.id,
                                          numero: o.numero,
                                          clienteNome: o.cliente_nome,
                                        })
                                      }
                                      className="cursor-pointer text-xs text-muted-foreground"
                                    >
                                      <Ban className="h-3.5 w-3.5" /> Cancelar orçamento
                                    </DropdownMenuItem>
                                  )}

                                  {(perms.podeConverterVenda || perms.podeConverterOS) && (
                                    <>
                                      <DropdownMenuSeparator />
                                      <DropdownMenuItem
                                        onClick={() => abrirModalConversao(o.id)}
                                        className="cursor-pointer text-xs text-blue-400 font-semibold"
                                      >
                                        <ArrowRightLeft className="h-3.5 w-3.5" /> Converter em
                                        Venda / OS
                                      </DropdownMenuItem>
                                    </>
                                  )}

                                  {perms.podeExcluir && (
                                    <>
                                      <DropdownMenuSeparator />
                                      <DropdownMenuItem
                                        onClick={() =>
                                          setConfirmacaoCritica({
                                            tipo: "excluir",
                                            id: o.id,
                                            numero: o.numero,
                                            clienteNome: o.cliente_nome,
                                          })
                                        }
                                        className="cursor-pointer text-xs text-destructive"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" /> Excluir (Admin)
                                      </DropdownMenuItem>
                                    </>
                                  )}
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              {/* Cards Mobile */}
              <div className="grid gap-3 p-3 md:hidden">
                {itens.map((o) => {
                  const perms = obterPermissoesOrcamento(
                    ctxUsuario?.papel || "tecnico",
                    ctxUsuario?.userId,
                    o,
                  );
                  return (
                    <div
                      key={o.id}
                      className="rounded-xl border border-border bg-background/60 p-3.5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <Link
                            to="/orcamentos/$id"
                            params={{ id: o.id }}
                            className="font-mono text-xs font-bold text-primary hover:underline"
                          >
                            {o.numero} (v{o.versao})
                          </Link>
                          <p className="font-bold text-sm text-foreground truncate">
                            {o.cliente_nome}
                          </p>
                          <p className="text-xs text-muted-foreground truncate">{o.titulo}</p>
                        </div>
                        <OrcamentoStatusBadge
                          status={o.statusEfetivo}
                          dataValidade={o.data_validade}
                          convertidoOsId={o.convertido_os_id}
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground border-t border-border/60 pt-2">
                        <span>
                          Emissão: {dataCurta(o.data_emissao)} · Val: {dataCurta(o.data_validade)}
                        </span>
                        <span className="font-mono text-sm font-black text-foreground">
                          {moeda(o.valor_total)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <Button asChild size="sm" variant="outline" className="h-7 text-[11px]">
                          <Link to="/orcamentos/$id" params={{ id: o.id }}>
                            <Eye className="h-3 w-3 mr-1" /> Ver
                          </Link>
                        </Button>
                        {perms.podeEditar && (
                          <Button asChild size="sm" variant="outline" className="h-7 text-[11px]">
                            <Link to="/orcamentos/$id/editar" params={{ id: o.id }}>
                              <Edit3 className="h-3 w-3 mr-1" /> Editar
                            </Link>
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 text-[11px]"
                          onClick={() => abrirPreviewPdf(o.id)}
                        >
                          <Printer className="h-3 w-3 mr-1" /> PDF
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 text-[11px] text-emerald-400 border-emerald-500/30"
                          onClick={() => compartilharWhatsApp(o.id)}
                        >
                          <MessageCircle className="h-3 w-3 mr-1" /> WhatsApp
                        </Button>
                        {(perms.podeConverterVenda || perms.podeConverterOS) && (
                          <Button
                            type="button"
                            size="sm"
                            className="h-7 text-[11px] bg-blue-600 text-white"
                            onClick={() => abrirModalConversao(o.id)}
                          >
                            <FileCheck2 className="h-3 w-3 mr-1" /> Converter
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Rodapé de Paginação */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-xs text-muted-foreground">
                <div className="flex items-center gap-2">
                  <span>Itens por página:</span>
                  <select
                    value={porPagina}
                    onChange={(e) => {
                      setPorPagina(Number(e.target.value));
                      setPagina(1);
                    }}
                    className="h-7 rounded border border-input bg-background px-2 text-xs text-foreground"
                  >
                    <option value={10}>10</option>
                    <option value={15}>15</option>
                    <option value={30}>30</option>
                    <option value={50}>50</option>
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <span>
                    Página <strong>{data?.pagina ?? 1}</strong> de{" "}
                    <strong>{data?.totalPaginas ?? 1}</strong>
                  </span>
                  <Button
                    type="button"
                    size="icon"
                    variant="outline"
                    className="h-7 w-7"
                    disabled={(data?.pagina ?? 1) <= 1}
                    onClick={() => setPagina((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="outline"
                    className="h-7 w-7"
                    disabled={(data?.pagina ?? 1) >= (data?.totalPaginas ?? 1)}
                    onClick={() => setPagina((p) => p + 1)}
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </>
          )}
        </section>
      </div>

      {/* Pré-visualização PDF A4 */}
      {pdfPreview && (
        <OrcamentoPdfModal
          aberto={Boolean(pdfPreview)}
          onFechar={() => setPdfPreview(null)}
          orcamento={pdfPreview.orcamento}
          itens={pdfPreview.itens}
          empresa={pdfPreview.empresa}
          aprovacao={pdfPreview.aprovacao}
          linkPublico={pdfPreview.linkPublico}
        />
      )}

      {/* Conversão em Venda / OS */}
      {orcamentoConversao && (
        <OrcamentoConversaoModal
          aberto={Boolean(orcamentoConversao)}
          onFechar={() => setOrcamentoConversao(null)}
          orcamento={orcamentoConversao}
          podeConverterVenda={orcamentoConversao.podeConverterVenda}
          podeConverterOS={orcamentoConversao.podeConverterOS}
          equipe={orcamentoConversao.equipe}
        />
      )}

      {/* Configuração de Empresa (Admin) */}
      <EmpresaConfigModal
        aberto={modalEmpresaAberto}
        onFechar={() => setModalEmpresaAberto(false)}
      />

      {/* Diálogo de Confirmação Crítica */}
      <AlertDialog
        open={Boolean(confirmacaoCritica)}
        onOpenChange={(open) => {
          if (!open) {
            setConfirmacaoCritica(null);
            setObservacaoDecisao("");
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmacaoCritica?.tipo === "excluir"
                ? `Excluir orçamento ${confirmacaoCritica.numero}?`
                : confirmacaoCritica?.tipo === "aprovado"
                  ? `Aprovar orçamento ${confirmacaoCritica.numero}?`
                  : confirmacaoCritica?.tipo === "recusado"
                    ? `Recusar orçamento ${confirmacaoCritica.numero}?`
                    : `Cancelar orçamento ${confirmacaoCritica?.numero}?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmacaoCritica?.tipo === "excluir"
                ? "Esta ação realizará a exclusão lógica do orçamento e revogará todos os links públicos ativos. Somente administradores podem excluir."
                : "Esta ação atualizará o status oficial do orçamento e ficará registrada na trilha de auditoria."}
            </AlertDialogDescription>
          </AlertDialogHeader>

          {confirmacaoCritica && confirmacaoCritica.tipo !== "excluir" && (
            <div className="grid gap-1.5">
              <Label htmlFor="obs-critica" className="text-xs">
                Observação / Justificativa (opcional)
              </Label>
              <Textarea
                id="obs-critica"
                rows={2}
                value={observacaoDecisao}
                onChange={(e) => setObservacaoDecisao(e.target.value)}
                placeholder="Ex: Aprovado via telefone pelo cliente..."
                className="text-xs"
              />
            </div>
          )}

          <AlertDialogFooter>
            <AlertDialogCancel disabled={processandoCritica}>Voltar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                void confirmarAcaoCritica();
              }}
              disabled={processandoCritica}
              className={
                confirmacaoCritica?.tipo === "excluir" || confirmacaoCritica?.tipo === "recusado"
                  ? "bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  : ""
              }
            >
              {processandoCritica ? "Processando..." : "Confirmar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
}
