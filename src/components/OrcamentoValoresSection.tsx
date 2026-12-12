import {
  Banknote,
  Calculator,
  CreditCard,
  Minus,
  Percent,
  Plus,
  Tag,
  Truck,
  Wallet,
  Wrench,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { moeda } from "@/lib/br3";
import {
  arredondarMoeda,
  type ResumoValoresOrcamento,
  type TipoDescontoGeral,
  type ValoresOrcamentoForm,
} from "@/lib/orcamentos";

interface OrcamentoValoresSectionProps {
  valores: ValoresOrcamentoForm;
  resumo: ResumoValoresOrcamento;
  onChange: (novosValores: ValoresOrcamentoForm) => void;
}

const ATALHOS_DESCONTO_PCT = [0, 5, 10, 15] as const;

export function OrcamentoValoresSection({
  valores,
  resumo,
  onChange,
}: OrcamentoValoresSectionProps) {
  function atualizarCampo<K extends keyof ValoresOrcamentoForm>(
    campo: K,
    valor: ValoresOrcamentoForm[K],
  ) {
    onChange({ ...valores, [campo]: valor });
  }

  function alternarTipoDesconto(novoTipo: TipoDescontoGeral) {
    if (novoTipo === valores.descontoGeralTipo) return;
    if (novoTipo === "percentual") {
      const pctEquivalente =
        resumo.subtotalAposDescontosIndividuais > 0
          ? arredondarMoeda(
              Math.min(
                100,
                (resumo.descontoGeralAplicado / resumo.subtotalAposDescontosIndividuais) * 100,
              ),
            )
          : 0;
      onChange({
        ...valores,
        descontoGeralTipo: "percentual",
        descontoGeralValor: pctEquivalente,
      });
      return;
    }

    onChange({
      ...valores,
      descontoGeralTipo: "valor",
      descontoGeralValor: resumo.descontoGeralAplicado,
    });
  }

  const descontoExcedeLimite =
    valores.descontoGeralTipo === "percentual"
      ? valores.descontoGeralValor > 100
      : valores.descontoGeralValor > resumo.subtotalAposDescontosIndividuais;

  const entradaExcedeTotal = valores.valorEntrada > resumo.valorTotalFinal;

  return (
    <section
      aria-label="Valores do orçamento"
      className="rounded-2xl border border-border/70 bg-card/85 p-5 shadow-sm backdrop-blur-xl sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/60 pb-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-primary">
            <Calculator className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-foreground">Valores do Orçamento</h2>
            <p className="text-xs text-muted-foreground">
              Cálculo automático em tempo real de subtotais, descontos, acréscimos, entrada e
              parcelamento.
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-primary/30 bg-primary/10 px-3 py-1.5 text-right">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Valor total final
          </p>
          <p className="font-mono text-base font-extrabold text-primary">
            {moeda(resumo.valorTotalFinal)}
          </p>
        </div>
      </div>

      {/* Subtotais automáticos + Descontos individuais */}
      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border/60 bg-secondary/35 p-3.5">
          <p className="text-[11px] font-medium text-muted-foreground">Subtotal de produtos</p>
          <p className="mt-1 font-mono text-base font-bold text-foreground">
            {moeda(resumo.subtotalProdutos)}
          </p>
          {resumo.subtotalProdutos !== resumo.subtotalProdutosLiquido && (
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Líquido: {moeda(resumo.subtotalProdutosLiquido)}
            </p>
          )}
        </div>

        <div className="rounded-xl border border-border/60 bg-secondary/35 p-3.5">
          <p className="text-[11px] font-medium text-muted-foreground">Subtotal de serviços</p>
          <p className="mt-1 font-mono text-base font-bold text-foreground">
            {moeda(resumo.subtotalServicos)}
          </p>
          {resumo.subtotalServicos !== resumo.subtotalServicosLiquido && (
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Líquido: {moeda(resumo.subtotalServicosLiquido)}
            </p>
          )}
        </div>

        <div className="rounded-xl border border-border/60 bg-secondary/35 p-3.5">
          <p className="text-[11px] font-medium text-muted-foreground">Descontos individuais</p>
          <p className="mt-1 font-mono text-base font-bold text-amber-300">
            {resumo.descontosIndividuais > 0 ? `− ${moeda(resumo.descontosIndividuais)}` : moeda(0)}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            Base líquida: {moeda(resumo.subtotalAposDescontosIndividuais)}
          </p>
        </div>
      </div>

      {/* Desconto geral (R$ ou %) + Taxas, Frete e Instalação */}
      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-12">
        {/* Desconto geral em reais ou percentual */}
        <div className="grid gap-1.5 sm:col-span-2 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label htmlFor="desconto-geral-valor" className="flex items-center gap-1.5">
              <Tag className="h-3.5 w-3.5 text-primary" />
              <span>Desconto geral</span>
            </Label>

            <div className="inline-flex rounded-lg border border-input bg-background p-0.5">
              <button
                type="button"
                onClick={() => alternarTipoDesconto("valor")}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  valores.descontoGeralTipo === "valor"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Banknote className="h-3 w-3" />
                <span>Reais (R$)</span>
              </button>
              <button
                type="button"
                onClick={() => alternarTipoDesconto("percentual")}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  valores.descontoGeralTipo === "percentual"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Percent className="h-3 w-3" />
                <span>Percentual (%)</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Input
              id="desconto-geral-valor"
              type="number"
              step="0.01"
              min="0"
              max={valores.descontoGeralTipo === "percentual" ? "100" : undefined}
              value={valores.descontoGeralValor}
              onChange={(e) =>
                atualizarCampo("descontoGeralValor", Math.max(0, Number(e.target.value) || 0))
              }
            />
            <div className="shrink-0 rounded-md border border-border/70 bg-secondary/50 px-3 py-2 font-mono text-xs font-semibold text-amber-300">
              − {moeda(resumo.descontoGeralAplicado)}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {valores.descontoGeralTipo === "percentual" ? (
              ATALHOS_DESCONTO_PCT.map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => atualizarCampo("descontoGeralValor", pct)}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                    valores.descontoGeralValor === pct
                      ? "bg-primary text-primary-foreground"
                      : "border border-border/70 bg-secondary/40 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {pct}%
                </button>
              ))
            ) : (
              <button
                type="button"
                onClick={() => atualizarCampo("descontoGeralValor", 0)}
                className="rounded-md border border-border/70 bg-secondary/40 px-2 py-0.5 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
              >
                Zerar desconto
              </button>
            )}
            {descontoExcedeLimite && (
              <span className="text-[11px] text-amber-400">
                {valores.descontoGeralTipo === "percentual"
                  ? "Máximo permitido: 100%."
                  : `Limitado à base de ${moeda(resumo.subtotalAposDescontosIndividuais)}.`}
              </span>
            )}
          </div>
        </div>

        {/* Taxas adicionais */}
        <div className="grid gap-1.5 lg:col-span-2">
          <Label htmlFor="taxas-adicionais" className="flex items-center gap-1.5">
            <Banknote className="h-3.5 w-3.5 text-primary" />
            <span>Taxas adicionais (R$)</span>
          </Label>
          <Input
            id="taxas-adicionais"
            type="number"
            step="0.01"
            min="0"
            value={valores.taxasAdicionais}
            onChange={(e) =>
              atualizarCampo("taxasAdicionais", Math.max(0, Number(e.target.value) || 0))
            }
          />
        </div>

        {/* Frete ou deslocamento */}
        <div className="grid gap-1.5 lg:col-span-2">
          <Label htmlFor="frete-deslocamento" className="flex items-center gap-1.5">
            <Truck className="h-3.5 w-3.5 text-primary" />
            <span>Frete / deslocamento</span>
          </Label>
          <Input
            id="frete-deslocamento"
            type="number"
            step="0.01"
            min="0"
            value={valores.freteDeslocamento}
            onChange={(e) =>
              atualizarCampo("freteDeslocamento", Math.max(0, Number(e.target.value) || 0))
            }
          />
        </div>

        {/* Valor de instalação */}
        <div className="grid gap-1.5 lg:col-span-2">
          <Label htmlFor="valor-instalacao" className="flex items-center gap-1.5">
            <Wrench className="h-3.5 w-3.5 text-primary" />
            <span>Instalação (R$)</span>
          </Label>
          <Input
            id="valor-instalacao"
            type="number"
            step="0.01"
            min="0"
            value={valores.valorInstalacao}
            onChange={(e) =>
              atualizarCampo("valorInstalacao", Math.max(0, Number(e.target.value) || 0))
            }
          />
        </div>
      </div>

      {/* Entrada, Saldo Restante e Parcelas */}
      <div className="mt-5 grid grid-cols-1 gap-4 border-t border-border/60 pt-5 sm:grid-cols-2 lg:grid-cols-12">
        {/* Valor de entrada */}
        <div className="grid gap-1.5 lg:col-span-4">
          <Label htmlFor="valor-entrada" className="flex items-center gap-1.5">
            <Wallet className="h-3.5 w-3.5 text-primary" />
            <span>Valor de entrada (R$)</span>
          </Label>
          <Input
            id="valor-entrada"
            type="number"
            step="0.01"
            min="0"
            value={valores.valorEntrada}
            onChange={(e) =>
              atualizarCampo("valorEntrada", Math.max(0, Number(e.target.value) || 0))
            }
          />
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { label: "Sem entrada", val: 0 },
              { label: "30%", val: arredondarMoeda(resumo.valorTotalFinal * 0.3) },
              { label: "50%", val: arredondarMoeda(resumo.valorTotalFinal * 0.5) },
            ].map((atalho) => (
              <button
                key={atalho.label}
                type="button"
                onClick={() => atualizarCampo("valorEntrada", atalho.val)}
                className="rounded-md border border-border/70 bg-secondary/40 px-2 py-0.5 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
              >
                {atalho.label}
              </button>
            ))}
          </div>
          {entradaExcedeTotal && (
            <p className="text-[11px] text-amber-400">
              Entrada limitada ao valor total final ({moeda(resumo.valorTotalFinal)}).
            </p>
          )}
        </div>

        {/* Quantidade de parcelas */}
        <div className="grid gap-1.5 lg:col-span-3">
          <Label htmlFor="quantidade-parcelas" className="flex items-center gap-1.5">
            <CreditCard className="h-3.5 w-3.5 text-primary" />
            <span>Parcelas do saldo</span>
          </Label>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-10 w-9 shrink-0"
              disabled={valores.quantidadeParcelas <= 1}
              onClick={() =>
                atualizarCampo("quantidadeParcelas", Math.max(1, valores.quantidadeParcelas - 1))
              }
              aria-label="Reduzir número de parcelas"
            >
              <Minus className="h-3.5 w-3.5" />
            </Button>
            <Input
              id="quantidade-parcelas"
              type="number"
              min="1"
              max="36"
              step="1"
              value={valores.quantidadeParcelas}
              onChange={(e) => {
                const n = Math.trunc(Number(e.target.value) || 1);
                atualizarCampo("quantidadeParcelas", Math.min(36, Math.max(1, n)));
              }}
              className="text-center font-semibold"
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-10 w-9 shrink-0"
              disabled={valores.quantidadeParcelas >= 36}
              onClick={() =>
                atualizarCampo("quantidadeParcelas", Math.min(36, valores.quantidadeParcelas + 1))
              }
              aria-label="Aumentar número de parcelas"
            >
              <Plus className="h-3.5 w-3.5" />
            </Button>
          </div>
          <p className="text-[11px] text-muted-foreground">De 1x até 36x sobre o saldo restante.</p>
        </div>

        {/* Saldo restante e Valor das parcelas em tempo real */}
        <div className="grid grid-cols-1 gap-3 sm:col-span-2 sm:grid-cols-2 lg:col-span-5">
          <div className="rounded-xl border border-border/70 bg-secondary/35 p-3.5">
            <p className="text-[11px] font-medium text-muted-foreground">Saldo restante</p>
            <p className="mt-1 font-mono text-lg font-extrabold text-foreground">
              {moeda(resumo.saldoRestante)}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Total final − entrada ({moeda(resumo.valorEntrada)})
            </p>
          </div>

          <div className="rounded-xl border border-primary/35 bg-primary/10 p-3.5">
            <p className="text-[11px] font-medium text-muted-foreground">Valor das parcelas</p>
            <p className="mt-1 font-mono text-lg font-extrabold text-primary">
              {resumo.saldoRestante <= 0
                ? resumo.valorTotalFinal > 0
                  ? "Quitado na entrada"
                  : moeda(0)
                : `${resumo.quantidadeParcelas}x de ${moeda(resumo.valorParcela)}`}
            </p>
            {resumo.diferencaCentavosParcelas !== 0 && (
              <p className="mt-0.5 text-[10px] text-muted-foreground">
                Última parcela:{" "}
                {moeda(arredondarMoeda(resumo.valorParcela + resumo.diferencaCentavosParcelas))}
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
