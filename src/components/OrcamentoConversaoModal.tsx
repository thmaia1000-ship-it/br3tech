import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Loader2, Receipt, Wrench } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { moeda } from "@/lib/br3";
import { registrarConversaoOrcamento, type OrcamentoEmitido } from "@/lib/orcamentos";
import {
  FORMAS_PAGAMENTO_LABELS,
  converterParaExtenso,
  gerarProximoNumeroRecibo,
  salvarRecibo,
  type FormaPagamentoRecibo,
} from "@/lib/recibos";

interface OrcamentoConversaoModalProps {
  orcamento: OrcamentoEmitido | null;
  emitenteNome: string;
  onFechar: () => void;
  onConvertido: () => void;
}

function sugerirFormaRecibo(orcamento: OrcamentoEmitido): FormaPagamentoRecibo {
  const primeiro = orcamento.condicoesComerciais.meiosPagamento[0];
  if (primeiro === "dinheiro") return "dinheiro";
  if (primeiro === "cartao") return "cartao_credito";
  if (primeiro === "transferencia") return "transferencia";
  return "pix";
}

function extrairDiasGarantia(texto: string): number {
  const matchMes = /(\d+)\s*mes/i.exec(texto);
  if (matchMes?.[1]) return Number.parseInt(matchMes[1], 10) * 30;
  const matchDia = /(\d+)\s*dia/i.exec(texto);
  if (matchDia?.[1]) return Number.parseInt(matchDia[1], 10);
  return 90;
}

