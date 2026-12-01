import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Download, FileText, Loader2, Printer, Share2, X, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Logo } from "@/components/Logo";
import { moeda, dataCurta, dataHora } from "@/lib/br3";
import {
  FORMAS_PAGAMENTO_COMERCIAL_LABEL,
  ORCAMENTO_STATUS_LABEL,
  statusEfetivoOrcamento,
} from "@/lib/orcamentos-calculos";
import {
  baixarOrcamentoPdfA4,
  compartilharOrcamentoWhatsAppComPdf,
  type AprovacaoParaPdf,
  type DadosEmpresaPdf,
  type ItemOrcamentoPdf,
  type OrcamentoParaPdf,
} from "@/lib/orcamento-pdf";

interface OrcamentoPdfModalProps {
  aberto: boolean;
  onFechar: () => void;
  orcamento: OrcamentoParaPdf;
  itens: ItemOrcamentoPdf[];
  empresa?: DadosEmpresaPdf | null | undefined;
  aprovacao?: AprovacaoParaPdf | null | undefined;
  linkPublico?: string | null | undefined;
}

export function OrcamentoPdfModal({
  aberto,
  onFechar,
  orcamento,
  itens,
  empresa,
  aprovacao,
  linkPublico,
}: OrcamentoPdfModalProps) {
  const [gerandoPdf, setGerandoPdf] = useState(false);

  const imprimir = () => {
    const prevColorScheme = document.documentElement.style.colorScheme;
    const prevBodyBg = document.body.style.backgroundColor;

    document.documentElement.style.colorScheme = "light";
    document.body.style.backgroundColor = "#ffffff";

    let restaurado = false;
    const restaurarEstilos = () => {
      if (restaurado) return;
      restaurado = true;
      document.documentElement.style.colorScheme = prevColorScheme;
      document.body.style.backgroundColor = prevBodyBg;
      window.removeEventListener("afterprint", restaurarEstilos);
    };

    window.addEventListener("afterprint", restaurarEstilos);
    window.print();
    window.setTimeout(restaurarEstilos, 3000);
  };

  useEffect(() => {
    if (!aberto) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onFechar();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "p") {
        e.preventDefault();
        imprimir();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [aberto, onFechar]);

  if (!aberto) return null;

  const statusEfetivo = statusEfetivoOrcamento(orcamento.status, orcamento.data_validade);

  const handleBaixarPdf = async () => {
    setGerandoPdf(true);
    try {
      const res = await baixarOrcamentoPdfA4({
        orcamento,
        itens,
        empresa,
        aprovacao,
      });
      toast.success(
        `PDF A4 gerado (${res.paginas} página${res.paginas > 1 ? "s" : ""}): ${res.file.name}`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao gerar PDF A4.");
    } finally {
      setGerandoPdf(false);
    }
  };

  const handleCompartilharWhatsApp = async () => {
    setGerandoPdf(true);
    try {
      await compartilharOrcamentoWhatsAppComPdf({
        orcamento,
        itens,
        empresa,
        aprovacao,
        linkPublico,
      });
    } finally {
      setGerandoPdf(false);
    }
  };

  const modal = (
    <div
      id="modal-termo-garantia"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 sm:p-4 backdrop-blur-sm print:p-0 print:!bg-white print:!backdrop-blur-none print:static print:block"
    >
      <div className="relative flex flex-col w-full max-w-5xl h-[94vh] max-h-[94vh] rounded-2xl border border-border bg-background shadow-2xl overflow-hidden print:h-auto print:max-h-none print:overflow-visible print:border-none print:shadow-none print:w-full print:max-w-none print:!bg-white">
        {/* Barra Superior de Ações */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 bg-card/90 backdrop-blur print:hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <FileText className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-foreground truncate">
                Pré-visualização A4 · {orcamento.numero} (v{orcamento.versao})
              </h3>
              <p className="text-xs text-muted-foreground truncate">
                Formato A4 profissional com paginação automática de itens e condições comerciais
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {orcamento.cliente_telefone && (
              <Button
                type="button"
                size="sm"
                onClick={handleCompartilharWhatsApp}
                disabled={gerandoPdf}
                className="gap-1.5 text-xs bg-emerald-600 hover:bg-emerald-500 text-white"
              >
                {gerandoPdf ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Share2 className="h-3.5 w-3.5" />
                )}
                WhatsApp + PDF
              </Button>
            )}

            <Button
              type="button"
              size="sm"
              onClick={handleBaixarPdf}
              disabled={gerandoPdf}
              className="gap-1.5 text-xs font-bold"
            >
              {gerandoPdf ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              Baixar PDF A4
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={imprimir}
              className="gap-1.5 text-xs"
            >
              <Printer className="h-3.5 w-3.5 text-primary" /> Imprimir
            </Button>

            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={onFechar}
              className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
              aria-label="Fechar pré-visualização"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Documento A4 Pré-visualização */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-6 bg-zinc-900/40 print:p-0 print:bg-white print:overflow-visible">
          <div className="relatorio-impresso-selecionado mx-auto max-w-[210mm] rounded-xl bg-white text-slate-900 shadow-2xl p-6 sm:p-8 space-y-5 print:shadow-none print:rounded-none print:p-2">
            {/* Cabeçalho Corporativo */}
            <div className="border-t-4 border-emerald-500 pt-3 flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div className="space-y-1">
                <Logo size="md" variant="print" />
                <div className="text-[11px] text-slate-600 pt-1 space-y-0.5">
                  <p className="font-bold text-slate-900">
                    {empresa?.razao_social || "BR3 Tech Laboratório de Tecnologia Ltda"}
                  </p>
                  <p>
                    {empresa?.cnpj ? `CNPJ: ${empresa.cnpj}` : "CNPJ: —"}
                    {empresa?.telefone ? ` · Tel/WhatsApp: ${empresa.telefone}` : ""}
                    {empresa?.email ? ` · ${empresa.email}` : ""}
                  </p>
                  {(empresa?.endereco || empresa?.cidade) && (
                    <p>
                      {[
                        empresa?.endereco,
                        empresa?.cidade && empresa?.uf ? `${empresa.cidade}/${empresa.uf}` : null,
                      ]
                        .filter(Boolean)
                        .join(" — ")}
                    </p>
                  )}
                </div>
              </div>

              <div className="rounded-lg border border-slate-300 bg-slate-50 px-4 py-2.5 text-right min-w-[210px]">
                <span className="block text-[10px] font-black tracking-wider text-emerald-700 uppercase">
                  Orçamento Comercial
                </span>
                <span className="block text-lg font-black text-slate-950 font-mono">
                  {orcamento.numero}{" "}
                  <span className="text-xs font-bold text-slate-500">v{orcamento.versao}</span>
                </span>
                <div className="mt-1 text-[10px] text-slate-600 space-y-0.5">
                  <div>
                    Emissão:{" "}
                    <strong className="text-slate-900">{dataCurta(orcamento.data_emissao)}</strong>{" "}
                    · Validade:{" "}
                    <strong className="text-slate-900">{dataCurta(orcamento.data_validade)}</strong>
                  </div>
                  <div>
                    Situação:{" "}
                    <strong className="uppercase text-slate-900">
                      {ORCAMENTO_STATUS_LABEL[statusEfetivo]}
                    </strong>
                  </div>
                </div>
              </div>
            </div>

            {/* Identificação & Dados do Cliente */}
            <div className="rounded-lg border border-slate-200 p-4 space-y-2.5 break-inside-avoid">
              <div>
                <h2 className="text-sm font-black text-slate-950">{orcamento.titulo}</h2>
                {orcamento.descricao && (
                  <p className="text-xs text-slate-600 mt-1 whitespace-pre-line">
                    {orcamento.descricao}
                  </p>
                )}
              </div>

              <div className="border-t border-slate-100 pt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                <p>
                  <span className="text-slate-500">Cliente / Razão Social:</span>{" "}
                  <strong className="text-slate-950">{orcamento.cliente_nome}</strong>
                </p>
                <p>
                  <span className="text-slate-500">CPF / CNPJ:</span>{" "}
                  <strong className="text-slate-900">{orcamento.cliente_documento || "—"}</strong>
                </p>
                <p>
                  <span className="text-slate-500">Telefone / WhatsApp:</span>{" "}
                  <strong className="text-slate-900">{orcamento.cliente_telefone || "—"}</strong>
                </p>
                <p>
                  <span className="text-slate-500">E-mail:</span>{" "}
                  <strong className="text-slate-900">{orcamento.cliente_email || "—"}</strong>
                </p>
                <p className="sm:col-span-2">
                  <span className="text-slate-500">Endereço:</span>{" "}
                  <strong className="text-slate-900">{orcamento.cliente_endereco || "—"}</strong>
                </p>
                {orcamento.responsavel_nome && (
                  <p className="sm:col-span-2">
                    <span className="text-slate-500">Responsável técnico / comercial:</span>{" "}
                    <strong className="text-slate-900">{orcamento.responsavel_nome}</strong>
                  </p>
                )}
              </div>
            </div>

            {/* Tabela de Itens */}
            <div className="space-y-2">
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-800">
                Produtos e Serviços ({itens.length})
              </h3>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-900 text-white text-[11px]">
                      <th className="py-2 px-2 text-center">#</th>
                      <th className="py-2 px-2 text-left">Tipo</th>
                      <th className="py-2 px-2 text-left">Código</th>
                      <th className="py-2 px-2 text-left">Produto / Serviço</th>
                      <th className="py-2 px-2 text-center">Unid.</th>
                      <th className="py-2 px-2 text-right">Qtd.</th>
                      <th className="py-2 px-2 text-right">Unitário</th>
                      <th className="py-2 px-2 text-right">Desc.</th>
                      <th className="py-2 px-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {itens.map((item, idx) => (
                      <tr
                        key={`${item.nome}-${idx}`}
                        className="border-b border-slate-200 odd:bg-white even:bg-slate-50/70 break-inside-avoid"
                      >
                        <td className="py-2 px-2 text-center text-slate-500">{idx + 1}</td>
                        <td className="py-2 px-2">
                          <span className="inline-block rounded px-1.5 py-0.5 text-[10px] font-bold bg-slate-100 text-slate-700">
                            {item.tipo === "produto" ? "Produto" : "Serviço"}
                          </span>
                        </td>
                        <td className="py-2 px-2 font-mono text-[11px] text-slate-600">
                          {item.codigo || "—"}
                        </td>
                        <td className="py-2 px-2">
                          <div className="font-bold text-slate-900">{item.nome}</div>
                          {item.descricao && (
                            <div className="text-[11px] text-slate-600 mt-0.5">
                              {item.descricao}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-2 text-center text-slate-700">
                          {item.unidade || "UN"}
                        </td>
                        <td className="py-2 px-2 text-right font-mono">{item.quantidade}</td>
                        <td className="py-2 px-2 text-right font-mono">
                          {moeda(item.valor_unitario)}
                        </td>
                        <td className="py-2 px-2 text-right font-mono text-rose-700">
                          {item.desconto > 0 ? `-${moeda(item.desconto)}` : "—"}
                        </td>
                        <td className="py-2 px-2 text-right font-mono font-bold text-slate-950">
                          {moeda(item.valor_total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Resumo Financeiro */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 break-inside-avoid">
              <div className="rounded-lg border-2 border-emerald-500/40 bg-emerald-50/70 p-4 flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider text-emerald-800">
                    Valor Total Final
                  </span>
                  <div className="text-2xl font-black font-mono text-emerald-800 mt-1">
                    {moeda(orcamento.valor_total)}
                  </div>
                </div>
                <div className="text-xs text-slate-700 mt-3 space-y-1">
                  <p>
                    <strong>Forma de Pagamento:</strong>{" "}
                    {FORMAS_PAGAMENTO_COMERCIAL_LABEL[orcamento.forma_pagamento]}
                  </p>
                  {orcamento.numero_parcelas > 1 && (
                    <p>
                      <strong>Parcelamento:</strong> {orcamento.numero_parcelas}x de{" "}
                      {moeda(orcamento.valor_parcela)}
                    </p>
                  )}
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-600">Subtotal de Produtos:</span>
                  <span className="font-mono font-semibold">
                    {moeda(orcamento.subtotal_produtos)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Subtotal de Serviços:</span>
                  <span className="font-mono font-semibold">
                    {moeda(orcamento.subtotal_servicos)}
                  </span>
                </div>
                {orcamento.desconto_itens > 0 && (
                  <div className="flex justify-between text-rose-700">
                    <span>Descontos nos Itens:</span>
                    <span className="font-mono font-semibold">
                      - {moeda(orcamento.desconto_itens)}
                    </span>
                  </div>
                )}
                {orcamento.desconto_geral_calculado > 0 && (
                  <div className="flex justify-between text-rose-700">
                    <span>
                      Desconto Geral
                      {orcamento.desconto_geral_tipo === "percentual"
                        ? ` (${orcamento.desconto_geral_valor}%)`
                        : ""}
                      :
                    </span>
                    <span className="font-mono font-semibold">
                      - {moeda(orcamento.desconto_geral_calculado)}
                    </span>
                  </div>
                )}
                {orcamento.taxas_adicionais > 0 && (
                  <div className="flex justify-between">
                    <span className="text-slate-600">Taxas Adicionais:</span>
                    <span className="font-mono font-semibold">
                      + {moeda(orcamento.taxas_adicionais)}
                    </span>
                  </div>
                )}
                {orcamento.frete > 0 && (
                  <div className="flex justify-between">
                    <span className="text-slate-600">Frete / Deslocamento:</span>
                    <span className="font-mono font-semibold">+ {moeda(orcamento.frete)}</span>
                  </div>
                )}
                {orcamento.valor_instalacao > 0 && (
                  <div className="flex justify-between">
                    <span className="text-slate-600">Valor de Instalação:</span>
                    <span className="font-mono font-semibold">
                      + {moeda(orcamento.valor_instalacao)}
                    </span>
                  </div>
                )}
                {orcamento.valor_entrada > 0 && (
                  <>
                    <div className="flex justify-between border-t border-slate-200 pt-1">
                      <span className="text-slate-600">Valor de Entrada:</span>
                      <span className="font-mono font-semibold">
                        {moeda(orcamento.valor_entrada)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">Saldo Restante:</span>
                      <span className="font-mono font-semibold">
                        {moeda(orcamento.saldo_restante)}
                      </span>
                    </div>
                  </>
                )}
                <div className="flex justify-between border-t border-slate-300 pt-1.5 text-sm font-black text-emerald-800">
                  <span>TOTAL FINAL:</span>
                  <span className="font-mono">{moeda(orcamento.valor_total)}</span>
                </div>
              </div>
            </div>

            {/* Condições Comerciais, Prazos, Garantias e Termos */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {orcamento.prazo_entrega && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 break-inside-avoid">
                  <strong className="block text-slate-900 mb-0.5">Prazo de Entrega</strong>
                  <p className="text-slate-700 whitespace-pre-line">{orcamento.prazo_entrega}</p>
                </div>
              )}
              {orcamento.prazo_execucao && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 break-inside-avoid">
                  <strong className="block text-slate-900 mb-0.5">
                    Prazo de Execução do Serviço
                  </strong>
                  <p className="text-slate-700 whitespace-pre-line">{orcamento.prazo_execucao}</p>
                </div>
              )}
              {orcamento.garantia && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 break-inside-avoid">
                  <strong className="block text-slate-900 mb-0.5">Garantia</strong>
                  <p className="text-slate-700 whitespace-pre-line">{orcamento.garantia}</p>
                </div>
              )}
              {orcamento.condicoes_instalacao && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 break-inside-avoid">
                  <strong className="block text-slate-900 mb-0.5">Condições de Instalação</strong>
                  <p className="text-slate-700 whitespace-pre-line">
                    {orcamento.condicoes_instalacao}
                  </p>
                </div>
              )}
              {orcamento.observacoes_gerais && (
                <div className="sm:col-span-2 rounded-lg border border-slate-200 bg-slate-50 p-3 break-inside-avoid">
                  <strong className="block text-slate-900 mb-0.5">Observações Gerais</strong>
                  <p className="text-slate-700 whitespace-pre-line">
                    {orcamento.observacoes_gerais}
                  </p>
                </div>
              )}
              {orcamento.termos_condicoes && (
                <div className="sm:col-span-2 rounded-lg border border-slate-200 bg-slate-50 p-3 break-inside-avoid">
                  <strong className="block text-slate-900 mb-0.5">
                    Termos e Condições Comerciais
                  </strong>
                  <p className="text-slate-700 whitespace-pre-line text-[11px]">
                    {orcamento.termos_condicoes}
                  </p>
                </div>
              )}
            </div>

            {/* Campo de Assinatura / Aceite */}
            <div className="rounded-lg border border-slate-300 p-4 break-inside-avoid">
              {aprovacao && aprovacao.decisao === "aprovado" ? (
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1 text-xs">
                    <div className="inline-flex items-center gap-1.5 font-black text-emerald-700">
                      <CheckCircle2 className="h-4 w-4" /> ACEITE FORMAL REGISTRADO
                    </div>
                    <p>
                      Aprovado por: <strong>{aprovacao.cliente_identificacao}</strong>
                      {aprovacao.cliente_documento ? ` (${aprovacao.cliente_documento})` : ""}
                    </p>
                    <p className="text-slate-600">
                      Data/Hora: {dataHora(aprovacao.registrado_em)} · Versão: v
                      {aprovacao.versao_orcamento}
                    </p>
                  </div>
                  {aprovacao.assinatura_data_url && (
                    <div className="text-center">
                      <img
                        src={aprovacao.assinatura_data_url}
                        alt="Assinatura de aceite do cliente"
                        className="h-16 w-48 object-contain border-b border-slate-400"
                      />
                      <span className="text-[10px] text-slate-500">Assinatura do Cliente</span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-5 text-xs">
                  <p className="font-bold text-slate-800">
                    Autorizo o fornecimento dos produtos e/ou execução dos serviços conforme
                    descrito neste orçamento.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 pt-6 text-center">
                    <div>
                      <div className="border-t border-slate-400 pt-1 font-bold text-slate-900">
                        {orcamento.cliente_nome}
                      </div>
                      <span className="text-[10px] text-slate-500">
                        Assinatura do Cliente · Data: ____/____/______
                      </span>
                    </div>
                    <div>
                      <div className="border-t border-slate-400 pt-1 font-bold text-slate-900">
                        {empresa?.nome_fantasia || "BR3 Tech"}
                      </div>
                      <span className="text-[10px] text-slate-500">
                        {orcamento.responsavel_nome || "Responsável Comercial"}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Rodapé Institucional */}
            <div className="border-t border-slate-200 pt-2.5 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
              <span>
                {empresa?.rodape_padrao ||
                  "BR3 Tech — Laboratório de Tecnologia · Documento gerado eletronicamente."}
              </span>
              <span className="font-mono font-semibold">
                {orcamento.numero} · v{orcamento.versao}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modal, document.body) : null;
}
