import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRightLeft,
  Ban,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  FileCheck2,
  FileText,
  GitBranch,
  History,
  Link2,
  Loader2,
  Mail,
  MessageCircle,
  Package,
  Printer,
  ShieldAlert,
  ShoppingBag,
  Trash2,
  User,
  Wrench,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { AppShell } from "@/components/AppShell";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { dataCurta, dataHora, moeda } from "@/lib/br3";
import {
  compartilharOrcamentoWhatsAppComPdf,
  type AprovacaoParaPdf,
  type DadosEmpresaPdf,
  type ItemOrcamentoPdf,
  type OrcamentoParaPdf,
} from "@/lib/orcamento-pdf";
import {
  FORMAS_PAGAMENTO_COMERCIAL_LABEL,
  ORCAMENTO_STATUS_LABEL,
  gerarLinkMailtoOrcamento,
  statusEfetivoOrcamento,
} from "@/lib/orcamentos-calculos";
import {
  alterarStatusOrcamentoFn,
  duplicarOrcamentoFn,
  excluirOrcamentoFn,
  gerarTokenCompartilhamentoFn,
  obterOrcamentoDetalheFn,
  revogarTokenCompartilhamentoFn,
} from "@/lib/orcamentos.functions";

export const Route = createFileRoute("/_authenticated/orcamentos/$id")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Detalhes do Orçamento — BR3 Tech" },
      {
        name: "description",
        content: "Acompanhamento, aprovação pública e conversão do orçamento.",
      },
    ],
  }),
  component: DetalheOrcamentoPage,
});

