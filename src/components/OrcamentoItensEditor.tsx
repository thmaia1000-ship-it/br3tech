import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  GripVertical,
  Minus,
  Package,
  PackageSearch,
  Plus,
  Search,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { moeda } from "@/lib/br3";
import {
  SERVICOS_PADRAO_CATALOGO,
  UNIDADES_MEDIDA_PADRAO,
  arredondarMoeda,
  calcularTotaisOrcamento,
  calcularValoresItem,
  criarItemVazio,
  listarOrcamentosEmitidos,
  type ItemOrcamento,
  type TipoItemOrcamento,
} from "@/lib/orcamentos";

interface PecaEstoqueCatalogo {
  id: string;
  codigo: string | null;
  nome: string;
  quantidade: number;
  quantidade_minima: number;
  preco: number;
}

interface ItemCatalogoUnificado {
  chave: string;
  tipo: TipoItemOrcamento;
  codigo: string;
  nome: string;
  descricao: string;
  unidade: string;
  valorUnitario: number;
  pecaId: string | null;
  estoqueDisponivel: number | null;
  estoqueMinimo: number | null;
}

interface OrcamentoItensSecaoProps {
  tipo: TipoItemOrcamento;
  itens: ItemOrcamento[];
  onChange: (novosItens: ItemOrcamento[]) => void;
}

const SECAO_CONFIG: Record<
  TipoItemOrcamento,
  {
    titulo: string;
    singular: string;
    subtitulo: string;
    botaoAdicionar: string;
    botaoImportar: string;
    tituloCatalogo: string;
    buscaPlaceholder: string;
    vazioTitulo: string;
    vazioTexto: string;
    codigoPlaceholder: string;
    nomeLabel: string;
    nomePlaceholder: string;
    descricaoPlaceholder: string;
    badgeClass: string;
    icon: typeof Package;
  }
> = {
  produto: {
    titulo: "Produtos",
    singular: "Produto",
    subtitulo: "Adicione peças e produtos manualmente ou importe diretamente do estoque.",
    botaoAdicionar: "Adicionar Produto",
    botaoImportar: "Importar do estoque",
    tituloCatalogo: "Estoque de Peças & Produtos",
    buscaPlaceholder: "Buscar produto ou peça por nome ou código...",
    vazioTitulo: "Nenhum produto adicionado ainda",
    vazioTexto: "Adicione produtos manualmente ou importe peças já cadastradas no estoque.",
    codigoPlaceholder: "Ex.: TL-IP11",
    nomeLabel: "Nome do produto *",
    nomePlaceholder: "Ex.: Tela iPhone 13 Pro OLED",
    descricaoPlaceholder: "Especificações, marca, compatibilidade ou garantia do produto...",
    badgeClass: "bg-sky-500/15 text-sky-300 border border-sky-500/30",
    icon: Package,
  },
  servico: {
    titulo: "Serviços",
    singular: "Serviço",
    subtitulo: "Adicione mão de obra e serviços técnicos ou importe do catálogo.",
    botaoAdicionar: "Adicionar Serviço",
    botaoImportar: "Importar serviço",
    tituloCatalogo: "Catálogo de Serviços Técnicos",
    buscaPlaceholder: "Buscar serviço por nome ou código...",
    vazioTitulo: "Nenhum serviço adicionado ainda",
    vazioTexto: "Adicione serviços técnicos manualmente ou importe modelos do catálogo.",
    codigoPlaceholder: "Ex.: SRV-001",
    nomeLabel: "Nome do serviço *",
    nomePlaceholder: "Ex.: Mão de obra troca de display",
    descricaoPlaceholder: "Escopo técnico, etapas de execução ou garantia do serviço...",
    badgeClass: "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30",
    icon: Wrench,
  },
};

function reindexarOrdem(lista: ItemOrcamento[]): ItemOrcamento[] {
  return lista.map((item, idx) => ({ ...item, ordem: idx + 1 }));
}

