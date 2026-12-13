import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Loader2,
  Minus,
  Package,
  Pencil,
  Plus,
  PlusCircle,
  Search,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { moeda } from "@/lib/br3";
import {
  SERVICOS_PADRAO_CATALOGO,
  UNIDADES_MEDIDA_PADRAO,
  adicionarServicoCatalogoCustom,
  arredondarMoeda,
  calcularValoresItem,
  criarItemVazio,
  listarCatalogoServicosCustom,
  listarOrcamentosEmitidos,
  type ItemOrcamento,
  type ServicoCatalogoCustom,
  type TipoItemOrcamento,
} from "@/lib/orcamentos";

interface PecaCatalogoItem {
  id: string;
  codigo: string | null;
  nome: string;
  quantidade: number;
  quantidade_minima: number;
  preco: number;
  custo: number;
}

interface ItemCatalogoUnificado {
  chave: string;
  codigo: string;
  nome: string;
  descricao: string;
  unidade: string;
  valorUnitario: number;
  custoUnitario: number | null;
  fotoUrl: string | null;
  pecaId: string | null;
  estoqueDisponivel: number | null;
}

export interface OrcamentoAdicionarItemViewProps {
  tipo: TipoItemOrcamento;
  itens: ItemOrcamento[];
  onChange: (novosItens: ItemOrcamento[]) => void;
  onFecharModal: () => void;
}

const UI_COPY: Record<
  TipoItemOrcamento,
  {
    headerAdicionar: string;
    headerEditar: string;
    headerLista: string;
    abaCadastrar: string;
    buscaCatalogoPlaceholder: string;
    vazioCatalogo: string;
    botaoCadastrarManual: string;
    nomePlaceholder: string;
    unidadePadrao: string;
    unidadePlaceholder: string;
    prefixoCodigo: string;
    codigoPlaceholder: string;
    linkCodigoDescontoOcultar: string;
    linkCodigoDescontoMostrar: string;
    checkboxCatalogo: string;
    ctaAdicionar: string;
    botaoAdicionarLista: string;
    toastErroNome: string;
  }
> = {
  produto: {
    headerAdicionar: "Adicionar produto ao pedido",
    headerEditar: "Editar produto do pedido",
    headerLista: "Produtos no pedido",
    abaCadastrar: "Cadastrar produto",
    buscaCatalogoPlaceholder: "Buscar produto no catálogo ou estoque...",
    vazioCatalogo: "Nenhum produto encontrado no catálogo para essa busca.",
    botaoCadastrarManual: "Cadastrar novo produto manualmente",
    nomePlaceholder: "Qual é o produto?",
    unidadePadrao: "UN",
    unidadePlaceholder: "Unidade de medida (ex.: UN, PC, KIT, M)",
    prefixoCodigo: "PRD",
    codigoPlaceholder: "Código (ex.: PRD-001)",
    linkCodigoDescontoOcultar: "− Ocultar código e desconto do item",
    linkCodigoDescontoMostrar: "+ Informar código ou desconto neste produto",
    checkboxCatalogo: "Salvar produto no meu catálogo",
    ctaAdicionar: "adicionar esse produto",
    botaoAdicionarLista: "Adicionar produto ao pedido",
    toastErroNome: "Informe o nome do produto.",
  },
  servico: {
    headerAdicionar: "Adicionar serviço ao pedido",
    headerEditar: "Editar serviço do pedido",
    headerLista: "Serviços no pedido",
    abaCadastrar: "Cadastrar serviço",
    buscaCatalogoPlaceholder: "Buscar serviço no catálogo técnico...",
    vazioCatalogo: "Nenhum serviço encontrado no catálogo para essa busca.",
    botaoCadastrarManual: "Cadastrar novo serviço manualmente",
    nomePlaceholder: "Qual é o serviço?",
    unidadePadrao: "SERV",
    unidadePlaceholder: "Unidade de medida (ex.: SERV, H, UN, KIT)",
    prefixoCodigo: "SRV",
    codigoPlaceholder: "Código (ex.: SRV-001)",
    linkCodigoDescontoOcultar: "− Ocultar código e desconto do serviço",
    linkCodigoDescontoMostrar: "+ Informar código ou desconto neste serviço",
    checkboxCatalogo: "Salvar serviço no meu catálogo",
    ctaAdicionar: "adicionar esse serviço",
    botaoAdicionarLista: "Adicionar serviço ao pedido",
    toastErroNome: "Informe o nome do serviço.",
  },
};

