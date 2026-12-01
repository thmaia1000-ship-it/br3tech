import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Loader2,
  Phone,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import { AssinaturaDigitalCanvas } from "@/components/AssinaturaDigitalCanvas";
import { Logo } from "@/components/Logo";
import { OrcamentoStatusBadge } from "@/components/OrcamentoStatusBadge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { dataCurta, dataHora, moeda } from "@/lib/br3";
import {
  baixarOrcamentoPdfA4,
  type AprovacaoParaPdf,
  type DadosEmpresaPdf,
  type ItemOrcamentoPdf,
  type OrcamentoParaPdf,
} from "@/lib/orcamento-pdf";
import {
  EMPRESA_BR3_FALLBACK,
  FORMAS_PAGAMENTO_COMERCIAL_LABEL,
  formatarCpfCnpj,
  type OrcamentoStatus,
} from "@/lib/orcamentos-calculos";
import { obterOrcamentoPublicoFn, responderOrcamentoPublicoFn } from "@/lib/orcamentos.functions";

export const Route = createFileRoute("/orcamento/$token")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Orçamento Comercial — BR3 Tech" },
      {
        name: "description",
        content:
          "Visualize itens, condições comerciais, baixe o PDF ou aprove seu orçamento online.",
      },
    ],
  }),
  component: PaginaOrcamentoPublico,
});

