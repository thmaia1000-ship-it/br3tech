import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Calendar,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CircleDollarSign,
  ClipboardList,
  Clock,
  CreditCard,
  FileText,
  Package,
  Percent,
  Plus,
  RefreshCw,
  ShieldCheck,
  Truck,
  User,
  UserCheck,
  Wallet,
  Wrench,
} from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { z } from "zod";

import { AppShell } from "@/components/AppShell";
import {
  OrcamentoLinhaEditorModal,
  type ClienteOpcao,
  type ModalCampoOrcamento,
  type ResponsavelOpcao,
} from "@/components/OrcamentoLinhaEditorModal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { dataCurta, moeda } from "@/lib/br3";
import {
  CONDICOES_COMERCIAIS_PADRAO,
  MEIOS_PAGAMENTO_LABELS,
  STATUS_ORCAMENTO_EMITIDO_CLASS,
  STATUS_ORCAMENTO_EMITIDO_LABEL,
  VALORES_ORCAMENTO_INICIAIS,
  atualizarOrcamentoEmitido,
  calcularResumoValoresOrcamento,
  criarOrcamentoEmitido,
  gerarProximoNumeroOrcamento,
  hojeIsoLocal,
  obterOrcamentoEmitidoPorId,
  obterStatusEfetivoOrcamento,
  somarDiasIsoLocal,
  type CondicoesComerciaisOrcamento,
  type ItemOrcamento,
  type ValoresOrcamentoForm,
} from "@/lib/orcamentos";
import { ROLE_INFO, obterAcessoUsuarioAtual, obterPermissoesOrcamento } from "@/lib/permissoes";

const novoSearchSchema = z.object({
  id: z.string().optional().catch(undefined),
});

export const Route = createFileRoute("/_authenticated/orcamentos/novo")({
  ssr: false,
  validateSearch: novoSearchSchema,
  beforeLoad: ({ context }) => {
    const role = (context as { acesso?: { role?: "admin" | "atendente" | "tecnico" } | null })
      ?.acesso?.role;
    if (role && !obterPermissoesOrcamento(role).criarOuEditar) {
      throw redirect({ to: "/orcamentos" });
    }
  },
  head: () => ({
    meta: [
      { title: "Novo Orçamento — BR3 Tech" },
      {
        name: "description",
        content:
          "Criação de orçamento com seleção rápida de serviços, produtos, valores, pagamento, prazos e garantia.",
      },
      { property: "og:title", content: "Novo Orçamento — BR3 Tech" },
      {
        property: "og:description",
        content:
          "Criação de orçamento com seleção rápida de serviços, produtos, valores, pagamento, prazos e garantia.",
      },
    ],
  }),
  component: NovoOrcamentoPage,
});

const SUGESTOES_TITULO = [
  "Troca de tela / display frontal",
  "Substituição de bateria e calibração",
  "Reparo em placa-mãe / microssolda",
  "Manutenção preventiva e limpeza técnica",
  "Troca de conector de carga",
] as const;

const ATALHOS_VALIDADE_DIAS = [7, 15, 30] as const;

const identificacaoSchema = z
  .object({
    numero: z.string().trim().min(5, "Número do orçamento inválido."),
    titulo: z
      .string()
      .trim()
      .min(3, "Informe um título com pelo menos 3 caracteres.")
      .max(140, "O título deve ter no máximo 140 caracteres."),
    dataEmissao: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe uma data de emissão válida."),
    dataValidade: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe uma data de validade válida."),
    responsavelNome: z.string().trim().min(2, "Selecione ou informe o responsável pela emissão."),
  })
  .refine((dados) => dados.dataValidade >= dados.dataEmissao, {
    message: "A data de validade não pode ser anterior à data de emissão.",
    path: ["dataValidade"],
  });

function calcularDiferencaDias(inicioIso: string, fimIso: string): number | null {
  const p1 = inicioIso.split("-").map(Number);
  const p2 = fimIso.split("-").map(Number);
  if (p1.length !== 3 || p2.length !== 3) return null;
  const d1 = new Date(p1[0]!, p1[1]! - 1, p1[2]!, 12, 0, 0);
  const d2 = new Date(p2[0]!, p2[1]! - 1, p2[2]!, 12, 0, 0);
  if (Number.isNaN(d1.getTime()) || Number.isNaN(d2.getTime())) return null;
  return Math.round((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24));
}

