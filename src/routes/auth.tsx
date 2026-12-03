import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Clock, Eye, EyeOff, RefreshCw, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";

import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { bootstrapFirstAdmin, getSessionInfo, loginWithPassword } from "@/lib/api-client";
import {
  consumirMotivoInatividade,
  desconectarSeSessaoExpirou,
  limparMotivoInatividade,
  obterUltimaInteracao,
  registrarInteracao,
} from "@/lib/inatividade";

const authSearchSchema = z.object({
  returnTo: z.string().optional().catch(undefined),
  motivo: z.enum(["inatividade"]).optional().catch(undefined),
});

export const Route = createFileRoute("/auth")({
  ssr: false,
  validateSearch: authSearchSchema,
  head: () => ({
    meta: [
      { title: "Entrar — BR3 Tech" },
      { name: "description", content: "Acesso da equipe ao sistema de gestão da BR3 Tech." },
      { property: "og:title", content: "Entrar — BR3 Tech" },
      { property: "og:description", content: "Acesso da equipe ao sistema de gestão da BR3 Tech." },
    ],
  }),
  component: Acesso,
});

const emailSchema = z.string().trim().email("Informe um e-mail válido").max(255);
const senhaSchema = z.string().min(8, "A senha precisa ter pelo menos 8 caracteres").max(72);

type Modo = "login" | "recuperar" | "bootstrap";