function DetalheOrcamentoPage() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [pdfModalAberto, setPdfModalAberto] = useState(false);
  const [conversaoAberto, setConversaoAberto] = useState(false);
  const [diasValidadeToken, setDiasValidadeToken] = useState(15);
  const [gerandoToken, setGerandoToken] = useState(false);
  const [acaoEmCurso, setAcaoEmCurso] = useState(false);

  const [confirmacaoCritica, setConfirmacaoCritica] = useState<
    "aprovado" | "recusado" | "cancelado" | "excluir" | null
  >(null);
  const [observacaoCritica, setObservacaoCritica] = useState("");

  const { data, isLoading, error } = useQuery({
    queryKey: ["orcamento-detalhe", id],
    queryFn: () => obterOrcamentoDetalheFn({ data: { id } }),
  });

  if (isLoading) {
    return (
      <AppShell title="Orçamento">
        <div className="flex items-center gap-2 p-8 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          Carregando orçamento...
        </div>
      </AppShell>
    );
  }

  if (error || !data) {
    return (
      <AppShell title="Orçamento">
        <div className="rounded-2xl border border-destructive/40 bg-destructive/10 p-6 space-y-3 text-sm">
          <p className="font-bold text-destructive">
            {error instanceof Error ? error.message : "Orçamento não encontrado."}
          </p>
          <Button asChild variant="outline" size="sm">
            <Link to="/orcamentos">Voltar para Orçamentos</Link>
          </Button>
        </div>
      </AppShell>
    );
  }

  const {
    orcamento,
    itens,
    empresa,
    permissoes,
    tokens,
    aprovacoes,
    historicoStatus,
    historicoAlteracoes,
    vendaVinculada,
    osVinculada,
    contasReceber,
    equipe,
  } = data;

  const statusEfetivo = statusEfetivoOrcamento(orcamento.status, orcamento.data_validade);
  const origin = typeof window !== "undefined" ? window.location.origin : "";

  const tokenAtivo = tokens.find(
    (t) =>
      !t.revogado_em &&
      t.versao_orcamento === orcamento.versao &&
      new Date(t.expira_em) > new Date(),
  );
  const linkPublicoAtivo = tokenAtivo ? `${origin}/orcamento/${tokenAtivo.token}` : null;

  const garantirTokenPublico = async (): Promise<string | null> => {
    if (linkPublicoAtivo) return linkPublicoAtivo;
    if (!permissoes.podeGerarLink) return null;
    const novoTok = await gerarTokenCompartilhamentoFn({
      data: {
        orcamentoId: orcamento.id,
        diasValidade: diasValidadeToken,
        revogarAnteriores: false,
      },
    });
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["orcamento-detalhe", id] }),
      queryClient.invalidateQueries({ queryKey: ["orcamentos-dashboard"] }),
    ]);
    return `${origin}/orcamento/${novoTok.token}`;
  };

  const handleGerarNovoLink = async (revogarAnteriores: boolean) => {
    setGerandoToken(true);
    try {
      const tok = await gerarTokenCompartilhamentoFn({
        data: { orcamentoId: orcamento.id, diasValidade: diasValidadeToken, revogarAnteriores },
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["orcamento-detalhe", id] }),
        queryClient.invalidateQueries({ queryKey: ["orcamentos-dashboard"] }),
      ]);
      const url = `${origin}/orcamento/${tok.token}`;
      try {
        await navigator.clipboard.writeText(url);
        toast.success("Link público seguro gerado e copiado!");
      } catch {
        toast.success("Link público seguro gerado com sucesso!");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao gerar link.");
    } finally {
      setGerandoToken(false);
    }
  };

  const handleRevogarToken = async (tokenId: string) => {
    try {
      await revogarTokenCompartilhamentoFn({ data: { tokenId } });
      await queryClient.invalidateQueries({ queryKey: ["orcamento-detalhe", id] });
      toast.success("Link público revogado.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao revogar link.");
    }
  };

  const handleWhatsApp = async () => {
    setAcaoEmCurso(true);
    try {
      const link = await garantirTokenPublico();
      await compartilharOrcamentoWhatsAppComPdf({
        orcamento: orcamento as OrcamentoParaPdf,
        itens: itens as ItemOrcamentoPdf[],
        empresa: empresa as DadosEmpresaPdf,
        aprovacao: (aprovacoes[0] as AprovacaoParaPdf | undefined) ?? null,
        linkPublico: link,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao compartilhar via WhatsApp.");
    } finally {
      setAcaoEmCurso(false);
    }
  };

  const handleEmail = async () => {
    setAcaoEmCurso(true);
    try {
      const link = await garantirTokenPublico();
      const mailto = gerarLinkMailtoOrcamento({
        emailCliente: orcamento.cliente_email,
        numero: orcamento.numero,
        titulo: orcamento.titulo,
        clienteNome: orcamento.cliente_nome,
        valorTotal: orcamento.valor_total,
        dataValidade: orcamento.data_validade,
        linkPublico: link,
        empresaNome: empresa.nome_fantasia,
      });
      window.location.href = mailto;
      toast.info("Cliente de e-mail aberto com o resumo e link do orçamento.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao preparar e-mail.");
    } finally {
      setAcaoEmCurso(false);
    }
  };

  const handleDuplicar = async (modo: "copia" | "nova_versao") => {
    setAcaoEmCurso(true);
    try {
      const novo = await duplicarOrcamentoFn({
        data: { orcamentoId: orcamento.id, modo },
      });
      await queryClient.invalidateQueries({ queryKey: ["orcamentos-dashboard"] });
      toast.success(
        modo === "nova_versao"
          ? `Nova versão v${novo.versao} gerada (${novo.numero})!`
          : `Orçamento duplicado (${novo.numero})!`,
      );
      navigate({ to: "/orcamentos/$id/editar", params: { id: novo.id } });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao duplicar orçamento.");
    } finally {
      setAcaoEmCurso(false);
    }
  };

  const executarAcaoCritica = async () => {
    if (!confirmacaoCritica) return;
    setAcaoEmCurso(true);
    try {
      if (confirmacaoCritica === "excluir") {
        await excluirOrcamentoFn({ data: { orcamentoId: orcamento.id } });
        await queryClient.invalidateQueries({ queryKey: ["orcamentos-dashboard"] });
        toast.success(`Orçamento ${orcamento.numero} excluído.`);
        navigate({ to: "/orcamentos" });
        return;
      }

      await alterarStatusOrcamentoFn({
        data: {
          orcamentoId: orcamento.id,
          novoStatus: confirmacaoCritica,
          observacao: observacaoCritica.trim() || undefined,
          identificacaoCliente: orcamento.cliente_nome,
        },
      });
      setConfirmacaoCritica(null);
      setObservacaoCritica("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["orcamento-detalhe", id] }),
        queryClient.invalidateQueries({ queryKey: ["orcamentos-dashboard"] }),
      ]);
      toast.success(`Status atualizado para "${ORCAMENTO_STATUS_LABEL[confirmacaoCritica]}".`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao executar ação.");
    } finally {
      setAcaoEmCurso(false);
    }
  };

  return (
    <AppShell
      title={`${orcamento.numero} (v${orcamento.versao})`}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="sm" className="gap-1.5 text-xs">
            <Link to="/orcamentos">
              <ArrowLeft className="h-3.5 w-3.5" /> Orçamentos
            </Link>
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setPdfModalAberto(true)}
            className="gap-1.5 text-xs font-semibold"
          >
            <Printer className="h-3.5 w-3.5 text-primary" /> Imprimir / PDF A4
          </Button>
          {permissoes.podeEditar && (
            <Button asChild size="sm" className="gap-1.5 text-xs font-bold">
              <Link to="/orcamentos/$id/editar" params={{ id: orcamento.id }}>
                <Edit3 className="h-3.5 w-3.5" /> Editar
              </Link>
            </Button>
          )}
        </div>
      }
    >
      <div className="grid gap-6">
        {/* Alerta caso este orçamento tenha sido substituído por versão posterior */}
        {orcamento.substituido_por_id && (
          <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-amber-400 shrink-0" />
              <span>
                Esta versão do orçamento foi <strong>substituída por uma nova revisão</strong>. O
                link público anterior foi bloqueado automaticamente contra aprovação.
              </span>
            </div>
            <Button asChild size="sm" variant="outline" className="text-xs">
              <Link to="/orcamentos/$id" params={{ id: orcamento.substituido_por_id }}>
                Abrir Versão Mais Recente
              </Link>
            </Button>
          </div>
        )}

        {/* Cabeçalho de Status + Ações Rápidas */}
        <section className="rounded-2xl border border-border bg-card p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <OrcamentoStatusBadge
                status={statusEfetivo}
                dataValidade={orcamento.data_validade}
                convertidoOsId={orcamento.convertido_os_id}
              />
              <span className="font-mono text-xs text-muted-foreground">
                Emissão: <strong>{dataCurta(orcamento.data_emissao)}</strong> · Validade:{" "}
                <strong>{dataCurta(orcamento.data_validade)}</strong>
              </span>
            </div>
            <h2 className="text-lg font-bold text-foreground">{orcamento.titulo}</h2>
            {orcamento.descricao && (
              <p className="text-xs text-muted-foreground whitespace-pre-line">
                {orcamento.descricao}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              onClick={handleWhatsApp}
              disabled={acaoEmCurso}
              className="gap-1.5 text-xs bg-emerald-600 hover:bg-emerald-500 text-white"
            >
              <MessageCircle className="h-3.5 w-3.5" /> WhatsApp + PDF
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleEmail}
              disabled={acaoEmCurso}
              className="gap-1.5 text-xs"
            >
              <Mail className="h-3.5 w-3.5" /> E-mail
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={acaoEmCurso}
              onClick={() => handleDuplicar("copia")}
              className="gap-1.5 text-xs"
            >
              <Copy className="h-3.5 w-3.5" /> Duplicar
            </Button>

            {statusEfetivo !== "convertido" && !orcamento.substituido_por_id && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={acaoEmCurso}
                onClick={() => handleDuplicar("nova_versao")}
                className="gap-1.5 text-xs"
              >
                <GitBranch className="h-3.5 w-3.5" /> Nova Versão (v{orcamento.versao + 1})
              </Button>
            )}

            {permissoes.podeAprovarManual && (
              <Button
                type="button"
                size="sm"
                onClick={() => setConfirmacaoCritica("aprovado")}
                className="gap-1.5 text-xs bg-emerald-600 hover:bg-emerald-500 text-white"
              >
                <Check className="h-3.5 w-3.5" /> Aprovar
              </Button>
            )}

            {permissoes.podeRecusarManual && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setConfirmacaoCritica("recusado")}
                className="gap-1.5 text-xs text-red-400 border-red-500/40"
              >
                <XCircle className="h-3.5 w-3.5" /> Recusar
              </Button>
            )}

            {(permissoes.podeConverterVenda || permissoes.podeConverterOS) && (
              <Button
                type="button"
                size="sm"
                onClick={() => setConversaoAberto(true)}
                className="gap-1.5 text-xs bg-blue-600 hover:bg-blue-500 text-white font-bold shadow-md"
              >
                <ArrowRightLeft className="h-3.5 w-3.5" /> Converter em Venda / OS
              </Button>
            )}
          </div>
        </section>

        {/* Grid Principal: Esquerda (Cliente, Itens, Condições, Históricos) + Direita (Totais, Link Público, Aprovações, Conversões) */}
        <div className="grid gap-6 lg:grid-cols-3 items-start">
          {/* COLUNA ESQUERDA (2/3) */}
          <div className="grid gap-6 lg:col-span-2">
            {/* Dados do Cliente e Responsável */}
            <section className="rounded-2xl border border-border bg-card p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-border pb-2.5">
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <User className="h-4 w-4 text-primary" /> Dados do Cliente & Responsável
                </h3>
                {orcamento.responsavel_nome && (
                  <span className="text-xs text-muted-foreground">
                    Responsável:{" "}
                    <strong className="text-foreground">{orcamento.responsavel_nome}</strong>
                  </span>
                )}
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2 text-xs">
                <div>
                  <span className="text-muted-foreground block">Nome / Razão Social</span>
                  <span className="font-bold text-sm text-foreground">
                    {orcamento.cliente_nome}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block">CPF / CNPJ</span>
                  <span className="font-mono font-semibold text-foreground">
                    {orcamento.cliente_documento || "—"}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block">Telefone / WhatsApp</span>
                  <span className="font-semibold text-foreground">
                    {orcamento.cliente_telefone || "—"}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block">E-mail</span>
                  <span className="font-semibold text-foreground">
                    {orcamento.cliente_email || "—"}
                  </span>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-muted-foreground block">Endereço</span>
                  <span className="font-medium text-foreground">
                    {orcamento.cliente_endereco || "—"}
                  </span>
                </div>
              </div>
            </section>

            {/* Itens do Orçamento */}
            <section className="rounded-2xl border border-border bg-card p-5 space-y-3">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Package className="h-4 w-4 text-primary" /> Produtos e Serviços ({itens.length})
              </h3>

              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-secondary/60 text-muted-foreground border-b border-border">
                      <th className="py-2 px-2.5 text-left">#</th>
                      <th className="py-2 px-2.5 text-left">Tipo / Cód.</th>
                      <th className="py-2 px-2.5 text-left">Item</th>
                      <th className="py-2 px-2.5 text-right">Qtd.</th>
                      <th className="py-2 px-2.5 text-right">Unit.</th>
                      <th className="py-2 px-2.5 text-right">Desc.</th>
                      <th className="py-2 px-2.5 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {itens.map((it, idx) => (
                      <tr key={it.id} className="hover:bg-secondary/20">
                        <td className="py-2.5 px-2.5 text-muted-foreground">{idx + 1}</td>
                        <td className="py-2.5 px-2.5">
                          <span className="inline-block rounded bg-secondary px-1.5 py-0.5 text-[10px] font-bold uppercase">
                            {it.tipo}
                          </span>
                          {it.codigo && (
                            <span className="block font-mono text-[10px] text-muted-foreground mt-0.5">
                              {it.codigo}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-2.5">
                          <div className="font-bold text-foreground">{it.nome}</div>
                          {it.descricao && (
                            <div className="text-[11px] text-muted-foreground mt-0.5">
                              {it.descricao}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono whitespace-nowrap">
                          {it.quantidade} {it.unidade}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono whitespace-nowrap">
                          {moeda(it.valor_unitario)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono text-rose-400 whitespace-nowrap">
                          {Number(it.desconto) > 0 ? `-${moeda(it.desconto)}` : "—"}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono font-bold text-primary whitespace-nowrap">
                          {moeda(it.valor_total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Condições Comerciais */}
            <section className="rounded-2xl border border-border bg-card p-5 space-y-3 text-xs">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <FileText className="h-4 w-4 text-primary" /> Condições Comerciais & Prazos
              </h3>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-border bg-background/40 p-3">
                  <span className="text-muted-foreground block">Forma de Pagamento</span>
                  <span className="font-bold text-foreground">
                    {FORMAS_PAGAMENTO_COMERCIAL_LABEL[orcamento.forma_pagamento]} ·{" "}
                    {orcamento.numero_parcelas}x de {moeda(orcamento.valor_parcela)}
                  </span>
                </div>
                <div className="rounded-xl border border-border bg-background/40 p-3">
                  <span className="text-muted-foreground block">Garantia</span>
                  <span className="font-semibold text-foreground">{orcamento.garantia || "—"}</span>
                </div>
                <div className="rounded-xl border border-border bg-background/40 p-3">
                  <span className="text-muted-foreground block">Prazo de Entrega</span>
                  <span className="font-semibold text-foreground">
                    {orcamento.prazo_entrega || "—"}
                  </span>
                </div>
                <div className="rounded-xl border border-border bg-background/40 p-3">
                  <span className="text-muted-foreground block">Prazo de Execução</span>
                  <span className="font-semibold text-foreground">
                    {orcamento.prazo_execucao || "—"}
                  </span>
                </div>
                {orcamento.condicoes_instalacao && (
                  <div className="sm:col-span-2 rounded-xl border border-border bg-background/40 p-3">
                    <span className="text-muted-foreground block">Condições de Instalação</span>
                    <p className="text-foreground whitespace-pre-line">
                      {orcamento.condicoes_instalacao}
                    </p>
                  </div>
                )}
                {orcamento.observacoes_gerais && (
                  <div className="sm:col-span-2 rounded-xl border border-border bg-background/40 p-3">
                    <span className="text-muted-foreground block">Observações Gerais</span>
                    <p className="text-foreground whitespace-pre-line">
                      {orcamento.observacoes_gerais}
                    </p>
                  </div>
                )}
                {orcamento.termos_condicoes && (
                  <div className="sm:col-span-2 rounded-xl border border-border bg-background/40 p-3">
                    <span className="text-muted-foreground block">Termos e Condições</span>
                    <p className="text-muted-foreground whitespace-pre-line">
                      {orcamento.termos_condicoes}
                    </p>
                  </div>
                )}
              </div>
            </section>

            {/* Históricos de Status e Alterações */}
            <section className="rounded-2xl border border-border bg-card p-5 space-y-4">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <History className="h-4 w-4 text-primary" /> Histórico de Status e Auditoria
              </h3>

              <div className="grid gap-4 sm:grid-cols-2 text-xs">
                <div className="space-y-2">
                  <p className="font-bold text-muted-foreground uppercase text-[10px]">
                    Histórico de Status
                  </p>
                  {historicoStatus.length === 0 ? (
                    <p className="text-muted-foreground">Sem registros de status.</p>
                  ) : (
                    <ul className="space-y-2 border-l-2 border-primary/40 pl-3">
                      {historicoStatus.map((hs) => (
                        <li key={hs.id} className="space-y-0.5">
                          <span className="font-bold text-foreground">
                            {ORCAMENTO_STATUS_LABEL[hs.status_novo]}
                          </span>
                          <span className="block text-[11px] text-muted-foreground">
                            {dataHora(hs.created_at)} · {hs.usuario_nome || hs.origem}
                          </span>
                          {hs.observacao && (
                            <p className="text-muted-foreground">{hs.observacao}</p>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="space-y-2">
                  <p className="font-bold text-muted-foreground uppercase text-[10px]">
                    Trilha de Alterações e Versões
                  </p>
                  {historicoAlteracoes.length === 0 ? (
                    <p className="text-muted-foreground">Sem alterações registradas.</p>
                  ) : (
                    <ul className="space-y-2 border-l-2 border-border pl-3">
                      {historicoAlteracoes.map((ha) => (
                        <li key={ha.id} className="space-y-0.5">
                          <span className="font-semibold text-foreground">
                            [v{ha.versao}] {ha.campo_resumo}
                          </span>
                          <span className="block text-[11px] text-muted-foreground">
                            {dataHora(ha.created_at)} · {ha.usuario_nome || "Sistema"}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </section>
          </div>

          {/* COLUNA DIREITA (1/3) */}
          <div className="grid gap-6">
            {/* Resumo Financeiro */}
            <section className="rounded-2xl border border-primary/35 bg-card p-5 space-y-2.5 text-xs">
              <h3 className="text-sm font-bold text-foreground border-b border-border pb-2">
                Totais do Orçamento
              </h3>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Subtotal produtos:</span>
                <span className="font-mono">{moeda(orcamento.subtotal_produtos)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Subtotal serviços:</span>
                <span className="font-mono">{moeda(orcamento.subtotal_servicos)}</span>
              </div>
              {Number(orcamento.desconto_itens) > 0 && (
                <div className="flex justify-between text-rose-400">
                  <span>Descontos nos itens:</span>
                  <span className="font-mono">- {moeda(orcamento.desconto_itens)}</span>
                </div>
              )}
              {Number(orcamento.desconto_geral_calculado) > 0 && (
                <div className="flex justify-between text-rose-400">
                  <span>Desconto geral:</span>
                  <span className="font-mono">- {moeda(orcamento.desconto_geral_calculado)}</span>
                </div>
              )}
              {Number(orcamento.taxas_adicionais) > 0 && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Taxas adicionais:</span>
                  <span className="font-mono">+ {moeda(orcamento.taxas_adicionais)}</span>
                </div>
              )}
              {Number(orcamento.frete) > 0 && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Frete / deslocamento:</span>
                  <span className="font-mono">+ {moeda(orcamento.frete)}</span>
                </div>
              )}
              {Number(orcamento.valor_instalacao) > 0 && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Instalação:</span>
                  <span className="font-mono">+ {moeda(orcamento.valor_instalacao)}</span>
                </div>
              )}
              <div className="border-t border-border pt-2 flex items-baseline justify-between">
                <span className="font-bold text-sm">Valor Total:</span>
                <span className="font-mono text-xl font-black text-primary">
                  {moeda(orcamento.valor_total)}
                </span>
              </div>
              <div className="rounded-xl bg-secondary/40 border border-border p-2.5 space-y-1 text-[11px]">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Entrada:</span>
                  <span className="font-mono font-bold">{moeda(orcamento.valor_entrada)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Saldo restante:</span>
                  <span className="font-mono font-bold">{moeda(orcamento.saldo_restante)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Parcelamento:</span>
                  <span className="font-mono font-bold text-primary">
                    {orcamento.numero_parcelas}x de {moeda(orcamento.valor_parcela)}
                  </span>
                </div>
              </div>
            </section>

            {/* Conversões e Vínculos (OS / Venda / Contas a Receber) */}
            {(osVinculada || vendaVinculada || contasReceber.length > 0) && (
              <section className="rounded-2xl border-2 border-blue-500/40 bg-blue-500/5 p-5 space-y-3 text-xs">
                <div className="flex items-center gap-2 text-blue-400 font-bold text-sm">
                  <FileCheck2 className="h-4 w-4" /> Registros Convertidos & Vínculos
                </div>

                {vendaVinculada && (
                  <div className="rounded-xl border border-border bg-card p-3 space-y-1">
                    <div className="flex items-center justify-between font-bold text-foreground">
                      <span className="flex items-center gap-1.5">
                        <ShoppingBag className="h-3.5 w-3.5 text-blue-400" />
                        Venda {vendaVinculada.numero}
                      </span>
                      <span className="font-mono text-primary">
                        {moeda(vendaVinculada.valor_total)}
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Estoque baixado: {vendaVinculada.estoque_baixado ? "Sim" : "Não"} · Criada em{" "}
                      {dataHora(vendaVinculada.created_at)}
                    </p>
                  </div>
                )}

                {osVinculada && (
                  <div className="rounded-xl border border-border bg-card p-3 space-y-2">
                    <div className="flex items-center justify-between font-bold text-foreground">
                      <span className="flex items-center gap-1.5">
                        <Wrench className="h-3.5 w-3.5 text-primary" />
                        OS {osVinculada.numero}
                      </span>
                      <span className="font-mono text-primary">
                        {moeda(
                          Number(osVinculada.valor_pecas) + Number(osVinculada.valor_mao_obra),
                        )}
                      </span>
                    </div>
                    <Button asChild size="sm" variant="outline" className="w-full h-7 text-xs">
                      <Link to="/ordens/$id" params={{ id: osVinculada.id }}>
                        Abrir Ordem de Serviço
                      </Link>
                    </Button>
                  </div>
                )}

                {contasReceber.length > 0 && (
                  <div className="rounded-xl border border-border bg-card p-3 space-y-1.5">
                    <p className="font-bold text-foreground">
                      Contas a Receber ({contasReceber.length})
                    </p>
                    <ul className="space-y-1 max-h-40 overflow-y-auto">
                      {contasReceber.map((cr) => (
                        <li
                          key={cr.id}
                          className="flex items-center justify-between text-[11px] border-t border-border/50 pt-1"
                        >
                          <span className="truncate pr-2">
                            {cr.descricao} · Venc. {dataCurta(cr.data_vencimento)}
                          </span>
                          <span className="font-mono font-bold shrink-0">
                            {moeda(cr.valor)}{" "}
                            <span
                              className={
                                cr.status === "pago" ? "text-emerald-400" : "text-amber-400"
                              }
                            >
                              ({cr.status})
                            </span>
                          </span>
                        </li>
                      ))}
                    </ul>
                    <Button
                      asChild
                      size="sm"
                      variant="ghost"
                      className="w-full h-7 text-xs text-primary"
                    >
                      <Link to="/financeiro">Gerenciar no Financeiro →</Link>
                    </Button>
                  </div>
                )}
              </section>
            )}

            {/* Registros de Aprovação / Recusa do Cliente */}
            {aprovacoes.length > 0 && (
              <section className="rounded-2xl border border-emerald-500/35 bg-emerald-500/5 p-5 space-y-3 text-xs">
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  Registros de Aprovação / Recusa
                </h3>
                {aprovacoes.map((ap) => (
                  <div
                    key={ap.id}
                    className="rounded-xl border border-border bg-card p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`font-bold uppercase text-[11px] ${
                          ap.decisao === "aprovado" ? "text-emerald-400" : "text-red-400"
                        }`}
                      >
                        {ap.decisao} (v{ap.versao_orcamento})
                      </span>
                      <span className="text-[10px] text-muted-foreground">
                        {ap.origem === "link_publico" ? "Link Público" : "Interno"}
                      </span>
                    </div>
                    <p className="font-semibold text-foreground">{ap.cliente_identificacao}</p>
                    {ap.cliente_documento && (
                      <p className="text-[11px] font-mono text-muted-foreground">
                        Doc: {ap.cliente_documento}
                      </p>
                    )}
                    <p className="text-[11px] text-muted-foreground">
                      {dataHora(ap.registrado_em)}
                    </p>
                    {ap.observacoes && (
                      <p className="text-[11px] text-muted-foreground italic">"{ap.observacoes}"</p>
                    )}
                    {ap.assinatura_data_url && (
                      <img
                        src={ap.assinatura_data_url}
                        alt="Assinatura registrada"
                        className="mt-1 max-h-14 rounded bg-white p-1 border border-border"
                      />
                    )}
                  </div>
                ))}
              </section>
            )}

            {/* Compartilhamento & Tokens Seguros */}
            <section className="rounded-2xl border border-border bg-card p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <Link2 className="h-4 w-4 text-primary" /> Link Público Seguro
                </h3>
                <span className="text-[10px] font-mono text-muted-foreground">
                  Versão v{orcamento.versao}
                </span>
              </div>

              {linkPublicoAtivo ? (
                <div className="space-y-2">
                  <div className="flex gap-1.5">
                    <Input
                      readOnly
                      value={linkPublicoAtivo}
                      className="h-8 font-mono text-[11px]"
                      onClick={(e) => (e.target as HTMLInputElement).select()}
                    />
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        navigator.clipboard.writeText(linkPublicoAtivo);
                        toast.success("Link copiado!");
                      }}
                      className="h-8 text-xs shrink-0"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>Expira em: {dataHora(tokenAtivo!.expira_em)}</span>
                    <span>Acessos: {tokenAtivo!.acessos_count}</span>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      asChild
                      size="sm"
                      variant="outline"
                      className="flex-1 h-8 text-xs gap-1"
                    >
                      <a href={linkPublicoAtivo} target="_blank" rel="noreferrer">
                        <ExternalLink className="h-3.5 w-3.5" /> Abrir Página do Cliente
                      </a>
                    </Button>
                    {permissoes.podeRevogarLink && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => handleRevogarToken(tokenAtivo!.id)}
                        className="h-8 text-xs text-destructive"
                      >
                        Revogar
                      </Button>
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-muted-foreground">
                  Nenhum link público ativo para a versão v{orcamento.versao}.
                </p>
              )}

              {permissoes.podeGerarLink && (
                <div className="border-t border-border pt-3 space-y-2">
                  <div className="flex items-center gap-2">
                    <Label htmlFor="tok-validade" className="text-[11px] shrink-0">
                      Validade do link:
                    </Label>
                    <select
                      id="tok-validade"
                      value={diasValidadeToken}
                      onChange={(e) => setDiasValidadeToken(Number(e.target.value))}
                      className="h-7 flex-1 rounded border border-input bg-background px-2 text-xs"
                    >
                      <option value={7}>7 dias</option>
                      <option value={15}>15 dias</option>
                      <option value={30}>30 dias</option>
                      <option value={60}>60 dias</option>
                    </select>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={gerandoToken}
                    onClick={() => handleGerarNovoLink(Boolean(tokenAtivo))}
                    className="w-full h-8 text-xs gap-1.5"
                  >
                    {gerandoToken ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Link2 className="h-3.5 w-3.5 text-primary" />
                    )}
                    {tokenAtivo
                      ? "Gerar Novo Link (e Revogar Anterior)"
                      : "Gerar Link Público Seguro"}
                  </Button>
                </div>
              )}

              {tokens.length > 0 && (
                <div className="border-t border-border pt-2 space-y-1 max-h-36 overflow-y-auto">
                  <span className="text-[10px] font-bold uppercase text-muted-foreground">
                    Histórico de Links ({tokens.length})
                  </span>
                  {tokens.map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center justify-between text-[11px] text-muted-foreground"
                    >
                      <span>
                        v{t.versao_orcamento} ·{" "}
                        {t.revogado_em
                          ? "Revogado"
                          : new Date(t.expira_em) < new Date()
                            ? "Expirado"
                            : "Ativo"}{" "}
                        ({t.acessos_count} acessos)
                      </span>
                      {!t.revogado_em && permissoes.podeRevogarLink && (
                        <button
                          type="button"
                          onClick={() => handleRevogarToken(t.id)}
                          className="text-destructive hover:underline cursor-pointer"
                        >
                          Revogar
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Ações Administrativas / Críticas */}
            {(permissoes.podeCancelar || permissoes.podeExcluir) && (
              <section className="rounded-2xl border border-border bg-card p-4 flex flex-wrap gap-2">
                {permissoes.podeCancelar && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setConfirmacaoCritica("cancelado")}
                    className="flex-1 text-xs gap-1.5 text-muted-foreground"
                  >
                    <Ban className="h-3.5 w-3.5" /> Cancelar Orçamento
                  </Button>
                )}
                {permissoes.podeExcluir && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setConfirmacaoCritica("excluir")}
                    className="flex-1 text-xs gap-1.5 text-destructive border-destructive/30 hover:bg-destructive/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Excluir
                  </Button>
                )}
              </section>
            )}
          </div>
        </div>
      </div>

      {/* Modais */}
      <OrcamentoPdfModal
        aberto={pdfModalAberto}
        onFechar={() => setPdfModalAberto(false)}
        orcamento={orcamento as OrcamentoParaPdf}
        itens={itens as ItemOrcamentoPdf[]}
        empresa={empresa as DadosEmpresaPdf}
        aprovacao={(aprovacoes[0] as AprovacaoParaPdf | undefined) ?? null}
        linkPublico={linkPublicoAtivo}
      />

      <OrcamentoConversaoModal
        aberto={conversaoAberto}
        onFechar={() => setConversaoAberto(false)}
        orcamento={orcamento}
        podeConverterVenda={permissoes.podeConverterVenda}
        podeConverterOS={permissoes.podeConverterOS}
        equipe={equipe}
      />

      <AlertDialog
        open={Boolean(confirmacaoCritica)}
        onOpenChange={(open) => {
          if (!open) {
            setConfirmacaoCritica(null);
            setObservacaoCritica("");
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmacaoCritica === "excluir"
                ? `Excluir orçamento ${orcamento.numero}?`
                : confirmacaoCritica === "aprovado"
                  ? `Confirmar aprovação de ${orcamento.numero}?`
                  : confirmacaoCritica === "recusado"
                    ? `Confirmar recusa de ${orcamento.numero}?`
                    : `Cancelar orçamento ${orcamento.numero}?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmacaoCritica === "excluir"
                ? "Esta exclusão lógica ocultará o orçamento das listagens e revogará todos os links públicos."
                : "Esta definição ficará registrada no histórico de status e na trilha de auditoria."}
            </AlertDialogDescription>
          </AlertDialogHeader>

          {confirmacaoCritica && confirmacaoCritica !== "excluir" && (
            <div className="grid gap-1.5">
              <Label className="text-xs">Observação / Justificativa (opcional)</Label>
              <Textarea
                rows={2}
                value={observacaoCritica}
                onChange={(e) => setObservacaoCritica(e.target.value)}
                placeholder="Informe o motivo ou observação do cliente..."
                className="text-xs"
              />
            </div>
          )}

          <AlertDialogFooter>
            <AlertDialogCancel disabled={acaoEmCurso}>Voltar</AlertDialogCancel>
            <AlertDialogAction
              disabled={acaoEmCurso}
              onClick={(e) => {
                e.preventDefault();
                void executarAcaoCritica();
              }}
              className={
                confirmacaoCritica === "excluir" || confirmacaoCritica === "recusado"
                  ? "bg-destructive text-destructive-foreground"
                  : ""
              }
            >
              {acaoEmCurso ? "Processando..." : "Confirmar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
}
