import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookmarkPlus,
  Calculator,
  CheckCircle2,
  FileText,
  Loader2,
  Package,
  Plus,
  Save,
  Search,
  Send,
  Trash2,
  UserPlus,
  Users,
  Wrench,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { moeda } from "@/lib/br3";
import {
  FORMAS_PAGAMENTO_COMERCIAL_LABEL,
  UNIDADES_MEDIDA_PADRAO,
  calcularItemOrcamento,
  calcularTotaisOrcamento,
  formatarCpfCnpj,
  formatarTelefoneBR,
  type DescontoGeralTipo,
  type FormaPagamentoComercial,
  type OrcamentoItemTipo,
  type OrcamentoStatus,
} from "@/lib/orcamentos-calculos";
import {
  cadastrarServicoCatalogoFn,
  excluirModeloCondicaoComercialFn,
  salvarModeloCondicaoComercialFn,
  salvarOrcamentoFn,
} from "@/lib/orcamentos.functions";
import type { Database } from "@/integrations/supabase/types";

interface ClienteRow {
  id: string;
  nome: string;
  telefone: string;
  email: string | null;
  documento: string | null;
  endereco: string | null;
}

interface PecaRow {
  id: string;
  nome: string;
  codigo: string | null;
  quantidade: number;
  quantidade_minima: number;
  preco: number;
}

type ServicoRow = Database["public"]["Tables"]["servicos_catalogo"]["Row"];
type ModeloCondicaoRow = Database["public"]["Tables"]["orcamento_condicoes_modelos"]["Row"];
type OrcamentoRow = Database["public"]["Tables"]["orcamentos"]["Row"];
type OrcamentoItemRow = Database["public"]["Tables"]["orcamento_itens"]["Row"];

interface ItemForm {
  uid: string;
  id?: string;
  tipo: OrcamentoItemTipo;
  peca_id: string | null;
  servico_id: string | null;
  codigo: string;
  nome: string;
  descricao: string;
  unidade: string;
  quantidade: number;
  valor_unitario: number;
  desconto: number;
}

interface OrcamentoFormularioProps {
  modo: "criar" | "editar";
  usuarioAtualId: string;
  usuarioAtualPapel: "admin" | "atendente" | "tecnico";
  clientes: ClienteRow[];
  pecas: PecaRow[];
  servicos: ServicoRow[];
  responsaveis: Array<{ id: string; nome: string }>;
  modelosCondicoes: ModeloCondicaoRow[];
  orcamentoInicial?: OrcamentoRow | null;
  itensIniciais?: OrcamentoItemRow[];
}