function Acesso() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const [modo, setModo] = useState<Modo>("login");
  const [precisaPrimeiroAdmin, setPrecisaPrimeiroAdmin] = useState(false);
  const [verificandoSessao, setVerificandoSessao] = useState(true);
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [confirmaSenha, setConfirmaSenha] = useState("");
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [expirouPorInatividade, setExpirouPorInatividade] = useState(
    () => search?.motivo === "inatividade",
  );

  const [erroServidor, setErroServidor] = useState<string | null>(null);

  const redirecionarPosLogin = useCallback(async () => {
    limparMotivoInatividade();
    registrarInteracao(true);
    const destino = (search as { returnTo?: string } | undefined)?.returnTo || "/painel";
    try {
      await navigate({ to: destino as never, replace: true });
    } catch {
      window.location.replace(destino);
    }
    setTimeout(() => {
      if (window.location.pathname === "/auth") {
        window.location.replace(destino);
      }
    }, 150);
  }, [navigate, search]);

  const verificarSessaoInicial = useCallback(async () => {
    setVerificandoSessao(true);
    try {
      const info = await getSessionInfo({ timeoutMs: 12_000 });
      setErroServidor(null);

      if (info.user) {
        const expirou = await desconectarSeSessaoExpirou();
        if (expirou) {
          setExpirouPorInatividade(true);
          setPrecisaPrimeiroAdmin(false);
          setModo("login");
          return;
        }

        if (obterUltimaInteracao() === null) {
          registrarInteracao(true);
        }
        await redirecionarPosLogin();
        return;
      }

      setPrecisaPrimeiroAdmin(Boolean(info.precisaPrimeiroAdmin));
      if (info.precisaPrimeiroAdmin) {
        setModo("bootstrap");
      }
    } catch (err) {
      setErroServidor(
        err instanceof Error
          ? err.message
          : "Não foi possível conectar ao servidor de autenticação / banco de dados.",
      );
    } finally {
      setVerificandoSessao(false);
    }
  }, [redirecionarPosLogin]);

  useEffect(() => {
    const motivoConsumido = consumirMotivoInatividade();
    if (motivoConsumido || search?.motivo === "inatividade") {
      setExpirouPorInatividade(true);
    }
  }, [search?.motivo]);

  useEffect(() => {
    void verificarSessaoInicial();
  }, [verificarSessaoInicial]);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);

    if (modo === "recuperar") {
      setModo("login");
      return;
    }

    const emailLimpo = email.trim().toLowerCase();
    const emailOk = emailSchema.safeParse(emailLimpo);
    if (!emailOk.success) {
      setErro(emailOk.error.issues[0]!.message);
      return;
    }

    const senhaOk = senhaSchema.safeParse(senha);
    if (!senhaOk.success) {
      setErro(senhaOk.error.issues[0]!.message);
      return;
    }

    if (modo === "bootstrap") {
      const nomeLimpo = nome.trim();
      if (nomeLimpo.length < 2) {
        setErro("Informe seu nome completo (mínimo 2 caracteres).");
        return;
      }
      if (senha !== confirmaSenha) {
        setErro("As senhas digitadas não coincidem.");
        return;
      }

      setEnviando(true);
      try {
        await bootstrapFirstAdmin({
          nome: nomeLimpo,
          email: emailOk.data,
          senha,
        });
        toast.success("Administrador inicial criado! Acesso liberado.");
        await redirecionarPosLogin();
      } catch (err) {
        setErro(err instanceof Error ? err.message : "Erro ao criar administrador inicial.");
      } finally {
        setEnviando(false);
      }
      return;
    }

    setEnviando(true);
    try {
      const { user } = await loginWithPassword(emailOk.data, senha);
      if (!user) {
        setErro("Não foi possível iniciar sua sessão. Tente entrar novamente.");
        return;
      }
      toast.success("Bem-vindo de volta!");
      await redirecionarPosLogin();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Não foi possível concluir. Tente novamente.";
      if (msg.toLowerCase().includes("failed to fetch")) {
        setErro("Não foi possível conectar ao servidor de login. Verifique sua conexão ou tente novamente.");
      } else {
        setErro(msg);
      }
    } finally {
      setEnviando(false);
    }
  }

  const titulo =
    modo === "bootstrap"
      ? "Criar Primeiro Administrador"
      : modo === "recuperar"
        ? "Recuperar senha"
        : "Entrar no sistema";

  return (
    <div className="flex min-h-screen flex-col bg-transparent">
      <div className="px-4 py-5">
        <Link to="/">
          <Logo />
        </Link>
      </div>
      <div className="flex flex-1 items-start justify-center px-4 pb-16 pt-6">
        <div className="w-full max-w-sm rounded-2xl border border-border/70 bg-card/85 backdrop-blur-2xl p-6 shadow-2xl shadow-black/60">
          <div className="mb-4 flex justify-center">
            <Logo size="lg" showText={false} />
          </div>
          <div className="text-center">
            <h1 className="text-xl font-bold">{titulo}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {modo === "bootstrap"
                ? "Banco conectado sem usuários cadastrados. Configure o administrador principal da BR3 Tech."
                : modo === "recuperar"
                  ? "Solicite um link temporário de redefinição ao Administrador."
                  : "Área restrita à equipe da BR3 Tech."}
            </p>
          </div>

          {modo === "bootstrap" && (
            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs text-emerald-200">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <p className="leading-relaxed">
                Banco PostgreSQL próprio pronto. Esta conta inicial receberá permissão{" "}
                <strong>Administrador</strong> e poderá cadastrar toda a equipe.
              </p>
            </div>
          )}

          {verificandoSessao && !erroServidor && (
            <div className="mt-4 flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <RefreshCw className="h-3.5 w-3.5 animate-spin text-primary" />
              <span>Conectando ao servidor...</span>
            </div>
          )}

          {erroServidor && (
            <div
              role="alert"
              className="mt-4 space-y-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
            >
              <p>
                <strong>Erro na inicialização do servidor:</strong> {erroServidor}
              </p>
              <button
                type="button"
                onClick={() => void verificarSessaoInicial()}
                disabled={verificandoSessao}
                className="inline-flex items-center gap-1.5 font-semibold text-destructive underline underline-offset-2 hover:opacity-80 disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 ${verificandoSessao ? "animate-spin" : ""}`} />
                {verificandoSessao ? "Reconectando..." : "Tentar reconectar"}
              </button>
            </div>
          )}

          {expirouPorInatividade && modo === "login" && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200"
            >
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <p className="leading-relaxed">
                Sessão encerrada após <strong>30 minutos sem interação</strong>. Faça login
                novamente para continuar.
              </p>
            </div>
          )}

          {modo === "recuperar" ? (
            <div className="mt-5 grid gap-4">
              <div className="rounded-xl border border-border/70 bg-secondary/40 p-3.5 text-xs leading-relaxed text-muted-foreground">
                Por segurança neste ambiente self-hosted no Render, a redefinição de senha não
                depende de provedor externo de e-mail. Peça a um{" "}
                <strong className="text-foreground">Administrador</strong> da BR3 Tech para abrir{" "}
                <strong className="text-foreground">Usuários → Redefinir Senha</strong> e enviar
                seu link temporário de acesso.
              </div>
              <Button type="button" onClick={() => setModo("login")}>
                Voltar para o login
              </Button>
            </div>
          ) : (
            <form onSubmit={enviar} className="mt-6 grid gap-4">
              {modo === "bootstrap" && (
                <div className="grid gap-1.5">
                  <Label htmlFor="nome">Nome do administrador</Label>
                  <Input
                    id="nome"
                    value={nome}
                    onChange={(e) => setNome(e.target.value)}
                    maxLength={120}
                    autoComplete="name"
                    placeholder="Ex: Thiago Maia"
                  />
                </div>
              )}

              <div className="grid gap-1.5">
                <Label htmlFor="email">E-mail</Label>
                <Input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  maxLength={255}
                  autoComplete="email"
                />
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="senha">Senha</Label>
                <div className="relative">
                  <Input
                    id="senha"
                    type={mostrarSenha ? "text" : "password"}
                    value={senha}
                    onChange={(e) => setSenha(e.target.value)}
                    maxLength={72}
                    autoComplete={modo === "bootstrap" ? "new-password" : "current-password"}
                    className="pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setMostrarSenha((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors p-1 focus:outline-none focus-visible:ring-1 focus-visible:ring-ring rounded"
                    aria-label={mostrarSenha ? "Ocultar senha" : "Ver senha"}
                    title={mostrarSenha ? "Ocultar senha" : "Ver senha"}
                    tabIndex={-1}
                  >
                    {mostrarSenha ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {modo === "bootstrap" && (
                <div className="grid gap-1.5">
                  <Label htmlFor="confirma-senha">Confirmar senha</Label>
                  <Input
                    id="confirma-senha"
                    type={mostrarSenha ? "text" : "password"}
                    value={confirmaSenha}
                    onChange={(e) => setConfirmaSenha(e.target.value)}
                    maxLength={72}
                    autoComplete="new-password"
                  />
                </div>
              )}

              {erro && (
                <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  {erro}
                </p>
              )}

              <Button type="submit" disabled={enviando}>
                {enviando
                  ? "Aguarde..."
                  : modo === "bootstrap"
                    ? "Criar administrador e entrar"
                    : "Entrar"}
              </Button>
            </form>
          )}

          {!precisaPrimeiroAdmin && modo === "login" && (
            <div className="mt-5 grid gap-2 text-sm">
              <button
                type="button"
                className="text-left font-medium text-primary hover:underline"
                onClick={() => {
                  setErro(null);
                  setModo("recuperar");
                }}
              >
                Esqueci minha senha
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