function gerarCodigoItem(prefixo: string, listaAtual: ItemOrcamento[]): string {
  const usados = new Set(listaAtual.map((it) => it.codigo.trim().toUpperCase()));
  let n = listaAtual.length + 1;
  let cand = `${prefixo}-${String(n).padStart(3, "0")}`;
  while (usados.has(cand)) {
    n += 1;
    cand = `${prefixo}-${String(n).padStart(3, "0")}`;
  }
  return cand;
}

async function comprimirImagemItem(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Não foi possível ler a imagem selecionada."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Arquivo de imagem inválido."));
      img.onload = () => {
        const maxSide = 320;
        const escala = Math.min(1, maxSide / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * escala));
        const height = Math.max(1, Math.round(img.height * escala));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", 0.78));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function OrcamentoAdicionarItemView({
  tipo,
  itens,
  onChange,
  onFecharModal,
}: OrcamentoAdicionarItemViewProps) {
  const copy = UI_COPY[tipo];
  const ItemIcone = tipo === "produto" ? Package : Wrench;
  const queryClient = useQueryClient();
  const inputFotoRef = useRef<HTMLInputElement | null>(null);

  const [modoTela, setModoTela] = useState<"adicionar" | "lista">(
    itens.length === 0 ? "adicionar" : "lista",
  );
  const [abaAdicionar, setAbaAdicionar] = useState<"catalogo" | "cadastrar">("cadastrar");
  const [itemEditandoId, setItemEditandoId] = useState<string | null>(null);
  const [buscaCatalogo, setBuscaCatalogo] = useState("");
  const [servicosCustomCatalogo, setServicosCustomCatalogo] = useState<ServicoCatalogoCustom[]>(
    () => listarCatalogoServicosCustom(),
  );

  // Campos do formulário (layout baseado na imagem anexada)
  const [fotoUrl, setFotoUrl] = useState<string | null>(null);
  const [carregandoFoto, setCarregandoFoto] = useState(false);
  const [nome, setNome] = useState("");
  const [descricao, setDescricao] = useState("");
  const [unidade, setUnidade] = useState(copy.unidadePadrao);
  const [precoUnitarioTxt, setPrecoUnitarioTxt] = useState("");
  const [quantidade, setQuantidade] = useState(1);
  const [custoAberta, setCustoAberta] = useState(true);
  const [custoUnitarioTxt, setCustoUnitarioTxt] = useState("");
  const [codigoOpcional, setCodigoOpcional] = useState("");
  const [descontoTxt, setDescontoTxt] = useState("");
  const [mostrarCamposExtras, setMostrarCamposExtras] = useState(false);
  const [salvarNoCatalogo, setSalvarNoCatalogo] = useState(false);
  const [salvandoItem, setSalvandoItem] = useState(false);

  const [pecaIdSelecionada, setPecaIdSelecionada] = useState<string | null>(null);
  const [estoqueSelecionado, setEstoqueSelecionado] = useState<number | null>(null);

  const { data: pecasEstoque = [], isLoading: carregandoPecas } = useQuery<PecaCatalogoItem[]>({
    queryKey: ["catalogo-pecas-orcamento"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("pecas")
        .select("id, codigo, nome, quantidade, quantidade_minima, preco, custo")
        .order("nome");
      if (error) {
        console.warn("Aviso ao carregar estoque de peças:", error.message);
        return [];
      }
      return (data ?? []) as PecaCatalogoItem[];
    },
    enabled: tipo === "produto",
    staleTime: 60_000,
  });

  const catalogoDisponivel = useMemo<ItemCatalogoUnificado[]>(() => {
    const lista: ItemCatalogoUnificado[] = [];
    const vistos = new Set<string>();

    if (tipo === "produto") {
      for (const p of pecasEstoque) {
        const cod = (p.codigo || "").trim();
        vistos.add(`${cod.toUpperCase()}:${p.nome.trim().toLowerCase()}`);
        lista.push({
          chave: `peca-${p.id}`,
          codigo: cod,
          nome: p.nome,
          descricao: "Produto cadastrado no catálogo / estoque.",
          unidade: "UN",
          valorUnitario: Number(p.preco || 0),
          custoUnitario: Number(p.custo || 0) > 0 ? Number(p.custo) : null,
          fotoUrl: null,
          pecaId: p.id,
          estoqueDisponivel: Number(p.quantidade ?? 0),
        });
      }
    } else {
      for (const srvCustom of servicosCustomCatalogo) {
        vistos.add(`${srvCustom.codigo.toUpperCase()}:${srvCustom.nome.toLowerCase()}`);
        lista.push({
          chave: `srv-custom-${srvCustom.id}`,
          codigo: srvCustom.codigo,
          nome: srvCustom.nome,
          descricao: srvCustom.descricao,
          unidade: srvCustom.unidade || "SERV",
          valorUnitario: srvCustom.valorUnitario,
          custoUnitario: srvCustom.custoUnitario,
          fotoUrl: srvCustom.fotoUrl,
          pecaId: null,
          estoqueDisponivel: null,
        });
      }

      for (const srvPadrao of SERVICOS_PADRAO_CATALOGO) {
        const chave = `${srvPadrao.codigo.toUpperCase()}:${srvPadrao.nome.toLowerCase()}`;
        if (vistos.has(chave)) continue;
        vistos.add(chave);
        lista.push({
          chave: `srv-${srvPadrao.codigo}`,
          codigo: srvPadrao.codigo,
          nome: srvPadrao.nome,
          descricao: srvPadrao.descricao,
          unidade: srvPadrao.unidade,
          valorUnitario: srvPadrao.valorSugerido,
          custoUnitario: null,
          fotoUrl: null,
          pecaId: null,
          estoqueDisponivel: null,
        });
      }
    }

    for (const orc of listarOrcamentosEmitidos()) {
      for (const it of orc.itens) {
        if (it.tipo !== tipo || !it.nome.trim()) continue;
        const chave = `${it.codigo.trim().toUpperCase()}:${it.nome.trim().toLowerCase()}`;
        if (vistos.has(chave)) continue;
        vistos.add(chave);
        lista.push({
          chave: `hist-${it.id}`,
          codigo: it.codigo,
          nome: it.nome,
          descricao: it.descricao,
          unidade: it.unidade || copy.unidadePadrao,
          valorUnitario: it.valorUnitario,
          custoUnitario: it.custoUnitario ?? null,
          fotoUrl: it.fotoUrl ?? null,
          pecaId: it.pecaId ?? null,
          estoqueDisponivel: it.estoqueDisponivel ?? null,
        });
      }
    }

    return lista;
  }, [tipo, pecasEstoque, copy.unidadePadrao, servicosCustomCatalogo]);

  const catalogoFiltrado = useMemo(() => {
    const t = buscaCatalogo.trim().toLowerCase();
    if (!t) return catalogoDisponivel;
    return catalogoDisponivel.filter(
      (c) =>
        c.nome.toLowerCase().includes(t) ||
        c.codigo.toLowerCase().includes(t) ||
        c.descricao.toLowerCase().includes(t),
    );
  }, [catalogoDisponivel, buscaCatalogo]);

  const precoNum = Math.max(0, Number(precoUnitarioTxt.replace(",", ".")) || 0);
  const custoNum = Math.max(0, Number(custoUnitarioTxt.replace(",", ".")) || 0);
  const descontoNum = Math.max(0, Number(descontoTxt.replace(",", ".")) || 0);

  const calcPreview = useMemo(
    () => calcularValoresItem(quantidade, precoNum, descontoNum),
    [quantidade, precoNum, descontoNum],
  );

  const lucroEstimado = useMemo(() => {
    if (!custoUnitarioTxt.trim() && precoNum <= 0) return null;
    const lucroUnit = arredondarMoeda(precoNum - custoNum);
    const lucroTotal = arredondarMoeda(calcPreview.valorTotal - custoNum * quantidade);
    const margemPct = precoNum > 0 ? arredondarMoeda((lucroUnit / precoNum) * 100) : 0;
    return { lucroUnit, lucroTotal, margemPct };
  }, [custoUnitarioTxt, precoNum, custoNum, calcPreview.valorTotal, quantidade]);

  function limparFormulario() {
    setItemEditandoId(null);
    setFotoUrl(null);
    setNome("");
    setDescricao("");
    setUnidade(copy.unidadePadrao);
    setPrecoUnitarioTxt("");
    setQuantidade(1);
    setCustoUnitarioTxt("");
    setCodigoOpcional("");
    setDescontoTxt("");
    setMostrarCamposExtras(false);
    setSalvarNoCatalogo(false);
    setPecaIdSelecionada(null);
    setEstoqueSelecionado(null);
  }

  function iniciarAdicao() {
    limparFormulario();
    setAbaAdicionar("cadastrar");
    setModoTela("adicionar");
  }

  function iniciarEdicao(item: ItemOrcamento) {
    setItemEditandoId(item.id);
    setFotoUrl(item.fotoUrl ?? null);
    setNome(item.nome);
    setDescricao(item.descricao);
    setUnidade(item.unidade || copy.unidadePadrao);
    setPrecoUnitarioTxt(item.valorUnitario > 0 ? String(item.valorUnitario) : "");
    setQuantidade(item.quantidade || 1);
    setCustoUnitarioTxt(
      item.custoUnitario !== null && item.custoUnitario !== undefined && item.custoUnitario > 0
        ? String(item.custoUnitario)
        : "",
    );
    setCodigoOpcional(item.codigo);
    setDescontoTxt(item.desconto > 0 ? String(item.desconto) : "");
    setMostrarCamposExtras(Boolean(item.codigo.trim() || item.desconto > 0));
    setSalvarNoCatalogo(false);
    setPecaIdSelecionada(item.pecaId ?? null);
    setEstoqueSelecionado(item.estoqueDisponivel ?? null);
    setAbaAdicionar("cadastrar");
    setModoTela("adicionar");
  }

  async function aoSelecionarFoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setCarregandoFoto(true);
    try {
      const comprimida = await comprimirImagemItem(file);
      setFotoUrl(comprimida);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao carregar foto.");
    } finally {
      setCarregandoFoto(false);
      e.target.value = "";
    }
  }

  function selecionarDoCatalogo(cat: ItemCatalogoUnificado) {
    const base = criarItemVazio(
      tipo,
      itens.length + 1,
      cat.codigo || gerarCodigoItem(copy.prefixoCodigo, itens),
    );
    const calc = calcularValoresItem(1, cat.valorUnitario, 0);
    const novo: ItemOrcamento = {
      ...base,
      nome: cat.nome,
      descricao: cat.descricao,
      unidade: cat.unidade || copy.unidadePadrao,
      quantidade: 1,
      valorUnitario: arredondarMoeda(cat.valorUnitario),
      desconto: 0,
      valorTotal: calc.valorTotal,
      custoUnitario: cat.custoUnitario,
      fotoUrl: cat.fotoUrl,
      pecaId: cat.pecaId,
      estoqueDisponivel: cat.estoqueDisponivel,
    };
    const atualizado = [...itens, novo].map((it, idx) => ({ ...it, ordem: idx + 1 }));
    onChange(atualizado);
    toast.success(`${cat.nome} adicionado ao orçamento!`);
    limparFormulario();
    setModoTela("lista");
  }

  async function salvarItemFormulario() {
    const nomeLimpo = nome.trim();
    if (nomeLimpo.length < 2) {
      toast.error(copy.toastErroNome);
      return;
    }

    setSalvandoItem(true);
    let pecaIdFinal = pecaIdSelecionada;

    try {
      const codigoFinal = codigoOpcional.trim() || gerarCodigoItem(copy.prefixoCodigo, itens);

      if (salvarNoCatalogo && !itemEditandoId) {
        if (tipo === "produto") {
          const { data: pecaCriada, error: pecaErr } = await supabase
            .from("pecas")
            .insert({
              codigo: codigoFinal,
              nome: nomeLimpo.slice(0, 140),
              preco: arredondarMoeda(precoNum),
              custo: arredondarMoeda(custoNum),
              quantidade: 1,
              quantidade_minima: 1,
            })
            .select("id")
            .single();

          if (pecaErr) {
            toast.warning(
              `Produto adicionado ao orçamento, mas não foi possível salvar no catálogo (${pecaErr.message}).`,
            );
          } else if (pecaCriada) {
            pecaIdFinal = pecaCriada.id;
            queryClient.invalidateQueries({ queryKey: ["catalogo-pecas-orcamento"] });
            queryClient.invalidateQueries({ queryKey: ["pecas"] });
          }
        } else {
          adicionarServicoCatalogoCustom({
            codigo: codigoFinal,
            nome: nomeLimpo.slice(0, 140),
            descricao: descricao.trim().slice(0, 600),
            unidade: (unidade.trim() || "SERV").slice(0, 16),
            valorUnitario: arredondarMoeda(precoNum),
            custoUnitario: custoUnitarioTxt.trim() ? arredondarMoeda(custoNum) : null,
            fotoUrl,
          });
          setServicosCustomCatalogo(listarCatalogoServicosCustom());
        }
      }

      const qtdSegura = Math.max(1, quantidade);
      const calc = calcularValoresItem(qtdSegura, precoNum, descontoNum);

      if (itemEditandoId) {
        const atualizados = itens.map((it) =>
          it.id === itemEditandoId
            ? {
                ...it,
                codigo: codigoFinal,
                nome: nomeLimpo.slice(0, 140),
                descricao: descricao.trim().slice(0, 600),
                unidade: (unidade.trim() || copy.unidadePadrao).slice(0, 16),
                quantidade: qtdSegura,
                valorUnitario: arredondarMoeda(precoNum),
                desconto: calc.descontoAplicado,
                valorTotal: calc.valorTotal,
                custoUnitario: custoUnitarioTxt.trim() ? arredondarMoeda(custoNum) : null,
                fotoUrl,
                pecaId: pecaIdFinal,
                estoqueDisponivel: estoqueSelecionado,
              }
            : it,
        );
        onChange(atualizados);
        toast.success(`"${nomeLimpo}" atualizado!`);
      } else {
        const base = criarItemVazio(tipo, itens.length + 1, codigoFinal);
        const novoItem: ItemOrcamento = {
          ...base,
          nome: nomeLimpo.slice(0, 140),
          descricao: descricao.trim().slice(0, 600),
          unidade: (unidade.trim() || copy.unidadePadrao).slice(0, 16),
          quantidade: qtdSegura,
          valorUnitario: arredondarMoeda(precoNum),
          desconto: calc.descontoAplicado,
          valorTotal: calc.valorTotal,
          custoUnitario: custoUnitarioTxt.trim() ? arredondarMoeda(custoNum) : null,
          fotoUrl,
          pecaId: pecaIdFinal,
          estoqueDisponivel: estoqueSelecionado,
        };
        const atualizados = [...itens, novoItem].map((it, idx) => ({ ...it, ordem: idx + 1 }));
        onChange(atualizados);
        toast.success(`"${nomeLimpo}" adicionado ao pedido!`);
      }

      limparFormulario();
      setModoTela("lista");
    } finally {
      setSalvandoItem(false);
    }
  }

  function removerItem(id: string) {
    const filtrados = itens
      .filter((it) => it.id !== id)
      .map((it, idx) => ({ ...it, ordem: idx + 1 }));
    onChange(filtrados);
    if (filtrados.length === 0) {
      limparFormulario();
      setModoTela("adicionar");
    }
  }

  function moverItem(idx: number, delta: -1 | 1) {
    const destino = idx + delta;
    if (destino < 0 || destino >= itens.length) return;
    const copia = [...itens];
    const [movido] = copia.splice(idx, 1);
    if (!movido) return;
    copia.splice(destino, 0, movido);
    onChange(copia.map((it, i) => ({ ...it, ordem: i + 1 })));
  }

  const podeAdicionar = nome.trim().length >= 2 && !salvandoItem;

  // Lista de produtos/serviços já adicionados ao pedido
  if (modoTela === "lista" && itens.length > 0) {
    const subtotalItens = itens.reduce((acc, it) => acc + it.valorTotal, 0);

    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-3">
          <button
            type="button"
            onClick={onFecharModal}
            className="flex items-center gap-1.5 rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground cursor-pointer"
          >
            <ChevronLeft className="h-5 w-5" />
            <span className="text-xs font-medium">Pedido</span>
          </button>

          <h3 className="text-base font-bold text-foreground">
            {copy.headerLista} ({itens.length})
          </h3>

          <span className="font-mono text-sm font-bold text-primary">{moeda(subtotalItens)}</span>
        </div>

        <div className="max-h-[52vh] space-y-2.5 overflow-y-auto pr-1">
          {itens.map((item, idx) => (
            <div
              key={item.id}
              className="flex flex-col gap-3 rounded-xl border border-border/70 bg-secondary/25 p-3.5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex min-w-0 items-start gap-3">
                {item.fotoUrl ? (
                  <img
                    src={item.fotoUrl}
                    alt={item.nome}
                    className="h-12 w-12 shrink-0 rounded-lg border border-border object-cover"
                  />
                ) : (
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-card text-primary">
                    <ItemIcone className="h-5 w-5" />
                  </div>
                )}

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {item.codigo && (
                      <span className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                        {item.codigo}
                      </span>
                    )}
                    <p className="truncate text-sm font-bold text-foreground">{item.nome}</p>
                  </div>
                  {item.descricao && (
                    <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
                      {item.descricao}
                    </p>
                  )}
                  <p className="mt-1 text-xs text-muted-foreground">
                    {item.quantidade} {item.unidade} × {moeda(item.valorUnitario)}
                    {item.desconto > 0 ? ` · Desc. −${moeda(item.desconto)}` : ""}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 sm:justify-end">
                <span className="font-mono text-sm font-extrabold text-foreground">
                  {moeda(item.valorTotal)}
                </span>

                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    disabled={idx === 0}
                    onClick={() => moverItem(idx, -1)}
                    aria-label="Mover para cima"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    disabled={idx === itens.length - 1}
                    onClick={() => moverItem(idx, 1)}
                    aria-label="Mover para baixo"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => iniciarEdicao(item)}
                    aria-label={`Editar ${item.nome}`}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-muted-foreground hover:text-destructive"
                    onClick={() => removerItem(item.id)}
                    aria-label={`Remover ${item.nome}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-col gap-2 pt-2 sm:flex-row">
          <Button
            type="button"
            variant="outline"
            onClick={iniciarAdicao}
            className="h-11 flex-1 gap-2 rounded-xl font-semibold"
          >
            <Plus className="h-4 w-4" />
            <span>{copy.botaoAdicionarLista}</span>
          </Button>
          <Button type="button" onClick={onFecharModal} className="h-11 rounded-xl px-6 font-bold">
            Concluir
          </Button>
        </div>
      </div>
    );
  }

  // Tela Adicionar / Editar Item (layout unificado baseado na imagem anexada)
  return (
    <div className="space-y-4">
      <div className="relative flex items-center justify-center border-b border-border/60 pb-3">
        <button
          type="button"
          onClick={() => {
            if (itens.length > 0) {
              limparFormulario();
              setModoTela("lista");
            } else {
              onFecharModal();
            }
          }}
          aria-label="Voltar"
          className="absolute left-0 flex h-9 w-9 items-center justify-center rounded-lg text-foreground transition-colors hover:bg-secondary cursor-pointer"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>

        <h3 className="text-base font-bold text-foreground">
          {itemEditandoId ? copy.headerEditar : copy.headerAdicionar}
        </h3>
      </div>

      {/* Abas: Catálogo | Cadastrar produto/serviço */}
      <div className="grid grid-cols-2 border-b border-border/60">
        <button
          type="button"
          onClick={() => setAbaAdicionar("catalogo")}
          className={`flex items-center justify-center gap-2 border-b-2 pb-2.5 text-sm font-semibold transition-colors cursor-pointer ${
            abaAdicionar === "catalogo"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          <ItemIcone className="h-4 w-4" />
          <span>Catálogo</span>
        </button>

        <button
          type="button"
          onClick={() => setAbaAdicionar("cadastrar")}
          className={`flex items-center justify-center gap-2 border-b-2 pb-2.5 text-sm font-semibold transition-colors cursor-pointer ${
            abaAdicionar === "cadastrar"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          <PlusCircle className="h-4 w-4" />
          <span>{copy.abaCadastrar}</span>
        </button>
      </div>

      {abaAdicionar === "catalogo" ? (
        <div className="space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={buscaCatalogo}
              onChange={(e) => setBuscaCatalogo(e.target.value)}
              placeholder={copy.buscaCatalogoPlaceholder}
              className="h-11 rounded-xl pl-10"
            />
          </div>

          <div className="max-h-[48vh] space-y-2 overflow-y-auto pr-1">
            {tipo === "produto" && carregandoPecas ? (
              <div className="py-8 text-center text-sm text-muted-foreground">
                Carregando produtos do catálogo...
              </div>
            ) : catalogoFiltrado.length === 0 ? (
              <div className="space-y-3 rounded-xl border border-dashed border-border p-6 text-center">
                <p className="text-sm text-muted-foreground">{copy.vazioCatalogo}</p>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setAbaAdicionar("cadastrar")}
                >
                  {copy.botaoCadastrarManual}
                </Button>
              </div>
            ) : (
              catalogoFiltrado.map((cat) => (
                <div
                  key={cat.chave}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-secondary/25 p-3 transition-colors hover:border-primary/40"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {cat.codigo && (
                        <span className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                          {cat.codigo}
                        </span>
                      )}
                      <p className="truncate text-sm font-semibold text-foreground">{cat.nome}</p>
                      {cat.estoqueDisponivel !== null && (
                        <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                          Estoque: {cat.estoqueDisponivel}
                        </span>
                      )}
                    </div>
                    {cat.descricao && (
                      <p className="mt-0.5 line-clamp-1 text-[11px] text-muted-foreground">
                        {cat.descricao}
                      </p>
                    )}
                    <p className="mt-0.5 font-mono text-xs font-bold text-primary">
                      {moeda(cat.valorUnitario)} / {cat.unidade}
                    </p>
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    onClick={() => selecionarDoCatalogo(cat)}
                    className="shrink-0 gap-1 rounded-full px-3.5"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Adicionar</span>
                  </Button>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3.5">
          {/* Inserir foto */}
          <div className="flex items-center justify-between gap-3 py-1">
            <span className="text-sm font-bold text-foreground">Inserir foto</span>

            <input
              ref={inputFotoRef}
              type="file"
              accept="image/*"
              onChange={aoSelecionarFoto}
              className="hidden"
            />

            {fotoUrl ? (
              <div className="flex items-center gap-2">
                <img
                  src={fotoUrl}
                  alt="Prévia"
                  className="h-10 w-10 rounded-lg border border-border object-cover"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => inputFotoRef.current?.click()}
                  className="h-8 text-xs"
                >
                  Trocar
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => setFotoUrl(null)}
                  className="h-8 w-8 text-muted-foreground hover:text-destructive"
                  aria-label="Remover foto"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={carregandoFoto}
                onClick={() => inputFotoRef.current?.click()}
                className="h-8 gap-1.5 rounded-lg px-3 text-xs font-semibold"
              >
                {carregandoFoto ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Camera className="h-3.5 w-3.5 text-primary" />
                )}
                <span>Adicionar foto</span>
              </Button>
            )}
          </div>

          {/* Nome do produto/serviço */}
          <Input
            aria-label={copy.nomePlaceholder}
            placeholder={copy.nomePlaceholder}
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            maxLength={140}
            className="h-12 rounded-xl border-border/80 bg-transparent px-4 text-sm"
          />

          {/* Detalhes (opcional) */}
          <Textarea
            aria-label="Detalhes (opcional)"
            placeholder="Detalhes (opcional)"
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
            maxLength={600}
            rows={3}
            className="min-h-[84px] rounded-xl border-border/80 bg-transparent px-4 py-3 text-sm"
          />

          {/* Unidade de medida */}
          <div className="space-y-1.5">
            <Input
              aria-label="Unidade de medida"
              placeholder={copy.unidadePlaceholder}
              list={`unidades-item-${tipo}`}
              value={unidade}
              onChange={(e) => setUnidade(e.target.value)}
              maxLength={16}
              className="h-12 rounded-xl border-border/80 bg-transparent px-4 text-sm"
            />
            <datalist id={`unidades-item-${tipo}`}>
              {UNIDADES_MEDIDA_PADRAO.map((u) => (
                <option key={u} value={u} />
              ))}
            </datalist>
          </div>

          {/* Preço unitário | Quantidade (- Qtd +) */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              aria-label="Preço unitário"
              type="number"
              min="0"
              step="0.01"
              placeholder="Preço unitário"
              value={precoUnitarioTxt}
              onChange={(e) => setPrecoUnitarioTxt(e.target.value)}
              className="h-12 rounded-xl border-border/80 bg-transparent px-4 text-sm"
            />

            <div className="flex h-12 items-center justify-between gap-2 rounded-xl border border-border/80 px-3">
              <button
                type="button"
                disabled={quantidade <= 1}
                onClick={() => setQuantidade((q) => Math.max(1, q - 1))}
                aria-label="Diminuir quantidade"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-slate-900 shadow-sm transition-opacity disabled:opacity-40 cursor-pointer"
              >
                <Minus className="h-3.5 w-3.5 stroke-[2.5]" />
              </button>

              <div className="flex flex-1 flex-col items-center justify-center">
                <input
                  aria-label="Quantidade"
                  type="number"
                  min="1"
                  step="1"
                  value={quantidade}
                  onChange={(e) => setQuantidade(Math.max(1, Number(e.target.value) || 1))}
                  className="w-16 bg-transparent text-center font-mono text-sm font-bold text-foreground focus:outline-none"
                />
                <span className="text-[10px] leading-none text-muted-foreground">Quantidade</span>
              </div>

              <button
                type="button"
                onClick={() => setQuantidade((q) => q + 1)}
                aria-label="Aumentar quantidade"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
              </button>
            </div>
          </div>

          {/* Código / desconto opcional */}
          <div>
            <button
              type="button"
              onClick={() => setMostrarCamposExtras((v) => !v)}
              className="text-xs font-medium text-primary hover:underline cursor-pointer"
            >
              {mostrarCamposExtras
                ? copy.linkCodigoDescontoOcultar
                : copy.linkCodigoDescontoMostrar}
            </button>

            {mostrarCamposExtras && (
              <div className="mt-2 grid grid-cols-2 gap-3">
                <Input
                  aria-label="Código"
                  placeholder={copy.codigoPlaceholder}
                  value={codigoOpcional}
                  onChange={(e) => setCodigoOpcional(e.target.value)}
                  maxLength={40}
                  className="h-10 rounded-xl border-border/80 bg-transparent px-3 text-xs"
                />
                <Input
                  aria-label="Desconto individual (R$)"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Desconto item (R$)"
                  value={descontoTxt}
                  onChange={(e) => setDescontoTxt(e.target.value)}
                  className="h-10 rounded-xl border-border/80 bg-transparent px-3 text-xs"
                />
              </div>
            )}
          </div>

          {/* Barra destacada de Valor */}
          <div className="flex items-center justify-between rounded-xl border border-border/60 bg-secondary/75 px-4 py-3.5">
            <span className="text-sm font-medium text-foreground">Valor</span>
            <span className="font-mono text-sm font-bold text-foreground">
              {moeda(calcPreview.valorTotal)}
            </span>
          </div>

          {/* Seção colapsável Custo & Lucro */}
          <div className="space-y-3 pt-1">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setCustoAberta((a) => !a)}
                className="text-lg font-bold tracking-tight text-foreground cursor-pointer"
              >
                Custo &amp; Lucro
              </button>

              <button
                type="button"
                onClick={() => setCustoAberta((a) => !a)}
                aria-expanded={custoAberta}
                aria-label={custoAberta ? "Recolher Custo e Lucro" : "Expandir Custo e Lucro"}
                className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-slate-900 shadow-sm cursor-pointer"
              >
                {custoAberta ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </button>
            </div>

            {custoAberta && (
              <div className="space-y-2">
                <Input
                  aria-label="Quanto cada unidade custa pra você?"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Quanto cada unidade custa pra você?"
                  value={custoUnitarioTxt}
                  onChange={(e) => setCustoUnitarioTxt(e.target.value)}
                  className="h-12 rounded-xl border-border/80 bg-transparent px-4 text-sm"
                />

                {lucroEstimado && custoNum > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-secondary/40 px-3 py-2 text-xs text-muted-foreground">
                    <span>
                      Lucro unit.:{" "}
                      <strong
                        className={
                          lucroEstimado.lucroUnit >= 0 ? "text-emerald-400" : "text-destructive"
                        }
                      >
                        {moeda(lucroEstimado.lucroUnit)}
                      </strong>{" "}
                      ({lucroEstimado.margemPct}%)
                    </span>
                    <span>
                      Lucro total:{" "}
                      <strong
                        className={
                          lucroEstimado.lucroTotal >= 0 ? "text-emerald-400" : "text-destructive"
                        }
                      >
                        {moeda(lucroEstimado.lucroTotal)}
                      </strong>
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Checkbox Salvar no catálogo */}
          {!itemEditandoId && (
            <div className="flex items-center gap-2.5 pt-1">
              <Checkbox
                id={`salvar-catalogo-${tipo}`}
                checked={salvarNoCatalogo}
                onCheckedChange={(checked) => setSalvarNoCatalogo(Boolean(checked))}
              />
              <Label
                htmlFor={`salvar-catalogo-${tipo}`}
                className="text-sm font-medium text-foreground cursor-pointer"
              >
                {copy.checkboxCatalogo}
              </Label>
            </div>
          )}

          {/* Botão inferior largura total */}
          <Button
            type="button"
            disabled={!podeAdicionar}
            onClick={salvarItemFormulario}
            className="h-12 w-full rounded-xl text-sm font-bold"
          >
            {salvandoItem ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Salvando...
              </>
            ) : itemEditandoId ? (
              "salvar alterações"
            ) : (
              copy.ctaAdicionar
            )}
          </Button>
        </div>
      )}
    </div>
  );
}
