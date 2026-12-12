import { createPortal } from "react-dom";
import { Loader2, Mail, MessageCircle, Printer, Download, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { dataCurta, linkWhatsApp, moeda } from "@/lib/br3";
import {
  MEIOS_PAGAMENTO_LABELS,
  STATUS_ORCAMENTO_EMITIDO_LABEL,
  gerarDadosEmailOrcamento,
  gerarTextoWhatsAppOrcamento,
  obterStatusEfetivoOrcamento,
  type OrcamentoEmitido,
} from "@/lib/orcamentos";
import { baixarBlobComoArquivo, gerarPdfDeElemento } from "@/lib/pdf-generator";

interface OrcamentoFolhaImpressaProps {
  orcamento: OrcamentoEmitido;
  verValoresFinanceiros: boolean;
  elementoId?: string | undefined;
}

export function OrcamentoFolhaImpressa({
  orcamento,
  verValoresFinanceiros,
  elementoId = "orcamento-documento-impresso",
}: OrcamentoFolhaImpressaProps) {
  const statusEfetivo = obterStatusEfetivoOrcamento(orcamento);
  const produtos = orcamento.itens.filter((it) => it.tipo === "produto");
  const servicos = orcamento.itens.filter((it) => it.tipo === "servico");
  const meiosTexto = orcamento.condicoesComerciais.meiosPagamento
    .map((m) => MEIOS_PAGAMENTO_LABELS[m])
    .join(", ");

  return (
    <div
      id={elementoId}
      className="relatorio-impresso-selecionado print-page-exact space-y-4 rounded-xl border border-slate-200 bg-white p-5 font-sans text-[11px] text-slate-900 sm:p-7 print:space-y-3 print:rounded-none print:border-none print:p-0 print:text-[10px]"
    >
      {/* Cabeçalho empresarial BR3 Tech */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-slate-200 pb-3">
        <div className="space-y-1">
          <Logo size="md" variant="print" />
          <p className="text-[10px] font-medium text-slate-500">
            BR3 Tech · Assistência Técnica Especializada · Manaus/AM · (92) 99236-5757
          </p>
        </div>

        <div className="text-right">
          <span className="inline-block rounded bg-slate-900 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-white">
            Orçamento Comercial
          </span>
          <p className="mt-1 font-mono text-lg font-black text-slate-900">{orcamento.numero}</p>
          <p className="text-[10px] font-semibold text-slate-600">
            Status: {STATUS_ORCAMENTO_EMITIDO_LABEL[statusEfetivo]}
          </p>
        </div>
      </div>

      {/* Identificação e Cliente */}
      <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-2">
        <div className="space-y-1">
          <p className="text-[9px] font-bold uppercase tracking-wider text-slate-500">Cliente</p>
          <p className="text-xs font-bold text-slate-900">{orcamento.clienteNome}</p>
          {orcamento.clienteTelefone && (
            <p className="text-[10px] text-slate-600">WhatsApp/Tel: {orcamento.clienteTelefone}</p>
          )}
          {orcamento.clienteEmail && (
            <p className="text-[10px] text-slate-600">E-mail: {orcamento.clienteEmail}</p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 text-[10px]">
          <div>
            <p className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
              Data de Emissão
            </p>
            <p className="font-semibold text-slate-900">{dataCurta(orcamento.dataEmissao)}</p>
          </div>
          <div>
            <p className="text-[9px] font-bold uppercase tracking-wider text-slate-500">Validade</p>
            <p className="font-semibold text-slate-900">{dataCurta(orcamento.dataValidade)}</p>
          </div>
          <div className="col-span-2">
            <p className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
              Responsável pela Emissão
            </p>
            <p className="font-semibold text-slate-900">{orcamento.responsavelNome || "—"}</p>
          </div>
        </div>
      </div>

      {/* Título / Descrição Principal */}
      <div className="rounded-lg border border-slate-200 p-3">
        <p className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
          Título / Objeto do Orçamento
        </p>
        <p className="mt-0.5 text-sm font-bold text-slate-900">{orcamento.titulo}</p>
      </div>

      {/* Produtos */}
      {produtos.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-700">
            Produtos ({produtos.length})
          </p>
          <div className="overflow-hidden rounded-lg border border-slate-200">
            <table className="w-full border-collapse text-left text-[10px]">
              <thead className="bg-slate-100 text-[9px] font-bold uppercase text-slate-600">
                <tr>
                  <th className="px-2.5 py-1.5">Cód.</th>
                  <th className="px-2.5 py-1.5">Item / Descrição</th>
                  <th className="px-2 py-1.5 text-center">Qtd</th>
                  {verValoresFinanceiros && (
                    <>
                      <th className="px-2 py-1.5 text-right">Unit.</th>
                      <th className="px-2 py-1.5 text-right">Desc.</th>
                      <th className="px-2.5 py-1.5 text-right">Total</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {produtos.map((it) => (
                  <tr key={it.id}>
                    <td className="px-2.5 py-1.5 font-mono text-slate-600">{it.codigo || "—"}</td>
                    <td className="px-2.5 py-1.5">
                      <p className="font-semibold text-slate-900">{it.nome}</p>
                      {it.descricao && <p className="text-[9px] text-slate-500">{it.descricao}</p>}
                    </td>
                    <td className="px-2 py-1.5 text-center whitespace-nowrap">
                      {it.quantidade} {it.unidade}
                    </td>
                    {verValoresFinanceiros && (
                      <>
                        <td className="px-2 py-1.5 text-right font-mono">
                          {moeda(it.valorUnitario)}
                        </td>
                        <td className="px-2 py-1.5 text-right font-mono text-slate-600">
                          {it.desconto > 0 ? moeda(it.desconto) : "—"}
                        </td>
                        <td className="px-2.5 py-1.5 text-right font-mono font-bold text-slate-900">
                          {moeda(it.valorTotal)}
                        </td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Serviços */}
      {servicos.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-700">
            Serviços ({servicos.length})
          </p>
          <div className="overflow-hidden rounded-lg border border-slate-200">
            <table className="w-full border-collapse text-left text-[10px]">
              <thead className="bg-slate-100 text-[9px] font-bold uppercase text-slate-600">
                <tr>
                  <th className="px-2.5 py-1.5">Cód.</th>
                  <th className="px-2.5 py-1.5">Serviço / Descrição</th>
                  <th className="px-2 py-1.5 text-center">Qtd</th>
                  {verValoresFinanceiros && (
                    <>
                      <th className="px-2 py-1.5 text-right">Unit.</th>
                      <th className="px-2 py-1.5 text-right">Desc.</th>
                      <th className="px-2.5 py-1.5 text-right">Total</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {servicos.map((it) => (
                  <tr key={it.id}>
                    <td className="px-2.5 py-1.5 font-mono text-slate-600">{it.codigo || "—"}</td>
                    <td className="px-2.5 py-1.5">
                      <p className="font-semibold text-slate-900">{it.nome}</p>
                      {it.descricao && <p className="text-[9px] text-slate-500">{it.descricao}</p>}
                    </td>
                    <td className="px-2 py-1.5 text-center whitespace-nowrap">
                      {it.quantidade} {it.unidade}
                    </td>
                    {verValoresFinanceiros && (
                      <>
                        <td className="px-2 py-1.5 text-right font-mono">
                          {moeda(it.valorUnitario)}
                        </td>
                        <td className="px-2 py-1.5 text-right font-mono text-slate-600">
                          {it.desconto > 0 ? moeda(it.desconto) : "—"}
                        </td>
                        <td className="px-2.5 py-1.5 text-right font-mono font-bold text-slate-900">
                          {moeda(it.valorTotal)}
                        </td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Resumo Financeiro */}
      {verValoresFinanceiros ? (
        <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-2">
          <div className="space-y-1 text-[10px]">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal Produtos:</span>
              <span className="font-mono">{moeda(orcamento.valores.subtotalProdutos)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Subtotal Serviços:</span>
              <span className="font-mono">{moeda(orcamento.valores.subtotalServicos)}</span>
            </div>
            {orcamento.valores.descontosIndividuais > 0 && (
              <div className="flex justify-between text-slate-700">
                <span>Descontos individuais:</span>
                <span className="font-mono">− {moeda(orcamento.valores.descontosIndividuais)}</span>
              </div>
            )}
            {orcamento.valores.descontoGeralAplicado > 0 && (
              <div className="flex justify-between text-slate-700">
                <span>
                  Desconto geral
                  {orcamento.valores.descontoGeralTipo === "percentual"
                    ? ` (${orcamento.valores.descontoGeralValor}%)`
                    : ""}
                  :
                </span>
                <span className="font-mono">
                  − {moeda(orcamento.valores.descontoGeralAplicado)}
                </span>
              </div>
            )}
            {orcamento.valores.taxasAdicionais > 0 && (
              <div className="flex justify-between text-slate-600">
                <span>Taxas adicionais:</span>
                <span className="font-mono">+ {moeda(orcamento.valores.taxasAdicionais)}</span>
              </div>
            )}
            {orcamento.valores.freteDeslocamento > 0 && (
              <div className="flex justify-between text-slate-600">
                <span>Frete / deslocamento:</span>
                <span className="font-mono">+ {moeda(orcamento.valores.freteDeslocamento)}</span>
              </div>
            )}
            {orcamento.valores.valorInstalacao > 0 && (
              <div className="flex justify-between text-slate-600">
                <span>Instalação:</span>
                <span className="font-mono">+ {moeda(orcamento.valores.valorInstalacao)}</span>
              </div>
            )}
          </div>

          <div className="flex flex-col justify-between rounded-md border border-slate-200 bg-white p-2.5 text-[10px]">
            <div className="flex items-baseline justify-between border-b border-slate-200 pb-1.5">
              <span className="text-[11px] font-bold uppercase text-slate-700">
                Valor Total Final
              </span>
              <span className="font-mono text-base font-black text-slate-900">
                {moeda(orcamento.valores.valorTotalFinal)}
              </span>
            </div>
            <div className="mt-1.5 space-y-1">
              <div className="flex justify-between text-slate-600">
                <span>Valor de entrada:</span>
                <span className="font-mono">{moeda(orcamento.valores.valorEntrada)}</span>
              </div>
              <div className="flex justify-between font-semibold text-slate-800">
                <span>Saldo restante:</span>
                <span className="font-mono">{moeda(orcamento.valores.saldoRestante)}</span>
              </div>
              <div className="flex justify-between text-slate-700">
                <span>Parcelamento:</span>
                <span className="font-mono font-bold">
                  {orcamento.valores.saldoRestante <= 0
                    ? "Quitado na entrada"
                    : `${orcamento.valores.quantidadeParcelas}x de ${moeda(orcamento.valores.valorParcela)}`}
                </span>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-[10px] text-slate-600">
          Valores financeiros disponíveis apenas para perfis comerciais/administradores.
        </div>
      )}

      {/* Condições Comerciais, Prazos e Garantias */}
      <div className="space-y-2 rounded-lg border border-slate-200 p-3 text-[10px]">
        <p className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
          Condições Comerciais, Prazos e Garantias
        </p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div>
            <span className="font-bold text-slate-700">Forma de pagamento: </span>
            <span className="text-slate-900">{orcamento.condicoesComerciais.formaPagamento}</span>
          </div>
          <div>
            <span className="font-bold text-slate-700">Pagamento via: </span>
            <span className="text-slate-900">{meiosTexto || "A combinar"}</span>
          </div>
          {orcamento.condicoesComerciais.prazoEntrega && (
            <div>
              <span className="font-bold text-slate-700">Prazo de entrega: </span>
              <span className="text-slate-900">{orcamento.condicoesComerciais.prazoEntrega}</span>
            </div>
          )}
          {orcamento.condicoesComerciais.prazoExecucaoServico && (
            <div>
              <span className="font-bold text-slate-700">Execução do serviço: </span>
              <span className="text-slate-900">
                {orcamento.condicoesComerciais.prazoExecucaoServico}
              </span>
            </div>
          )}
        </div>

        {orcamento.condicoesComerciais.garantiaProdutosServicos && (
          <div>
            <span className="font-bold text-slate-700">Garantia dos produtos e serviços: </span>
            <span className="text-slate-900">
              {orcamento.condicoesComerciais.garantiaProdutosServicos}
            </span>
          </div>
        )}
        {orcamento.condicoesComerciais.condicoesInstalacao && (
          <div>
            <span className="font-bold text-slate-700">Condições de instalação: </span>
            <span className="text-slate-900">
              {orcamento.condicoesComerciais.condicoesInstalacao}
            </span>
          </div>
        )}
        {orcamento.observacoes && (
          <div>
            <span className="font-bold text-slate-700">Observações gerais: </span>
            <span className="whitespace-pre-line text-slate-900">{orcamento.observacoes}</span>
          </div>
        )}
        {orcamento.condicoesComerciais.termosComerciais && (
          <div className="border-t border-slate-200 pt-1.5">
            <p className="font-bold text-slate-700">Termos e condições comerciais:</p>
            <p className="whitespace-pre-line text-[9.5px] leading-relaxed text-slate-700">
              {orcamento.condicoesComerciais.termosComerciais}
            </p>
          </div>
        )}
      </div>

      {/* Assinaturas */}
      <div className="grid grid-cols-2 gap-6 pt-4 text-center text-[9.5px] text-slate-600">
        <div>
          <div className="border-t border-slate-400 pt-1 font-bold text-slate-800">
            {orcamento.responsavelNome || "BR3 Tech"}
          </div>
          <span>Responsável pela emissão</span>
        </div>
        <div>
          <div className="border-t border-slate-400 pt-1 font-bold text-slate-800">
            {orcamento.clienteNome}
          </div>
          <span>De acordo / Aprovação do cliente</span>
        </div>
      </div>
    </div>
  );
}

interface OrcamentoDocumentoModalProps {
  orcamento: OrcamentoEmitido | null;
  verValoresFinanceiros: boolean;
  podeCompartilhar: boolean;
  autoImprimir?: boolean | undefined;
  onFechar: () => void;
}

export function OrcamentoDocumentoModal({
  orcamento,
  verValoresFinanceiros,
  podeCompartilhar,
  autoImprimir = false,
  onFechar,
}: OrcamentoDocumentoModalProps) {
  const [gerandoPdf, setGerandoPdf] = useState(false);
  const autoPrintFeitoRef = useRef<string | null>(null);

  useEffect(() => {
    if (!orcamento || !autoImprimir || typeof window === "undefined") {
      if (!orcamento) autoPrintFeitoRef.current = null;
      return;
    }
    if (autoPrintFeitoRef.current === orcamento.id) return;
    autoPrintFeitoRef.current = orcamento.id;

    const timer = window.setTimeout(() => {
      window.print();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [orcamento, autoImprimir]);

  if (!orcamento || typeof document === "undefined") return null;

  const docAtual = orcamento;

  function imprimirDocumento() {
    const prevColorScheme = document.documentElement.style.colorScheme;
    const prevBodyBg = document.body.style.backgroundColor;
    document.documentElement.style.colorScheme = "light";
    document.body.style.backgroundColor = "#ffffff";

    let restaurado = false;
    const restaurar = () => {
      if (restaurado) return;
      restaurado = true;
      document.documentElement.style.colorScheme = prevColorScheme;
      document.body.style.backgroundColor = prevBodyBg;
      window.removeEventListener("afterprint", restaurar);
    };

    window.addEventListener("afterprint", restaurar);
    window.print();
    setTimeout(restaurar, 3000);
  }

  async function baixarPdf() {
    setGerandoPdf(true);
    try {
      const nomeArquivo = `${docAtual.numero}.pdf`;
      const res = await gerarPdfDeElemento("orcamento-documento-impresso", nomeArquivo);
      baixarBlobComoArquivo(res.blob, nomeArquivo);
      toast.success(`PDF ${nomeArquivo} gerado com sucesso!`);
    } catch (err) {
      console.error("Erro ao gerar PDF do orçamento:", err);
      toast.error("Não foi possível gerar o PDF deste orçamento.");
    } finally {
      setGerandoPdf(false);
    }
  }

  function enviarWhatsApp() {
    const texto = gerarTextoWhatsAppOrcamento(docAtual, {
      incluirValores: verValoresFinanceiros,
    });
    const url = docAtual.clienteTelefone?.trim()
      ? linkWhatsApp(docAtual.clienteTelefone, texto)
      : `https://wa.me/?text=${encodeURIComponent(texto)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  }

  function enviarEmail() {
    const { destinatario, mailtoUrl, corpo } = gerarDadosEmailOrcamento(docAtual, {
      incluirValores: verValoresFinanceiros,
    });
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(corpo).catch(() => {});
    }
    window.location.href = mailtoUrl;
    toast.info(
      destinatario
        ? `Abrindo cliente de e-mail para ${destinatario}. Anexe o PDF gerado se desejar.`
        : "Abrindo cliente de e-mail padrão (nenhum servidor SMTP automático configurado).",
    );
  }

  return createPortal(
    <div
      id="modal-orcamento-impresso"
      role="dialog"
      aria-modal="true"
      aria-label={`Visualizar ${orcamento.numero}`}
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/80 p-3 backdrop-blur-sm sm:p-5 print:static print:inset-auto print:block print:overflow-visible print:!bg-white print:!bg-none print:p-0 print:!backdrop-blur-none"
    >
      <div className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-2xl print:max-h-none print:w-full print:max-w-none print:overflow-visible print:border-none print:!bg-white print:p-0 print:shadow-none">
        {/* Barra superior de ações (oculta na impressão) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card/95 px-4 py-3 print:hidden">
          <div>
            <h3 className="text-sm font-bold text-foreground">
              Visualização do Orçamento {orcamento.numero}
            </h3>
            <p className="text-[11px] text-muted-foreground">{orcamento.clienteNome}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5 text-xs"
              onClick={imprimirDocumento}
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Imprimir</span>
            </Button>
            <Button
              type="button"
              size="sm"
              className="gap-1.5 text-xs"
              disabled={gerandoPdf}
              onClick={baixarPdf}
            >
              {gerandoPdf ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              <span>Gerar PDF</span>
            </Button>
            {podeCompartilhar && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-1.5 text-xs"
                  onClick={enviarWhatsApp}
                >
                  <MessageCircle className="h-3.5 w-3.5 text-emerald-400" />
                  <span>WhatsApp</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-1.5 text-xs"
                  onClick={enviarEmail}
                >
                  <Mail className="h-3.5 w-3.5 text-sky-400" />
                  <span>E-mail</span>
                </Button>
              </>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onFechar}
              aria-label="Fechar visualização"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto bg-slate-100 p-3 sm:p-5 print:overflow-visible print:bg-white print:p-0">
          <OrcamentoFolhaImpressa
            orcamento={orcamento}
            verValoresFinanceiros={verValoresFinanceiros}
          />
        </div>
      </div>
    </div>,
    document.body,
  );
}
