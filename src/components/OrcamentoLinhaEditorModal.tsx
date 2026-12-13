import {
  Banknote,
  Building,
  Calendar,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  FileText,
  Hash,
  Minus,
  Percent,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Truck,
  User,
  UserCheck,
  Wallet,
  Wrench,
  Zap,
} from "lucide-react";

import { OrcamentoAdicionarItemView } from "@/components/OrcamentoAdicionarItemView";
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
import { Textarea } from "@/components/ui/textarea";
import { dataCurta, moeda } from "@/lib/br3";
import {
  CONDICOES_INSTALACAO_SUGESTOES,
  FORMAS_PAGAMENTO_SUGESTOES,
  GARANTIAS_SUGESTOES,
  MEIOS_PAGAMENTO_ORCAMENTO,
  PRAZOS_ENTREGA_SUGESTOES,
  PRAZOS_EXECUCAO_SUGESTOES,
  TERMO_COMERCIAL_PADRAO,
  arredondarMoeda,
  type CondicoesComerciaisOrcamento,
  type ItemOrcamento,
  type MeioPagamentoOrcamento,
  type ResumoValoresOrcamento,
  type TipoDescontoGeral,
  type ValoresOrcamentoForm,
} from "@/lib/orcamentos";

export type ModalCampoOrcamento =
  | "titulo"
  | "cliente"
  | "datas"
  | "responsavel"
  | "servicos"
  | "produtos"
  | "desconto"
  | "frete"
  | "instalacao"
  | "taxas"
  | "entrada_parcelas"
  | "condicoes_pagamento"
  | "meios_pagamento"
  | "prazos"
  | "garantia"
  | "condicoes_instalacao"
  | "observacoes_termos"
  | null;

export interface ResponsavelOpcao {
  id: string;
  nome: string;
  email: string;
}

export interface ClienteOpcao {
  id: string;
  nome: string;
  telefone: string;
  email: string;
}

interface OrcamentoLinhaEditorModalProps {
  modalAtivo: ModalCampoOrcamento;
  onFechar: () => void;
  emEdicao: boolean;
  numero: string;
  onRegenerarNumero: () => void;
  titulo: string;
  onChangeTitulo: (v: string) => void;
  sugestoesTitulo: readonly string[];
  clienteId: string;
  clienteNome: string;
  clienteTelefone: string;
  clienteEmail: string;
  clientesCadastrados: ClienteOpcao[];
  onSelecionarClienteCadastrado: (id: string) => void;
  onChangeClienteNome: (v: string) => void;
  onChangeClienteTelefone: (v: string) => void;
  onChangeClienteEmail: (v: string) => void;
  dataEmissao: string;
  dataValidade: string;
  dataHoje: string;
  diasValidade: number | null;
  atalhosValidadeDias: readonly number[];
  onChangeDataEmissao: (v: string) => void;
  onChangeDataValidade: (v: string) => void;
  onAplicarValidadeDias: (dias: number) => void;
  responsavelId: string;
  responsavelCustom: string;
  opcoesResponsaveis: ResponsavelOpcao[];
  usuarioAtualId?: string | undefined;
  onChangeResponsavelId: (v: string) => void;
  onChangeResponsavelCustom: (v: string) => void;
  itensProdutos: ItemOrcamento[];
  itensServicos: ItemOrcamento[];
  onChangeProdutos: (itens: ItemOrcamento[]) => void;
  onChangeServicos: (itens: ItemOrcamento[]) => void;
  valoresForm: ValoresOrcamentoForm;
  resumoValores: ResumoValoresOrcamento;
  onChangeValoresForm: (v: ValoresOrcamentoForm) => void;
  condicoes: CondicoesComerciaisOrcamento;
  onChangeCondicoes: (v: CondicoesComerciaisOrcamento) => void;
  observacoes: string;
  onChangeObservacoes: (v: string) => void;
}

const ATALHOS_DESCONTO_PCT = [0, 5, 10, 15] as const;
const ATALHOS_PARCELAS = [1, 2, 3, 6, 10, 12] as const;

const ROTULOS_GARANTIA = [
  "90 dias (padrão)",
  "6m peças / 90d serviço",
  "12m fabricante / 90d serviço",
  "Sem garantia adicional",
] as const;