function PaginaOrcamentoPublico() {
  const { token } = Route.useParams();
  const queryClient = useQueryClient();

  const [identificacao, setIdentificacao] = useState("");
  const [documento, setDocumento] = useState("");
  const [observacoes, setObservacoes] = useState("");
  const [assinaturaDataUrl, setAssinaturaDataUrl] = useState<string | null>(null);
  const [concordou, setConcordou] = useState(false);
  const [modoRecusa, setModoRecusa] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [baixandoPdf, setBaixandoPdf] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ["orcamento-publico", token],
    queryFn: async () => {
      const res = await obterOrcamentoPublicoFn({ data: { token } });
      if (res.ok && res.orcamento && !identificacao) {
        setIdentificacao(res.orcamento.cliente_nome || "");
        if (res.orcamento.cliente_documento) {
          setDocumento(res.orcamento.cliente_documento);
        }
      }
      return res;
    },
  });

  if (isLoading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-4">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="mt-3 text-sm text-muted-foreground">Carregando orçamento seguro...</p>
      </div>
    );
  }

  if (error || !data || !data.ok || !data.orcamento) {
    const msgErro =
      data?.erro ||
      (error instanceof Error ? error.message : "Não foi possível carregar este orçamento.");
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 text-center shadow-2xl space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-destructive/15 text-destructive">
            <AlertCircle className="h-6 w-6" />
          </div>
          <h1 className="text-lg font-bold text-foreground">Acesso ao Orçamento</h1>
          <p className="text-sm text-muted-foreground">{msgErro}</p>
          <a
            href="https://wa.me/5592992365757"
            target="_blank"
            rel="noreferrer"
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500"
          >
            <Phone className="h-4 w-4" /> Falar com a BR3 Tech
          </a>
        </div>
      </div>
    );
  }

  const orc: OrcamentoParaPdf = data.orcamento;
  const empresa: DadosEmpresaPdf = data.empresa ?? EMPRESA_BR3_FALLBACK;
  const itens: ItemOrcamentoPdf[] = data.itens ?? [];
  const aprovacao: AprovacaoParaPdf | null = data.aprovacao ?? null;
  const podeResponder = Boolean(data.pode_responder);
  const motivoBloqueio = data.motivo_bloqueio;

  const baixarPdf = async () => {
    setBaixandoPdf(true);
    try {
      const res = await baixarOrcamentoPdfA4({
        orcamento: orc,
        itens,
        empresa,
        aprovacao,
      });
      toast.success(`PDF ${res.file.name} baixado!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao gerar PDF.");
    } finally {
      setBaixandoPdf(false);
    }
  };

  const enviarDecisao = async (decisao: "aprovado" | "recusado") => {
    if (identificacao.trim().length < 2) {
      toast.error("Informe seu nome completo ou identificação.");
      return;
    }
    if (decisao === "aprovado" && !concordou) {
      toast.error("Marque a confirmação de concordância com os valores e condições.");
      return;
    }

    setEnviando(true);
    try {
      await responderOrcamentoPublicoFn({
        data: {
          token,
          decisao,
          identificacao: identificacao.trim(),
          documento: documento.trim() || null,
          observacoes: observacoes.trim() || null,
          assinaturaDataUrl: decisao === "aprovado" ? assinaturaDataUrl : null,
        },
      });
      await queryClient.invalidateQueries({ queryKey: ["orcamento-publico", token] });
      toast.success(
        decisao === "aprovado"
          ? "Orçamento aprovado com sucesso! Nossa equipe já foi notificada."
          : "Resposta de recusa registrada. Nossa equipe agradece o retorno.",
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao registrar sua decisão.");
    } finally {
      setEnviando(false);
    }
  };

  const whatsappEmpresa = (empresa.whatsapp || "5592992365757").replace(/\D/g, "");

  return (
    <div className="min-h-screen px-3 py-6 sm:px-6">
      <div className="mx-auto max-w-4xl space-y-5">
        {/* Cabeçalho da Empresa */}
        <header className="rounded-2xl border border-border bg-card p-5 flex flex-wrap items-center justify-between gap-4 shadow-lg">
          <div className="space-y-1">
            <Logo size="md" />
            <div className="text-xs text-muted-foreground pt-1 space-y-0.5">
              <p className="font-semibold text-foreground">{empresa.razao_social}</p>
              <p>
                {empresa.cnpj ? `CNPJ: ${empresa.cnpj} · ` : ""}
                {empresa.telefone || "(92) 99236-5757"}
                {empresa.email ? ` · ${empresa.email}` : ""}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={baixandoPdf}
              onClick={baixarPdf}
              className="gap-1.5 text-xs font-bold"
            >
              {baixandoPdf ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5 text-primary" />
              )}
              Baixar PDF A4
            </Button>

            <a
              href={`https://wa.me/${whatsappEmpresa}?text=${encodeURIComponent(
                `Olá! Tenho uma dúvida sobre o orçamento ${orc.numero} (v${orc.versao}).`,
              )}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              <Phone className="h-3.5 w-3.5" /> Falar no WhatsApp
            </a>
          </div>
        </header>

        {/* Identificação & Validade */}
        <section className="rounded-2xl border border-border bg-card p-5 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-black rounded bg-primary/15 text-primary border border-primary/30 px-2 py-0.5">
                  {orc.numero} · v{orc.versao}
                </span>
                <OrcamentoStatusBadge
                  status={orc.status as OrcamentoStatus}
                  dataValidade={orc.data_validade}
                />
              </div>
              <h1 className="mt-2 text-xl font-bold text-foreground">{orc.titulo}</h1>
              {orc.descricao && (
                <p className="mt-1 text-sm text-muted-foreground whitespace-pre-line">
                  {orc.descricao}
                </p>
              )}
            </div>

            <div className="rounded-xl border border-border bg-background/60 p-3 text-xs space-y-1 min-w-[200px]">
              <div className="flex justify-between gap-3">
                <span className="text-muted-foreground">Emissão:</span>
                <span className="font-semibold">{dataCurta(orc.data_emissao)}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-muted-foreground">Validade:</span>
                <span className="font-bold text-primary">{dataCurta(orc.data_validade)}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-muted-foreground">Cliente:</span>
                <span className="font-semibold truncate max-w-[160px]">{orc.cliente_nome}</span>
              </div>
            </div>
          </div>

          {motivoBloqueio && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 flex items-start gap-2.5 text-xs text-amber-200">
              <Clock className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
              <span>{motivoBloqueio}</span>
            </div>
          )}
        </section>

        {/* Produtos e Serviços */}
        <section className="rounded-2xl border border-border bg-card p-5 space-y-3">
          <h2 className="text-sm font-bold flex items-center gap-2">
            <FileText className="h-4 w-4 text-primary" /> Produtos e Serviços Inclusos
          </h2>

          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-secondary/60 border-b border-border text-muted-foreground">
                  <th className="py-2.5 px-3 text-left">Item / Descrição</th>
                  <th className="py-2.5 px-3 text-right">Qtd.</th>
                  <th className="py-2.5 px-3 text-right">Unitário</th>
                  <th className="py-2.5 px-3 text-right">Desc.</th>
                  <th className="py-2.5 px-3 text-right">Subtotal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {itens.map((it, idx) => (
                  <tr key={`${it.nome}-${idx}`}>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded bg-secondary px-1.5 py-0.5 text-[10px] font-bold uppercase text-muted-foreground">
                          {it.tipo === "produto" ? "Produto" : "Serviço"}
                        </span>
                        <span className="font-bold text-foreground">{it.nome}</span>
                      </div>
                      {it.descricao && (
                        <p className="text-[11px] text-muted-foreground mt-0.5">{it.descricao}</p>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono whitespace-nowrap">
                      {it.quantidade} {it.unidade || "UN"}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono whitespace-nowrap">
                      {moeda(it.valor_unitario)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-rose-400 whitespace-nowrap">
                      {Number(it.desconto) > 0 ? `-${moeda(it.desconto)}` : "—"}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold text-primary whitespace-nowrap">
                      {moeda(it.valor_total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Totais e Condições */}
          <div className="grid gap-4 sm:grid-cols-2 pt-2">
            <div className="rounded-xl border border-border bg-background/50 p-4 space-y-1.5 text-xs">
              <p className="font-bold text-foreground mb-1">Condições Comerciais</p>
              <p>
                <span className="text-muted-foreground">Pagamento:</span>{" "}
                <strong>{FORMAS_PAGAMENTO_COMERCIAL_LABEL[orc.forma_pagamento]}</strong>
                {orc.numero_parcelas > 1
                  ? ` (${orc.numero_parcelas}x de ${moeda(orc.valor_parcela)})`
                  : ""}
              </p>
              {orc.prazo_entrega && (
                <p>
                  <span className="text-muted-foreground">Prazo de entrega:</span>{" "}
                  {orc.prazo_entrega}
                </p>
              )}
              {orc.prazo_execucao && (
                <p>
                  <span className="text-muted-foreground">Prazo de execução:</span>{" "}
                  {orc.prazo_execucao}
                </p>
              )}
              {orc.garantia && (
                <p>
                  <span className="text-muted-foreground">Garantia:</span> {orc.garantia}
                </p>
              )}
              {orc.condicoes_instalacao && (
                <p>
                  <span className="text-muted-foreground">Instalação:</span>{" "}
                  {orc.condicoes_instalacao}
                </p>
              )}
              {orc.observacoes_gerais && (
                <p className="pt-1 border-t border-border/50 text-muted-foreground whitespace-pre-line">
                  {orc.observacoes_gerais}
                </p>
              )}
            </div>

            <div className="rounded-xl border border-primary/35 bg-primary/5 p-4 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Subtotal produtos:</span>
                <span className="font-mono">{moeda(orc.subtotal_produtos)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Subtotal serviços:</span>
                <span className="font-mono">{moeda(orc.subtotal_servicos)}</span>
              </div>
              {Number(orc.desconto_itens) > 0 && (
                <div className="flex justify-between text-rose-400">
                  <span>Descontos nos itens:</span>
                  <span className="font-mono">- {moeda(orc.desconto_itens)}</span>
                </div>
              )}
              {Number(orc.desconto_geral_calculado) > 0 && (
                <div className="flex justify-between text-rose-400">
                  <span>Desconto geral:</span>
                  <span className="font-mono">- {moeda(orc.desconto_geral_calculado)}</span>
                </div>
              )}
              {Number(orc.taxas_adicionais) + Number(orc.frete) + Number(orc.valor_instalacao) >
                0 && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Taxas / Frete / Instalação:</span>
                  <span className="font-mono">
                    +{" "}
                    {moeda(
                      Number(orc.taxas_adicionais) +
                        Number(orc.frete) +
                        Number(orc.valor_instalacao),
                    )}
                  </span>
                </div>
              )}
              <div className="border-t border-border pt-2 flex items-baseline justify-between">
                <span className="text-sm font-bold">Total Final:</span>
                <span className="font-mono text-2xl font-black text-primary">
                  {moeda(orc.valor_total)}
                </span>
              </div>
              {Number(orc.valor_entrada) > 0 && (
                <p className="text-[11px] text-muted-foreground">
                  Entrada de {moeda(orc.valor_entrada)} + Saldo de {moeda(orc.saldo_restante)}
                </p>
              )}
            </div>
          </div>

          {orc.termos_condicoes && (
            <div className="rounded-xl border border-border bg-background/40 p-3.5 text-[11px] text-muted-foreground whitespace-pre-line">
              <strong className="text-foreground block mb-1">Termos e Condições Comerciais</strong>
              {orc.termos_condicoes}
            </div>
          )}
        </section>

        {/* Área de Aprovação / Recusa ou Comprovante */}
        {aprovacao ? (
          <section
            className={`rounded-2xl border-2 p-6 space-y-3 ${
              aprovacao.decisao === "aprovado"
                ? "border-emerald-500/40 bg-emerald-500/10"
                : "border-red-500/40 bg-red-500/10"
            }`}
          >
            <div className="flex items-center gap-2.5">
              {aprovacao.decisao === "aprovado" ? (
                <CheckCircle2 className="h-6 w-6 text-emerald-400" />
              ) : (
                <XCircle className="h-6 w-6 text-red-400" />
              )}
              <div>
                <h2 className="text-base font-bold text-foreground">
                  {aprovacao.decisao === "aprovado" ? "Orçamento Aprovado!" : "Orçamento Recusado"}
                </h2>
                <p className="text-xs text-muted-foreground">
                  Registrado em {dataHora(aprovacao.registrado_em)} · Versão aprovada/avaliada: v
                  {aprovacao.versao_orcamento}
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-border bg-card p-4 text-xs space-y-1.5">
              <p>
                <span className="text-muted-foreground">Identificação:</span>{" "}
                <strong>{aprovacao.cliente_identificacao}</strong>
                {aprovacao.cliente_documento ? ` (${aprovacao.cliente_documento})` : ""}
              </p>
              {aprovacao.assinatura_data_url && (
                <div className="pt-2">
                  <img
                    src={aprovacao.assinatura_data_url}
                    alt="Assinatura digital"
                    className="max-h-20 rounded bg-white p-1.5 border border-border"
                  />
                </div>
              )}
            </div>
          </section>
        ) : podeResponder ? (
          <section className="rounded-2xl border-2 border-primary/40 bg-card p-5 sm:p-6 space-y-4 shadow-xl">
            <div className="flex items-center gap-2 border-b border-border pb-3">
              <ShieldCheck className="h-5 w-5 text-primary" />
              <div>
                <h2 className="text-base font-bold text-foreground">
                  Aprovação Online do Orçamento (v{orc.versao})
                </h2>
                <p className="text-xs text-muted-foreground">
                  Confirme seus dados abaixo para aprovar ou recusar esta proposta.
                </p>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 text-xs">
              <div className="grid gap-1.5">
                <Label htmlFor="pub-ident">Seu Nome Completo / Identificação *</Label>
                <Input
                  id="pub-ident"
                  value={identificacao}
                  onChange={(e) => setIdentificacao(e.target.value)}
                  placeholder="Informe seu nome completo"
                  required
                />
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="pub-doc">CPF ou CNPJ (Opcional)</Label>
                <Input
                  id="pub-doc"
                  value={documento}
                  onChange={(e) => setDocumento(formatarCpfCnpj(e.target.value))}
                  placeholder="000.000.000-00"
                  maxLength={18}
                />
              </div>

              <div className="grid gap-1.5 sm:col-span-2">
                <Label htmlFor="pub-obs">Observações (Opcional)</Label>
                <Textarea
                  id="pub-obs"
                  rows={2}
                  value={observacoes}
                  onChange={(e) => setObservacoes(e.target.value)}
                  placeholder="Alguma observação sobre prazo, pagamento ou entrega?"
                />
              </div>
            </div>

            {!modoRecusa && (
              <>
                <div className="space-y-1.5">
                  <Label className="text-xs">Assinatura na Tela (Opcional)</Label>
                  <AssinaturaDigitalCanvas onAssinaturaAlterada={setAssinaturaDataUrl} />
                </div>

                <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                  <Checkbox
                    checked={concordou}
                    onCheckedChange={(v) => setConcordou(Boolean(v))}
                    className="mt-0.5"
                  />
                  <span className="text-muted-foreground leading-relaxed">
                    Li e concordo com os itens, valores ({moeda(orc.valor_total)}) e condições
                    comerciais da versão <strong>v{orc.versao}</strong> deste orçamento.
                  </span>
                </label>
              </>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border">
              {!modoRecusa ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={enviando}
                    onClick={() => setModoRecusa(true)}
                    className="gap-1.5 text-xs text-red-400 border-red-500/35"
                  >
                    <XCircle className="h-4 w-4" /> Recusar Orçamento
                  </Button>

                  <Button
                    type="button"
                    disabled={enviando}
                    onClick={() => enviarDecisao("aprovado")}
                    className="gap-2 font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-600/20"
                  >
                    {enviando ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    Aprovar Orçamento ({moeda(orc.valor_total)})
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={enviando}
                    onClick={() => setModoRecusa(false)}
                    className="text-xs"
                  >
                    Voltar para Aprovação
                  </Button>

                  <Button
                    type="button"
                    disabled={enviando}
                    onClick={() => enviarDecisao("recusado")}
                    variant="destructive"
                    className="gap-2 font-bold"
                  >
                    {enviando ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <XCircle className="h-4 w-4" />
                    )}
                    Confirmar Recusa do Orçamento
                  </Button>
                </>
              )}
            </div>
          </section>
        ) : null}

        <footer className="text-center text-xs text-muted-foreground pb-6">
          <p>{empresa.rodape_padrao || `${empresa.nome_fantasia} — Manaus/AM`}</p>
        </footer>
      </div>
    </div>
  );
}
