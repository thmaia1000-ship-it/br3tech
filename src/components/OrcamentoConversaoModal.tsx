import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
  ArrowRightLeft,
  CheckCircle2,
  Coins,
  Loader2,
  PackageCheck,
  ShoppingBag,
  Wrench,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { moeda } from "@/lib/br3";
import { converterOrcamentoEmOSFn, converterOrcamentoEmVendaFn } from "@/lib/orcamentos.functions";

interface OrcamentoConversaoModalProps {
  aberto: boolean;
  onFechar: () => void;
  orcamento: {
    id: string;
    numero: string;
    titulo: string;
    cliente_nome: string;
    valor_total: number;
    valor_entrada: number;
    saldo_restante: number;
    numero_parcelas: number;
    responsavel_id?: string | null;
  };
  equipe?: Array<{ id: string; nome: string }>;
  podeConverterVenda: boolean;
  podeConverterOS: boolean;
  onConvertido?: () => void;
}

export function OrcamentoConversaoModal({
  aberto,
  onFechar,
  orcamento,
  equipe = [],
  podeConverterVenda,
  podeConverterOS,
  onConvertido,
}: OrcamentoConversaoModalProps) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [destino, setDestino] = useState<"venda" | "os">(podeConverterVenda ? "venda" : "os");
  const [processando, setProcessando] = useState(false);

  // Opções de venda
  const [gerarContasReceber, setGerarContasReceber] = useState(true);
  const [marcarEntradaPaga, setMarcarEntradaPaga] = useState(false);
  const [baixarEstoque, setBaixarEstoque] = useState(true);

  // Opções de OS
  const [aparelho, setAparelho] = useState(orcamento.titulo.slice(0, 60));
  const [tecnicoId, setTecnicoId] = useState(orcamento.responsavel_id || "");
  const [gerarReceberOS, setGerarReceberOS] = useState(false);

  if (!aberto) return null;

  const executarConversao = async () => {
    setProcessando(true);
    try {
      if (destino === "venda") {
        const res = (await converterOrcamentoEmVendaFn({
          data: {
            orcamentoId: orcamento.id,
            gerarContasReceber,
            marcarEntradaPaga,
            baixarEstoque,
          },
        })) as { venda_id?: string; venda_numero?: string };

        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["orcamentos-dashboard"] }),
          queryClient.invalidateQueries({ queryKey: ["orcamento-detalhe", orcamento.id] }),
          queryClient.invalidateQueries({ queryKey: ["financeiro-vendas"] }),
          queryClient.invalidateQueries({ queryKey: ["financeiro-contas-receber"] }),
          queryClient.invalidateQueries({ queryKey: ["painel"] }),
        ]);

        toast.success(
          `Orçamento ${orcamento.numero} convertido na Venda ${res?.venda_numero || ""} com sucesso!`,
        );
        onConvertido?.();
        onFechar();
      } else {
        const res = (await converterOrcamentoEmOSFn({
          data: {
            orcamentoId: orcamento.id,
            aparelho: aparelho.trim() || orcamento.titulo.slice(0, 60),
            tecnicoId: tecnicoId || null,
            statusInicial: "em_reparo",
            gerarContasReceber: gerarReceberOS,
          },
        })) as { os_id?: string; os_numero?: string };

        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["orcamentos-dashboard"] }),
          queryClient.invalidateQueries({ queryKey: ["orcamento-detalhe", orcamento.id] }),
          queryClient.invalidateQueries({ queryKey: ["ordens"] }),
          queryClient.invalidateQueries({ queryKey: ["painel"] }),
        ]);

        toast.success(`Ordem de Serviço ${res?.os_numero || ""} criada com sucesso!`);
        onConvertido?.();
        onFechar();
        if (res?.os_id) {
          navigate({ to: "/ordens/$id", params: { id: res.os_id } });
        }
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao converter orçamento.");
    } finally {
      setProcessando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-4 backdrop-blur-sm">
      <div className="relative w-full max-w-lg rounded-2xl border border-border bg-background p-5 sm:p-6 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/15 text-blue-400 border border-blue-500/30">
              <ArrowRightLeft className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-foreground">
                Converter Orçamento {orcamento.numero}
              </h2>
              <p className="text-xs text-muted-foreground">
                {orcamento.cliente_nome} · {moeda(orcamento.valor_total)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onFechar}
            className="p-1 text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Seleção do Destino */}
        <div className="grid grid-cols-2 gap-2.5">
          {podeConverterVenda && (
            <button
              type="button"
              onClick={() => setDestino("venda")}
              className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-all cursor-pointer ${
                destino === "venda"
                  ? "border-blue-500 bg-blue-500/10 text-foreground shadow-sm"
                  : "border-border bg-card hover:border-border/80 text-muted-foreground"
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-bold text-blue-400">
                <ShoppingBag className="h-4 w-4" /> Converter em Venda
              </div>
              <span className="text-[11px] text-muted-foreground">
                Registra venda, baixa estoque e cria contas a receber.
              </span>
            </button>
          )}

          {podeConverterOS && (
            <button
              type="button"
              onClick={() => setDestino("os")}
              className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-all cursor-pointer ${
                destino === "os"
                  ? "border-primary bg-primary/10 text-foreground shadow-sm"
                  : "border-border bg-card hover:border-border/80 text-muted-foreground"
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-bold text-primary">
                <Wrench className="h-4 w-4" /> Gerar Ordem de Serviço
              </div>
              <span className="text-[11px] text-muted-foreground">
                Abre uma OS vinculada com valores de peças e serviços.
              </span>
            </button>
          )}
        </div>

        {destino === "venda" ? (
          <div className="space-y-3 rounded-xl border border-border bg-card/60 p-4 text-xs">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <Checkbox
                checked={baixarEstoque}
                onCheckedChange={(v) => setBaixarEstoque(Boolean(v))}
                className="mt-0.5"
              />
              <div>
                <span className="font-semibold text-foreground flex items-center gap-1.5">
                  <PackageCheck className="h-3.5 w-3.5 text-primary" /> Baixar estoque dos produtos
                  vinculados ao catálogo
                </span>
                <p className="text-[11px] text-muted-foreground">
                  Itens avulsos não afetam o estoque. Caso falte saldo em alguma peça cadastrada, a
                  operação é bloqueada com segurança.
                </p>
              </div>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <Checkbox
                checked={gerarContasReceber}
                onCheckedChange={(v) => setGerarContasReceber(Boolean(v))}
                className="mt-0.5"
              />
              <div>
                <span className="font-semibold text-foreground flex items-center gap-1.5">
                  <Coins className="h-3.5 w-3.5 text-emerald-400" /> Gerar lançamentos no Contas a
                  Receber
                </span>
                <p className="text-[11px] text-muted-foreground">
                  {orcamento.valor_entrada > 0
                    ? `1 entrada de ${moeda(orcamento.valor_entrada)} + ${orcamento.numero_parcelas}x para o saldo de ${moeda(orcamento.saldo_restante)}.`
                    : `${orcamento.numero_parcelas} lançamento(s) totalizando ${moeda(orcamento.valor_total)}.`}
                </p>
              </div>
            </label>

            {gerarContasReceber && (
              <label className="flex items-start gap-2.5 cursor-pointer pl-6">
                <Checkbox
                  checked={marcarEntradaPaga}
                  onCheckedChange={(v) => setMarcarEntradaPaga(Boolean(v))}
                  className="mt-0.5"
                />
                <span className="text-muted-foreground">
                  Marcar{" "}
                  {orcamento.valor_entrada > 0 || orcamento.numero_parcelas === 1
                    ? "o pagamento à vista / entrada"
                    : "a entrada"}{" "}
                  como <strong>já recebido agora</strong>.
                </span>
              </label>
            )}
          </div>
        ) : (
          <div className="space-y-3 rounded-xl border border-border bg-card/60 p-4 text-xs">
            <div className="grid gap-1.5">
              <Label htmlFor="conv-aparelho">Equipamento / Objeto da OS</Label>
              <Input
                id="conv-aparelho"
                value={aparelho}
                onChange={(e) => setAparelho(e.target.value)}
                maxLength={80}
                placeholder="Ex: iPhone 13 Pro / Notebook Dell"
              />
            </div>

            {equipe.length > 0 && (
              <div className="grid gap-1.5">
                <Label htmlFor="conv-tecnico">Técnico Responsável</Label>
                <select
                  id="conv-tecnico"
                  value={tecnicoId}
                  onChange={(e) => setTecnicoId(e.target.value)}
                  className="h-9 rounded-md border border-input bg-background px-3 text-xs"
                >
                  <option value="">Definir automaticamente</option>
                  {equipe.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nome}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {podeConverterVenda && (
              <label className="flex items-center gap-2 pt-1 cursor-pointer">
                <Checkbox
                  checked={gerarReceberOS}
                  onCheckedChange={(v) => setGerarReceberOS(Boolean(v))}
                />
                <span className="text-muted-foreground">
                  Gerar também previsão no Contas a Receber vinculada à OS
                </span>
              </label>
            )}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onFechar}
            disabled={processando}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={executarConversao}
            disabled={processando}
            className="gap-1.5 font-bold"
          >
            {processando ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            Confirmar Conversão
          </Button>
        </div>
      </div>
    </div>
  );
}
