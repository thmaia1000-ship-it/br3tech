import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Calendar,
  CalendarClock,
  CheckCircle2,
  FileSpreadsheet,
  Hash,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  User,
  UserCheck,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";

import { AppShell } from "@/components/AppShell";
import { OrcamentoCondicoesSection } from "@/components/OrcamentoCondicoesSection";
import { OrcamentoItensSecao } from "@/components/OrcamentoItensEditor";
import { OrcamentoValoresSection } from "@/components/OrcamentoValoresSection";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
          "Criação de novo orçamento com geração automática de número único, datas e responsável pela emissão.",
      },
      { property: "og:title", content: "Novo Orçamento — BR3 Tech" },
      {
        property: "og:description",
        content:
          "Criação de novo orçamento com geração automática de número único, datas e responsável pela emissão.",
      },
    ],
  }),
  component: NovoOrcamentoPage,
});

interface ResponsavelItem {
  id: string;
  nome: string;
  email: string;
}

interface ClienteOrcamentoItem {
  id: string;
  nome: string;
  telefone: string;
  email: string;
}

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
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const resumoValores = useMemo(
    () => calcularResumoValoresOrcamento(itens, valoresForm),
    [itens, valoresForm],
  );
  const itensProdutos = useMemo(() => itens.filter((it) => it.tipo === "produto"), [itens]);
  const itensServicos = useMemo(() => itens.filter((it) => it.tipo === "servico"), [itens]);

  function atualizarQuantidadeParcelas(parcelas: number) {
    const clamped = Math.min(36, Math.max(1, Math.trunc(parcelas || 1)));
    setValoresForm((atual) => ({ ...atual, quantidadeParcelas: clamped }));
  }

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

  const { data: equipe = [] } = useQuery<ResponsavelItem[]>({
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

  const { data: clientesCadastrados = [] } = useQuery<ClienteOrcamentoItem[]>({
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

  const opcoesResponsaveis = useMemo<ResponsavelItem[]>(() => {
    const mapa = new Map<string, ResponsavelItem>();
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

  // Mantém responsável selecionado por padrão com o usuário autenticado
  useEffect(() => {
    if (!responsavelId && opcoesResponsaveis.length > 0) {
      const preferido =
        opcoesResponsaveis.find((p) => p.id === acesso?.userId) ?? opcoesResponsaveis[0];
      if (preferido) {
        setResponsavelId(preferido.id);
      }
    }
  }, [responsavelId, opcoesResponsaveis, acesso?.userId]);

  // Atualiza número automático caso outro orçamento seja emitido em outra aba enquanto o formulário está aberto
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
      setErro(parsed.error.issues[0]?.message ?? "Verifique os campos obrigatórios.");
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
      <form
        onSubmit={salvarFormulario}
        className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start"
      >
        <div className="space-y-6">
          {/* Seção Principal: Identificação */}
          <section className="rounded-2xl border border-border/70 bg-card/85 p-5 shadow-sm backdrop-blur-xl sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/60 pb-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-primary">
                  <FileSpreadsheet className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-foreground">Identificação</h2>
                  <p className="text-xs text-muted-foreground">
                    Defina a numeração automática, o título, o prazo de validade e o responsável
                    pela emissão.
                  </p>
                </div>
              </div>

              <Badge variant="outline" className={roleInfo.badgeClass}>
                <ShieldCheck className="mr-1 h-3 w-3" />
                {roleInfo.label}
              </Badge>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2">
              {/* Número do orçamento gerado automaticamente e sem duplicidade */}
              <div className="grid gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="numero-orcamento" className="flex items-center gap-1.5">
                    <Hash className="h-3.5 w-3.5 text-primary" />
                    <span>Número do orçamento</span>
                  </Label>
                  <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
                    Automático · Único
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    id="numero-orcamento"
                    value={numero}
                    readOnly
                    aria-readonly="true"
                    className="bg-secondary/50 font-mono font-bold text-primary"
                  />
                  {!orcamentoEdicao && (
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={regenerarNumeroUnico}
                      title="Verificar próximo número disponível"
                      aria-label="Verificar próximo número disponível"
                      className="shrink-0"
                    >
                      <RefreshCw className="h-4 w-4" />
                    </Button>
                  )}
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Sequência gerada automaticamente e validada no salvamento para impedir
                  duplicidade.
                </p>
              </div>

              {/* Responsável pela emissão */}
              <div className="grid gap-1.5">
                <Label htmlFor="responsavel-emissao" className="flex items-center gap-1.5">
                  <UserCheck className="h-3.5 w-3.5 text-primary" />
                  <span>Responsável pela emissão</span>
                </Label>
                <select
                  id="responsavel-emissao"
                  value={responsavelId}
                  onChange={(e) => setResponsavelId(e.target.value)}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  {opcoesResponsaveis.map((pessoa) => (
                    <option key={pessoa.id} value={pessoa.id}>
                      {pessoa.nome}
                      {pessoa.id === acesso?.userId ? " (Você)" : ""}
                    </option>
                  ))}
                  <option value="__outro__">— Informar outro responsável —</option>
                </select>

                {responsavelId === "__outro__" && (
                  <Input
                    id="responsavel-custom"
                    placeholder="Nome completo do responsável"
                    value={responsavelCustom}
                    onChange={(e) => setResponsavelCustom(e.target.value)}
                    maxLength={120}
                    className="mt-1"
                  />
                )}
                <p className="text-[11px] text-muted-foreground">
                  Colaborador registrado como emitente oficial deste orçamento.
                </p>
              </div>

              {/* Título do orçamento */}
              <div className="grid gap-1.5 sm:col-span-2">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="titulo-orcamento">Título do orçamento *</Label>
                  <span className="text-[11px] text-muted-foreground">
                    {titulo.trim().length}/140
                  </span>
                </div>
                <Input
                  id="titulo-orcamento"
                  placeholder="Ex.: Troca de tela iPhone 13 Pro / Manutenção preventiva notebook"
                  value={titulo}
                  onChange={(e) => setTitulo(e.target.value)}
                  maxLength={140}
                  required
                />
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                    <Sparkles className="h-3 w-3 text-primary" />
                    Sugestões:
                  </span>
                  {SUGESTOES_TITULO.map((sugestao) => (
                    <button
                      key={sugestao}
                      type="button"
                      onClick={() => setTitulo(sugestao)}
                      className="rounded-full border border-border/70 bg-secondary/40 px-2.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                    >
                      {sugestao}
                    </button>
                  ))}
                </div>
              </div>

              {/* Cliente do orçamento */}
              <div className="grid gap-3 rounded-xl border border-border/60 bg-secondary/20 p-3.5 sm:col-span-2 sm:grid-cols-3">
                <div className="grid gap-1.5 sm:col-span-3">
                  <Label htmlFor="cliente-cadastro" className="flex items-center gap-1.5">
                    <User className="h-3.5 w-3.5 text-primary" />
                    <span>Cliente (cadastrado ou avulso)</span>
                  </Label>
                  <select
                    id="cliente-cadastro"
                    value={clienteId}
                    onChange={(e) => aoSelecionarClienteCadastrado(e.target.value)}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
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

                <div className="grid gap-1">
                  <Label htmlFor="cliente-nome" className="text-xs">
                    Nome do cliente
                  </Label>
                  <Input
                    id="cliente-nome"
                    value={clienteNome}
                    onChange={(e) => setClienteNome(e.target.value)}
                    placeholder="Nome completo ou empresa"
                    maxLength={120}
                  />
                </div>
                <div className="grid gap-1">
                  <Label htmlFor="cliente-telefone" className="text-xs">
                    WhatsApp / Telefone
                  </Label>
                  <Input
                    id="cliente-telefone"
                    value={clienteTelefone}
                    onChange={(e) => setClienteTelefone(e.target.value)}
                    placeholder="(00) 00000-0000"
                    maxLength={30}
                  />
                </div>
                <div className="grid gap-1">
                  <Label htmlFor="cliente-email" className="text-xs">
                    E-mail
                  </Label>
                  <Input
                    id="cliente-email"
                    type="email"
                    value={clienteEmail}
                    onChange={(e) => setClienteEmail(e.target.value)}
                    placeholder="cliente@email.com"
                    maxLength={140}
                  />
                </div>
              </div>

              {/* Data de emissão */}
              <div className="grid gap-1.5">
                <Label htmlFor="data-emissao" className="flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5 text-primary" />
                  <span>Data de emissão *</span>
                </Label>
                <Input
                  id="data-emissao"
                  type="date"
                  value={dataEmissao}
                  onChange={(e) => aoAlterarDataEmissao(e.target.value)}
                  required
                />
                <p className="text-[11px] text-muted-foreground">
                  Preenchida automaticamente com a data de hoje ({dataCurta(dataHoje)}).
                </p>
              </div>

              {/* Data de validade */}
              <div className="grid gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="data-validade" className="flex items-center gap-1.5">
                    <CalendarClock className="h-3.5 w-3.5 text-primary" />
                    <span>Data de validade *</span>
                  </Label>
                  {diasValidade !== null && diasValidade >= 0 && (
                    <span className="text-[11px] font-semibold text-primary">
                      {diasValidade === 0
                        ? "Válido somente hoje"
                        : `${diasValidade} ${diasValidade === 1 ? "dia" : "dias"}`}
                    </span>
                  )}
                </div>
                <Input
                  id="data-validade"
                  type="date"
                  min={dataEmissao}
                  value={dataValidade}
                  onChange={(e) => setDataValidade(e.target.value)}
                  required
                />
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="text-[11px] text-muted-foreground">Prazo rápido:</span>
                  {ATALHOS_VALIDADE_DIAS.map((dias) => {
                    const ativo = diasValidade === dias;
                    return (
                      <button
                        key={dias}
                        type="button"
                        onClick={() => setDataValidade(somarDiasIsoLocal(dataEmissao, dias))}
                        className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                          ativo
                            ? "bg-primary text-primary-foreground"
                            : "border border-border/70 bg-secondary/40 text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        +{dias} dias
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          {/* Seção 2: Produtos */}
          <OrcamentoItensSecao tipo="produto" itens={itensProdutos} onChange={atualizarProdutos} />

          {/* Seção 3: Serviços */}
          <OrcamentoItensSecao tipo="servico" itens={itensServicos} onChange={atualizarServicos} />

          {/* Seção 4: Valores do orçamento */}
          <OrcamentoValoresSection
            valores={valoresForm}
            resumo={resumoValores}
            onChange={setValoresForm}
          />

          {/* Seção 5: Condições Comerciais, Prazos e Garantias */}
          <OrcamentoCondicoesSection
            condicoes={condicoesComerciais}
            quantidadeParcelas={resumoValores.quantidadeParcelas}
            valorParcela={resumoValores.valorParcela}
            saldoRestante={resumoValores.saldoRestante}
            valorInstalacao={resumoValores.valorInstalacao}
            observacoes={observacoes}
            onChangeCondicoes={setCondicoesComerciais}
            onChangeQuantidadeParcelas={atualizarQuantidadeParcelas}
            onChangeObservacoes={setObservacoes}
          />

          {erro && (
            <div
              role="alert"
              className="rounded-xl border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive"
            >
              {erro}
            </div>
          )}

          {/* Barra de ações responsiva */}
          <div className="flex flex-col-reverse gap-2.5 rounded-2xl border border-border/70 bg-card/85 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-xs text-muted-foreground">
              Total final ({itens.length} {itens.length === 1 ? "item" : "itens"}):{" "}
              <span className="font-mono text-sm font-extrabold text-primary">
                {moeda(resumoValores.valorTotalFinal)}
              </span>
              {resumoValores.saldoRestante > 0 && resumoValores.quantidadeParcelas > 1 && (
                <span className="ml-2 text-muted-foreground">
                  · {resumoValores.quantidadeParcelas}x de {moeda(resumoValores.valorParcela)}
                </span>
              )}
            </div>
            <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center">
              <Button asChild type="button" variant="outline" className="w-full sm:w-auto">
                <Link to="/orcamentos">Cancelar</Link>
              </Button>
              <Button
                type="submit"
                disabled={salvando}
                className="w-full gap-2 font-semibold shadow-sm sm:w-auto"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>
                  {salvando
                    ? "Salvando..."
                    : orcamentoEdicao
                      ? "Salvar Alterações"
                      : "Salvar Orçamento"}
                </span>
              </Button>
            </div>
          </div>
        </div>

        {/* Cartão lateral / inferior de conferência */}
        <aside className="rounded-2xl border border-border/70 bg-card/80 p-5 shadow-sm backdrop-blur-xl lg:sticky lg:top-20">
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Resumo do Orçamento
          </p>

          <div className="mt-3 space-y-3 rounded-xl border border-border/60 bg-secondary/35 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-sm font-bold text-primary">{numero}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  orcamentoEdicao
                    ? STATUS_ORCAMENTO_EMITIDO_CLASS[orcamentoEdicao.status]
                    : "bg-secondary text-secondary-foreground"
                }`}
              >
                {orcamentoEdicao
                  ? STATUS_ORCAMENTO_EMITIDO_LABEL[orcamentoEdicao.status]
                  : "Rascunho"}
              </span>
            </div>

            <div>
              <p className="text-[11px] text-muted-foreground">Título</p>
              <p className="mt-0.5 break-words text-sm font-semibold text-foreground">
                {titulo.trim() || "Aguardando título do orçamento..."}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 border-t border-border/50 pt-3 text-xs">
              <div>
                <p className="text-[11px] text-muted-foreground">Emissão</p>
                <p className="font-medium text-foreground">{dataCurta(dataEmissao)}</p>
              </div>
              <div>
                <p className="text-[11px] text-muted-foreground">Validade</p>
                <p className="font-medium text-foreground">{dataCurta(dataValidade)}</p>
              </div>
            </div>

            <div className="border-t border-border/50 pt-3 text-xs">
              <p className="text-[11px] text-muted-foreground">Cliente</p>
              <p className="mt-0.5 truncate font-medium text-foreground">
                {clienteNome.trim() || "Cliente não informado"}
              </p>
              {clienteTelefone.trim() && (
                <p className="truncate text-[11px] text-muted-foreground">{clienteTelefone}</p>
              )}
            </div>

            <div className="border-t border-border/50 pt-3 text-xs">
              <p className="text-[11px] text-muted-foreground">Responsável pela emissão</p>
              <p className="mt-0.5 truncate font-medium text-foreground">
                {responsavelSelecionado.nome || "Não informado"}
              </p>
            </div>

            <div className="space-y-1.5 border-t border-border/50 pt-3 text-xs">
              <div className="flex items-center justify-between text-muted-foreground">
                <span>Subtotal produtos ({itensProdutos.length})</span>
                <span>{moeda(resumoValores.subtotalProdutos)}</span>
              </div>
              <div className="flex items-center justify-between text-muted-foreground">
                <span>Subtotal serviços ({itensServicos.length})</span>
                <span>{moeda(resumoValores.subtotalServicos)}</span>
              </div>
              {resumoValores.descontosIndividuais > 0 && (
                <div className="flex items-center justify-between text-amber-300">
                  <span>Descontos individuais</span>
                  <span>− {moeda(resumoValores.descontosIndividuais)}</span>
                </div>
              )}
              {resumoValores.descontoGeralAplicado > 0 && (
                <div className="flex items-center justify-between text-amber-300">
                  <span>
                    Desconto geral
                    {valoresForm.descontoGeralTipo === "percentual"
                      ? ` (${valoresForm.descontoGeralValor}%)`
                      : ""}
                  </span>
                  <span>− {moeda(resumoValores.descontoGeralAplicado)}</span>
                </div>
              )}
              {resumoValores.taxasAdicionais > 0 && (
                <div className="flex items-center justify-between text-muted-foreground">
                  <span>Taxas adicionais</span>
                  <span>+ {moeda(resumoValores.taxasAdicionais)}</span>
                </div>
              )}
              {resumoValores.freteDeslocamento > 0 && (
                <div className="flex items-center justify-between text-muted-foreground">
                  <span>Frete / deslocamento</span>
                  <span>+ {moeda(resumoValores.freteDeslocamento)}</span>
                </div>
              )}
              {resumoValores.valorInstalacao > 0 && (
                <div className="flex items-center justify-between text-muted-foreground">
                  <span>Instalação</span>
                  <span>+ {moeda(resumoValores.valorInstalacao)}</span>
                </div>
              )}
              <div className="flex items-center justify-between border-t border-border/50 pt-2 text-sm font-extrabold text-foreground">
                <span>Valor total final</span>
                <span className="font-mono text-primary">
                  {moeda(resumoValores.valorTotalFinal)}
                </span>
              </div>
              {resumoValores.valorEntrada > 0 && (
                <div className="flex items-center justify-between text-emerald-300">
                  <span>Valor de entrada</span>
                  <span>− {moeda(resumoValores.valorEntrada)}</span>
                </div>
              )}
              <div className="flex items-center justify-between font-semibold text-foreground">
                <span>Saldo restante</span>
                <span className="font-mono">{moeda(resumoValores.saldoRestante)}</span>
              </div>
              <div className="flex items-center justify-between text-muted-foreground">
                <span>Parcelamento</span>
                <span className="font-mono text-foreground">
                  {resumoValores.saldoRestante <= 0
                    ? "Quitado na entrada"
                    : `${resumoValores.quantidadeParcelas}x de ${moeda(resumoValores.valorParcela)}`}
                </span>
              </div>
            </div>

            <div className="space-y-1.5 border-t border-border/50 pt-3 text-xs">
              <div className="flex items-center justify-between gap-2 text-muted-foreground">
                <span className="shrink-0">Pagamento</span>
                <span className="truncate font-medium text-foreground">
                  {condicoesComerciais.formaPagamento.trim() || "Não definido"}
                </span>
              </div>
              <div className="flex items-start justify-between gap-2 text-muted-foreground">
                <span className="shrink-0">Via</span>
                <span className="text-right font-medium text-foreground">
                  {condicoesComerciais.meiosPagamento.length > 0
                    ? condicoesComerciais.meiosPagamento
                        .map((m) => MEIOS_PAGAMENTO_LABELS[m])
                        .join(" · ")
                    : "Nenhum selecionado"}
                </span>
              </div>
              {condicoesComerciais.prazoEntrega.trim() && (
                <div className="flex items-center justify-between gap-2 text-muted-foreground">
                  <span className="shrink-0">Entrega</span>
                  <span className="truncate text-foreground">
                    {condicoesComerciais.prazoEntrega}
                  </span>
                </div>
              )}
              {condicoesComerciais.prazoExecucaoServico.trim() && (
                <div className="flex items-center justify-between gap-2 text-muted-foreground">
                  <span className="shrink-0">Execução</span>
                  <span className="truncate text-foreground">
                    {condicoesComerciais.prazoExecucaoServico}
                  </span>
                </div>
              )}
              {condicoesComerciais.garantiaProdutosServicos.trim() && (
                <div className="space-y-0.5 pt-0.5 text-muted-foreground">
                  <p className="text-[11px]">Garantia</p>
                  <p className="line-clamp-2 text-[11px] text-foreground">
                    {condicoesComerciais.garantiaProdutosServicos}
                  </p>
                </div>
              )}
            </div>
          </div>
        </aside>
      </form>
    </AppShell>
  );
}
