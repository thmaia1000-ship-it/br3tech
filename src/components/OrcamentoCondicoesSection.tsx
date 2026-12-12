import {
  Banknote,
  Building,
  CalendarClock,
  CheckCircle2,
  Clock,
  CreditCard,
  FileText,
  Minus,
  Plus,
  ShieldCheck,
  Sparkles,
  Wallet,
  Wrench,
  Zap,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { moeda } from "@/lib/br3";
import {
  CONDICOES_INSTALACAO_SUGESTOES,
  FORMAS_PAGAMENTO_SUGESTOES,
  GARANTIAS_SUGESTOES,
  MEIOS_PAGAMENTO_ORCAMENTO,
  PRAZOS_ENTREGA_SUGESTOES,
  PRAZOS_EXECUCAO_SUGESTOES,
  TERMO_COMERCIAL_PADRAO,
  type CondicoesComerciaisOrcamento,
  type MeioPagamentoOrcamento,
} from "@/lib/orcamentos";

interface OrcamentoCondicoesSectionProps {
  condicoes: CondicoesComerciaisOrcamento;
  quantidadeParcelas: number;
  valorParcela: number;
  saldoRestante: number;
  valorInstalacao: number;
  observacoes: string;
  onChangeCondicoes: (novas: CondicoesComerciaisOrcamento) => void;
  onChangeQuantidadeParcelas: (parcelas: number) => void;
  onChangeObservacoes: (texto: string) => void;
}

const ATALHOS_PARCELAS = [1, 2, 3, 6, 10, 12] as const;

const ROTULOS_ATALHO_GARANTIA = [
  "90 dias (padrão legal)",
  "6 meses peças / 90d serviço",
  "12 meses fabricante / 90d serviço",
  "Sem garantia adicional",
] as const;

const ROTULOS_ATALHO_INSTALACAO = [
  "Em bancada com testes",
  "No local do cliente",
  "Não se aplica (balcão)",
] as const;

const ICONES_MEIO_PAGAMENTO: Record<MeioPagamentoOrcamento, typeof Zap> = {
  pix: Zap,
  dinheiro: Banknote,
  cartao: CreditCard,
  boleto: FileText,
  transferencia: Building,
};

export function OrcamentoCondicoesSection({
  condicoes,
  quantidadeParcelas,
  valorParcela,
  saldoRestante,
  valorInstalacao,
  observacoes,
  onChangeCondicoes,
  onChangeQuantidadeParcelas,
  onChangeObservacoes,
}: OrcamentoCondicoesSectionProps) {
  function atualizarCampo<K extends keyof CondicoesComerciaisOrcamento>(
    campo: K,
    valor: CondicoesComerciaisOrcamento[K],
  ) {
    onChangeCondicoes({ ...condicoes, [campo]: valor });
  }

  function selecionarFormaPreset(forma: string) {
    atualizarCampo("formaPagamento", forma);
    if (forma === "À vista" || forma === "Na entrega / retirada") {
      onChangeQuantidadeParcelas(1);
    } else if (
      (forma === "Parcelado" || forma === "Entrada + saldo parcelado") &&
      quantidadeParcelas < 2
    ) {
      onChangeQuantidadeParcelas(2);
    }
  }

  function alternarMeioPagamento(meioId: MeioPagamentoOrcamento) {
    const jaAtivo = condicoes.meiosPagamento.includes(meioId);
    const proximos = jaAtivo
      ? condicoes.meiosPagamento.filter((m) => m !== meioId)
      : [...condicoes.meiosPagamento, meioId];
    atualizarCampo("meiosPagamento", proximos);
  }

  function alterarParcelas(valor: number) {
    const clamped = Math.min(36, Math.max(1, Math.trunc(valor || 1)));
    onChangeQuantidadeParcelas(clamped);
  }

  return (
    <section
      aria-label="Condições comerciais, prazos e garantias"
      className="rounded-2xl border border-border/70 bg-card/85 p-5 shadow-sm backdrop-blur-xl sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/60 pb-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-primary">
            <FileText className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-foreground">
              Condições Comerciais, Prazos e Garantias
            </h2>
            <p className="text-xs text-muted-foreground">
              Configure formas e meios de pagamento, parcelamento, prazos, garantia, instalação,
              observações gerais e termos comerciais.
            </p>
          </div>
        </div>

        <span className="rounded-full border border-border/70 bg-secondary/45 px-2.5 py-1 text-[11px] font-semibold text-foreground">
          {condicoes.meiosPagamento.length}{" "}
          {condicoes.meiosPagamento.length === 1 ? "meio aceito" : "meios aceitos"}
        </span>
      </div>

      <div className="mt-5 space-y-6">
        {/* Bloco 1: Forma de pagamento, meios aceitos e parcelas */}
        <div className="space-y-4 rounded-xl border border-border/60 bg-secondary/20 p-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Forma de pagamento */}
            <div className="grid gap-1.5 lg:col-span-7">
              <Label htmlFor="forma-pagamento" className="flex items-center gap-1.5">
                <Wallet className="h-3.5 w-3.5 text-primary" />
                <span>Forma de pagamento *</span>
              </Label>
              <Input
                id="forma-pagamento"
                value={condicoes.formaPagamento}
                onChange={(e) => atualizarCampo("formaPagamento", e.target.value)}
                placeholder="Ex.: À vista, Entrada + saldo parcelado, 30/60 dias..."
                maxLength={120}
                required
              />
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[11px] text-muted-foreground">Opções rápidas:</span>
                {FORMAS_PAGAMENTO_SUGESTOES.map((forma) => {
                  const ativo =
                    condicoes.formaPagamento.trim().toLowerCase() === forma.toLowerCase();
                  return (
                    <button
                      key={forma}
                      type="button"
                      onClick={() => selecionarFormaPreset(forma)}
                      className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                        ativo
                          ? "bg-primary text-primary-foreground"
                          : "border border-border/70 bg-secondary/40 text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {forma}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Número de parcelas (sincronizado em tempo real com Valores do Orçamento) */}
            <div className="grid gap-1.5 lg:col-span-5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="condicoes-parcelas" className="flex items-center gap-1.5">
                  <CreditCard className="h-3.5 w-3.5 text-primary" />
                  <span>Número de parcelas</span>
                </Label>
                <span className="font-mono text-[11px] font-bold text-primary">
                  {saldoRestante <= 0
                    ? "Quitado na entrada"
                    : `${quantidadeParcelas}x de ${moeda(valorParcela)}`}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-10 w-9 shrink-0"
                  disabled={quantidadeParcelas <= 1}
                  onClick={() => alterarParcelas(quantidadeParcelas - 1)}
                  aria-label="Reduzir número de parcelas"
                >
                  <Minus className="h-3.5 w-3.5" />
                </Button>
                <Input
                  id="condicoes-parcelas"
                  type="number"
                  min="1"
                  max="36"
                  step="1"
                  value={quantidadeParcelas}
                  onChange={(e) => alterarParcelas(Number(e.target.value) || 1)}
                  className="text-center font-mono font-semibold"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-10 w-9 shrink-0"
                  disabled={quantidadeParcelas >= 36}
                  onClick={() => alterarParcelas(quantidadeParcelas + 1)}
                  aria-label="Aumentar número de parcelas"
                >
                  <Plus className="h-3.5 w-3.5" />
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                {ATALHOS_PARCELAS.map((qtd) => (
                  <button
                    key={qtd}
                    type="button"
                    onClick={() => alterarParcelas(qtd)}
                    className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                      quantidadeParcelas === qtd
                        ? "bg-primary text-primary-foreground"
                        : "border border-border/70 bg-secondary/40 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {qtd}x
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Meios de pagamento aceitos: Pix, dinheiro, cartão, boleto ou transferência */}
          <div className="space-y-2 border-t border-border/50 pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <Label className="text-xs font-semibold text-foreground">
                  Pagamento via (selecione uma ou mais modalidades aceitas) *
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  Escolha entre Pix, dinheiro, cartão, boleto ou transferência bancária.
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    atualizarCampo(
                      "meiosPagamento",
                      MEIOS_PAGAMENTO_ORCAMENTO.map((m) => m.id),
                    )
                  }
                  className="rounded-md border border-border/70 bg-secondary/40 px-2 py-0.5 text-[11px] font-semibold text-muted-foreground transition-colors hover:text-foreground"
                >
                  Selecionar todos
                </button>
                <button
                  type="button"
                  onClick={() => atualizarCampo("meiosPagamento", ["pix"])}
                  className="rounded-md border border-border/70 bg-secondary/40 px-2 py-0.5 text-[11px] font-semibold text-muted-foreground transition-colors hover:text-foreground"
                >
                  Somente Pix
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
              {MEIOS_PAGAMENTO_ORCAMENTO.map((meio) => {
                const Icone = ICONES_MEIO_PAGAMENTO[meio.id];
                const ativo = condicoes.meiosPagamento.includes(meio.id);
                return (
                  <button
                    key={meio.id}
                    type="button"
                    aria-pressed={ativo}
                    onClick={() => alternarMeioPagamento(meio.id)}
                    className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-all ${
                      ativo
                        ? "border-primary bg-primary/15 text-foreground ring-1 ring-primary shadow-sm"
                        : "border-border/70 bg-card/70 text-muted-foreground hover:border-border hover:bg-secondary/50 hover:text-foreground"
                    }`}
                  >
                    <div className="flex w-full items-center justify-between">
                      <Icone className={`h-4 w-4 ${ativo ? "text-primary" : ""}`} />
                      {ativo && <CheckCircle2 className="h-3.5 w-3.5 text-primary" />}
                    </div>
                    <span className="text-xs font-bold">{meio.label}</span>
                    <span className="text-[10px] leading-tight text-muted-foreground">
                      {meio.descricaoCurta}
                    </span>
                  </button>
                );
              })}
            </div>

            {condicoes.meiosPagamento.length === 0 && (
              <p className="text-[11px] font-medium text-destructive">
                Selecione ao menos um meio de pagamento aceito para salvar o orçamento.
              </p>
            )}
          </div>
        </div>

        {/* Bloco 2: Prazos */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {/* Prazo de entrega */}
          <div className="grid gap-1.5">
            <Label htmlFor="prazo-entrega" className="flex items-center gap-1.5">
              <CalendarClock className="h-3.5 w-3.5 text-primary" />
              <span>Prazo de entrega</span>
            </Label>
            <Input
              id="prazo-entrega"
              value={condicoes.prazoEntrega}
              onChange={(e) => atualizarCampo("prazoEntrega", e.target.value)}
              placeholder="Ex.: Imediato, 3 dias úteis, sob encomenda..."
              maxLength={140}
            />
            <div className="flex flex-wrap items-center gap-1 pt-0.5">
              {PRAZOS_ENTREGA_SUGESTOES.map((sugestao) => (
                <button
                  key={sugestao}
                  type="button"
                  onClick={() => atualizarCampo("prazoEntrega", sugestao)}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
                    condicoes.prazoEntrega === sugestao
                      ? "bg-primary text-primary-foreground"
                      : "border border-border/70 bg-secondary/40 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {sugestao}
                </button>
              ))}
            </div>
          </div>

          {/* Prazo de execução do serviço */}
          <div className="grid gap-1.5">
            <Label htmlFor="prazo-execucao" className="flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-primary" />
              <span>Prazo de execução do serviço</span>
            </Label>
            <Input
              id="prazo-execucao"
              value={condicoes.prazoExecucaoServico}
              onChange={(e) => atualizarCampo("prazoExecucaoServico", e.target.value)}
              placeholder="Ex.: No mesmo dia, 1 a 2 dias úteis..."
              maxLength={140}
            />
            <div className="flex flex-wrap items-center gap-1 pt-0.5">
              {PRAZOS_EXECUCAO_SUGESTOES.map((sugestao) => (
                <button
                  key={sugestao}
                  type="button"
                  onClick={() => atualizarCampo("prazoExecucaoServico", sugestao)}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
                    condicoes.prazoExecucaoServico === sugestao
                      ? "bg-primary text-primary-foreground"
                      : "border border-border/70 bg-secondary/40 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {sugestao}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Bloco 3: Garantia e Condições de instalação */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Garantia dos produtos e serviços */}
          <div className="grid gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="garantia-produtos-servicos" className="flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                <span>Garantia dos produtos e serviços</span>
              </Label>
              <span className="text-[11px] text-muted-foreground">
                {condicoes.garantiaProdutosServicos.length}/400
              </span>
            </div>
            <Textarea
              id="garantia-produtos-servicos"
              rows={3}
              value={condicoes.garantiaProdutosServicos}
              onChange={(e) => atualizarCampo("garantiaProdutosServicos", e.target.value)}
              placeholder="Descreva prazos e cobertura de garantia para peças e mão de obra..."
              maxLength={400}
            />
            <div className="flex flex-wrap items-center gap-1 pt-0.5">
              {GARANTIAS_SUGESTOES.map((texto, idx) => (
                <button
                  key={texto}
                  type="button"
                  onClick={() => atualizarCampo("garantiaProdutosServicos", texto)}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
                    condicoes.garantiaProdutosServicos === texto
                      ? "bg-primary text-primary-foreground"
                      : "border border-border/70 bg-secondary/40 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {ROTULOS_ATALHO_GARANTIA[idx]}
                </button>
              ))}
            </div>
          </div>

          {/* Condições de instalação */}
          <div className="grid gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label htmlFor="condicoes-instalacao" className="flex items-center gap-1.5">
                <Wrench className="h-3.5 w-3.5 text-primary" />
                <span>Condições de instalação</span>
              </Label>
              <span className="text-[11px] font-medium text-muted-foreground">
                {valorInstalacao > 0
                  ? `Valor configurado: ${moeda(valorInstalacao)}`
                  : "Sem taxa extra configurada"}
              </span>
            </div>
            <Textarea
              id="condicoes-instalacao"
              rows={3}
              value={condicoes.condicoesInstalacao}
              onChange={(e) => atualizarCampo("condicoesInstalacao", e.target.value)}
              placeholder="Requisitos do local, agendamento, testes inclusos ou retirada em bancada..."
              maxLength={600}
            />
            <div className="flex flex-wrap items-center gap-1 pt-0.5">
              {CONDICOES_INSTALACAO_SUGESTOES.map((texto, idx) => (
                <button
                  key={texto}
                  type="button"
                  onClick={() => atualizarCampo("condicoesInstalacao", texto)}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
                    condicoes.condicoesInstalacao === texto
                      ? "bg-primary text-primary-foreground"
                      : "border border-border/70 bg-secondary/40 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {ROTULOS_ATALHO_INSTALACAO[idx]}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Bloco 4: Observações gerais e Termos e condições comerciais */}
        <div className="grid grid-cols-1 gap-4">
          {/* Observações gerais */}
          <div className="grid gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="observacoes-gerais">Observações gerais</Label>
              <span className="text-[11px] text-muted-foreground">{observacoes.length}/1500</span>
            </div>
            <Textarea
              id="observacoes-gerais"
              rows={3}
              value={observacoes}
              onChange={(e) => onChangeObservacoes(e.target.value)}
              placeholder="Informações complementares, acessórios inclusos, orientações ao cliente ou detalhes operacionais..."
              maxLength={1500}
            />
          </div>

          {/* Termos e condições comerciais */}
          <div className="grid gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label htmlFor="termos-comerciais" className="flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-primary" />
                <span>Termos e condições comerciais</span>
              </Label>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-muted-foreground">
                  {condicoes.termosComerciais.length}/2500
                </span>
                <button
                  type="button"
                  onClick={() => atualizarCampo("termosComerciais", TERMO_COMERCIAL_PADRAO)}
                  className="rounded-md border border-primary/40 bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary transition-colors hover:bg-primary/20"
                >
                  Aplicar termo padrão BR3 Tech
                </button>
                {condicoes.termosComerciais.trim().length > 0 && (
                  <button
                    type="button"
                    onClick={() => atualizarCampo("termosComerciais", "")}
                    className="rounded-md border border-border/70 bg-secondary/40 px-2 py-0.5 text-[11px] text-muted-foreground transition-colors hover:text-foreground"
                  >
                    Limpar
                  </button>
                )}
              </div>
            </div>
            <Textarea
              id="termos-comerciais"
              rows={4}
              value={condicoes.termosComerciais}
              onChange={(e) => atualizarCampo("termosComerciais", e.target.value)}
              placeholder="Cláusulas comerciais, política de reserva de estoque, validade dos valores, cancelamento e faturamento..."
              maxLength={2500}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
