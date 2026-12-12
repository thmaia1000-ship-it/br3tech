import { Link } from "@tanstack/react-router";
import {
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  ArrowUpDown,
  Ban,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eye,
  FilterX,
  Lock,
  Mail,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Plus,
  Printer,
  Search,
  Send,
  Trash2,
  UserCheck,
  XCircle,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { OrcamentoConversaoModal } from "@/components/OrcamentoConversaoModal";
import {
  OrcamentoDocumentoModal,
  OrcamentoFolhaImpressa,
} from "@/components/OrcamentoDocumentoModal";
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
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { dataCurta, linkWhatsApp, moeda } from "@/lib/br3";
import {
  STATUS_ORCAMENTO_DOT_CLASS,
  STATUS_ORCAMENTO_EMITIDO_CLASS,
  STATUS_ORCAMENTO_EMITIDO_LABEL,
  STATUS_ORCAMENTO_EMITIDO_ORDEM,
  atualizarStatusOrcamentoEmitido,
  duplicarOrcamentoEmitido,
  excluirOrcamentoEmitido,
  filtrarOrdenarPaginarOrcamentos,
  gerarDadosEmailOrcamento,
  gerarTextoWhatsAppOrcamento,
  hojeIsoLocal,
  obterStatusEfetivoOrcamento,
  somarDiasIsoLocal,
  type CampoOrdenacaoOrcamento,
  type DirecaoOrdenacao,
  type OrcamentoEmitido,
  type StatusOrcamentoEmitido,
} from "@/lib/orcamentos";
import { baixarBlobComoArquivo, gerarPdfDeElemento } from "@/lib/pdf-generator";
import type { PermissoesOrcamento } from "@/lib/permissoes";

interface OrcamentoGerenciamentoTabelaProps {
  orcamentos: OrcamentoEmitido[];
  permissoes: PermissoesOrcamento;
  usuarioAtual: {
    id?: string | null | undefined;
    nome: string;
    email: string;
  };
  equipeNomes?: string[] | undefined;
  onListaAlterada: () => void;
}

export function OrcamentoGerenciamentoTabela({
  orcamentos,
  permissoes,
  usuarioAtual,
  equipeNomes = [],
  onListaAlterada,
}: OrcamentoGerenciamentoTabelaProps) {
  const [busca, setBusca] = useState("");
  const [statusFiltro, setStatusFiltro] = useState<StatusOrcamentoEmitido | "todos">("todos");
  const [responsavelFiltro, setResponsavelFiltro] = useState<string>("todos");
  const [dataInicio, setDataInicio] = useState("");
  const [dataFim, setDataFim] = useState("");
  const [ordenarPor, setOrdenarPor] = useState<CampoOrdenacaoOrcamento>("dataEmissao");
  const [direcao, setDirecao] = useState<DirecaoOrdenacao>("desc");
  const [pagina, setPagina] = useState(1);
  const [porPagina, setPorPagina] = useState(10);

  // Modais e ações em andamento
  const [orcamentoVisualizado, setOrcamentoVisualizado] = useState<OrcamentoEmitido | null>(null);
  const [autoImprimirModal, setAutoImprimirModal] = useState(false);
  const [orcamentoParaPdf, setOrcamentoParaPdf] = useState<OrcamentoEmitido | null>(null);
  const [orcamentoParaConverter, setOrcamentoParaConverter] = useState<OrcamentoEmitido | null>(
    null,
  );
  const [orcamentoParaExcluir, setOrcamentoParaExcluir] = useState<OrcamentoEmitido | null>(null);

  const responsaveisDisponiveis = useMemo(() => {
    const mapa = new Map<string, string>();
    for (const nome of equipeNomes) {
      const limpo = nome.trim();
      if (limpo) mapa.set(limpo.toLowerCase(), limpo);
    }
    for (const item of orcamentos) {
      const limpo = item.responsavelNome.trim();
      if (limpo) mapa.set(limpo.toLowerCase(), limpo);
    }
    return Array.from(mapa.values()).sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [orcamentos, equipeNomes]);

  const contagemPorStatus = useMemo(() => {
    const mapa: Record<StatusOrcamentoEmitido, number> = {
      rascunho: 0,
      aguardando_aprovacao: 0,
      aprovado: 0,
      recusado: 0,
      vencido: 0,
      cancelado: 0,
      convertido_venda: 0,
    };
    for (const item of orcamentos) {
      mapa[obterStatusEfetivoOrcamento(item)] += 1;
    }
    return mapa;
  }, [orcamentos]);

  const resultado = useMemo(
    () =>
      filtrarOrdenarPaginarOrcamentos(orcamentos, {
        busca,
        status: statusFiltro,
        responsavel: responsavelFiltro,
        dataInicio,
        dataFim,
        ordenarPor,
        direcao,
        pagina,
        porPagina,
      }),
    [
      orcamentos,
      busca,
      statusFiltro,
      responsavelFiltro,
      dataInicio,
      dataFim,
      ordenarPor,
      direcao,
      pagina,
      porPagina,
    ],
  );

  // Gera PDF offscreen em 1 clique quando solicitado diretamente pela tabela
  useEffect(() => {
    if (!orcamentoParaPdf) return;
    let cancelado = false;

    const timer = window.setTimeout(async () => {
      try {
        const nomeArquivo = `${orcamentoParaPdf.numero}.pdf`;
        const res = await gerarPdfDeElemento("orcamento-pdf-offscreen", nomeArquivo);
        if (!cancelado) {
          baixarBlobComoArquivo(res.blob, nomeArquivo);
          toast.success(`PDF ${nomeArquivo} gerado com sucesso!`);
        }
      } catch (err) {
        console.error("Erro ao gerar PDF:", err);
        if (!cancelado) {
          toast.error("Não foi possível gerar o PDF do orçamento.");
        }
      } finally {
        if (!cancelado) setOrcamentoParaPdf(null);
      }
    }, 120);

    return () => {
      cancelado = true;
      window.clearTimeout(timer);
    };
  }, [orcamentoParaPdf]);

  function alternarOrdenacao(campo: CampoOrdenacaoOrcamento) {
    if (ordenarPor === campo) {
      setDirecao((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setOrdenarPor(campo);
      setDirecao(campo === "dataEmissao" || campo === "totalGeral" ? "desc" : "asc");
    }
    setPagina(1);
  }

  function limparFiltros() {
    setBusca("");
    setStatusFiltro("todos");
    setResponsavelFiltro("todos");
    setDataInicio("");
    setDataFim("");
    setPagina(1);
  }

  function aplicarAtalhoPeriodo(dias: "hoje" | "7d" | "mes") {
    const hoje = hojeIsoLocal();
    if (dias === "hoje") {
      setDataInicio(hoje);
      setDataFim(hoje);
    } else if (dias === "7d") {
      setDataInicio(somarDiasIsoLocal(hoje, -6));
      setDataFim(hoje);
    } else {
      setDataInicio(`${hoje.slice(0, 7)}-01`);
      setDataFim(hoje);
    }
    setPagina(1);
  }

  function alterarStatus(item: OrcamentoEmitido, novoStatus: StatusOrcamentoEmitido) {
    if (!permissoes.alterarStatusAprovacao && novoStatus !== "aguardando_aprovacao") {
      toast.error("Seu nível de acesso não permite alterar o status deste orçamento.");
      return;
    }
    if (novoStatus === "aguardando_aprovacao" && !permissoes.enviarParaAprovacao) {
      toast.error("Seu nível de acesso não permite enviar orçamentos para aprovação.");
      return;
    }
    const atualizado = atualizarStatusOrcamentoEmitido(item.id, novoStatus);
    if (atualizado) {
      onListaAlterada();
      toast.success(
        `Orçamento ${item.numero} atualizado para "${STATUS_ORCAMENTO_EMITIDO_LABEL[novoStatus]}".`,
      );
    }
  }

  function duplicar(item: OrcamentoEmitido) {
    if (!permissoes.criarOuEditar) {
      toast.error("Seu nível de acesso não permite duplicar orçamentos.");
      return;
    }
    try {
      const copia = duplicarOrcamentoEmitido(item.id, {
        id: usuarioAtual.id ?? null,
        nome: usuarioAtual.nome,
        email: usuarioAtual.email,
      });
      onListaAlterada();
      toast.success(`Orçamento duplicado como ${copia.numero} (Rascunho).`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível duplicar o orçamento.");
    }
  }

  function compartilharWhatsApp(item: OrcamentoEmitido) {
    if (!permissoes.enviarParaAprovacao) {
      toast.error("Seu nível de acesso não permite compartilhar orçamentos comercialmente.");
      return;
    }
    const texto = gerarTextoWhatsAppOrcamento(item, {
      incluirValores: permissoes.verValoresFinanceiros,
    });
    const url = item.clienteTelefone?.trim()
      ? linkWhatsApp(item.clienteTelefone, texto)
      : `https://wa.me/?text=${encodeURIComponent(texto)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  }

  function enviarEmail(item: OrcamentoEmitido) {
    if (!permissoes.enviarParaAprovacao) {
      toast.error("Seu nível de acesso não permite enviar orçamentos por e-mail.");
      return;
    }
    const { destinatario, corpo, mailtoUrl } = gerarDadosEmailOrcamento(item, {
      incluirValores: permissoes.verValoresFinanceiros,
    });
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(corpo).catch(() => {});
    }
    window.location.href = mailtoUrl;
    toast.info(
      destinatario
        ? `Abrindo cliente de e-mail para ${destinatario}. Anexe o PDF caso deseje.`
        : "Abrindo cliente de e-mail padrão (nenhum servidor SMTP automático configurado).",
    );
  }

  function confirmarExclusao() {
    if (!orcamentoParaExcluir) return;
    if (!permissoes.excluir) {
      toast.error("Somente administradores podem excluir orçamentos.");
      setOrcamentoParaExcluir(null);
      return;
    }
    excluirOrcamentoEmitido(orcamentoParaExcluir.id);
    toast.success(`Orçamento ${orcamentoParaExcluir.numero} excluído definitivamente.`);
    setOrcamentoParaExcluir(null);
    onListaAlterada();
  }

  const temFiltroAtivo =
    Boolean(busca.trim()) ||
    statusFiltro !== "todos" ||
    responsavelFiltro !== "todos" ||
    Boolean(dataInicio) ||
    Boolean(dataFim);

  function renderIconeOrdenacao(campo: CampoOrdenacaoOrcamento) {
    if (ordenarPor !== campo) {
      return <ArrowUpDown className="ml-1 h-3 w-3 opacity-45" />;
    }
    return direcao === "asc" ? (
      <ArrowUp className="ml-1 h-3 w-3 text-primary" />
    ) : (
      <ArrowDown className="ml-1 h-3 w-3 text-primary" />
    );
  }

  function renderBotoesMenuAcoes(item: OrcamentoEmitido) {
    const statusEfetivo = obterStatusEfetivoOrcamento(item);
    const podeAprovarRecusarCancelar =
      permissoes.alterarStatusAprovacao &&
      statusEfetivo !== "cancelado" &&
      statusEfetivo !== "convertido_venda";

    return (
      <div className="flex items-center justify-end gap-1">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          title="Visualizar orçamento"
          aria-label={`Visualizar ${item.numero}`}
          onClick={() => {
            setAutoImprimirModal(false);
            setOrcamentoVisualizado(item);
          }}
        >
          <Eye className="h-4 w-4 text-primary" />
        </Button>

        {permissoes.criarOuEditar && (
          <Button
            asChild
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            title="Editar orçamento"
            aria-label={`Editar ${item.numero}`}
          >
            <Link to="/orcamentos/novo" search={{ id: item.id }}>
              <Pencil className="h-4 w-4" />
            </Link>
          </Button>
        )}

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-8 w-8"
              aria-label={`Mais ações para ${item.numero}`}
            >
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem
              onClick={() => {
                setAutoImprimirModal(false);
                setOrcamentoVisualizado(item);
              }}
            >
              <Eye className="h-4 w-4 text-primary" />
              <span>Visualizar</span>
            </DropdownMenuItem>

            {permissoes.criarOuEditar && (
              <>
                <DropdownMenuItem asChild>
                  <Link to="/orcamentos/novo" search={{ id: item.id }}>
                    <Pencil className="h-4 w-4" />
                    <span>Editar</span>
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => duplicar(item)}>
                  <Copy className="h-4 w-4" />
                  <span>Duplicar</span>
                </DropdownMenuItem>
              </>
            )}

            <DropdownMenuSeparator />

            {permissoes.enviarParaAprovacao && statusEfetivo === "rascunho" && (
              <DropdownMenuItem onClick={() => alterarStatus(item, "aguardando_aprovacao")}>
                <Send className="h-4 w-4 text-orange-400" />
                <span>Enviar p/ aprovação</span>
              </DropdownMenuItem>
            )}

            {podeAprovarRecusarCancelar && (
              <>
                {statusEfetivo !== "aprovado" && (
                  <DropdownMenuItem onClick={() => alterarStatus(item, "aprovado")}>
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                    <span>Aprovar</span>
                  </DropdownMenuItem>
                )}
                {statusEfetivo !== "recusado" && (
                  <DropdownMenuItem onClick={() => alterarStatus(item, "recusado")}>
                    <XCircle className="h-4 w-4 text-red-400" />
                    <span>Recusar</span>
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={() => alterarStatus(item, "cancelado")}>
                  <Ban className="h-4 w-4 text-neutral-400" />
                  <span>Cancelar orçamento</span>
                </DropdownMenuItem>
              </>
            )}

            {permissoes.alterarStatusAprovacao && statusEfetivo !== "cancelado" && (
              <DropdownMenuItem onClick={() => setOrcamentoParaConverter(item)}>
                <ArrowRightLeft className="h-4 w-4 text-blue-400" />
                <span>Converter em venda / OS</span>
              </DropdownMenuItem>
            )}

            <DropdownMenuSeparator />

            <DropdownMenuItem onClick={() => setOrcamentoParaPdf(item)}>
              <Download className="h-4 w-4" />
              <span>Gerar PDF</span>
            </DropdownMenuItem>

            <DropdownMenuItem
              onClick={() => {
                setAutoImprimirModal(true);
                setOrcamentoVisualizado(item);
              }}
            >
              <Printer className="h-4 w-4" />
              <span>Imprimir</span>
            </DropdownMenuItem>

            {permissoes.enviarParaAprovacao && (
              <>
                <DropdownMenuItem onClick={() => compartilharWhatsApp(item)}>
                  <MessageCircle className="h-4 w-4 text-emerald-400" />
                  <span>Compartilhar via WhatsApp</span>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => enviarEmail(item)}>
                  <Mail className="h-4 w-4 text-sky-400" />
                  <span>Enviar por e-mail (app local)</span>
                </DropdownMenuItem>
              </>
            )}

            {permissoes.excluir && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onClick={() => setOrcamentoParaExcluir(item)}
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Excluir</span>
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Barra de pesquisa e filtros */}
      <div className="space-y-3 rounded-2xl border border-border/70 bg-card/85 p-4 shadow-sm backdrop-blur-xl">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          {/* Pesquisa por cliente, número do orçamento e descrição */}
          <div className="relative md:col-span-5">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Pesquisar por cliente, número ou descrição"
              placeholder="Pesquisar cliente, nº do orçamento ou descrição..."
              value={busca}
              onChange={(e) => {
                setBusca(e.target.value);
                setPagina(1);
              }}
              className="pl-9"
            />
          </div>

          {/* Filtro por Status */}
          <div className="md:col-span-3">
            <select
              aria-label="Filtrar por status"
              value={statusFiltro}
              onChange={(e) => {
                setStatusFiltro(e.target.value as StatusOrcamentoEmitido | "todos");
                setPagina(1);
              }}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <option value="todos">Todos os status ({orcamentos.length})</option>
              {STATUS_ORCAMENTO_EMITIDO_ORDEM.map((st) => (
                <option key={st} value={st}>
                  {STATUS_ORCAMENTO_EMITIDO_LABEL[st]} ({contagemPorStatus[st]})
                </option>
              ))}
            </select>
          </div>

          {/* Filtro por Responsável */}
          <div className="md:col-span-4">
            <div className="relative flex items-center">
              <UserCheck className="pointer-events-none absolute left-3 h-4 w-4 text-muted-foreground" />
              <select
                aria-label="Filtrar por responsável"
                value={responsavelFiltro}
                onChange={(e) => {
                  setResponsavelFiltro(e.target.value);
                  setPagina(1);
                }}
                className="h-10 w-full rounded-md border border-input bg-background pl-9 pr-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              >
                <option value="todos">Todos os responsáveis</option>
                {responsaveisDisponiveis.map((nome) => (
                  <option key={nome} value={nome.toLowerCase()}>
                    {nome}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Linha secundária: Período (data inicial e final) + chips de Status com cores */}
        <div className="flex flex-col gap-3 border-t border-border/50 pt-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
              <Calendar className="h-3.5 w-3.5 text-primary" />
              Período (emissão):
            </span>
            <Input
              aria-label="Data inicial de emissão"
              type="date"
              value={dataInicio}
              onChange={(e) => {
                setDataInicio(e.target.value);
                setPagina(1);
              }}
              className="h-8 w-auto text-xs"
            />
            <span className="text-xs text-muted-foreground">até</span>
            <Input
              aria-label="Data final de emissão"
              type="date"
              value={dataFim}
              min={dataInicio || undefined}
              onChange={(e) => {
                setDataFim(e.target.value);
                setPagina(1);
              }}
              className="h-8 w-auto text-xs"
            />
            <button
              type="button"
              onClick={() => aplicarAtalhoPeriodo("hoje")}
              className="rounded-md border border-border/70 bg-secondary/40 px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:text-foreground"
            >
              Hoje
            </button>
            <button
              type="button"
              onClick={() => aplicarAtalhoPeriodo("7d")}
              className="rounded-md border border-border/70 bg-secondary/40 px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:text-foreground"
            >
              7 dias
            </button>
            <button
              type="button"
              onClick={() => aplicarAtalhoPeriodo("mes")}
              className="rounded-md border border-border/70 bg-secondary/40 px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:text-foreground"
            >
              Este mês
            </button>

            {temFiltroAtivo && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
                onClick={limparFiltros}
              >
                <FilterX className="h-3.5 w-3.5" />
                <span>Limpar filtros</span>
              </Button>
            )}
          </div>

          {/* Seletor rápido de ordenação para dispositivos móveis */}
          <div className="flex items-center gap-2 md:hidden">
            <span className="text-xs text-muted-foreground">Ordenar:</span>
            <select
              aria-label="Ordenar resultados"
              value={`${ordenarPor}:${direcao}`}
              onChange={(e) => {
                const [c, d] = e.target.value.split(":");
                setOrdenarPor((c as CampoOrdenacaoOrcamento) || "dataEmissao");
                setDirecao((d as DirecaoOrdenacao) || "desc");
                setPagina(1);
              }}
              className="h-8 rounded-md border border-input bg-background px-2 text-xs text-foreground"
            >
              <option value="dataEmissao:desc">Emissão (mais recentes)</option>
              <option value="dataEmissao:asc">Emissão (mais antigos)</option>
              <option value="totalGeral:desc">Maior valor</option>
              <option value="totalGeral:asc">Menor valor</option>
              <option value="clienteNome:asc">Cliente (A–Z)</option>
              <option value="numero:desc">Número (decrescente)</option>
              <option value="dataValidade:asc">Validade (próximos)</option>
            </select>
          </div>
        </div>

        {/* Legenda / Filtros rápidos pelos 7 status com suas cores exatas */}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-border/50 pt-3">
          <button
            type="button"
            onClick={() => {
              setStatusFiltro("todos");
              setPagina(1);
            }}
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              statusFiltro === "todos"
                ? "bg-primary text-primary-foreground"
                : "border border-border/70 bg-secondary/40 text-muted-foreground hover:text-foreground"
            }`}
          >
            Todos ({orcamentos.length})
          </button>

          {STATUS_ORCAMENTO_EMITIDO_ORDEM.map((st) => {
            const ativo = statusFiltro === st;
            return (
              <button
                key={st}
                type="button"
                onClick={() => {
                  setStatusFiltro(ativo ? "todos" : st);
                  setPagina(1);
                }}
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-all ${
                  ativo
                    ? `${STATUS_ORCAMENTO_EMITIDO_CLASS[st]} ring-1 ring-current`
                    : "border border-border/60 bg-secondary/35 text-muted-foreground hover:text-foreground"
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${STATUS_ORCAMENTO_DOT_CLASS[st]}`} />
                <span>{STATUS_ORCAMENTO_EMITIDO_LABEL[st]}</span>
                <span className="opacity-75">({contagemPorStatus[st]})</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Estado vazio ou Tabela + Cards mobile */}
      {resultado.totalFiltrados === 0 ? (
        <div className="rounded-2xl border border-dashed border-border/80 bg-card/55 p-8 text-center">
          <p className="text-sm font-semibold text-foreground">
            {orcamentos.length === 0
              ? "Nenhum orçamento cadastrado até o momento"
              : "Nenhum orçamento encontrado para os filtros aplicados"}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {orcamentos.length === 0
              ? "Crie o primeiro orçamento com número único, itens, valores e condições comerciais."
              : "Ajuste a pesquisa, status, período ou responsável para visualizar os registros."}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {temFiltroAtivo && (
              <Button type="button" variant="outline" size="sm" onClick={limparFiltros}>
                Limpar filtros
              </Button>
            )}
            {permissoes.criarOuEditar && (
              <Button asChild size="sm" className="gap-1.5">
                <Link to="/orcamentos/novo">
                  <Plus className="h-4 w-4" />
                  <span>Novo Orçamento</span>
                </Link>
              </Button>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Tabela Completa para Tablets e Computadores */}
          <div className="hidden overflow-hidden rounded-2xl border border-border/70 bg-card/85 shadow-sm backdrop-blur-xl md:block">
            <Table>
              <TableHeader>
                <TableRow className="bg-secondary/35 hover:bg-secondary/35">
                  <TableHead>
                    <button
                      type="button"
                      onClick={() => alternarOrdenacao("numero")}
                      className="inline-flex items-center font-semibold hover:text-foreground"
                    >
                      Número {renderIconeOrdenacao("numero")}
                    </button>
                  </TableHead>
                  <TableHead>
                    <button
                      type="button"
                      onClick={() => alternarOrdenacao("clienteNome")}
                      className="inline-flex items-center font-semibold hover:text-foreground"
                    >
                      Cliente {renderIconeOrdenacao("clienteNome")}
                    </button>
                  </TableHead>
                  <TableHead>
                    <button
                      type="button"
                      onClick={() => alternarOrdenacao("dataEmissao")}
                      className="inline-flex items-center font-semibold hover:text-foreground"
                    >
                      Emissão {renderIconeOrdenacao("dataEmissao")}
                    </button>
                  </TableHead>
                  <TableHead>
                    <button
                      type="button"
                      onClick={() => alternarOrdenacao("dataValidade")}
                      className="inline-flex items-center font-semibold hover:text-foreground"
                    >
                      Validade {renderIconeOrdenacao("dataValidade")}
                    </button>
                  </TableHead>
                  <TableHead className="text-right">
                    <button
                      type="button"
                      onClick={() => alternarOrdenacao("totalGeral")}
                      className="inline-flex items-center font-semibold hover:text-foreground"
                    >
                      Valor total {renderIconeOrdenacao("totalGeral")}
                    </button>
                  </TableHead>
                  <TableHead>
                    <button
                      type="button"
                      onClick={() => alternarOrdenacao("responsavelNome")}
                      className="inline-flex items-center font-semibold hover:text-foreground"
                    >
                      Responsável {renderIconeOrdenacao("responsavelNome")}
                    </button>
                  </TableHead>
                  <TableHead>
                    <button
                      type="button"
                      onClick={() => alternarOrdenacao("status")}
                      className="inline-flex items-center font-semibold hover:text-foreground"
                    >
                      Status {renderIconeOrdenacao("status")}
                    </button>
                  </TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>

              <TableBody>
                {resultado.itensPagina.map((item) => {
                  const statusEfetivo = obterStatusEfetivoOrcamento(item);
                  return (
                    <TableRow key={item.id}>
                      <TableCell className="align-top">
                        <div className="font-mono text-xs font-bold text-primary">
                          {item.numero}
                        </div>
                        <div
                          className="max-w-[180px] truncate text-[11px] text-muted-foreground"
                          title={item.titulo}
                        >
                          {item.titulo}
                        </div>
                        {item.convertidoEmNumero && (
                          <span className="mt-1 inline-block rounded bg-blue-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-blue-300">
                            {item.convertidoEmTipo === "os" ? "OS " : "Venda "}
                            {item.convertidoEmNumero}
                          </span>
                        )}
                      </TableCell>

                      <TableCell className="align-top">
                        <div className="max-w-[200px] truncate font-medium text-foreground">
                          {item.clienteNome}
                        </div>
                        {(item.clienteTelefone || item.clienteEmail) && (
                          <div className="max-w-[200px] truncate text-[11px] text-muted-foreground">
                            {item.clienteTelefone || item.clienteEmail}
                          </div>
                        )}
                      </TableCell>

                      <TableCell className="align-top whitespace-nowrap text-xs text-muted-foreground">
                        {dataCurta(item.dataEmissao)}
                      </TableCell>

                      <TableCell className="align-top whitespace-nowrap text-xs">
                        <span
                          className={
                            statusEfetivo === "vencido"
                              ? "font-semibold text-yellow-300"
                              : "text-muted-foreground"
                          }
                        >
                          {dataCurta(item.dataValidade)}
                        </span>
                      </TableCell>

                      <TableCell className="align-top text-right whitespace-nowrap">
                        {permissoes.verValoresFinanceiros ? (
                          <div>
                            <span className="font-mono text-xs font-extrabold text-foreground">
                              {moeda(item.totalGeral)}
                            </span>
                            {item.valores.quantidadeParcelas > 1 &&
                              item.valores.saldoRestante > 0 && (
                                <p className="text-[10px] text-muted-foreground">
                                  {item.valores.quantidadeParcelas}x de{" "}
                                  {moeda(item.valores.valorParcela)}
                                </p>
                              )}
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                            <Lock className="h-3 w-3" />
                            Restrito
                          </span>
                        )}
                      </TableCell>

                      <TableCell className="align-top">
                        <span className="block max-w-[140px] truncate text-xs text-foreground">
                          {item.responsavelNome || "—"}
                        </span>
                      </TableCell>

                      <TableCell className="align-top whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${STATUS_ORCAMENTO_EMITIDO_CLASS[statusEfetivo]}`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${STATUS_ORCAMENTO_DOT_CLASS[statusEfetivo]}`}
                          />
                          {STATUS_ORCAMENTO_EMITIDO_LABEL[statusEfetivo]}
                        </span>
                      </TableCell>

                      <TableCell className="align-top text-right">
                        {renderBotoesMenuAcoes(item)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          {/* Lista Responsiva em Cards para Smartphones (< md) */}
          <div className="space-y-3 md:hidden">
            {resultado.itensPagina.map((item) => {
              const statusEfetivo = obterStatusEfetivoOrcamento(item);
              return (
                <article
                  key={item.id}
                  className="space-y-3 rounded-2xl border border-border/70 bg-card/85 p-4 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs font-bold text-primary">
                          {item.numero}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${STATUS_ORCAMENTO_EMITIDO_CLASS[statusEfetivo]}`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${STATUS_ORCAMENTO_DOT_CLASS[statusEfetivo]}`}
                          />
                          {STATUS_ORCAMENTO_EMITIDO_LABEL[statusEfetivo]}
                        </span>
                      </div>
                      <h4 className="mt-1 break-words text-sm font-bold text-foreground">
                        {item.clienteNome}
                      </h4>
                      <p className="line-clamp-2 text-xs text-muted-foreground">{item.titulo}</p>
                    </div>

                    <div className="shrink-0 text-right">
                      {permissoes.verValoresFinanceiros ? (
                        <p className="font-mono text-sm font-extrabold text-foreground">
                          {moeda(item.totalGeral)}
                        </p>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                          <Lock className="h-3 w-3" />
                          Restrito
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 rounded-xl bg-secondary/40 p-2.5 text-[11px] text-muted-foreground">
                    <span>Emissão: {dataCurta(item.dataEmissao)}</span>
                    <span>Validade: {dataCurta(item.dataValidade)}</span>
                    <span className="col-span-2 truncate">
                      Responsável: {item.responsavelNome || "—"}
                    </span>
                  </div>

                  <div className="flex items-center justify-between border-t border-border/50 pt-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 gap-1 text-xs"
                      onClick={() => {
                        setAutoImprimirModal(false);
                        setOrcamentoVisualizado(item);
                      }}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>Visualizar</span>
                    </Button>
                    {renderBotoesMenuAcoes(item)}
                  </div>
                </article>
              );
            })}
          </div>

          {/* Barra de Paginação */}
          <div className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-card/85 px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-3 text-muted-foreground">
              <span>
                Mostrando <strong className="text-foreground">{resultado.inicioIndice}</strong>–
                <strong className="text-foreground">{resultado.fimIndice}</strong> de{" "}
                <strong className="text-foreground">{resultado.totalFiltrados}</strong>{" "}
                {resultado.totalFiltrados === 1 ? "orçamento" : "orçamentos"}
              </span>

              <div className="flex items-center gap-1.5">
                <span>Por página:</span>
                <select
                  aria-label="Itens por página"
                  value={porPagina}
                  onChange={(e) => {
                    setPorPagina(Number(e.target.value) || 10);
                    setPagina(1);
                  }}
                  className="h-8 rounded-md border border-input bg-background px-2 text-xs text-foreground"
                >
                  {[5, 10, 20, 50].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 gap-1 px-2.5 text-xs"
                disabled={resultado.paginaAtual <= 1}
                onClick={() => setPagina((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>Anterior</span>
              </Button>

              {Array.from({ length: resultado.totalPaginas }, (_, idx) => idx + 1)
                .filter(
                  (num) =>
                    num === 1 ||
                    num === resultado.totalPaginas ||
                    Math.abs(num - resultado.paginaAtual) <= 1,
                )
                .map((num, idx, arr) => {
                  const anterior = arr[idx - 1];
                  const precisaReticencias = anterior !== undefined && num - anterior > 1;
                  return (
                    <div key={num} className="flex items-center gap-1">
                      {precisaReticencias && <span className="px-1 text-muted-foreground">…</span>}
                      <Button
                        type="button"
                        variant={resultado.paginaAtual === num ? "default" : "outline"}
                        size="sm"
                        className="h-8 min-w-8 px-2 text-xs"
                        onClick={() => setPagina(num)}
                      >
                        {num}
                      </Button>
                    </div>
                  );
                })}

              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 gap-1 px-2.5 text-xs"
                disabled={resultado.paginaAtual >= resultado.totalPaginas}
                onClick={() => setPagina((p) => Math.min(resultado.totalPaginas, p + 1))}
              >
                <span>Próxima</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </>
      )}

      {/* Renderização offscreen invisível para download direto de PDF em 1 clique */}
      {orcamentoParaPdf && (
        <div
          aria-hidden="true"
          style={{
            position: "fixed",
            left: "-10000px",
            top: 0,
            width: "794px",
            backgroundColor: "#ffffff",
            pointerEvents: "none",
          }}
        >
          <OrcamentoFolhaImpressa
            orcamento={orcamentoParaPdf}
            verValoresFinanceiros={permissoes.verValoresFinanceiros}
            elementoId="orcamento-pdf-offscreen"
          />
        </div>
      )}

      {/* Modal de Visualização / Impressão / PDF / Compartilhamento */}
      <OrcamentoDocumentoModal
        orcamento={orcamentoVisualizado}
        verValoresFinanceiros={permissoes.verValoresFinanceiros}
        podeCompartilhar={permissoes.enviarParaAprovacao}
        autoImprimir={autoImprimirModal}
        onFechar={() => {
          setAutoImprimirModal(false);
          setOrcamentoVisualizado(null);
        }}
      />

      {/* Modal de Conversão em Venda ou Ordem de Serviço */}
      <OrcamentoConversaoModal
        orcamento={orcamentoParaConverter}
        emitenteNome={usuarioAtual.nome}
        onFechar={() => setOrcamentoParaConverter(null)}
        onConvertido={onListaAlterada}
      />

      {/* Confirmação de Exclusão (Mediante permissão de administrador) */}
      <AlertDialog
        open={Boolean(orcamentoParaExcluir)}
        onOpenChange={(aberta) => !aberta && setOrcamentoParaExcluir(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir orçamento {orcamentoParaExcluir?.numero}?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação removerá permanentemente o orçamento de{" "}
              <strong>{orcamentoParaExcluir?.clienteNome}</strong> e não poderá ser desfeita. A
              numeração sequencial continuará preservada para evitar duplicidade futura.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmarExclusao}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Excluir definitivamente
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