function criarUid(): string {
  return `item_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function somarDiasIso(baseIso: string, dias: number): string {
  const dt = new Date(`${baseIso}T12:00:00`);
  dt.setDate(dt.getDate() + dias);
  return dt.toISOString().slice(0, 10);
}

export function OrcamentoFormulario({
  modo,
  usuarioAtualId,
  usuarioAtualPapel,
  clientes,
  pecas,
  servicos: servicosIniciais,
  responsaveis,
  modelosCondicoes: modelosIniciais,
  orcamentoInicial,
  itensIniciais = [],
}: OrcamentoFormularioProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const hojeIso = new Date().toISOString().slice(0, 10);
  const modeloPadrao = useMemo(
    () => modelosIniciais.find((m) => m.padrao) ?? modelosIniciais[0] ?? null,
    [modelosIniciais],
  );

  // Listas atualizáveis inline
  const [servicosLista, setServicosLista] = useState<ServicoRow[]>(servicosIniciais);
  const [modelosLista, setModelosLista] = useState<ModeloCondicaoRow[]>(modelosIniciais);

  // Identificação
  const [titulo, setTitulo] = useState(orcamentoInicial?.titulo ?? "");
  const [descricao, setDescricao] = useState(orcamentoInicial?.descricao ?? "");
  const [dataEmissao, setDataEmissao] = useState(orcamentoInicial?.data_emissao ?? hojeIso);
  const [dataValidade, setDataValidade] = useState(
    orcamentoInicial?.data_validade ?? somarDiasIso(hojeIso, 15),
  );
  const [responsavelId, setResponsavelId] = useState(
    orcamentoInicial?.responsavel_id ?? usuarioAtualId,
  );

  // Cliente
  const [buscaCliente, setBuscaCliente] = useState("");
  const [clienteId, setClienteId] = useState<string>(orcamentoInicial?.cliente_id ?? "");
  const [criarClienteCadastro, setCriarClienteCadastro] = useState(false);
  const [clienteNome, setClienteNome] = useState(orcamentoInicial?.cliente_nome ?? "");
  const [clienteDocumento, setClienteDocumento] = useState(
    orcamentoInicial?.cliente_documento ?? "",
  );
  const [clienteTelefone, setClienteTelefone] = useState(orcamentoInicial?.cliente_telefone ?? "");
  const [clienteEmail, setClienteEmail] = useState(orcamentoInicial?.cliente_email ?? "");
  const [clienteEndereco, setClienteEndereco] = useState(orcamentoInicial?.cliente_endereco ?? "");

  // Itens
  const [itens, setItens] = useState<ItemForm[]>(() => {
    if (itensIniciais.length > 0) {
      return itensIniciais.map((it) => ({
        uid: criarUid(),
        id: it.id,
        tipo: it.tipo,
        peca_id: it.peca_id,
        servico_id: it.servico_id,
        codigo: it.codigo ?? "",
        nome: it.nome,
        descricao: it.descricao ?? "",
        unidade: it.unidade || (it.tipo === "servico" ? "SERV" : "UN"),
        quantidade: Number(it.quantidade || 1),
        valor_unitario: Number(it.valor_unitario || 0),
        desconto: Number(it.desconto || 0),
      }));
    }
    return [
      {
        uid: criarUid(),
        tipo: "servico",
        peca_id: null,
        servico_id: null,
        codigo: "",
        nome: "",
        descricao: "",
        unidade: "SERV",
        quantidade: 1,
        valor_unitario: 0,
        desconto: 0,
      },
    ];
  });

  // Busca no catálogo (peças + serviços)
  const [buscaCatalogo, setBuscaCatalogo] = useState("");
  const [abaCatalogo, setAbaCatalogo] = useState<"pecas" | "servicos">("pecas");
  const [modalNovoServicoAberto, setModalNovoServicoAberto] = useState(false);
  const [novoServico, setNovoServico] = useState({
    nome: "",
    codigo: "",
    descricao: "",
    unidade: "SERV",
    valor_padrao: "",
  });

  // Cálculos financeiros adicionais
  const [descontoGeralTipo, setDescontoGeralTipo] = useState<DescontoGeralTipo>(
    orcamentoInicial?.desconto_geral_tipo ?? "valor",
  );
  const [descontoGeralValor, setDescontoGeralValor] = useState<number>(
    Number(orcamentoInicial?.desconto_geral_valor ?? 0),
  );
  const [taxasAdicionais, setTaxasAdicionais] = useState<number>(
    Number(orcamentoInicial?.taxas_adicionais ?? 0),
  );
  const [frete, setFrete] = useState<number>(Number(orcamentoInicial?.frete ?? 0));
  const [valorInstalacao, setValorInstalacao] = useState<number>(
    Number(orcamentoInicial?.valor_instalacao ?? 0),
  );
  const [valorEntrada, setValorEntrada] = useState<number>(
    Number(orcamentoInicial?.valor_entrada ?? 0),
  );
  const [numeroParcelas, setNumeroParcelas] = useState<number>(
    Number(orcamentoInicial?.numero_parcelas ?? modeloPadrao?.numero_parcelas ?? 1),
  );

  // Condições comerciais
  const [condicaoModeloId, setCondicaoModeloId] = useState<string>(
    orcamentoInicial?.condicao_comercial_modelo_id ?? modeloPadrao?.id ?? "",
  );
  const [formaPagamento, setFormaPagamento] = useState<FormaPagamentoComercial>(
    orcamentoInicial?.forma_pagamento ?? modeloPadrao?.forma_pagamento ?? "pix",
  );
  const [prazoEntrega, setPrazoEntrega] = useState(
    orcamentoInicial?.prazo_entrega ?? modeloPadrao?.prazo_entrega ?? "",
  );
  const [prazoExecucao, setPrazoExecucao] = useState(
    orcamentoInicial?.prazo_execucao ?? modeloPadrao?.prazo_execucao ?? "",
  );
  const [garantia, setGarantia] = useState(
    orcamentoInicial?.garantia ?? modeloPadrao?.garantia ?? "90 dias",
  );
  const [condicoesInstalacao, setCondicoesInstalacao] = useState(
    orcamentoInicial?.condicoes_instalacao ?? modeloPadrao?.condicoes_instalacao ?? "",
  );
  const [observacoesGerais, setObservacoesGerais] = useState(
    orcamentoInicial?.observacoes_gerais ?? modeloPadrao?.observacoes_gerais ?? "",
  );
  const [termosCondicoes, setTermosCondicoes] = useState(
    orcamentoInicial?.termos_condicoes ?? modeloPadrao?.termos_condicoes ?? "",
  );

  // Versionamento e controle de salvamento
  const [criarNovaVersao, setCriarNovaVersao] = useState(false);
  const [resumoAlteracao, setResumoAlteracao] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [sujo, setSujo] = useState(false);
  const [confirmarSaidaAberto, setConfirmarSaidaAberto] = useState(false);

  // Salvar modelo de condição comercial
  const [modalSalvarModeloAberto, setModalSalvarModeloAberto] = useState(false);
  const [nomeNovoModelo, setNomeNovoModelo] = useState("");
  const [padraoNovoModelo, setPadraoNovoModelo] = useState(false);
  const [salvandoModelo, setSalvandoModelo] = useState(false);

  const marcarAlterado = () => {
    if (!sujo) setSujo(true);
  };

  // Aviso ao sair da aba/recarregar página com alterações não salvas
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!sujo || salvando) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [sujo, salvando]);

  // Recálculo financeiro em tempo real
  const totais = useMemo(
    () =>
      calcularTotaisOrcamento({
        itens: itens.map((it, idx) => ({
          ordem: idx,
          tipo: it.tipo,
          peca_id: it.peca_id,
          servico_id: it.servico_id,
          codigo: it.codigo || null,
          nome: it.nome || "Item",
          descricao: it.descricao || null,
          unidade: it.unidade || "UN",
          quantidade: Number(it.quantidade) || 0,
          valor_unitario: Number(it.valor_unitario) || 0,
          desconto: Number(it.desconto) || 0,
        })),
        desconto_geral_tipo: descontoGeralTipo,
        desconto_geral_valor: descontoGeralValor,
        taxas_adicionais: taxasAdicionais,
        frete,
        valor_instalacao: valorInstalacao,
        valor_entrada: valorEntrada,
        numero_parcelas: numeroParcelas,
      }),
    [
      itens,
      descontoGeralTipo,
      descontoGeralValor,
      taxasAdicionais,
      frete,
      valorInstalacao,
      valorEntrada,
      numeroParcelas,
    ],
  );

  const clientesFiltrados = useMemo(() => {
    const t = buscaCliente.trim().toLowerCase();
    if (!t) return clientes;
    return clientes.filter((c) =>
      [c.nome, c.documento, c.telefone, c.email].some((v) => v && v.toLowerCase().includes(t)),
    );
  }, [clientes, buscaCliente]);

  const pecasFiltradas = useMemo(() => {
    const t = buscaCatalogo.trim().toLowerCase();
    if (!t) return pecas;
    return pecas.filter(
      (p) => p.nome.toLowerCase().includes(t) || (p.codigo && p.codigo.toLowerCase().includes(t)),
    );
  }, [pecas, buscaCatalogo]);

  const servicosFiltrados = useMemo(() => {
    const t = buscaCatalogo.trim().toLowerCase();
    if (!t) return servicosLista;
    return servicosLista.filter(
      (s) =>
        s.nome.toLowerCase().includes(t) ||
        (s.codigo && s.codigo.toLowerCase().includes(t)) ||
        (s.descricao && s.descricao.toLowerCase().includes(t)),
    );
  }, [servicosLista, buscaCatalogo]);

  const selecionarCliente = (id: string) => {
    setClienteId(id);
    marcarAlterado();
    if (!id) return;
    const c = clientes.find((cli) => cli.id === id);
    if (c) {
      setClienteNome(c.nome);
      setClienteDocumento(c.documento || "");
      setClienteTelefone(c.telefone || "");
      setClienteEmail(c.email || "");
      setClienteEndereco(c.endereco || "");
      setCriarClienteCadastro(false);
    }
  };

  const adicionarItemEmBranco = (tipo: OrcamentoItemTipo = "produto") => {
    marcarAlterado();
    setItens((prev) => [
      ...prev,
      {
        uid: criarUid(),
        tipo,
        peca_id: null,
        servico_id: null,
        codigo: "",
        nome: "",
        descricao: "",
        unidade: tipo === "servico" ? "SERV" : "UN",
        quantidade: 1,
        valor_unitario: 0,
        desconto: 0,
      },
    ]);
  };

  const adicionarPecaCatalogo = (p: PecaRow) => {
    marcarAlterado();
    setItens((prev) => {
      // Se só houver uma linha em branco vazia, substitui ela em vez de acumular linha vazia
      const limpaVazia =
        prev.length === 1 && !prev[0]!.nome.trim() && prev[0]!.valor_unitario === 0;
      const novo: ItemForm = {
        uid: criarUid(),
        tipo: "produto",
        peca_id: p.id,
        servico_id: null,
        codigo: p.codigo || "",
        nome: p.nome,
        descricao: "",
        unidade: "UN",
        quantidade: 1,
        valor_unitario: Number(p.preco || 0),
        desconto: 0,
      };
      return limpaVazia ? [novo] : [...prev, novo];
    });
    toast.success(`Produto "${p.nome}" adicionado ao orçamento.`);
  };

  const adicionarServicoCatalogo = (s: ServicoRow) => {
    marcarAlterado();
    setItens((prev) => {
      const limpaVazia =
        prev.length === 1 && !prev[0]!.nome.trim() && prev[0]!.valor_unitario === 0;
      const novo: ItemForm = {
        uid: criarUid(),
        tipo: "servico",
        peca_id: null,
        servico_id: s.id,
        codigo: s.codigo || "",
        nome: s.nome,
        descricao: s.descricao || "",
        unidade: s.unidade || "SERV",
        quantidade: 1,
        valor_unitario: Number(s.valor_padrao || 0),
        desconto: 0,
      };
      return limpaVazia ? [novo] : [...prev, novo];
    });
    toast.success(`Serviço "${s.nome}" adicionado ao orçamento.`);
  };

  const atualizarItem = (uid: string, patch: Partial<ItemForm>) => {
    marcarAlterado();
    setItens((prev) => prev.map((it) => (it.uid === uid ? { ...it, ...patch } : it)));
  };

  const removerItem = (uid: string) => {
    marcarAlterado();
    setItens((prev) => (prev.length <= 1 ? prev : prev.filter((it) => it.uid !== uid)));
  };

  const moverItem = (idx: number, direcao: -1 | 1) => {
    const novoIdx = idx + direcao;
    if (novoIdx < 0 || novoIdx >= itens.length) return;
    marcarAlterado();
    setItens((prev) => {
      const copia = [...prev];
      const [itemMovido] = copia.splice(idx, 1);
      if (itemMovido) copia.splice(novoIdx, 0, itemMovido);
      return copia;
    });
  };

  const aplicarModeloCondicao = (id: string) => {
    setCondicaoModeloId(id);
    marcarAlterado();
    const modelo = modelosLista.find((m) => m.id === id);
    if (!modelo) return;
    setFormaPagamento(modelo.forma_pagamento);
    setNumeroParcelas(modelo.numero_parcelas);
    setPrazoEntrega(modelo.prazo_entrega || "");
    setPrazoExecucao(modelo.prazo_execucao || "");
    setGarantia(modelo.garantia || "");
    setCondicoesInstalacao(modelo.condicoes_instalacao || "");
    setObservacoesGerais(modelo.observacoes_gerais || "");
    setTermosCondicoes(modelo.termos_condicoes || "");
    toast.info(`Condições do modelo "${modelo.nome}" aplicadas.`);
  };

  const salvarNovoModeloCondicao = async () => {
    if (nomeNovoModelo.trim().length < 2) {
      toast.error("Informe um nome para o modelo de condição comercial.");
      return;
    }
    setSalvandoModelo(true);
    try {
      const criado = await salvarModeloCondicaoComercialFn({
        data: {
          nome: nomeNovoModelo.trim(),
          forma_pagamento: formaPagamento,
          numero_parcelas: numeroParcelas,
          prazo_entrega: prazoEntrega || null,
          prazo_execucao: prazoExecucao || null,
          garantia: garantia || null,
          condicoes_instalacao: condicoesInstalacao || null,
          observacoes_gerais: observacoesGerais || null,
          termos_condicoes: termosCondicoes || null,
          padrao: padraoNovoModelo,
        },
      });
      setModelosLista((prev) => [...prev, criado]);
      setCondicaoModeloId(criado.id);
      setNomeNovoModelo("");
      setPadraoNovoModelo(false);
      setModalSalvarModeloAberto(false);
      toast.success(`Modelo "${criado.nome}" salvo para reutilização!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar modelo.");
    } finally {
      setSalvandoModelo(false);
    }
  };

  const excluirModeloSelecionado = async () => {
    if (!condicaoModeloId) return;
    try {
      await excluirModeloCondicaoComercialFn({ data: { modeloId: condicaoModeloId } });
      setModelosLista((prev) => prev.filter((m) => m.id !== condicaoModeloId));
      setCondicaoModeloId("");
      toast.success("Modelo removido.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao remover modelo.");
    }
  };

  const salvarNovoServicoCatalogo = async () => {
    if (novoServico.nome.trim().length < 2) {
      toast.error("Informe o nome do serviço.");
      return;
    }
    try {
      const criado = await cadastrarServicoCatalogoFn({
        data: {
          nome: novoServico.nome.trim(),
          codigo: novoServico.codigo.trim() || null,
          descricao: novoServico.descricao.trim() || null,
          unidade: novoServico.unidade.trim() || "SERV",
          valor_padrao: Number(novoServico.valor_padrao || 0),
        },
      });
      setServicosLista((prev) => [...prev, criado]);
      adicionarServicoCatalogo(criado);
      setNovoServico({ nome: "", codigo: "", descricao: "", unidade: "SERV", valor_padrao: "" });
      setModalNovoServicoAberto(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao cadastrar serviço no catálogo.");
    }
  };

  const salvar = async (
    statusDestino: Extract<OrcamentoStatus, "rascunho" | "aguardando_aprovacao">,
  ) => {
    if (!titulo.trim()) {
      toast.error("Informe o título do orçamento.");
      return;
    }
    if (!clienteNome.trim()) {
      toast.error("Informe ou selecione o cliente.");
      return;
    }
    const itensValidos = itens.filter((i) => i.nome.trim().length > 0);
    if (itensValidos.length === 0) {
      toast.error("Adicione pelo menos um produto ou serviço válido ao orçamento.");
      return;
    }
    if (dataValidade < dataEmissao) {
      toast.error("A data de validade não pode ser anterior à data de emissão.");
      return;
    }

    setSalvando(true);
    try {
      const resultado = await salvarOrcamentoFn({
        data: {
          id: orcamentoInicial?.id,
          titulo: titulo.trim(),
          descricao: descricao.trim() || null,
          data_emissao: dataEmissao,
          data_validade: dataValidade,
          responsavel_id: responsavelId || null,
          cliente_id: clienteId || null,
          criar_cliente_cadastro: criarClienteCadastro && !clienteId,
          cliente_nome: clienteNome.trim(),
          cliente_documento: clienteDocumento.trim() || null,
          cliente_telefone: clienteTelefone.trim() || null,
          cliente_email: clienteEmail.trim() || null,
          cliente_endereco: clienteEndereco.trim() || null,
          desconto_geral_tipo: descontoGeralTipo,
          desconto_geral_valor: Number(descontoGeralValor) || 0,
          taxas_adicionais: Number(taxasAdicionais) || 0,
          frete: Number(frete) || 0,
          valor_instalacao: Number(valorInstalacao) || 0,
          valor_entrada: Number(valorEntrada) || 0,
          numero_parcelas: Number(numeroParcelas) || 1,
          condicao_comercial_modelo_id: condicaoModeloId || null,
          forma_pagamento: formaPagamento,
          prazo_entrega: prazoEntrega.trim() || null,
          prazo_execucao: prazoExecucao.trim() || null,
          garantia: garantia.trim() || null,
          condicoes_instalacao: condicoesInstalacao.trim() || null,
          observacoes_gerais: observacoesGerais.trim() || null,
          termos_condicoes: termosCondicoes.trim() || null,
          status: statusDestino,
          criar_nova_versao: criarNovaVersao,
          resumo_alteracao: resumoAlteracao.trim() || undefined,
          itens: itensValidos.map((it, idx) => ({
            id: it.id,
            ordem: idx,
            tipo: it.tipo,
            peca_id: it.peca_id,
            servico_id: it.servico_id,
            codigo: it.codigo.trim() || null,
            nome: it.nome.trim(),
            descricao: it.descricao.trim() || null,
            unidade: it.unidade.trim() || (it.tipo === "servico" ? "SERV" : "UN"),
            quantidade: Number(it.quantidade) || 1,
            valor_unitario: Number(it.valor_unitario) || 0,
            desconto: Number(it.desconto) || 0,
          })),
        },
      });

      setSujo(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["orcamentos-dashboard"] }),
        queryClient.invalidateQueries({ queryKey: ["orcamento-detalhe", resultado.id] }),
        queryClient.invalidateQueries({ queryKey: ["clientes-com-os"] }),
        queryClient.invalidateQueries({ queryKey: ["clientes"] }),
      ]);

      toast.success(
        statusDestino === "rascunho"
          ? `Rascunho ${resultado.numero} salvo com sucesso!`
          : `Orçamento ${resultado.numero} (v${resultado.versao}) salvo e liberado para aprovação!`,
      );
      navigate({ to: "/orcamentos/$id", params: { id: resultado.id } });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar orçamento.");
    } finally {
      setSalvando(false);
    }
  };

  const tentarVoltar = () => {
    if (sujo) {
      setConfirmarSaidaAberto(true);
    } else {
      navigate({ to: "/orcamentos" });
    }
  };

  return (
    <div className="grid gap-6">
      {/* Barra de aviso de alterações não salvas */}
      {sujo && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
          <span className="flex items-center gap-2 font-medium">
            <AlertCircle className="h-4 w-4 text-amber-400 shrink-0" />
            Você possui alterações não salvas neste orçamento.
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={salvando}
              onClick={() => salvar("rascunho")}
              className="h-7 text-xs border-amber-500/40"
            >
              Salvar Rascunho Agora
            </Button>
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] items-start">
        {/* COLUNA PRINCIPAL */}
        <div className="grid gap-6 min-w-0">
          {/* SEÇÃO 1: IDENTIFICAÇÃO */}
          <section className="rounded-2xl border border-border bg-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-primary" />
                <h2 className="text-base font-bold">1. Identificação do Orçamento</h2>
              </div>
              <span className="font-mono text-xs font-bold rounded-full bg-primary/15 text-primary border border-primary/30 px-3 py-0.5">
                {modo === "editar" && orcamentoInicial
                  ? `${orcamentoInicial.numero} · v${orcamentoInicial.versao}`
                  : "Nº automático ao salvar (ORC-YYYY-XXXX)"}
              </span>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="grid gap-1.5 sm:col-span-2 lg:col-span-3">
                <Label htmlFor="orc-titulo">Título do Orçamento *</Label>
                <Input
                  id="orc-titulo"
                  value={titulo}
                  onChange={(e) => {
                    setTitulo(e.target.value);
                    marcarAlterado();
                  }}
                  placeholder="Ex: Troca de display OLED + Bateria iPhone 14 Pro"
                  maxLength={180}
                  required
                />
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="orc-emissao">Data de Emissão *</Label>
                <Input
                  id="orc-emissao"
                  type="date"
                  value={dataEmissao}
                  onChange={(e) => {
                    setDataEmissao(e.target.value);
                    marcarAlterado();
                  }}
                  required
                />
              </div>

              <div className="grid gap-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="orc-validade">Data de Validade *</Label>
                  <div className="flex items-center gap-1">
                    {[7, 15, 30].map((dias) => (
                      <button
                        key={dias}
                        type="button"
                        onClick={() => {
                          setDataValidade(somarDiasIso(dataEmissao || hojeIso, dias));
                          marcarAlterado();
                        }}
                        className="rounded bg-secondary px-1.5 py-0.5 text-[10px] text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        +{dias}d
                      </button>
                    ))}
                  </div>
                </div>
                <Input
                  id="orc-validade"
                  type="date"
                  value={dataValidade}
                  onChange={(e) => {
                    setDataValidade(e.target.value);
                    marcarAlterado();
                  }}
                  required
                />
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="orc-responsavel">Responsável pela Emissão</Label>
                <select
                  id="orc-responsavel"
                  value={responsavelId}
                  onChange={(e) => {
                    setResponsavelId(e.target.value);
                    marcarAlterado();
                  }}
                  className="h-9 rounded-md border border-input bg-background px-3 text-xs text-foreground"
                >
                  {responsavelId && !responsaveis.some((r) => r.id === responsavelId) && (
                    <option value={responsavelId}>Usuário atual</option>
                  )}
                  {responsaveis.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.nome}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="orc-desc">Descrição / Resumo Técnico ou Comercial</Label>
              <Textarea
                id="orc-desc"
                rows={2}
                value={descricao}
                onChange={(e) => {
                  setDescricao(e.target.value);
                  marcarAlterado();
                }}
                placeholder="Descreva os sintomas encontrados, escopo do fornecimento ou detalhes da proposta..."
              />
            </div>
          </section>

          {/* SEÇÃO 2: DADOS DO CLIENTE */}
          <section className="rounded-2xl border border-border bg-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-primary" />
                <h2 className="text-base font-bold">2. Dados do Cliente</h2>
              </div>
              {clienteId && (
                <button
                  type="button"
                  onClick={() => {
                    setClienteId("");
                    setClienteNome("");
                    setClienteDocumento("");
                    setClienteTelefone("");
                    setClienteEmail("");
                    setClienteEndereco("");
                    marcarAlterado();
                  }}
                  className="text-xs text-primary hover:underline cursor-pointer"
                >
                  Trocar / Informar outro cliente
                </button>
              )}
            </div>

            <div className="grid gap-3 rounded-xl border border-border bg-secondary/20 p-3.5">
              <div className="grid sm:grid-cols-2 gap-3">
                <div className="grid gap-1">
                  <Label className="text-xs">Pesquisar cliente cadastrado</Label>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={buscaCliente}
                      onChange={(e) => setBuscaCliente(e.target.value)}
                      placeholder="Nome, CPF/CNPJ ou telefone..."
                      className="pl-8 h-8 text-xs"
                    />
                  </div>
                </div>
                <div className="grid gap-1">
                  <Label htmlFor="sel-cliente" className="text-xs">
                    Selecionar cliente ({clientesFiltrados.length})
                  </Label>
                  <select
                    id="sel-cliente"
                    value={clienteId}
                    onChange={(e) => selecionarCliente(e.target.value)}
                    className="h-8 rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
                  >
                    <option value="">— Digitar novo cliente / avulso —</option>
                    {clientesFiltrados.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nome} {c.telefone ? `· ${c.telefone}` : ""}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {!clienteId && (
                <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                  <Checkbox
                    checked={criarClienteCadastro}
                    onCheckedChange={(v) => {
                      setCriarClienteCadastro(Boolean(v));
                      marcarAlterado();
                    }}
                  />
                  <span className="flex items-center gap-1.5">
                    <UserPlus className="h-3.5 w-3.5 text-primary" />
                    Salvar automaticamente este cliente no cadastro de Clientes ao gravar o
                    orçamento
                  </span>
                </label>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="cli-nome">Nome Completo / Razão Social *</Label>
                <Input
                  id="cli-nome"
                  value={clienteNome}
                  onChange={(e) => {
                    setClienteNome(e.target.value);
                    marcarAlterado();
                  }}
                  placeholder="Nome completo ou empresa"
                  required
                />
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="cli-doc">CPF ou CNPJ</Label>
                <Input
                  id="cli-doc"
                  value={clienteDocumento}
                  onChange={(e) => {
                    setClienteDocumento(formatarCpfCnpj(e.target.value));
                    marcarAlterado();
                  }}
                  placeholder="000.000.000-00 ou 00.000.000/0001-00"
                  maxLength={18}
                />
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="cli-tel">Telefone / WhatsApp</Label>
                <Input
                  id="cli-tel"
                  value={clienteTelefone}
                  onChange={(e) => {
                    setClienteTelefone(formatarTelefoneBR(e.target.value));
                    marcarAlterado();
                  }}
                  placeholder="(92) 99999-9999"
                  maxLength={16}
                />
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="cli-email">E-mail</Label>
                <Input
                  id="cli-email"
                  type="email"
                  value={clienteEmail}
                  onChange={(e) => {
                    setClienteEmail(e.target.value);
                    marcarAlterado();
                  }}
                  placeholder="cliente@email.com"
                />
              </div>

              <div className="grid gap-1.5 sm:col-span-2">
                <Label htmlFor="cli-end">Endereço Completo</Label>
                <Input
                  id="cli-end"
                  value={clienteEndereco}
                  onChange={(e) => {
                    setClienteEndereco(e.target.value);
                    marcarAlterado();
                  }}
                  placeholder="Rua, número, bairro, complemento, cidade/UF"
                />
              </div>
            </div>
          </section>

          {/* SEÇÃO 3: PRODUTOS E SERVIÇOS */}
          <section className="rounded-2xl border border-border bg-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <Package className="h-4 w-4 text-primary" />
                <h2 className="text-base font-bold">3. Produtos e Serviços ({itens.length})</h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => adicionarItemEmBranco("produto")}
                  className="h-8 gap-1 text-xs"
                >
                  <Plus className="h-3.5 w-3.5 text-primary" /> + Produto Avulso
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => adicionarItemEmBranco("servico")}
                  className="h-8 gap-1 text-xs"
                >
                  <Plus className="h-3.5 w-3.5 text-emerald-400" /> + Serviço Avulso
                </Button>
              </div>
            </div>

            {/* Seleção rápida do catálogo de Peças e Serviços */}
            <div className="rounded-xl border border-border bg-secondary/20 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 rounded-lg bg-background/80 p-1 border border-border text-xs">
                  <button
                    type="button"
                    onClick={() => setAbaCatalogo("pecas")}
                    className={`rounded-md px-2.5 py-1 font-semibold cursor-pointer ${
                      abaCatalogo === "pecas"
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Catálogo de Peças/Produtos ({pecas.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setAbaCatalogo("servicos")}
                    className={`rounded-md px-2.5 py-1 font-semibold cursor-pointer ${
                      abaCatalogo === "servicos"
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Catálogo de Serviços ({servicosLista.length})
                  </button>
                </div>

                {abaCatalogo === "servicos" && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setModalNovoServicoAberto((v) => !v)}
                    className="h-7 text-[11px] text-primary"
                  >
                    <Wrench className="h-3 w-3 mr-1" /> Cadastrar Serviço no Catálogo
                  </Button>
                )}
              </div>

              {modalNovoServicoAberto && abaCatalogo === "servicos" && (
                <div className="grid gap-2 rounded-lg border border-primary/30 bg-background p-3 text-xs sm:grid-cols-4">
                  <Input
                    placeholder="Nome do serviço *"
                    value={novoServico.nome}
                    onChange={(e) => setNovoServico((s) => ({ ...s, nome: e.target.value }))}
                    className="h-8 text-xs sm:col-span-2"
                  />
                  <Input
                    placeholder="Código (ex: SRV-07)"
                    value={novoServico.codigo}
                    onChange={(e) => setNovoServico((s) => ({ ...s, codigo: e.target.value }))}
                    className="h-8 text-xs"
                  />
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="Valor (R$)"
                    value={novoServico.valor_padrao}
                    onChange={(e) =>
                      setNovoServico((s) => ({ ...s, valor_padrao: e.target.value }))
                    }
                    className="h-8 text-xs"
                  />
                  <div className="flex justify-end gap-2 sm:col-span-4">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 text-xs"
                      onClick={() => setModalNovoServicoAberto(false)}
                    >
                      Cancelar
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      className="h-7 text-xs"
                      onClick={salvarNovoServicoCatalogo}
                    >
                      Salvar e Adicionar ao Orçamento
                    </Button>
                  </div>
                </div>
              )}

              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={buscaCatalogo}
                  onChange={(e) => setBuscaCatalogo(e.target.value)}
                  placeholder={
                    abaCatalogo === "pecas"
                      ? "Filtrar produtos/peças por nome ou código..."
                      : "Filtrar serviços por nome, código ou descrição..."
                  }
                  className="pl-8 h-8 text-xs"
                />
              </div>

              <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto pt-0.5">
                {abaCatalogo === "pecas" ? (
                  pecasFiltradas.length === 0 ? (
                    <span className="text-[11px] text-muted-foreground">
                      Nenhum produto encontrado no estoque.
                    </span>
                  ) : (
                    pecasFiltradas.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => adicionarPecaCatalogo(p)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background/80 px-2.5 py-1 text-[11px] hover:border-primary hover:bg-primary/5 transition-colors cursor-pointer"
                      >
                        <Plus className="h-3 w-3 text-primary" />
                        <span className="font-semibold text-foreground">{p.nome}</span>
                        {p.codigo && (
                          <span className="font-mono text-[10px] text-muted-foreground">
                            [{p.codigo}]
                          </span>
                        )}
                        <span className="font-mono font-bold text-primary">{moeda(p.preco)}</span>
                        <span className="text-[10px] text-muted-foreground">
                          ({p.quantidade} est.)
                        </span>
                      </button>
                    ))
                  )
                ) : servicosFiltrados.length === 0 ? (
                  <span className="text-[11px] text-muted-foreground">
                    Nenhum serviço cadastrado encontrado.
                  </span>
                ) : (
                  servicosFiltrados.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => adicionarServicoCatalogo(s)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background/80 px-2.5 py-1 text-[11px] hover:border-primary hover:bg-primary/5 transition-colors cursor-pointer"
                    >
                      <Plus className="h-3 w-3 text-emerald-400" />
                      <span className="font-semibold text-foreground">{s.nome}</span>
                      <span className="font-mono font-bold text-emerald-400">
                        {moeda(s.valor_padrao)}
                      </span>
                    </button>
                  ))
                )}
              </div>
              <p className="text-[10px] text-muted-foreground">
                A inclusão de itens no orçamento não dá baixa no estoque nem gera cobrança. Isso só
                ocorre quando o orçamento aprovado for convertido.
              </p>
            </div>

            {/* Lista Dinâmica de Itens */}
            <div className="space-y-3">
              {itens.map((item, idx) => {
                const calc = calcularItemOrcamento(item, idx);

                return (
                  <div
                    key={item.uid}
                    className="rounded-xl border border-border bg-background/50 p-3.5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2">
                      <div className="flex items-center gap-2">
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/15 text-[11px] font-bold text-primary">
                          #{idx + 1}
                        </span>
                        <select
                          value={item.tipo}
                          onChange={(e) =>
                            atualizarItem(item.uid, {
                              tipo: e.target.value as OrcamentoItemTipo,
                              unidade:
                                item.unidade === "UN" || item.unidade === "SERV"
                                  ? e.target.value === "servico"
                                    ? "SERV"
                                    : "UN"
                                  : item.unidade,
                            })
                          }
                          aria-label="Tipo do item"
                          className="h-7 rounded border border-input bg-background px-2 text-xs font-semibold"
                        >
                          <option value="produto">Produto</option>
                          <option value="servico">Serviço</option>
                        </select>
                        <Input
                          value={item.codigo}
                          onChange={(e) => atualizarItem(item.uid, { codigo: e.target.value })}
                          placeholder="Código"
                          className="h-7 w-28 font-mono text-[11px]"
                        />
                      </div>

                      <div className="flex items-center gap-1">
                        <span className="font-mono text-sm font-black text-primary mr-2">
                          {moeda(calc.valor_total)}
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          disabled={idx === 0}
                          onClick={() => moverItem(idx, -1)}
                          title="Mover para cima"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          disabled={idx === itens.length - 1}
                          onClick={() => moverItem(idx, 1)}
                          title="Mover para baixo"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground hover:text-destructive"
                          disabled={itens.length <= 1}
                          onClick={() => removerItem(item.uid)}
                          title="Remover item"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-12">
                      <div className="grid gap-1 sm:col-span-6">
                        <Label className="text-[11px]">Nome do Produto / Serviço *</Label>
                        <Input
                          value={item.nome}
                          onChange={(e) => atualizarItem(item.uid, { nome: e.target.value })}
                          placeholder="Ex: Tela iPhone 13 Pro Original"
                          className="h-8 text-xs font-semibold"
                          required
                        />
                      </div>

                      <div className="grid gap-1 sm:col-span-2">
                        <Label className="text-[11px]">Unidade</Label>
                        <select
                          value={
                            UNIDADES_MEDIDA_PADRAO.includes(
                              item.unidade as (typeof UNIDADES_MEDIDA_PADRAO)[number],
                            )
                              ? item.unidade
                              : "UN"
                          }
                          onChange={(e) => atualizarItem(item.uid, { unidade: e.target.value })}
                          className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                        >
                          {UNIDADES_MEDIDA_PADRAO.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="grid gap-1 sm:col-span-2">
                        <Label className="text-[11px]">Quantidade *</Label>
                        <Input
                          type="number"
                          step="0.001"
                          min="0.001"
                          value={item.quantidade}
                          onChange={(e) =>
                            atualizarItem(item.uid, {
                              quantidade: Math.max(0, parseFloat(e.target.value) || 0),
                            })
                          }
                          className="h-8 text-xs font-mono"
                          required
                        />
                      </div>

                      <div className="grid gap-1 sm:col-span-2">
                        <Label className="text-[11px]">Unitário (R$) *</Label>
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          value={item.valor_unitario}
                          onChange={(e) =>
                            atualizarItem(item.uid, {
                              valor_unitario: Math.max(0, parseFloat(e.target.value) || 0),
                            })
                          }
                          className="h-8 text-xs font-mono"
                          required
                        />
                      </div>

                      <div className="grid gap-1 sm:col-span-9">
                        <Label className="text-[11px]">
                          Descrição detalhada do item (opcional)
                        </Label>
                        <Input
                          value={item.descricao}
                          onChange={(e) => atualizarItem(item.uid, { descricao: e.target.value })}
                          placeholder="Especificações técnicas, marca, modelo ou escopo incluído..."
                          className="h-8 text-xs"
                        />
                      </div>

                      <div className="grid gap-1 sm:col-span-3">
                        <Label className="text-[11px]">Desconto do item (R$)</Label>
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          value={item.desconto}
                          onChange={(e) =>
                            atualizarItem(item.uid, {
                              desconto: Math.max(0, parseFloat(e.target.value) || 0),
                            })
                          }
                          className="h-8 text-xs font-mono"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* SEÇÃO 4: VALORES ADICIONAIS E PAGAMENTO */}
          <section className="rounded-2xl border border-border bg-card p-5 space-y-4">
            <div className="flex items-center gap-2 border-b border-border pb-3">
              <Calculator className="h-4 w-4 text-primary" />
              <h2 className="text-base font-bold">4. Descontos, Taxas e Pagamento</h2>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="grid gap-1.5">
                <Label className="text-xs">Tipo de Desconto Geral</Label>
                <div className="grid grid-cols-2 gap-1 rounded-md border border-input p-1 bg-background">
                  <button
                    type="button"
                    onClick={() => {
                      setDescontoGeralTipo("valor");
                      marcarAlterado();
                    }}
                    className={`rounded py-1 text-xs font-semibold cursor-pointer ${
                      descontoGeralTipo === "valor"
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground"
                    }`}
                  >
                    R$ (Reais)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDescontoGeralTipo("percentual");
                      marcarAlterado();
                    }}
                    className={`rounded py-1 text-xs font-semibold cursor-pointer ${
                      descontoGeralTipo === "percentual"
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground"
                    }`}
                  >
                    % (Perc.)
                  </button>
                </div>
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="desc-geral" className="text-xs">
                  Desconto Geral ({descontoGeralTipo === "percentual" ? "%" : "R$"})
                </Label>
                <Input
                  id="desc-geral"
                  type="number"
                  step="0.01"
                  min="0"
                  max={descontoGeralTipo === "percentual" ? 100 : undefined}
                  value={descontoGeralValor}
                  onChange={(e) => {
                    setDescontoGeralValor(Math.max(0, parseFloat(e.target.value) || 0));
                    marcarAlterado();
                  }}
                  className="font-mono text-xs"
                />
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="taxas-adic" className="text-xs">
                  Taxas Adicionais (R$)
                </Label>
                <Input
                  id="taxas-adic"
                  type="number"
                  step="0.01"
                  min="0"
                  value={taxasAdicionais}
                  onChange={(e) => {
                    setTaxasAdicionais(Math.max(0, parseFloat(e.target.value) || 0));
                    marcarAlterado();
                  }}
                  className="font-mono text-xs"
                />
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="frete-val" className="text-xs">
                  Frete / Deslocamento (R$)
                </Label>
                <Input
                  id="frete-val"
                  type="number"
                  step="0.01"
                  min="0"
                  value={frete}
                  onChange={(e) => {
                    setFrete(Math.max(0, parseFloat(e.target.value) || 0));
                    marcarAlterado();
                  }}
                  className="font-mono text-xs"
                />
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="inst-val" className="text-xs">
                  Valor de Instalação (R$)
                </Label>
                <Input
                  id="inst-val"
                  type="number"
                  step="0.01"
                  min="0"
                  value={valorInstalacao}
                  onChange={(e) => {
                    setValorInstalacao(Math.max(0, parseFloat(e.target.value) || 0));
                    marcarAlterado();
                  }}
                  className="font-mono text-xs"
                />
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="entrada-val" className="text-xs">
                  Valor de Entrada / Sinal (R$)
                </Label>
                <Input
                  id="entrada-val"
                  type="number"
                  step="0.01"
                  min="0"
                  value={valorEntrada}
                  onChange={(e) => {
                    setValorEntrada(Math.max(0, parseFloat(e.target.value) || 0));
                    marcarAlterado();
                  }}
                  className="font-mono text-xs"
                />
              </div>
            </div>
          </section>

          {/* SEÇÃO 5: CONDIÇÕES COMERCIAIS E MODELOS */}
          <section className="rounded-2xl border border-border bg-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-primary" />
                <h2 className="text-base font-bold">5. Condições Comerciais</h2>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalSalvarModeloAberto((v) => !v)}
                className="h-8 gap-1.5 text-xs text-primary border-primary/40"
              >
                <BookmarkPlus className="h-3.5 w-3.5" /> Salvar como Modelo Reutilizável
              </Button>
            </div>

            {modalSalvarModeloAberto && (
              <div className="rounded-xl border border-primary/35 bg-primary/5 p-3.5 space-y-2.5 text-xs">
                <p className="font-bold text-foreground">
                  Salvar condições atuais como modelo reutilizável
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    value={nomeNovoModelo}
                    onChange={(e) => setNomeNovoModelo(e.target.value)}
                    placeholder="Nome do modelo (ex: Padrão Corporativo 30d)"
                    className="h-8 flex-1 text-xs"
                  />
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <Checkbox
                      checked={padraoNovoModelo}
                      onCheckedChange={(v) => setPadraoNovoModelo(Boolean(v))}
                    />
                    <span>Definir como padrão</span>
                  </label>
                  <Button
                    type="button"
                    size="sm"
                    disabled={salvandoModelo}
                    onClick={salvarNovoModeloCondicao}
                    className="h-8 text-xs"
                  >
                    {salvandoModelo ? "Salvando..." : "Salvar Modelo"}
                  </Button>
                </div>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="grid gap-1.5 sm:col-span-3">
                <div className="flex items-center justify-between">
                  <Label htmlFor="cond-modelo" className="text-xs">
                    Aplicar Modelo Salvo de Condições Comerciais
                  </Label>
                  {condicaoModeloId &&
                    (usuarioAtualPapel === "admin" || usuarioAtualPapel === "atendente") && (
                      <button
                        type="button"
                        onClick={excluirModeloSelecionado}
                        className="text-[11px] text-destructive hover:underline cursor-pointer"
                      >
                        Excluir modelo selecionado
                      </button>
                    )}
                </div>
                <select
                  id="cond-modelo"
                  value={condicaoModeloId}
                  onChange={(e) => aplicarModeloCondicao(e.target.value)}
                  className="h-9 rounded-md border border-input bg-background px-3 text-xs text-foreground"
                >
                  <option value="">— Personalizado neste orçamento —</option>
                  {modelosLista.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nome} {m.padrao ? "(Padrão)" : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid gap-1.5 sm:col-span-2">
                <Label htmlFor="forma-pgto" className="text-xs">
                  Forma de Pagamento
                </Label>
                <select
                  id="forma-pgto"
                  value={formaPagamento}
                  onChange={(e) => {
                    setFormaPagamento(e.target.value as FormaPagamentoComercial);
                    marcarAlterado();
                  }}
                  className="h-9 rounded-md border border-input bg-background px-3 text-xs text-foreground"
                >
                  {Object.entries(FORMAS_PAGAMENTO_COMERCIAL_LABEL).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="num-parcelas" className="text-xs">
                  Número de Parcelas
                </Label>
                <Input
                  id="num-parcelas"
                  type="number"
                  min="1"
                  max="36"
                  value={numeroParcelas}
                  onChange={(e) => {
                    setNumeroParcelas(Math.min(36, Math.max(1, parseInt(e.target.value, 10) || 1)));
                    marcarAlterado();
                  }}
                  className="h-9 font-mono text-xs"
                />
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="prazo-entrega" className="text-xs">
                  Prazo de Entrega
                </Label>
                <Input
                  id="prazo-entrega"
                  value={prazoEntrega}
                  onChange={(e) => {
                    setPrazoEntrega(e.target.value);
                    marcarAlterado();
                  }}
                  placeholder="Ex: Retirada imediata ou 3 dias úteis"
                  className="text-xs"
                />
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="prazo-execucao" className="text-xs">
                  Prazo de Execução do Serviço
                </Label>
                <Input
                  id="prazo-execucao"
                  value={prazoExecucao}
                  onChange={(e) => {
                    setPrazoExecucao(e.target.value);
                    marcarAlterado();
                  }}
                  placeholder="Ex: 24 a 72 horas após aprovação"
                  className="text-xs"
                />
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="garantia-txt" className="text-xs">
                  Garantia dos Produtos e Serviços
                </Label>
                <Input
                  id="garantia-txt"
                  value={garantia}
                  onChange={(e) => {
                    setGarantia(e.target.value);
                    marcarAlterado();
                  }}
                  placeholder="Ex: 90 dias conforme CDC"
                  className="text-xs"
                />
              </div>

              <div className="grid gap-1.5 sm:col-span-3">
                <Label htmlFor="cond-inst" className="text-xs">
                  Condições de Instalação
                </Label>
                <Input
                  id="cond-inst"
                  value={condicoesInstalacao}
                  onChange={(e) => {
                    setCondicoesInstalacao(e.target.value);
                    marcarAlterado();
                  }}
                  placeholder="Detalhes sobre montagem, instalação no local ou calibração..."
                  className="text-xs"
                />
              </div>

              <div className="grid gap-1.5 sm:col-span-3">
                <Label htmlFor="obs-gerais" className="text-xs">
                  Observações Gerais
                </Label>
                <Textarea
                  id="obs-gerais"
                  rows={2}
                  value={observacoesGerais}
                  onChange={(e) => {
                    setObservacoesGerais(e.target.value);
                    marcarAlterado();
                  }}
                  className="text-xs"
                />
              </div>

              <div className="grid gap-1.5 sm:col-span-3">
                <Label htmlFor="termos-cond" className="text-xs">
                  Termos e Condições Comerciais
                </Label>
                <Textarea
                  id="termos-cond"
                  rows={3}
                  value={termosCondicoes}
                  onChange={(e) => {
                    setTermosCondicoes(e.target.value);
                    marcarAlterado();
                  }}
                  className="text-xs"
                />
              </div>
            </div>
          </section>

          {modo === "editar" && orcamentoInicial && (
            <section className="rounded-2xl border border-border bg-card p-5 space-y-3 text-xs">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <Checkbox
                  checked={criarNovaVersao}
                  onCheckedChange={(v) => setCriarNovaVersao(Boolean(v))}
                  className="mt-0.5"
                />
                <div>
                  <span className="font-bold text-foreground">
                    Incrementar número da versão ao salvar (v{orcamentoInicial.versao} → v
                    {orcamentoInicial.versao + 1})
                  </span>
                  <p className="text-muted-foreground text-[11px]">
                    Links públicos gerados para versões anteriores serão revogados automaticamente
                    para evitar aprovações desatualizadas.
                  </p>
                </div>
              </label>

              <div className="grid gap-1">
                <Label className="text-[11px]">Motivo / Resumo da alteração (auditoria)</Label>
                <Input
                  value={resumoAlteracao}
                  onChange={(e) => setResumoAlteracao(e.target.value)}
                  placeholder="Ex: Ajuste de desconto solicitado pelo cliente..."
                  className="h-8 text-xs"
                />
              </div>
            </section>
          )}
        </div>

        {/* SIDEBAR STICKY: RESUMO FINANCEIRO SEMPRE ACESSÍVEL */}
        <aside className="lg:sticky lg:top-20 space-y-4">
          <div className="rounded-2xl border border-primary/35 bg-card p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <Calculator className="h-4 w-4 text-primary" />
                <h3 className="text-sm font-bold">Resumo Financeiro</h3>
              </div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-primary">
                Tempo real
              </span>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Subtotal produtos:</span>
                <span className="font-mono font-semibold">{moeda(totais.subtotal_produtos)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Subtotal serviços:</span>
                <span className="font-mono font-semibold">{moeda(totais.subtotal_servicos)}</span>
              </div>
              <div className="flex justify-between text-rose-400">
                <span>Descontos individuais:</span>
                <span className="font-mono">- {moeda(totais.desconto_itens)}</span>
              </div>
              <div className="flex justify-between text-rose-400">
                <span>
                  Desconto geral
                  {totais.desconto_geral_tipo === "percentual"
                    ? ` (${totais.desconto_geral_valor}%)`
                    : ""}
                  :
                </span>
                <span className="font-mono">- {moeda(totais.desconto_geral_calculado)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Taxas adicionais:</span>
                <span className="font-mono">+ {moeda(totais.taxas_adicionais)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Frete / deslocamento:</span>
                <span className="font-mono">+ {moeda(totais.frete)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Instalação:</span>
                <span className="font-mono">+ {moeda(totais.valor_instalacao)}</span>
              </div>

              <div className="border-t border-border pt-2.5 flex items-baseline justify-between">
                <span className="text-sm font-bold text-foreground">Total Final:</span>
                <span className="font-mono text-2xl font-black text-primary">
                  {moeda(totais.valor_total)}
                </span>
              </div>

              <div className="rounded-xl bg-secondary/40 border border-border p-3 space-y-1.5 text-[11px]">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Valor de entrada:</span>
                  <span className="font-mono font-bold text-foreground">
                    {moeda(totais.valor_entrada)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Saldo restante:</span>
                  <span className="font-mono font-bold text-foreground">
                    {moeda(totais.saldo_restante)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-border/60 pt-1">
                  <span className="text-muted-foreground">Parcelamento:</span>
                  <span className="font-mono font-bold text-primary">
                    {totais.numero_parcelas}x de {moeda(totais.valor_parcela)}
                  </span>
                </div>
              </div>
            </div>

            <div className="grid gap-2 pt-2 border-t border-border">
              <Button
                type="button"
                disabled={salvando}
                onClick={() => salvar("aguardando_aprovacao")}
                className="w-full gap-2 font-bold shadow-md shadow-primary/20"
              >
                {salvando ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                Salvar e Enviar p/ Aprovação
              </Button>

              <Button
                type="button"
                variant="outline"
                disabled={salvando}
                onClick={() => salvar("rascunho")}
                className="w-full gap-2 font-semibold"
              >
                <Save className="h-4 w-4 text-primary" /> Salvar como Rascunho
              </Button>

              <Button
                type="button"
                variant="ghost"
                disabled={salvando}
                onClick={tentarVoltar}
                className="w-full gap-2 text-xs text-muted-foreground"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Cancelar e Voltar
              </Button>
            </div>
          </div>
        </aside>
      </div>

      {/* Confirmação de saída com alterações não salvas */}
      <AlertDialog open={confirmarSaidaAberto} onOpenChange={setConfirmarSaidaAberto}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Descartar alterações não salvas?</AlertDialogTitle>
            <AlertDialogDescription>
              Você realizou alterações no orçamento que ainda não foram salvas no servidor. Se
              continuar, essas edições serão perdidas.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Continuar editando</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setSujo(false);
                navigate({ to: "/orcamentos" });
              }}
              className="bg-destructive text-destructive-foreground"
            >
              Sair sem salvar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