export function OrcamentoConversaoModal({
  orcamento,
  emitenteNome,
  onFechar,
  onConvertido,
}: OrcamentoConversaoModalProps) {
  const queryClient = useQueryClient();
  const [destino, setDestino] = useState<"venda" | "os">("venda");
  const [processando, setProcessando] = useState(false);

  // Campos de conversão para Venda (Financeiro / Recibo)
  const [formaRecibo, setFormaRecibo] = useState<FormaPagamentoRecibo>("pix");
  const [valorVenda, setValorVenda] = useState("0");

  // Campos de conversão para Ordem de Serviço
  const [clienteOsId, setClienteOsId] = useState("");
  const [clienteNovoNome, setClienteNovoNome] = useState("");
  const [clienteNovoTelefone, setClienteNovoTelefone] = useState("");
  const [aparelho, setAparelho] = useState("Equipamento / Serviço técnico");
  const [tecnicoId, setTecnicoId] = useState("");
  const [resultadoOsId, setResultadoOsId] = useState<{ id: string; numero: string } | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const { data: clientes = [] } = useQuery<Array<{ id: string; nome: string; telefone: string }>>({
    queryKey: ["clientes"],
    enabled: Boolean(orcamento),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("clientes")
        .select("id, nome, telefone")
        .order("nome");
      if (error) return [];
      return data ?? [];
    },
  });

  const { data: equipe = [] } = useQuery<Array<{ id: string; nome: string }>>({
    queryKey: ["equipe"],
    enabled: Boolean(orcamento),
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("id, nome").order("nome");
      if (error) return [];
      return data ?? [];
    },
  });

  useEffect(() => {
    if (!orcamento) return;
    setErro(null);
    setResultadoOsId(null);
    setFormaRecibo(sugerirFormaRecibo(orcamento));
    setValorVenda(String(orcamento.totalGeral));
    setClienteOsId(orcamento.clienteId ?? "");
    setClienteNovoNome(
      orcamento.clienteNome !== "Cliente não informado" ? orcamento.clienteNome : "",
    );
    setClienteNovoTelefone(orcamento.clienteTelefone ?? "");
    setAparelho(orcamento.titulo.slice(0, 60) || "Equipamento / Serviço");
    setTecnicoId(orcamento.responsavelId ?? "");
    const temServico = orcamento.itens.some((i) => i.tipo === "servico");
    setDestino(temServico ? "os" : "venda");
  }, [orcamento]);

  if (!orcamento) return null;
  const alvo = orcamento;

  async function confirmarConversao() {
    setErro(null);
    if (destino === "venda") {
      const valorNumerico = Number(valorVenda.replace(",", "."));
      if (!Number.isFinite(valorNumerico) || valorNumerico < 0) {
        setErro("Informe um valor válido para registrar a venda.");
        return;
      }

      setProcessando(true);
      try {
        const numeroRecibo = gerarProximoNumeroRecibo();
        const recibo = salvarRecibo({
          numero: numeroRecibo,
          clienteNome: alvo.clienteNome,
          ...(alvo.clienteTelefone ? { clienteTelefone: alvo.clienteTelefone } : {}),
          ...(alvo.clienteId ? { clienteId: alvo.clienteId } : {}),
          valor: valorNumerico,
          valorExtenso: converterParaExtenso(valorNumerico),
          referente: `Venda gerada pelo orçamento ${alvo.numero} — ${alvo.titulo}`,
          formaPagamento: formaRecibo,
          dataEmissao: new Date().toISOString().slice(0, 10),
          cidade: "Manaus",
          emitenteNome: emitenteNome || alvo.responsavelNome || "BR3 Tech",
          ...(alvo.observacoes ? { observacoes: alvo.observacoes } : {}),
          modeloImpressao: "padrao_a4",
        });

        registrarConversaoOrcamento(alvo.id, {
          tipo: "venda",
          destinoId: recibo.id,
          destinoNumero: recibo.numero,
        });
        toast.success(`Orçamento ${alvo.numero} convertido em venda (${recibo.numero})!`);
        onConvertido();
        onFechar();
      } catch (err) {
        setErro(err instanceof Error ? err.message : "Erro ao converter orçamento em venda.");
      } finally {
        setProcessando(false);
      }
      return;
    }

    // Converter em Ordem de Serviço (Supabase)
    setProcessando(true);
    try {
      let clienteFinalId = clienteOsId.trim();
      if (!clienteFinalId) {
        const nomeLimpo = clienteNovoNome.trim();
        const telLimpo = clienteNovoTelefone.trim();
        if (nomeLimpo.length < 2) {
          throw new Error("Selecione um cliente cadastrado ou informe o nome do cliente.");
        }
        if (telLimpo.length < 8) {
          throw new Error(
            "Para cadastrar o cliente na Ordem de Serviço, informe um telefone com DDD.",
          );
        }
        const { data: cliCriado, error: cliErr } = await supabase
          .from("clientes")
          .insert({
            nome: nomeLimpo.slice(0, 100),
            telefone: telLimpo.slice(0, 20),
            email: alvo.clienteEmail?.trim() || null,
          })
          .select("id")
          .single();
        if (cliErr) throw cliErr;
        clienteFinalId = cliCriado.id;
      }

      const { data: userResp } = await supabase.auth.getUser();
      const resumoItens = alvo.itens
        .map(
          (it) =>
            `• [${it.tipo === "produto" ? "Produto" : "Serviço"}] ${it.nome} (${it.quantidade} ${it.unidade}) — ${moeda(it.valorTotal)}`,
        )
        .join("\n");

      const diagnosticoTexto = [
        `Convertido do orçamento ${alvo.numero}.`,
        resumoItens,
        alvo.observacoes ? `Observações: ${alvo.observacoes}` : "",
      ]
        .filter(Boolean)
        .join("\n\n")
        .slice(0, 1000);

      const valorPecas = alvo.valores.subtotalProdutosLiquido;
      const valorMaoObra = Number(
        (
          alvo.valores.subtotalServicosLiquido +
          alvo.valores.totalAcrescimos -
          alvo.valores.descontoGeralAplicado
        ).toFixed(2),
      );
      const statusOs = alvo.status === "aprovado" ? "em_reparo" : "aguardando_aprovacao";

      const { data: osCriada, error: osErr } = await supabase
        .from("ordens_servico")
        .insert({
          cliente_id: clienteFinalId,
          aparelho: aparelho.trim().slice(0, 60) || "Equipamento",
          defeito_relatado: `${alvo.titulo} (Orçamento ${alvo.numero})`.slice(0, 1000),
          diagnostico: diagnosticoTexto || null,
          valor_pecas: Math.max(0, valorPecas),
          valor_mao_obra: Math.max(0, valorMaoObra),
          garantia_dias: extrairDiasGarantia(alvo.condicoesComerciais.garantiaProdutosServicos),
          tecnico_id: tecnicoId || null,
          status: statusOs,
          created_by: userResp.user?.id ?? null,
        })
        .select("id, numero")
        .single();
      if (osErr) throw osErr;

      await supabase.from("os_historico").insert({
        os_id: osCriada.id,
        status: statusOs,
        observacao: `Ordem de serviço gerada a partir do orçamento ${alvo.numero}.`,
        usuario_id: userResp.user?.id ?? null,
        usuario_nome: emitenteNome || alvo.responsavelNome || null,
      });

      registrarConversaoOrcamento(alvo.id, {
        tipo: "os",
        destinoId: osCriada.id,
        destinoNumero: osCriada.numero,
      });

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["ordens"] }),
        queryClient.invalidateQueries({ queryKey: ["orcamentos"] }),
        queryClient.invalidateQueries({ queryKey: ["painel"] }),
        queryClient.invalidateQueries({ queryKey: ["clientes"] }),
      ]);

      setResultadoOsId({ id: osCriada.id, numero: osCriada.numero });
      toast.success(`Orçamento ${alvo.numero} convertido na OS ${osCriada.numero}!`);
      onConvertido();
    } catch (err) {
      setErro(
        err instanceof Error
          ? err.message
          : "Não foi possível gerar a Ordem de Serviço no servidor.",
      );
    } finally {
      setProcessando(false);
    }
  }

  return (
    <Dialog open={Boolean(orcamento)} onOpenChange={(aberta) => !aberta && onFechar()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Converter Orçamento {orcamento.numero}</DialogTitle>
          <DialogDescription>
            Gere uma venda registrada no módulo Financeiro ou abra uma Ordem de Serviço a partir
            deste orçamento.
          </DialogDescription>
        </DialogHeader>

        {resultadoOsId ? (
          <div className="space-y-4 py-2">
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-4 text-sm text-emerald-300">
              Ordem de Serviço <strong>{resultadoOsId.numero}</strong> criada com sucesso e
              vinculada ao orçamento <strong>{orcamento.numero}</strong>!
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={onFechar}>
                Fechar
              </Button>
              <Button asChild className="gap-1.5">
                <Link to="/ordens/$id" params={{ id: resultadoOsId.id }}>
                  <span>Abrir OS {resultadoOsId.numero}</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Seletor de módulo destino */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setDestino("venda")}
                className={`flex items-center gap-2 rounded-xl border p-3 text-left transition-all ${
                  destino === "venda"
                    ? "border-primary bg-primary/15 text-foreground ring-1 ring-primary"
                    : "border-border/70 bg-secondary/30 text-muted-foreground hover:text-foreground"
                }`}
              >
                <Receipt className="h-4 w-4 shrink-0 text-primary" />
                <div>
                  <p className="text-xs font-bold">Venda / Financeiro</p>
                  <p className="text-[10px] text-muted-foreground">Status: Convertido em venda</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setDestino("os")}
                className={`flex items-center gap-2 rounded-xl border p-3 text-left transition-all ${
                  destino === "os"
                    ? "border-primary bg-primary/15 text-foreground ring-1 ring-primary"
                    : "border-border/70 bg-secondary/30 text-muted-foreground hover:text-foreground"
                }`}
              >
                <Wrench className="h-4 w-4 shrink-0 text-primary" />
                <div>
                  <p className="text-xs font-bold">Ordem de Serviço</p>
                  <p className="text-[10px] text-muted-foreground">Abre OS na bancada</p>
                </div>
              </button>
            </div>

            {destino === "venda" ? (
              <div className="space-y-3 rounded-xl border border-border/60 bg-secondary/20 p-3.5">
                <div className="grid gap-1.5">
                  <Label htmlFor="conversao-valor">Valor lançado na venda (R$)</Label>
                  <Input
                    id="conversao-valor"
                    type="number"
                    min="0"
                    step="0.01"
                    value={valorVenda}
                    onChange={(e) => setValorVenda(e.target.value)}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="conversao-forma">Forma de recebimento</Label>
                  <select
                    id="conversao-forma"
                    value={formaRecibo}
                    onChange={(e) => setFormaRecibo(e.target.value as FormaPagamentoRecibo)}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground"
                  >
                    {(Object.keys(FORMAS_PAGAMENTO_LABELS) as FormaPagamentoRecibo[]).map((f) => (
                      <option key={f} value={f}>
                        {FORMAS_PAGAMENTO_LABELS[f]}
                      </option>
                    ))}
                  </select>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Um recibo financeiro será emitido automaticamente em <strong>Financeiro</strong>{" "}
                  para {orcamento.clienteNome}.
                </p>
              </div>
            ) : (
              <div className="space-y-3 rounded-xl border border-border/60 bg-secondary/20 p-3.5">
                <div className="grid gap-1.5">
                  <Label htmlFor="conversao-cliente">Cliente da Ordem de Serviço *</Label>
                  <select
                    id="conversao-cliente"
                    value={clienteOsId}
                    onChange={(e) => setClienteOsId(e.target.value)}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground"
                  >
                    <option value="">— Cadastrar novo cliente agora —</option>
                    {clientes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nome} {c.telefone ? `· ${c.telefone}` : ""}
                      </option>
                    ))}
                  </select>
                </div>

                {!clienteOsId && (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div className="grid gap-1">
                      <Label htmlFor="conversao-cli-nome" className="text-xs">
                        Nome do cliente *
                      </Label>
                      <Input
                        id="conversao-cli-nome"
                        value={clienteNovoNome}
                        onChange={(e) => setClienteNovoNome(e.target.value)}
                      />
                    </div>
                    <div className="grid gap-1">
                      <Label htmlFor="conversao-cli-tel" className="text-xs">
                        Telefone / WhatsApp *
                      </Label>
                      <Input
                        id="conversao-cli-tel"
                        placeholder="(92) 99999-9999"
                        value={clienteNovoTelefone}
                        onChange={(e) => setClienteNovoTelefone(e.target.value)}
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="grid gap-1">
                    <Label htmlFor="conversao-aparelho" className="text-xs">
                      Equipamento / Objeto
                    </Label>
                    <Input
                      id="conversao-aparelho"
                      value={aparelho}
                      onChange={(e) => setAparelho(e.target.value)}
                    />
                  </div>
                  <div className="grid gap-1">
                    <Label htmlFor="conversao-tecnico" className="text-xs">
                      Técnico responsável
                    </Label>
                    <select
                      id="conversao-tecnico"
                      value={tecnicoId}
                      onChange={(e) => setTecnicoId(e.target.value)}
                      className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground"
                    >
                      <option value="">A definir</option>
                      {equipe.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.nome}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            )}

            {erro && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {erro}
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={onFechar}>
                Cancelar
              </Button>
              <Button type="button" disabled={processando} onClick={confirmarConversao}>
                {processando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {destino === "venda" ? "Confirmar conversão em venda" : "Gerar Ordem de Serviço"}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