interface SecaoAcordeaoProps {
  titulo: string;
  aberta: boolean;
  onToggle: () => void;
  resumoFechado?: string | undefined;
  children: ReactNode;
}

function SecaoAcordeao({ titulo, aberta, onToggle, resumoFechado, children }: SecaoAcordeaoProps) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-3 px-1">
        <button
          type="button"
          onClick={onToggle}
          className="flex min-w-0 flex-1 items-baseline gap-2 text-left"
        >
          <h2 className="text-xl font-bold tracking-tight text-foreground">{titulo}</h2>
          {!aberta && resumoFechado && (
            <span className="truncate text-xs font-normal text-muted-foreground">
              {resumoFechado}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onToggle}
          aria-expanded={aberta}
          aria-label={aberta ? `Recolher ${titulo}` : `Expandir ${titulo}`}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-slate-900 shadow-sm transition-transform hover:scale-105 cursor-pointer"
        >
          {aberta ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
      </div>

      {aberta && <div className="space-y-1">{children}</div>}
    </section>
  );
}

interface LinhaCampoProps {
  icone: ReactNode;
  rotulo: string;
  subtitulo?: string | undefined;
  valorExibido?: string | undefined;
  destaqueValor?: string | undefined;
  obrigatorioFaltando?: boolean | undefined;
  onClick: () => void;
}

function LinhaCampo({
  icone,
  rotulo,
  subtitulo,
  valorExibido,
  destaqueValor,
  obrigatorioFaltando = false,
  onClick,
}: LinhaCampoProps) {
  const preenchido = Boolean(valorExibido);

  return (
    <button
      type="button"
      onClick={onClick}
      className={`group flex w-full items-center justify-between gap-3 rounded-xl px-2.5 py-2.5 text-left transition-colors cursor-pointer ${
        obrigatorioFaltando
          ? "bg-destructive/10 ring-1 ring-destructive/40 hover:bg-destructive/15"
          : "hover:bg-secondary/50"
      }`}
    >
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-primary">
          {icone}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-foreground">{rotulo}</p>
          {subtitulo && <p className="truncate text-[11px] text-muted-foreground">{subtitulo}</p>}
        </div>
      </div>

      {preenchido ? (
        <span className="flex max-w-[52%] shrink-0 items-center gap-1.5">
          <span className={`truncate text-sm font-medium ${destaqueValor || "text-foreground"}`}>
            {valorExibido}
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
        </span>
      ) : (
        <span
          aria-hidden="true"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm transition-transform group-hover:scale-105"
        >
          <Plus className="h-4 w-4 stroke-[2.5]" />
        </span>
      )}
    </button>
  );
}

function NovoOrcamentoPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const routeContext = Route.useRouteContext();
  const search = Route.useSearch();
  const orcamentoEdicao = useMemo(
    () => (search.id ? obterOrcamentoEmitidoPorId(search.id) : null),
    [search.id],
  );

  const { data: acesso } = useQuery({
    queryKey: ["usuario-acesso", routeContext?.user?.id ?? "atual"],
    queryFn: () => obterAcessoUsuarioAtual(),
    initialData: routeContext?.acesso ?? undefined,
    staleTime: 60_000,
  });

  const roleAtual = acesso?.role ?? "atendente";
  const roleInfo = ROLE_INFO[roleAtual];

  const dataHoje = useMemo(() => hojeIsoLocal(), []);
  const [dataEmissao, setDataEmissao] = useState(() => orcamentoEdicao?.dataEmissao ?? dataHoje);
  const [dataValidade, setDataValidade] = useState(
    () => orcamentoEdicao?.dataValidade ?? somarDiasIsoLocal(dataHoje, 7),
  );
  const [numero, setNumero] = useState(
    () =>
      orcamentoEdicao?.numero ??
      gerarProximoNumeroOrcamento(Number.parseInt(dataHoje.slice(0, 4), 10)),
  );
  const [titulo, setTitulo] = useState(() => orcamentoEdicao?.titulo ?? "");
  const [clienteId, setClienteId] = useState<string>(() => orcamentoEdicao?.clienteId ?? "");
  const [clienteNome, setClienteNome] = useState(() =>
    orcamentoEdicao && orcamentoEdicao.clienteNome !== "Cliente não informado"
      ? orcamentoEdicao.clienteNome
      : "",
  );
  const [clienteTelefone, setClienteTelefone] = useState(
    () => orcamentoEdicao?.clienteTelefone ?? "",
  );
  const [clienteEmail, setClienteEmail] = useState(() => orcamentoEdicao?.clienteEmail ?? "");
  const [responsavelId, setResponsavelId] = useState<string>(
    () =>
      orcamentoEdicao?.responsavelId ?? (orcamentoEdicao ? "__outro__" : (acesso?.userId ?? "")),
  );
  const [responsavelCustom, setResponsavelCustom] = useState(
    () => (!orcamentoEdicao?.responsavelId && orcamentoEdicao?.responsavelNome) || "",
  );
  const [observacoes, setObservacoes] = useState(() => orcamentoEdicao?.observacoes ?? "");
  const [itens, setItens] = useState<ItemOrcamento[]>(() => orcamentoEdicao?.itens ?? []);
  const [valoresForm, setValoresForm] = useState<ValoresOrcamentoForm>(() => ({
    descontoGeralTipo:
      orcamentoEdicao?.valores?.descontoGeralTipo ?? VALORES_ORCAMENTO_INICIAIS.descontoGeralTipo,
    descontoGeralValor:
      orcamentoEdicao?.valores?.descontoGeralValor ?? VALORES_ORCAMENTO_INICIAIS.descontoGeralValor,
    taxasAdicionais:
      orcamentoEdicao?.valores?.taxasAdicionais ?? VALORES_ORCAMENTO_INICIAIS.taxasAdicionais,
    freteDeslocamento:
      orcamentoEdicao?.valores?.freteDeslocamento ?? VALORES_ORCAMENTO_INICIAIS.freteDeslocamento,
    valorInstalacao:
      orcamentoEdicao?.valores?.valorInstalacao ?? VALORES_ORCAMENTO_INICIAIS.valorInstalacao,
    valorEntrada: orcamentoEdicao?.valores?.valorEntrada ?? VALORES_ORCAMENTO_INICIAIS.valorEntrada,
    quantidadeParcelas:
      orcamentoEdicao?.valores?.quantidadeParcelas ?? VALORES_ORCAMENTO_INICIAIS.quantidadeParcelas,
  }));
  const [condicoesComerciais, setCondicoesComerciais] = useState<CondicoesComerciaisOrcamento>(
    () =>
      orcamentoEdicao?.condicoesComerciais
        ? {
            ...orcamentoEdicao.condicoesComerciais,
            meiosPagamento: [...orcamentoEdicao.condicoesComerciais.meiosPagamento],
          }
        : {
            ...CONDICOES_COMERCIAIS_PADRAO,
            meiosPagamento: [...CONDICOES_COMERCIAIS_PADRAO.meiosPagamento],
          },
  );

  // Estado dos acordeões e modal ativo no layout em linhas
  const [secaoIdentificacaoAberta, setSecaoIdentificacaoAberta] = useState(true);
  const [secaoPedidoAberta, setSecaoPedidoAberta] = useState(true);
  const [secaoDetalhesAberta, setSecaoDetalhesAberta] = useState(true);
  const [modalAtivo, setModalAtivo] = useState<ModalCampoOrcamento>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const resumoValores = useMemo(
    () => calcularResumoValoresOrcamento(itens, valoresForm),
    [itens, valoresForm],
  );
  const itensProdutos = useMemo(() => itens.filter((it) => it.tipo === "produto"), [itens]);
  const itensServicos = useMemo(() => itens.filter((it) => it.tipo === "servico"), [itens]);

  function atualizarProdutos(novosProdutos: ItemOrcamento[]) {
    setItens((atual) => {
      const servicosAtuais = atual.filter((it) => it.tipo === "servico");
      return [...novosProdutos, ...servicosAtuais].map((item, idx) => ({
        ...item,
        ordem: idx + 1,
      }));
    });
  }

  function atualizarServicos(novosServicos: ItemOrcamento[]) {
    setItens((atual) => {
      const produtosAtuais = atual.filter((it) => it.tipo === "produto");
      return [...produtosAtuais, ...novosServicos].map((item, idx) => ({
        ...item,
        ordem: idx + 1,
      }));
    });
  }

  const { data: equipe = [] } = useQuery<ResponsavelOpcao[]>({
    queryKey: ["equipe-orcamentos"],
    queryFn: async () => {
      const { data, error: fetchError } = await supabase
        .from("profiles")
        .select("id, nome, email, ativo")
        .eq("ativo", true)
        .order("nome");
      if (fetchError) {
        console.warn("Aviso ao carregar responsáveis:", fetchError.message);
        return [];
      }
      return (data ?? []).map((p) => ({
        id: p.id,
        nome: p.nome || p.email?.split("@")[0] || "Colaborador",
        email: p.email || "",
      }));
    },
  });

  const { data: clientesCadastrados = [] } = useQuery<ClienteOpcao[]>({
    queryKey: ["clientes-orcamentos"],
    queryFn: async () => {
      const { data, error: fetchError } = await supabase
        .from("clientes")
        .select("id, nome, telefone, email")
        .order("nome");
      if (fetchError) {
        console.warn("Aviso ao carregar clientes:", fetchError.message);
        return [];
      }
      return (data ?? []).map((c) => ({
        id: c.id,
        nome: c.nome,
        telefone: c.telefone || "",
        email: c.email || "",
      }));
    },
  });

  function aoSelecionarClienteCadastrado(idSelecionado: string) {
    setClienteId(idSelecionado);
    if (!idSelecionado) return;
    const encontrado = clientesCadastrados.find((c) => c.id === idSelecionado);
    if (encontrado) {
      setClienteNome(encontrado.nome);
      setClienteTelefone(encontrado.telefone);
      setClienteEmail(encontrado.email);
    }
  }

  const opcoesResponsaveis = useMemo<ResponsavelOpcao[]>(() => {
    const mapa = new Map<string, ResponsavelOpcao>();
    for (const pessoa of equipe) {
      mapa.set(pessoa.id, pessoa);
    }
    if (acesso?.userId && !mapa.has(acesso.userId)) {
      mapa.set(acesso.userId, {
        id: acesso.userId,
        nome: acesso.nome,
        email: acesso.email,
      });
    }
    return Array.from(mapa.values());
  }, [equipe, acesso]);

  useEffect(() => {
    if (!responsavelId && opcoesResponsaveis.length > 0) {
      const preferido =
        opcoesResponsaveis.find((p) => p.id === acesso?.userId) ?? opcoesResponsaveis[0];
      if (preferido) {
        setResponsavelId(preferido.id);
      }
    }
  }, [responsavelId, opcoesResponsaveis, acesso?.userId]);

  useEffect(() => {
    if (orcamentoEdicao) return;
    const atualizarNumero = () => {
      const anoRef = Number.parseInt(dataEmissao.slice(0, 4), 10) || new Date().getFullYear();
      setNumero(gerarProximoNumeroOrcamento(anoRef));
    };
    window.addEventListener("storage", atualizarNumero);
    window.addEventListener("br3_orcamentos_atualizados", atualizarNumero);
    return () => {
      window.removeEventListener("storage", atualizarNumero);
      window.removeEventListener("br3_orcamentos_atualizados", atualizarNumero);
    };
  }, [dataEmissao, orcamentoEdicao]);

  const responsavelSelecionado = useMemo(() => {
    if (responsavelId === "__outro__") {
      return {
        id: null,
        nome: responsavelCustom.trim(),
        email: "",
      };
    }
    const encontrado = opcoesResponsaveis.find((p) => p.id === responsavelId);
    if (encontrado) {
      return {
        id: encontrado.id,
        nome: encontrado.nome,
        email: encontrado.email,
      };
    }
    return {
      id: acesso?.userId ?? null,
      nome: acesso?.nome ?? "",
      email: acesso?.email ?? "",
    };
  }, [responsavelId, responsavelCustom, opcoesResponsaveis, acesso]);

  const diasValidade = useMemo(
    () => calcularDiferencaDias(dataEmissao, dataValidade),
    [dataEmissao, dataValidade],
  );

  function aoAlterarDataEmissao(novaData: string) {
    const diasAtuais = calcularDiferencaDias(dataEmissao, dataValidade);
    setDataEmissao(novaData);

    if (/^\d{4}-\d{2}-\d{2}$/.test(novaData)) {
      const anoAnterior = dataEmissao.slice(0, 4);
      const novoAno = novaData.slice(0, 4);
      if (!orcamentoEdicao && novoAno !== anoAnterior) {
        setNumero(gerarProximoNumeroOrcamento(Number.parseInt(novoAno, 10)));
      }
      if (!dataValidade || dataValidade < novaData) {
        const diasPreservados = diasAtuais !== null && diasAtuais >= 0 ? diasAtuais : 7;
        setDataValidade(somarDiasIsoLocal(novaData, diasPreservados));
      }
    }
  }

  function regenerarNumeroUnico() {
    const anoRef = Number.parseInt(dataEmissao.slice(0, 4), 10) || new Date().getFullYear();
    const proximo = gerarProximoNumeroOrcamento(anoRef);
    setNumero(proximo);
    toast.info(`Numeração verificada: ${proximo} disponível sem duplicidade.`);
  }

  async function salvarFormulario(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);

    const parsed = identificacaoSchema.safeParse({
      numero,
      titulo,
      dataEmissao,
      dataValidade,
      responsavelNome: responsavelSelecionado.nome,
    });

    if (!parsed.success) {
      const primeiraIssue = parsed.error.issues[0];
      setErro(primeiraIssue?.message ?? "Verifique os campos obrigatórios.");
      const campoErro = primeiraIssue?.path?.[0];
      if (campoErro === "titulo") {
        setSecaoIdentificacaoAberta(true);
        setModalAtivo("titulo");
      } else if (campoErro === "dataValidade" || campoErro === "dataEmissao") {
        setSecaoIdentificacaoAberta(true);
        setModalAtivo("datas");
      } else if (campoErro === "responsavelNome") {
        setSecaoIdentificacaoAberta(true);
        setModalAtivo("responsavel");
      }
      return;
    }

    if (condicoesComerciais.meiosPagamento.length === 0) {
      setErro("Selecione pelo menos um meio de pagamento aceito em Detalhes.");
      setSecaoDetalhesAberta(true);
      setModalAtivo("meios_pagamento");
      return;
    }

    setSalvando(true);
    try {
      const payload = {
        numero: parsed.data.numero,
        titulo: parsed.data.titulo,
        clienteId: clienteId || null,
        clienteNome,
        clienteTelefone,
        clienteEmail,
        dataEmissao: parsed.data.dataEmissao,
        dataValidade: parsed.data.dataValidade,
        responsavelId: responsavelSelecionado.id,
        responsavelNome: parsed.data.responsavelNome,
        responsavelEmail: responsavelSelecionado.email,
        itens,
        valores: valoresForm,
        condicoesComerciais,
        observacoes,
      };

      if (orcamentoEdicao) {
        const atualizado = atualizarOrcamentoEmitido(orcamentoEdicao.id, payload);
        queryClient.invalidateQueries({ queryKey: ["orcamentos-emitidos"] });
        toast.success(`Orçamento ${atualizado.numero} atualizado com sucesso!`);
      } else {
        const numeroAntes = parsed.data.numero;
        const criado = criarOrcamentoEmitido(payload);
        queryClient.invalidateQueries({ queryKey: ["orcamentos-emitidos"] });

        if (criado.numero !== numeroAntes) {
          toast.success(
            `Orçamento salvo com número atualizado ${criado.numero} para garantir unicidade!`,
          );
        } else {
          toast.success(`Orçamento ${criado.numero} criado com sucesso!`);
        }
      }

      navigate({ to: "/orcamentos", search: { aba: "emitidos" } });
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não foi possível salvar o orçamento.");
    } finally {
      setSalvando(false);
    }
  }

  const statusAtual = orcamentoEdicao ? obterStatusEfetivoOrcamento(orcamentoEdicao) : "rascunho";

  const meiosResumo =
    condicoesComerciais.meiosPagamento.length > 0
      ? condicoesComerciais.meiosPagamento.map((m) => MEIOS_PAGAMENTO_LABELS[m]).join(" · ")
      : undefined;

  const prazosResumo = [
    condicoesComerciais.prazoEntrega ? `Entrega: ${condicoesComerciais.prazoEntrega}` : "",
    condicoesComerciais.prazoExecucaoServico
      ? `Exec.: ${condicoesComerciais.prazoExecucaoServico}`
      : "",
  ]
    .filter(Boolean)
    .join(" · ");

  const pagamentoResumo = [
    condicoesComerciais.formaPagamento,
    resumoValores.quantidadeParcelas > 1 ? `${resumoValores.quantidadeParcelas}x` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  const entradaParcelaResumo =
    resumoValores.valorEntrada > 0 || resumoValores.quantidadeParcelas > 1
      ? `${resumoValores.valorEntrada > 0 ? `Ent. ${moeda(resumoValores.valorEntrada)} · ` : ""}${
          resumoValores.saldoRestante <= 0
            ? "Quitado"
            : `${resumoValores.quantidadeParcelas}x de ${moeda(resumoValores.valorParcela)}`
        }`
      : undefined;

  const obsTermosResumo =
    observacoes.trim() || condicoesComerciais.termosComerciais.trim()
      ? [
          observacoes.trim() ? "Obs. preenchidas" : "",
          condicoesComerciais.termosComerciais.trim() ? "Termos incluídos" : "",
        ]
          .filter(Boolean)
          .join(" · ")
      : undefined;

  return (
    <AppShell
      title={orcamentoEdicao ? `Editar ${orcamentoEdicao.numero}` : "Novo Orçamento"}
      actions={
        <Button asChild variant="outline" size="sm" className="gap-1.5">
          <Link to="/orcamentos">
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Voltar para Orçamentos</span>
            <span className="sm:hidden">Voltar</span>
          </Link>
        </Button>
      }
    >
      <form onSubmit={salvarFormulario} className="mx-auto w-full max-w-2xl">
        <div className="space-y-6 rounded-2xl border border-border/70 bg-card/90 p-5 shadow-xl backdrop-blur-xl sm:p-7">
          {/* Cabeçalho compacto com número automático, status e nível de acesso */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 pb-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg border border-primary/35 bg-primary/10 px-2.5 py-1 font-mono text-xs font-bold text-primary">
                {numero}
              </span>
              {!orcamentoEdicao && (
                <button
                  type="button"
                  onClick={regenerarNumeroUnico}
                  title="Verificar próximo número disponível"
                  aria-label="Verificar próximo número disponível"
                  className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
              )}
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${STATUS_ORCAMENTO_EMITIDO_CLASS[statusAtual]}`}
              >
                {STATUS_ORCAMENTO_EMITIDO_LABEL[statusAtual]}
              </span>
            </div>

            <Badge variant="outline" className={roleInfo.badgeClass}>
              <ShieldCheck className="mr-1 h-3 w-3" />
              {roleInfo.label}
            </Badge>
          </div>

          {/* Seção 1: Identificação */}
          <SecaoAcordeao
            titulo="Identificação"
            aberta={secaoIdentificacaoAberta}
            onToggle={() => setSecaoIdentificacaoAberta((a) => !a)}
            resumoFechado={titulo.trim() || clienteNome.trim() || numero}
          >
            <LinhaCampo
              icone={<FileText className="h-5 w-5" />}
              rotulo="Título do orçamento *"
              valorExibido={titulo.trim() || undefined}
              obrigatorioFaltando={Boolean(erro) && titulo.trim().length < 3}
              onClick={() => setModalAtivo("titulo")}
            />
            <LinhaCampo
              icone={<User className="h-5 w-5" />}
              rotulo="Cliente"
              subtitulo={clienteTelefone.trim() || clienteEmail.trim() || undefined}
              valorExibido={clienteNome.trim() || undefined}
              onClick={() => setModalAtivo("cliente")}
            />
            <LinhaCampo
              icone={<Calendar className="h-5 w-5" />}
              rotulo="Emissão e validade"
              valorExibido={`${dataCurta(dataEmissao)} · Val. ${dataCurta(dataValidade)}`}
              onClick={() => setModalAtivo("datas")}
            />
            <LinhaCampo
              icone={<UserCheck className="h-5 w-5" />}
              rotulo="Responsável"
              valorExibido={responsavelSelecionado.nome || undefined}
              onClick={() => setModalAtivo("responsavel")}
            />
          </SecaoAcordeao>

          {/* Seção 2: Pedido (espelhando diretamente a hierarquia limpa da referência) */}
          <SecaoAcordeao
            titulo="Pedido"
            aberta={secaoPedidoAberta}
            onToggle={() => setSecaoPedidoAberta((a) => !a)}
            resumoFechado={moeda(resumoValores.valorTotalFinal)}
          >
            <LinhaCampo
              icone={<ClipboardList className="h-5 w-5" />}
              rotulo="Serviços"
              subtitulo={
                itensServicos.length > 0
                  ? `${itensServicos.length} ${itensServicos.length === 1 ? "serviço" : "serviços"}`
                  : undefined
              }
              valorExibido={
                itensServicos.length > 0 ? moeda(resumoValores.subtotalServicos) : undefined
              }
              onClick={() => setModalAtivo("servicos")}
            />

            <LinhaCampo
              icone={<Package className="h-5 w-5" />}
              rotulo="Produtos"
              subtitulo={
                itensProdutos.length > 0
                  ? `${itensProdutos.length} ${itensProdutos.length === 1 ? "produto" : "produtos"}`
                  : undefined
              }
              valorExibido={
                itensProdutos.length > 0 ? moeda(resumoValores.subtotalProdutos) : undefined
              }
              onClick={() => setModalAtivo("produtos")}
            />

            <LinhaCampo
              icone={<Percent className="h-5 w-5" />}
              rotulo="Desconto"
              subtitulo={
                valoresForm.descontoGeralTipo === "percentual" && valoresForm.descontoGeralValor > 0
                  ? `${valoresForm.descontoGeralValor}% geral`
                  : undefined
              }
              valorExibido={
                resumoValores.totalDescontos > 0
                  ? `− ${moeda(resumoValores.totalDescontos)}`
                  : undefined
              }
              destaqueValor="text-amber-300"
              onClick={() => setModalAtivo("desconto")}
            />

            <LinhaCampo
              icone={<Truck className="h-5 w-5" />}
              rotulo="Taxa de entrega"
              valorExibido={
                resumoValores.freteDeslocamento > 0
                  ? moeda(resumoValores.freteDeslocamento)
                  : undefined
              }
              onClick={() => setModalAtivo("frete")}
            />

            <LinhaCampo
              icone={<Wrench className="h-5 w-5" />}
              rotulo="Instalação"
              valorExibido={
                resumoValores.valorInstalacao > 0 ? moeda(resumoValores.valorInstalacao) : undefined
              }
              onClick={() => setModalAtivo("instalacao")}
            />

            <LinhaCampo
              icone={<CircleDollarSign className="h-5 w-5" />}
              rotulo="Outras taxas"
              valorExibido={
                resumoValores.taxasAdicionais > 0 ? moeda(resumoValores.taxasAdicionais) : undefined
              }
              onClick={() => setModalAtivo("taxas")}
            />

            <LinhaCampo
              icone={<Wallet className="h-5 w-5" />}
              rotulo="Entrada e parcelas"
              valorExibido={entradaParcelaResumo}
              onClick={() => setModalAtivo("entrada_parcelas")}
            />

            {/* Barra de Total destacada igual à referência */}
            <div className="mt-2 rounded-xl border border-border/60 bg-secondary/75 px-4 py-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-foreground">Total</span>
                <span className="font-mono text-base font-extrabold text-foreground">
                  {moeda(resumoValores.valorTotalFinal)}
                </span>
              </div>
              {(resumoValores.valorEntrada > 0 ||
                resumoValores.quantidadeParcelas > 1 ||
                resumoValores.totalDescontos > 0) && (
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 border-t border-border/40 pt-1.5 text-[11px] text-muted-foreground">
                  <span>
                    Saldo:{" "}
                    <strong className="font-mono text-foreground">
                      {moeda(resumoValores.saldoRestante)}
                    </strong>
                  </span>
                  <span>
                    {resumoValores.saldoRestante <= 0
                      ? "Quitado na entrada"
                      : `${resumoValores.quantidadeParcelas}x de ${moeda(resumoValores.valorParcela)}`}
                  </span>
                </div>
              )}
            </div>
          </SecaoAcordeao>

          {/* Seção 3: Detalhes */}
          <SecaoAcordeao
            titulo="Detalhes"
            aberta={secaoDetalhesAberta}
            onToggle={() => setSecaoDetalhesAberta((a) => !a)}
            resumoFechado={condicoesComerciais.formaPagamento}
          >
            <LinhaCampo
              icone={<CreditCard className="h-5 w-5" />}
              rotulo="Condições de pagamento"
              valorExibido={pagamentoResumo || undefined}
              onClick={() => setModalAtivo("condicoes_pagamento")}
            />

            <LinhaCampo
              icone={<CircleDollarSign className="h-5 w-5" />}
              rotulo="Meios de pagamento"
              valorExibido={meiosResumo}
              onClick={() => setModalAtivo("meios_pagamento")}
            />

            <LinhaCampo
              icone={<Clock className="h-5 w-5" />}
              rotulo="Prazos de entrega e serviço"
              valorExibido={prazosResumo || undefined}
              onClick={() => setModalAtivo("prazos")}
            />

            <LinhaCampo
              icone={<ShieldCheck className="h-5 w-5" />}
              rotulo="Garantia"
              valorExibido={condicoesComerciais.garantiaProdutosServicos.trim() || undefined}
              onClick={() => setModalAtivo("garantia")}
            />

            <LinhaCampo
              icone={<Wrench className="h-5 w-5" />}
              rotulo="Condições de instalação"
              valorExibido={condicoesComerciais.condicoesInstalacao.trim() || undefined}
              onClick={() => setModalAtivo("condicoes_instalacao")}
            />

            <LinhaCampo
              icone={<FileText className="h-5 w-5" />}
              rotulo="Observações e termos comerciais"
              valorExibido={obsTermosResumo}
              onClick={() => setModalAtivo("observacoes_termos")}
            />
          </SecaoAcordeao>

          {erro && (
            <div
              role="alert"
              className="rounded-xl border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive"
            >
              {erro}
            </div>
          )}

          {/* Botão principal inferior em largura total igual ao layout de referência */}
          <Button
            type="submit"
            disabled={salvando}
            className="h-12 w-full rounded-xl text-sm font-bold shadow-lg"
          >
            {salvando
              ? "Salvando orçamento..."
              : orcamentoEdicao
                ? "Salvar alterações"
                : "Salvar orçamento"}
          </Button>
        </div>
      </form>

      {/* Modais focados de edição para cada linha */}
      <OrcamentoLinhaEditorModal
        modalAtivo={modalAtivo}
        onFechar={() => setModalAtivo(null)}
        emEdicao={Boolean(orcamentoEdicao)}
        numero={numero}
        onRegenerarNumero={regenerarNumeroUnico}
        titulo={titulo}
        onChangeTitulo={setTitulo}
        sugestoesTitulo={SUGESTOES_TITULO}
        clienteId={clienteId}
        clienteNome={clienteNome}
        clienteTelefone={clienteTelefone}
        clienteEmail={clienteEmail}
        clientesCadastrados={clientesCadastrados}
        onSelecionarClienteCadastrado={aoSelecionarClienteCadastrado}
        onChangeClienteNome={setClienteNome}
        onChangeClienteTelefone={setClienteTelefone}
        onChangeClienteEmail={setClienteEmail}
        dataEmissao={dataEmissao}
        dataValidade={dataValidade}
        dataHoje={dataHoje}
        diasValidade={diasValidade}
        atalhosValidadeDias={ATALHOS_VALIDADE_DIAS}
        onChangeDataEmissao={aoAlterarDataEmissao}
        onChangeDataValidade={setDataValidade}
        onAplicarValidadeDias={(dias) => setDataValidade(somarDiasIsoLocal(dataEmissao, dias))}
        responsavelId={responsavelId}
        responsavelCustom={responsavelCustom}
        opcoesResponsaveis={opcoesResponsaveis}
        usuarioAtualId={acesso?.userId}
        onChangeResponsavelId={setResponsavelId}
        onChangeResponsavelCustom={setResponsavelCustom}
        itensProdutos={itensProdutos}
        itensServicos={itensServicos}
        onChangeProdutos={atualizarProdutos}
        onChangeServicos={atualizarServicos}
        valoresForm={valoresForm}
        resumoValores={resumoValores}
        onChangeValoresForm={setValoresForm}
        condicoes={condicoesComerciais}
        onChangeCondicoes={setCondicoesComerciais}
        observacoes={observacoes}
        onChangeObservacoes={setObservacoes}
      />
    </AppShell>
  );
}