function gerarCodigoSugerido(tipo: TipoItemOrcamento, listaAtual: ItemOrcamento[]): string {
  const prefixo = tipo === "produto" ? "PRD" : "SRV";
  const usados = new Set(listaAtual.map((it) => it.codigo.trim().toUpperCase()));
  let n = listaAtual.length + 1;
  let codigo = `${prefixo}-${String(n).padStart(3, "0")}`;
  while (usados.has(codigo)) {
    n += 1;
    codigo = `${prefixo}-${String(n).padStart(3, "0")}`;
  }
  return codigo;
}

export function OrcamentoItensSecao({ tipo, itens, onChange }: OrcamentoItensSecaoProps) {
  const cfg = SECAO_CONFIG[tipo];
  const SecaoIcon = cfg.icon;

  const [catalogoAberto, setCatalogoAberto] = useState(false);
  const [buscaCatalogo, setBuscaCatalogo] = useState("");
  const [itensRecolhidos, setItensRecolhidos] = useState<Record<string, boolean>>({});
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const { data: pecasEstoque = [], isLoading: carregandoPecas } = useQuery<PecaEstoqueCatalogo[]>({
    queryKey: ["catalogo-pecas-orcamento"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("pecas")
        .select("id, codigo, nome, quantidade, quantidade_minima, preco")
        .order("nome");
      if (error) {
        console.warn("Aviso ao carregar estoque de peças:", error.message);
        return [];
      }
      return (data ?? []) as PecaEstoqueCatalogo[];
    },
    enabled: tipo === "produto",
    staleTime: 60_000,
  });

  const catalogoDisponivel = useMemo<ItemCatalogoUnificado[]>(() => {
    const lista: ItemCatalogoUnificado[] = [];
    const chavesVistas = new Set<string>();

    if (tipo === "produto") {
      for (const peca of pecasEstoque) {
        const codigoLimpo = (peca.codigo || "").trim();
        chavesVistas.add(`${codigoLimpo.toUpperCase()}:${peca.nome.trim().toLowerCase()}`);
        lista.push({
          chave: `peca-${peca.id}`,
          tipo: "produto",
          codigo: codigoLimpo,
          nome: peca.nome,
          descricao: "Peça / produto cadastrado no estoque.",
          unidade: "UN",
          valorUnitario: Number(peca.preco || 0),
          pecaId: peca.id,
          estoqueDisponivel: Number(peca.quantidade ?? 0),
          estoqueMinimo: Number(peca.quantidade_minima ?? 0),
        });
      }
    } else {
      for (const srv of SERVICOS_PADRAO_CATALOGO) {
        chavesVistas.add(`${srv.codigo.toUpperCase()}:${srv.nome.toLowerCase()}`);
        lista.push({
          chave: `srv-${srv.codigo}`,
          tipo: "servico",
          codigo: srv.codigo,
          nome: srv.nome,
          descricao: srv.descricao,
          unidade: srv.unidade,
          valorUnitario: srv.valorSugerido,
          pecaId: null,
          estoqueDisponivel: null,
          estoqueMinimo: null,
        });
      }
    }

    for (const orc of listarOrcamentosEmitidos()) {
      for (const it of orc.itens) {
        if (it.tipo !== tipo || !it.nome.trim()) continue;
        const key = `${it.codigo.trim().toUpperCase()}:${it.nome.trim().toLowerCase()}`;
        if (chavesVistas.has(key)) continue;
        chavesVistas.add(key);
        lista.push({
          chave: `hist-${it.id}`,
          tipo,
          codigo: it.codigo,
          nome: it.nome,
          descricao: it.descricao,
          unidade: it.unidade || (tipo === "produto" ? "UN" : "SERV"),
          valorUnitario: it.valorUnitario,
          pecaId: it.pecaId ?? null,
          estoqueDisponivel: it.estoqueDisponivel ?? null,
          estoqueMinimo: null,
        });
      }
    }

    return lista;
  }, [tipo, pecasEstoque]);

  const catalogoFiltrado = useMemo(() => {
    const termo = buscaCatalogo.trim().toLowerCase();
    if (!termo) return catalogoDisponivel;
    return catalogoDisponivel.filter((entry) =>
      [entry.nome, entry.codigo, entry.descricao]
        .filter(Boolean)
        .some((campo) => campo.toLowerCase().includes(termo)),
    );
  }, [catalogoDisponivel, buscaCatalogo]);

  const subtotalSecao = useMemo(() => calcularTotaisOrcamento(itens).totalGeral, [itens]);

  function adicionarItemManual() {
    const novo = criarItemVazio(tipo, itens.length + 1, gerarCodigoSugerido(tipo, itens));
    onChange(reindexarOrdem([...itens, novo]));
    setItensRecolhidos((prev) => ({ ...prev, [novo.id]: false }));
  }

  function importarDoCatalogo(entry: ItemCatalogoUnificado) {
    const calc = calcularValoresItem(1, entry.valorUnitario, 0);
    const novo: ItemOrcamento = {
      ...criarItemVazio(tipo, itens.length + 1, entry.codigo),
      codigo: entry.codigo || gerarCodigoSugerido(tipo, itens),
      nome: entry.nome,
      descricao: entry.descricao,
      unidade: entry.unidade,
      quantidade: 1,
      valorUnitario: arredondarMoeda(entry.valorUnitario),
      desconto: 0,
      valorTotal: calc.valorTotal,
      pecaId: entry.pecaId,
      estoqueDisponivel: entry.estoqueDisponivel,
    };
    onChange(reindexarOrdem([...itens, novo]));
    setItensRecolhidos((prev) => ({ ...prev, [novo.id]: false }));
    toast.success(`${cfg.singular} "${entry.nome}" adicionado ao orçamento.`);
  }

  function atualizarItem(id: string, patch: Partial<ItemOrcamento>) {
    const atualizados = itens.map((item) => {
      if (item.id !== id) return item;
      const proximo: ItemOrcamento = { ...item, ...patch, tipo };
      const calc = calcularValoresItem(proximo.quantidade, proximo.valorUnitario, proximo.desconto);
      return {
        ...proximo,
        valorTotal: calc.valorTotal,
      };
    });
    onChange(reindexarOrdem(atualizados));
  }

  function removerItem(id: string) {
    const itemAlvo = itens.find((i) => i.id === id);
    onChange(reindexarOrdem(itens.filter((i) => i.id !== id)));
    if (itemAlvo?.nome.trim()) {
      toast.info(`${cfg.singular} "${itemAlvo.nome}" removido.`);
    }
  }

  function moverItem(indiceOrigem: number, indiceDestino: number) {
    if (
      indiceOrigem < 0 ||
      indiceDestino < 0 ||
      indiceOrigem >= itens.length ||
      indiceDestino >= itens.length ||
      indiceOrigem === indiceDestino
    ) {
      return;
    }
    const copia = [...itens];
    const [movido] = copia.splice(indiceOrigem, 1);
    if (!movido) return;
    copia.splice(indiceDestino, 0, movido);
    onChange(reindexarOrdem(copia));
  }

  function alternarRecolher(id: string) {
    setItensRecolhidos((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  return (
    <section
      aria-label={cfg.titulo}
      className="rounded-2xl border border-border/70 bg-card/85 p-5 shadow-sm backdrop-blur-xl sm:p-6"
    >
      <div className="flex flex-col gap-3 border-b border-border/60 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-primary">
            <SecaoIcon className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-foreground">{cfg.titulo}</h2>
              <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                {itens.length}
              </span>
              {itens.length > 0 && (
                <span className="font-mono text-xs font-bold text-primary">
                  {moeda(subtotalSecao)}
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground">{cfg.subtitulo}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setCatalogoAberto((v) => !v)}
            className="gap-1.5 border-primary/40 text-xs text-primary hover:bg-primary/10"
          >
            <PackageSearch className="h-3.5 w-3.5" />
            <span>{catalogoAberto ? "Ocultar catálogo" : cfg.botaoImportar}</span>
          </Button>
          <Button type="button" size="sm" onClick={adicionarItemManual} className="gap-1.5 text-xs">
            <Plus className="h-3.5 w-3.5" />
            <span>{cfg.botaoAdicionar}</span>
          </Button>
        </div>
      </div>

      {/* Catálogo dedicado ao tipo da seção */}
      {catalogoAberto && (
        <div className="mt-4 space-y-3 rounded-xl border border-primary/30 bg-secondary/35 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wider text-primary">
              {cfg.tituloCatalogo}
            </p>
            <button
              type="button"
              onClick={() => setCatalogoAberto(false)}
              className="rounded-md p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
              aria-label={`Fechar catálogo de ${cfg.titulo.toLowerCase()}`}
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder={cfg.buscaPlaceholder}
              value={buscaCatalogo}
              onChange={(e) => setBuscaCatalogo(e.target.value)}
              className="h-9 pl-9 text-xs"
            />
          </div>

          {tipo === "produto" && carregandoPecas ? (
            <p className="py-2 text-xs text-muted-foreground">Carregando itens do estoque...</p>
          ) : catalogoFiltrado.length === 0 ? (
            <p className="py-2 text-xs text-muted-foreground">
              Nenhum item encontrado para a busca informada. Utilize o botão {cfg.botaoAdicionar}{" "}
              acima para inserir manualmente.
            </p>
          ) : (
            <div className="grid max-h-60 grid-cols-1 gap-2 overflow-y-auto pr-1 md:grid-cols-2">
              {catalogoFiltrado.map((entry) => {
                const estoqueBaixo =
                  entry.estoqueDisponivel !== null &&
                  entry.estoqueMinimo !== null &&
                  entry.estoqueDisponivel <= entry.estoqueMinimo;

                return (
                  <div
                    key={entry.chave}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-card/90 p-3"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {entry.codigo && (
                          <span className="font-mono text-[11px] font-semibold text-muted-foreground">
                            {entry.codigo}
                          </span>
                        )}
                        {entry.estoqueDisponivel !== null && (
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                              entry.estoqueDisponivel <= 0
                                ? "bg-destructive/15 text-destructive"
                                : estoqueBaixo
                                  ? "bg-amber-500/15 text-amber-300"
                                  : "bg-secondary text-muted-foreground"
                            }`}
                          >
                            Estoque: {entry.estoqueDisponivel} {entry.unidade}
                          </span>
                        )}
                      </div>
                      <p className="truncate text-xs font-semibold text-foreground">{entry.nome}</p>
                      <p className="text-xs font-bold text-primary">
                        {moeda(entry.valorUnitario)}{" "}
                        <span className="text-[10px] font-normal text-muted-foreground">
                          / {entry.unidade}
                        </span>
                      </p>
                    </div>

                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => importarDoCatalogo(entry)}
                      className="shrink-0 gap-1 text-xs"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Importar</span>
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Lista dinâmica de itens deste tipo */}
      {itens.length === 0 ? (
        <div className="mt-5 rounded-xl border border-dashed border-border/80 bg-secondary/20 p-6 text-center">
          <SecaoIcon className="mx-auto h-7 w-7 text-muted-foreground/60" />
          <p className="mt-2 text-sm font-semibold text-foreground">{cfg.vazioTitulo}</p>
          <p className="mt-1 text-xs text-muted-foreground">{cfg.vazioTexto}</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Button
              type="button"
              size="sm"
              onClick={adicionarItemManual}
              className="gap-1.5 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{cfg.botaoAdicionar}</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setCatalogoAberto(true)}
              className="gap-1.5 text-xs"
            >
              <PackageSearch className="h-3.5 w-3.5" />
              <span>{cfg.botaoImportar}</span>
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-5 space-y-4">
          {itens.map((item, idx) => {
            const recolhido = Boolean(itensRecolhidos[item.id]);
            const calc = calcularValoresItem(item.quantidade, item.valorUnitario, item.desconto);
            const descontoExcedeBruto = item.desconto > calc.subtotalBruto;
            const estoqueInsuficiente =
              tipo === "produto" &&
              typeof item.estoqueDisponivel === "number" &&
              item.quantidade > item.estoqueDisponivel;

            return (
              <div
                key={item.id}
                draggable
                onDragStart={() => setDragIndex(idx)}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverIndex !== idx) setDragOverIndex(idx);
                }}
                onDragLeave={() => {
                  if (dragOverIndex === idx) setDragOverIndex(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragIndex !== null && dragIndex !== idx) {
                    moverItem(dragIndex, idx);
                  }
                  setDragIndex(null);
                  setDragOverIndex(null);
                }}
                onDragEnd={() => {
                  setDragIndex(null);
                  setDragOverIndex(null);
                }}
                className={`rounded-xl border bg-secondary/25 p-4 transition-all ${
                  dragOverIndex === idx
                    ? "border-primary ring-2 ring-primary/30"
                    : "border-border/70"
                }`}
              >
                {/* Cabeçalho do item */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 pb-3">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span
                      className="cursor-grab text-muted-foreground hover:text-foreground"
                      title="Arraste para reorganizar"
                    >
                      <GripVertical className="h-4 w-4" />
                    </span>
                    <span className="rounded-md bg-secondary px-2 py-0.5 font-mono text-xs font-bold text-foreground">
                      #{idx + 1}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${cfg.badgeClass}`}
                    >
                      <SecaoIcon className="h-3 w-3" />
                      <span>{cfg.singular}</span>
                    </span>
                    {item.nome.trim() && (
                      <span className="max-w-[220px] truncate text-xs font-semibold text-foreground sm:max-w-xs">
                        {item.nome}
                      </span>
                    )}
                    {estoqueInsuficiente && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                        <AlertTriangle className="h-3 w-3" />
                        <span>Estoque disp.: {item.estoqueDisponivel}</span>
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <span className="mr-2 font-mono text-sm font-extrabold text-primary">
                      {moeda(calc.valorTotal)}
                    </span>

                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={idx === 0}
                      onClick={() => moverItem(idx, idx - 1)}
                      aria-label={`Mover ${cfg.singular.toLowerCase()} ${idx + 1} para cima`}
                      title="Mover para cima"
                      className="h-8 w-8"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={idx === itens.length - 1}
                      onClick={() => moverItem(idx, idx + 1)}
                      aria-label={`Mover ${cfg.singular.toLowerCase()} ${idx + 1} para baixo`}
                      title="Mover para baixo"
                      className="h-8 w-8"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => alternarRecolher(item.id)}
                      aria-label={recolhido ? "Expandir item" : "Recolher item"}
                      title={recolhido ? "Expandir item" : "Recolher item"}
                      className="h-8 w-8"
                    >
                      {recolhido ? (
                        <ChevronDown className="h-4 w-4" />
                      ) : (
                        <ChevronUp className="h-4 w-4" />
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => removerItem(item.id)}
                      aria-label={`Remover ${cfg.singular.toLowerCase()} ${idx + 1}`}
                      title={`Remover ${cfg.singular.toLowerCase()}`}
                      className="h-8 w-8 text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                {/* Campos do item */}
                {!recolhido && (
                  <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-12">
                    {/* Código do item */}
                    <div className="grid gap-1.5 lg:col-span-3">
                      <Label htmlFor={`item-codigo-${item.id}`}>Código do item</Label>
                      <Input
                        id={`item-codigo-${item.id}`}
                        value={item.codigo}
                        onChange={(e) => atualizarItem(item.id, { codigo: e.target.value })}
                        placeholder={cfg.codigoPlaceholder}
                        maxLength={40}
                        className="font-mono"
                      />
                    </div>

                    {/* Nome */}
                    <div className="grid gap-1.5 lg:col-span-6">
                      <Label htmlFor={`item-nome-${item.id}`}>{cfg.nomeLabel}</Label>
                      <Input
                        id={`item-nome-${item.id}`}
                        value={item.nome}
                        onChange={(e) => atualizarItem(item.id, { nome: e.target.value })}
                        placeholder={cfg.nomePlaceholder}
                        maxLength={140}
                        required
                      />
                    </div>

                    {/* Unidade de medida */}
                    <div className="grid gap-1.5 sm:col-span-2 lg:col-span-3">
                      <Label htmlFor={`item-unidade-${item.id}`}>Unidade de medida</Label>
                      <select
                        id={`item-unidade-${item.id}`}
                        value={item.unidade}
                        onChange={(e) => atualizarItem(item.id, { unidade: e.target.value })}
                        className="h-10 w-full rounded-md border border-input bg-background px-2.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                      >
                        {!UNIDADES_MEDIDA_PADRAO.includes(
                          item.unidade as (typeof UNIDADES_MEDIDA_PADRAO)[number],
                        ) && <option value={item.unidade}>{item.unidade}</option>}
                        {UNIDADES_MEDIDA_PADRAO.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Descrição detalhada */}
                    <div className="grid gap-1.5 sm:col-span-2 lg:col-span-12">
                      <Label htmlFor={`item-descricao-${item.id}`}>Descrição detalhada</Label>
                      <Textarea
                        id={`item-descricao-${item.id}`}
                        rows={2}
                        value={item.descricao}
                        onChange={(e) => atualizarItem(item.id, { descricao: e.target.value })}
                        placeholder={cfg.descricaoPlaceholder}
                        maxLength={600}
                      />
                    </div>

                    {/* Quantidade */}
                    <div className="grid gap-1.5 lg:col-span-3">
                      <Label htmlFor={`item-qtd-${item.id}`}>Quantidade *</Label>
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="h-10 w-9 shrink-0"
                          onClick={() =>
                            atualizarItem(item.id, {
                              quantidade: Math.max(1, arredondarMoeda(item.quantidade - 1)),
                            })
                          }
                          aria-label="Diminuir quantidade"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </Button>
                        <Input
                          id={`item-qtd-${item.id}`}
                          type="number"
                          step="any"
                          min="0.01"
                          value={item.quantidade}
                          onChange={(e) =>
                            atualizarItem(item.id, {
                              quantidade: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="text-center font-semibold"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="h-10 w-9 shrink-0"
                          onClick={() =>
                            atualizarItem(item.id, {
                              quantidade: arredondarMoeda(item.quantidade + 1),
                            })
                          }
                          aria-label="Aumentar quantidade"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>

                    {/* Valor unitário */}
                    <div className="grid gap-1.5 lg:col-span-3">
                      <Label htmlFor={`item-unit-${item.id}`}>Valor unitário (R$) *</Label>
                      <Input
                        id={`item-unit-${item.id}`}
                        type="number"
                        step="0.01"
                        min="0"
                        value={item.valorUnitario}
                        onChange={(e) =>
                          atualizarItem(item.id, {
                            valorUnitario: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                      />
                    </div>

                    {/* Desconto individual */}
                    <div className="grid gap-1.5 lg:col-span-3">
                      <div className="flex items-center justify-between gap-2">
                        <Label htmlFor={`item-desc-${item.id}`}>Desconto (R$)</Label>
                        <div className="flex items-center gap-1">
                          {[0, 5, 10].map((pct) => (
                            <button
                              key={pct}
                              type="button"
                              onClick={() =>
                                atualizarItem(item.id, {
                                  desconto:
                                    pct === 0
                                      ? 0
                                      : arredondarMoeda((calc.subtotalBruto * pct) / 100),
                                })
                              }
                              className="rounded border border-border/70 bg-background px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground hover:text-foreground"
                            >
                              {pct === 0 ? "0" : `${pct}%`}
                            </button>
                          ))}
                        </div>
                      </div>
                      <Input
                        id={`item-desc-${item.id}`}
                        type="number"
                        step="0.01"
                        min="0"
                        value={item.desconto}
                        onChange={(e) =>
                          atualizarItem(item.id, {
                            desconto: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                      />
                      {descontoExcedeBruto && (
                        <p className="text-[11px] text-amber-400">
                          Desconto limitado ao subtotal bruto ({moeda(calc.subtotalBruto)}).
                        </p>
                      )}
                    </div>

                    {/* Valor total do item */}
                    <div className="grid gap-1.5 lg:col-span-3">
                      <Label>Valor total do item</Label>
                      <div className="flex h-10 items-center justify-between rounded-md border border-primary/30 bg-primary/10 px-3">
                        <span className="text-[11px] text-muted-foreground">Total</span>
                        <span className="font-mono text-sm font-extrabold text-primary">
                          {moeda(calc.valorTotal)}
                        </span>
                      </div>
                      {calc.descontoAplicado > 0 && (
                        <p className="text-[11px] text-muted-foreground">
                          Bruto {moeda(calc.subtotalBruto)} − {moeda(calc.descontoAplicado)}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