const ROTULOS_INSTALACAO = [
  "Em bancada com testes",
  "No local do cliente",
  "Não se aplica (balcão)",
] as const;

const ICONES_MEIO: Record<MeioPagamentoOrcamento, typeof Zap> = {
  pix: Zap,
  dinheiro: Banknote,
  cartao: CreditCard,
  boleto: FileText,
  transferencia: Building,
};

export function OrcamentoLinhaEditorModal({
  modalAtivo,
  onFechar,
  emEdicao,
  numero,
  onRegenerarNumero,
  titulo,
  onChangeTitulo,
  sugestoesTitulo,
  clienteId,
  clienteNome,
  clienteTelefone,
  clienteEmail,
  clientesCadastrados,
  onSelecionarClienteCadastrado,
  onChangeClienteNome,
  onChangeClienteTelefone,
  onChangeClienteEmail,
  dataEmissao,
  dataValidade,
  dataHoje,
  diasValidade,
  atalhosValidadeDias,
  onChangeDataEmissao,
  onChangeDataValidade,
  onAplicarValidadeDias,
  responsavelId,
  responsavelCustom,
  opcoesResponsaveis,
  usuarioAtualId,
  onChangeResponsavelId,
  onChangeResponsavelCustom,
  itensProdutos,
  itensServicos,
  onChangeProdutos,
  onChangeServicos,
  valoresForm,
  resumoValores,
  onChangeValoresForm,
  condicoes,
  onChangeCondicoes,
  observacoes,
  onChangeObservacoes,
}: OrcamentoLinhaEditorModalProps) {
  if (!modalAtivo) return null;

  const ehItemPedido = modalAtivo === "servicos" || modalAtivo === "produtos";

  function atualizarValor<K extends keyof ValoresOrcamentoForm>(
    campo: K,
    valor: ValoresOrcamentoForm[K],
  ) {
    onChangeValoresForm({ ...valoresForm, [campo]: valor });
  }

  function atualizarCondicao<K extends keyof CondicoesComerciaisOrcamento>(
    campo: K,
    valor: CondicoesComerciaisOrcamento[K],
  ) {
    onChangeCondicoes({ ...condicoes, [campo]: valor });
  }

  function alternarTipoDesconto(novoTipo: TipoDescontoGeral) {
    if (novoTipo === valoresForm.descontoGeralTipo) return;
    if (novoTipo === "percentual") {
      const pct =
        resumoValores.subtotalAposDescontosIndividuais > 0
          ? arredondarMoeda(
              Math.min(
                100,
                (resumoValores.descontoGeralAplicado /
                  resumoValores.subtotalAposDescontosIndividuais) *
                  100,
              ),
            )
          : 0;
      onChangeValoresForm({
        ...valoresForm,
        descontoGeralTipo: "percentual",
        descontoGeralValor: pct,
      });
      return;
    }
    onChangeValoresForm({
      ...valoresForm,
      descontoGeralTipo: "valor",
      descontoGeralValor: resumoValores.descontoGeralAplicado,
    });
  }

  function alternarMeioPagamento(meioId: MeioPagamentoOrcamento) {
    const ativo = condicoes.meiosPagamento.includes(meioId);
    const proximos = ativo
      ? condicoes.meiosPagamento.filter((m) => m !== meioId)
      : [...condicoes.meiosPagamento, meioId];
    atualizarCondicao("meiosPagamento", proximos);
  }

  function selecionarFormaPreset(forma: string) {
    atualizarCondicao("formaPagamento", forma);
    if (forma === "À vista" || forma === "Na entrega / retirada") {
      atualizarValor("quantidadeParcelas", 1);
    } else if (
      (forma === "Parcelado" || forma === "Entrada + saldo parcelado") &&
      valoresForm.quantidadeParcelas < 2
    ) {
      atualizarValor("quantidadeParcelas", 2);
    }
  }

  function ajustarParcelas(qtd: number) {
    atualizarValor("quantidadeParcelas", Math.min(36, Math.max(1, Math.trunc(qtd || 1))));
  }

  return (
    <Dialog open={Boolean(modalAtivo)} onOpenChange={(aberta) => !aberta && onFechar()}>
      <DialogContent
        className={
          ehItemPedido
            ? "max-h-[92vh] w-[96vw] max-w-xl overflow-y-auto p-5 [&>button:last-child]:hidden"
            : "max-h-[90vh] w-[95vw] max-w-lg overflow-y-auto"
        }
      >
        {modalAtivo === "titulo" && (
          <>
            <DialogHeader>
              <DialogTitle>Título do orçamento</DialogTitle>
              <DialogDescription>
                Informe o objeto principal ou serviço referente a este orçamento.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 py-1">
              <div className="flex items-center justify-between">
                <Label htmlFor="modal-titulo-orcamento">Título *</Label>
                <span className="text-[11px] text-muted-foreground">
                  {titulo.trim().length}/140
                </span>
              </div>
              <Input
                id="modal-titulo-orcamento"
                autoFocus
                placeholder="Ex.: Troca de tela iPhone 13 Pro / Manutenção preventiva"
                value={titulo}
                onChange={(e) => onChangeTitulo(e.target.value)}
                maxLength={140}
              />
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                  <Sparkles className="h-3 w-3 text-primary" />
                  Sugestões:
                </span>
                {sugestoesTitulo.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => onChangeTitulo(s)}
                    className="rounded-full border border-border/70 bg-secondary/40 px-2.5 py-0.5 text-[11px] text-muted-foreground hover:border-primary/50 hover:text-foreground"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
            <DialogFooter>
              <Button type="button" onClick={onFechar}>
                Concluir
              </Button>
            </DialogFooter>
          </>
        )}

        {modalAtivo === "cliente" && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <User className="h-4 w-4 text-primary" />
                <span>Cliente do orçamento</span>
              </DialogTitle>
              <DialogDescription>
                Selecione um cliente cadastrado ou preencha os dados manualmente.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 py-1">
              <div className="grid gap-1.5">
                <Label htmlFor="modal-cliente-cadastro">Cliente cadastrado</Label>
                <select
                  id="modal-cliente-cadastro"
                  value={clienteId}
                  onChange={(e) => onSelecionarClienteCadastrado(e.target.value)}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground"
                >
                  <option value="">— Informar cliente manualmente / avulso —</option>
                  {clientesCadastrados.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                      {c.telefone ? ` · ${c.telefone}` : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="modal-cliente-nome">Nome do cliente</Label>
                <Input
                  id="modal-cliente-nome"
                  value={clienteNome}
                  onChange={(e) => onChangeClienteNome(e.target.value)}
                  placeholder="Nome completo ou razão social"
                  maxLength={120}
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="modal-cliente-tel">WhatsApp / Telefone</Label>
                  <Input
                    id="modal-cliente-tel"
                    value={clienteTelefone}
                    onChange={(e) => onChangeClienteTelefone(e.target.value)}
                    placeholder="(00) 00000-0000"
                    maxLength={30}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="modal-cliente-email">E-mail</Label>
                  <Input
                    id="modal-cliente-email"
                    type="email"
                    value={clienteEmail}
                    onChange={(e) => onChangeClienteEmail(e.target.value)}
                    placeholder="cliente@email.com"
                    maxLength={140}
                  />
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" onClick={onFechar}>
                Concluir
              </Button>
            </DialogFooter>
          </>
        )}

        {modalAtivo === "datas" && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-primary" />
                <span>Emissão e validade</span>
              </DialogTitle>
              <DialogDescription>
                Configure a data de emissão ({dataCurta(dataHoje)}) e o prazo de validade.
              </DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-1 gap-4 py-1 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="modal-data-emissao">Data de emissão *</Label>
                <Input
                  id="modal-data-emissao"
                  type="date"
                  value={dataEmissao}
                  onChange={(e) => onChangeDataEmissao(e.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="modal-data-validade" className="flex items-center gap-1">
                    <CalendarClock className="h-3.5 w-3.5 text-primary" />
                    <span>Validade *</span>
                  </Label>
                  {diasValidade !== null && diasValidade >= 0 && (
                    <span className="text-[11px] font-semibold text-primary">
                      {diasValidade === 0 ? "Hoje" : `${diasValidade}d`}
                    </span>
                  )}
                </div>
                <Input
                  id="modal-data-validade"
                  type="date"
                  min={dataEmissao}
                  value={dataValidade}
                  onChange={(e) => onChangeDataValidade(e.target.value)}
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5 sm:col-span-2">
                <span className="text-xs text-muted-foreground">Prazo rápido:</span>
                {atalhosValidadeDias.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => onAplicarValidadeDias(d)}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                      diasValidade === d
                        ? "bg-primary text-primary-foreground"
                        : "border border-border/70 bg-secondary/40 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    +{d} dias
                  </button>
                ))}
              </div>
            </div>
            <DialogFooter>
              <Button type="button" onClick={onFechar}>
                Concluir
              </Button>
            </DialogFooter>
          </>
        )}

        {modalAtivo === "responsavel" && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-primary" />
                <span>Numeração e Responsável</span>
              </DialogTitle>
              <DialogDescription>
                Número único gerado automaticamente e responsável pela emissão.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-1">
              <div className="grid gap-1.5">
                <Label htmlFor="modal-numero" className="flex items-center gap-1.5">
                  <Hash className="h-3.5 w-3.5 text-primary" />
                  <span>Número do orçamento</span>
                </Label>
                <div className="flex items-center gap-2">
                  <Input
                    id="modal-numero"
                    value={numero}
                    readOnly
                    className="bg-secondary/50 font-mono font-bold text-primary"
                  />
                  {!emEdicao && (
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={onRegenerarNumero}
                      title="Verificar próximo número disponível"
                    >
                      <RefreshCw className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="modal-responsavel">Responsável pela emissão *</Label>
                <select
                  id="modal-responsavel"
                  value={responsavelId}
                  onChange={(e) => onChangeResponsavelId(e.target.value)}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground"
                >
                  {opcoesResponsaveis.map((pessoa) => (
                    <option key={pessoa.id} value={pessoa.id}>
                      {pessoa.nome}
                      {pessoa.id === usuarioAtualId ? " (Você)" : ""}
                    </option>
                  ))}
                  <option value="__outro__">— Informar outro responsável —</option>
                </select>
                {responsavelId === "__outro__" && (
                  <Input
                    placeholder="Nome completo do responsável"
                    value={responsavelCustom}
                    onChange={(e) => onChangeResponsavelCustom(e.target.value)}
                    maxLength={120}
                  />
                )}
              </div>
            </div>
            <DialogFooter>
              <Button type="button" onClick={onFechar}>
                Concluir
              </Button>
            </DialogFooter>
          </>
        )}

        {modalAtivo === "servicos" && (
          <>
            <DialogHeader className="sr-only">
              <DialogTitle>Adicionar serviço ao pedido</DialogTitle>
              <DialogDescription>
                Escolha um serviço do catálogo ou cadastre um novo serviço para o orçamento.
              </DialogDescription>
            </DialogHeader>
            <OrcamentoAdicionarItemView
              tipo="servico"
              itens={itensServicos}
              onChange={onChangeServicos}
              onFecharModal={onFechar}
            />
          </>
        )}

        {modalAtivo === "produtos" && (
          <>
            <DialogHeader className="sr-only">
              <DialogTitle>Adicionar produto ao pedido</DialogTitle>
              <DialogDescription>
                Escolha um produto do catálogo ou cadastre um novo produto para o orçamento.
              </DialogDescription>
            </DialogHeader>
            <OrcamentoAdicionarItemView
              tipo="produto"
              itens={itensProdutos}
              onChange={onChangeProdutos}
              onFecharModal={onFechar}
            />
          </>
        )}

        {modalAtivo === "desconto" && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Percent className="h-4 w-4 text-primary" />
                <span>Descontos do Orçamento</span>
              </DialogTitle>
              <DialogDescription>
                Descontos individuais somam {moeda(resumoValores.descontosIndividuais)}. Configure o
                desconto geral em R$ ou %.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-1">
              <div className="flex items-center justify-between">
                <Label htmlFor="modal-desconto-geral">Desconto geral</Label>
                <div className="inline-flex rounded-lg border border-border/70 bg-secondary/40 p-0.5">
                  <button
                    type="button"
                    onClick={() => alternarTipoDesconto("valor")}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                      valoresForm.descontoGeralTipo === "valor"
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground"
                    }`}
                  >
                    Reais (R$)
                  </button>
                  <button
                    type="button"
                    onClick={() => alternarTipoDesconto("percentual")}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                      valoresForm.descontoGeralTipo === "percentual"
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground"
                    }`}
                  >
                    Percentual (%)
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Input
                  id="modal-desconto-geral"
                  type="number"
                  step="0.01"
                  min="0"
                  max={valoresForm.descontoGeralTipo === "percentual" ? "100" : undefined}
                  value={valoresForm.descontoGeralValor}
                  onChange={(e) =>
                    atualizarValor("descontoGeralValor", Math.max(0, Number(e.target.value) || 0))
                  }
                />
                <span className="shrink-0 rounded-md border border-border/70 bg-secondary/50 px-3 py-2 font-mono text-xs font-bold text-amber-300">
                  − {moeda(resumoValores.descontoGeralAplicado)}
                </span>
              </div>

              {valoresForm.descontoGeralTipo === "percentual" && (
                <div className="flex flex-wrap gap-1.5">
                  {ATALHOS_DESCONTO_PCT.map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => atualizarValor("descontoGeralValor", pct)}
                      className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                        valoresForm.descontoGeralValor === pct
                          ? "bg-primary text-primary-foreground"
                          : "border border-border/70 bg-secondary/40 text-muted-foreground"
                      }`}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              )}

              <div className="rounded-xl border border-border/60 bg-secondary/30 p-3 text-xs space-y-1">
                <div className="flex justify-between text-muted-foreground">
                  <span>Descontos individuais dos itens:</span>
                  <span className="font-mono">{moeda(resumoValores.descontosIndividuais)}</span>
                </div>
                <div className="flex justify-between font-semibold text-foreground">
                  <span>Total de descontos:</span>
                  <span className="font-mono text-amber-300">
                    − {moeda(resumoValores.totalDescontos)}
                  </span>
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" onClick={onFechar}>
                Concluir
              </Button>
            </DialogFooter>
          </>
        )}

        {modalAtivo === "frete" && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Truck className="h-4 w-4 text-primary" />
                <span>Taxa de entrega / deslocamento</span>
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-2 py-2">
              <Label htmlFor="modal-frete">Valor (R$)</Label>
              <Input
                id="modal-frete"
                autoFocus
                type="number"
                min="0"
                step="0.01"
                value={valoresForm.freteDeslocamento}
                onChange={(e) =>
                  atualizarValor("freteDeslocamento", Math.max(0, Number(e.target.value) || 0))
                }
              />
            </div>
            <DialogFooter>
              <Button type="button" onClick={onFechar}>
                Concluir
              </Button>
            </DialogFooter>
          </>
        )}

        {modalAtivo === "instalacao" && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Wrench className="h-4 w-4 text-primary" />
                <span>Valor de instalação</span>
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-2 py-2">
              <Label htmlFor="modal-instalacao">Valor (R$)</Label>
              <Input
                id="modal-instalacao"
                autoFocus
                type="number"
                min="0"
                step="0.01"
                value={valoresForm.valorInstalacao}
                onChange={(e) =>
                  atualizarValor("valorInstalacao", Math.max(0, Number(e.target.value) || 0))
                }
              />
            </div>
            <DialogFooter>
              <Button type="button" onClick={onFechar}>
                Concluir
              </Button>
            </DialogFooter>
          </>
        )}

        {modalAtivo === "taxas" && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Banknote className="h-4 w-4 text-primary" />
                <span>Outras taxas adicionais</span>
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-2 py-2">
              <Label htmlFor="modal-taxas">Valor (R$)</Label>
              <Input
                id="modal-taxas"
                autoFocus
                type="number"
                min="0"
                step="0.01"
                value={valoresForm.taxasAdicionais}
                onChange={(e) =>
                  atualizarValor("taxasAdicionais", Math.max(0, Number(e.target.value) || 0))
                }
              />
            </div>
            <DialogFooter>
              <Button type="button" onClick={onFechar}>
                Concluir
              </Button>
            </DialogFooter>
          </>
        )}

        {modalAtivo === "entrada_parcelas" && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Wallet className="h-4 w-4 text-primary" />
                <span>Entrada e Parcelamento</span>
              </DialogTitle>
              <DialogDescription>
                Defina o valor de entrada e o número de parcelas do saldo restante em tempo real.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-1">
              <div className="grid gap-1.5">
                <Label htmlFor="modal-entrada">Valor de entrada (R$)</Label>
                <Input
                  id="modal-entrada"
                  type="number"
                  min="0"
                  step="0.01"
                  value={valoresForm.valorEntrada}
                  onChange={(e) =>
                    atualizarValor("valorEntrada", Math.max(0, Number(e.target.value) || 0))
                  }
                />
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: "Sem entrada", val: 0 },
                    { label: "30%", val: arredondarMoeda(resumoValores.valorTotalFinal * 0.3) },
                    { label: "50%", val: arredondarMoeda(resumoValores.valorTotalFinal * 0.5) },
                  ].map((a) => (
                    <button
                      key={a.label}
                      type="button"
                      onClick={() => atualizarValor("valorEntrada", a.val)}
                      className="rounded-md border border-border/70 bg-secondary/40 px-2.5 py-0.5 text-xs text-muted-foreground hover:text-foreground"
                    >
                      {a.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="modal-parcelas-saldo">Número de parcelas</Label>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    disabled={valoresForm.quantidadeParcelas <= 1}
                    onClick={() => ajustarParcelas(valoresForm.quantidadeParcelas - 1)}
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </Button>
                  <Input
                    id="modal-parcelas-saldo"
                    type="number"
                    min="1"
                    max="36"
                    value={valoresForm.quantidadeParcelas}
                    onChange={(e) => ajustarParcelas(Number(e.target.value) || 1)}
                    className="text-center font-mono font-bold"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    disabled={valoresForm.quantidadeParcelas >= 36}
                    onClick={() => ajustarParcelas(valoresForm.quantidadeParcelas + 1)}
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </Button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ATALHOS_PARCELAS.map((qtd) => (
                    <button
                      key={qtd}
                      type="button"
                      onClick={() => ajustarParcelas(qtd)}
                      className={`rounded-md px-2 py-0.5 text-xs font-semibold ${
                        valoresForm.quantidadeParcelas === qtd
                          ? "bg-primary text-primary-foreground"
                          : "border border-border/70 bg-secondary/40 text-muted-foreground"
                      }`}
                    >
                      {qtd}x
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-border/60 bg-secondary/35 p-3 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Saldo restante:</span>
                  <span className="font-mono font-bold text-foreground">
                    {moeda(resumoValores.saldoRestante)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Valor das parcelas:</span>
                  <span className="font-mono font-bold text-primary">
                    {resumoValores.saldoRestante <= 0
                      ? "Quitado na entrada"
                      : `${resumoValores.quantidadeParcelas}x de ${moeda(resumoValores.valorParcela)}`}
                  </span>
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" onClick={onFechar}>
                Concluir
              </Button>
            </DialogFooter>
          </>
        )}

        {modalAtivo === "condicoes_pagamento" && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-primary" />
                <span>Condições de pagamento</span>
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-1">
              <div className="grid gap-1.5">
                <Label htmlFor="modal-forma-pagamento">Forma de pagamento *</Label>
                <Input
                  id="modal-forma-pagamento"
                  value={condicoes.formaPagamento}
                  onChange={(e) => atualizarCondicao("formaPagamento", e.target.value)}
                  maxLength={120}
                />
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {FORMAS_PAGAMENTO_SUGESTOES.map((forma) => (
                    <button
                      key={forma}
                      type="button"
                      onClick={() => selecionarFormaPreset(forma)}
                      className={`rounded-md px-2.5 py-0.5 text-xs font-semibold ${
                        condicoes.formaPagamento.trim().toLowerCase() === forma.toLowerCase()
                          ? "bg-primary text-primary-foreground"
                          : "border border-border/70 bg-secondary/40 text-muted-foreground"
                      }`}
                    >
                      {forma}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="modal-parcelas-condicao">Número de parcelas</Label>
                  <span className="font-mono text-xs font-bold text-primary">
                    {resumoValores.saldoRestante <= 0
                      ? "Quitado na entrada"
                      : `${valoresForm.quantidadeParcelas}x de ${moeda(resumoValores.valorParcela)}`}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ATALHOS_PARCELAS.map((qtd) => (
                    <button
                      key={qtd}
                      type="button"
                      onClick={() => ajustarParcelas(qtd)}
                      className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                        valoresForm.quantidadeParcelas === qtd
                          ? "bg-primary text-primary-foreground"
                          : "border border-border/70 bg-secondary/40 text-muted-foreground"
                      }`}
                    >
                      {qtd}x
                    </button>
                  ))}
                </div>
                <Input
                  id="modal-parcelas-condicao"
                  type="number"
                  min="1"
                  max="36"
                  value={valoresForm.quantidadeParcelas}
                  onChange={(e) => ajustarParcelas(Number(e.target.value) || 1)}
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" onClick={onFechar}>
                Concluir
              </Button>
            </DialogFooter>
          </>
        )}

        {modalAtivo === "meios_pagamento" && (
          <>
            <DialogHeader>
              <DialogTitle>Meios de pagamento</DialogTitle>
              <DialogDescription>
                Selecione um ou mais meios aceitos: Pix, dinheiro, cartão, boleto ou transferência.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 py-1">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    atualizarCondicao(
                      "meiosPagamento",
                      MEIOS_PAGAMENTO_ORCAMENTO.map((m) => m.id),
                    )
                  }
                  className="rounded-md border border-border/70 bg-secondary/40 px-2.5 py-1 text-xs font-semibold text-muted-foreground hover:text-foreground"
                >
                  Selecionar todos
                </button>
                <button
                  type="button"
                  onClick={() => atualizarCondicao("meiosPagamento", ["pix"])}
                  className="rounded-md border border-border/70 bg-secondary/40 px-2.5 py-1 text-xs font-semibold text-muted-foreground hover:text-foreground"
                >
                  Somente Pix
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {MEIOS_PAGAMENTO_ORCAMENTO.map((m) => {
                  const Icone = ICONES_MEIO[m.id];
                  const ativo = condicoes.meiosPagamento.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => alternarMeioPagamento(m.id)}
                      className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-all ${
                        ativo
                          ? "border-primary bg-primary/15 text-foreground ring-1 ring-primary"
                          : "border-border/70 bg-card/70 text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <div className="flex w-full items-center justify-between">
                        <Icone className={`h-4 w-4 ${ativo ? "text-primary" : ""}`} />
                        {ativo && <CheckCircle2 className="h-3.5 w-3.5 text-primary" />}
                      </div>
                      <span className="text-xs font-bold">{m.label}</span>
                      <span className="text-[10px] text-muted-foreground">{m.descricaoCurta}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <DialogFooter>
              <Button type="button" onClick={onFechar}>
                Concluir
              </Button>
            </DialogFooter>
          </>
        )}

        {modalAtivo === "prazos" && (
          <>
            <DialogHeader>
              <DialogTitle>Prazos de entrega e execução</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-1">
              <div className="grid gap-1.5">
                <Label htmlFor="modal-prazo-entrega">Prazo de entrega</Label>
                <Input
                  id="modal-prazo-entrega"
                  value={condicoes.prazoEntrega}
                  onChange={(e) => atualizarCondicao("prazoEntrega", e.target.value)}
                  placeholder="Ex.: Imediato, 3 dias úteis..."
                  maxLength={140}
                />
                <div className="flex flex-wrap gap-1.5">
                  {PRAZOS_ENTREGA_SUGESTOES.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => atualizarCondicao("prazoEntrega", s)}
                      className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                        condicoes.prazoEntrega === s
                          ? "bg-primary text-primary-foreground"
                          : "border border-border/70 bg-secondary/40 text-muted-foreground"
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="modal-prazo-execucao">Prazo de execução do serviço</Label>
                <Input
                  id="modal-prazo-execucao"
                  value={condicoes.prazoExecucaoServico}
                  onChange={(e) => atualizarCondicao("prazoExecucaoServico", e.target.value)}
                  placeholder="Ex.: No mesmo dia, 1 a 2 dias úteis..."
                  maxLength={140}
                />
                <div className="flex flex-wrap gap-1.5">
                  {PRAZOS_EXECUCAO_SUGESTOES.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => atualizarCondicao("prazoExecucaoServico", s)}
                      className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                        condicoes.prazoExecucaoServico === s
                          ? "bg-primary text-primary-foreground"
                          : "border border-border/70 bg-secondary/40 text-muted-foreground"
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" onClick={onFechar}>
                Concluir
              </Button>
            </DialogFooter>
          </>
        )}

        {modalAtivo === "garantia" && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-primary" />
                <span>Garantia dos produtos e serviços</span>
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-3 py-1">
              <Textarea
                rows={3}
                value={condicoes.garantiaProdutosServicos}
                onChange={(e) => atualizarCondicao("garantiaProdutosServicos", e.target.value)}
                placeholder="Descreva prazos e cobertura para peças e mão de obra..."
                maxLength={400}
              />
              <div className="flex flex-wrap gap-1.5">
                {GARANTIAS_SUGESTOES.map((texto, idx) => (
                  <button
                    key={texto}
                    type="button"
                    onClick={() => atualizarCondicao("garantiaProdutosServicos", texto)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                      condicoes.garantiaProdutosServicos === texto
                        ? "bg-primary text-primary-foreground"
                        : "border border-border/70 bg-secondary/40 text-muted-foreground"
                    }`}
                  >
                    {ROTULOS_GARANTIA[idx]}
                  </button>
                ))}
              </div>
            </div>
            <DialogFooter>
              <Button type="button" onClick={onFechar}>
                Concluir
              </Button>
            </DialogFooter>
          </>
        )}

        {modalAtivo === "condicoes_instalacao" && (
          <>
            <DialogHeader>
              <DialogTitle>Condições de instalação</DialogTitle>
            </DialogHeader>
            <div className="space-y-3 py-1">
              <Textarea
                rows={3}
                value={condicoes.condicoesInstalacao}
                onChange={(e) => atualizarCondicao("condicoesInstalacao", e.target.value)}
                placeholder="Requisitos do local, testes em bancada ou retirada em loja..."
                maxLength={600}
              />
              <div className="flex flex-wrap gap-1.5">
                {CONDICOES_INSTALACAO_SUGESTOES.map((texto, idx) => (
                  <button
                    key={texto}
                    type="button"
                    onClick={() => atualizarCondicao("condicoesInstalacao", texto)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                      condicoes.condicoesInstalacao === texto
                        ? "bg-primary text-primary-foreground"
                        : "border border-border/70 bg-secondary/40 text-muted-foreground"
                    }`}
                  >
                    {ROTULOS_INSTALACAO[idx]}
                  </button>
                ))}
              </div>
            </div>
            <DialogFooter>
              <Button type="button" onClick={onFechar}>
                Concluir
              </Button>
            </DialogFooter>
          </>
        )}

        {modalAtivo === "observacoes_termos" && (
          <>
            <DialogHeader>
              <DialogTitle>Observações gerais e Termos comerciais</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-1">
              <div className="grid gap-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="modal-observacoes">Observações gerais</Label>
                  <span className="text-[11px] text-muted-foreground">
                    {observacoes.length}/1500
                  </span>
                </div>
                <Textarea
                  id="modal-observacoes"
                  rows={3}
                  value={observacoes}
                  onChange={(e) => onChangeObservacoes(e.target.value)}
                  placeholder="Acessórios inclusos, orientações técnicas ou anotações..."
                  maxLength={1500}
                />
              </div>

              <div className="grid gap-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label htmlFor="modal-termos">Termos e condições comerciais</Label>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => atualizarCondicao("termosComerciais", TERMO_COMERCIAL_PADRAO)}
                      className="rounded-md border border-primary/40 bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary"
                    >
                      Aplicar termo padrão BR3 Tech
                    </button>
                    {condicoes.termosComerciais && (
                      <button
                        type="button"
                        onClick={() => atualizarCondicao("termosComerciais", "")}
                        className="rounded-md border border-border/70 bg-secondary/40 px-2 py-0.5 text-[11px] text-muted-foreground"
                      >
                        Limpar
                      </button>
                    )}
                  </div>
                </div>
                <Textarea
                  id="modal-termos"
                  rows={4}
                  value={condicoes.termosComerciais}
                  onChange={(e) => atualizarCondicao("termosComerciais", e.target.value)}
                  placeholder="Cláusulas comerciais, política de reserva e cancelamento..."
                  maxLength={2500}
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" onClick={onFechar}>
                Concluir
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
