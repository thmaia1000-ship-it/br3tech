import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Eye, EyeOff } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";

import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiFetch } from "@/lib/api-client";

export const Route = createFileRoute("/redefinir-senha")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Redefinir senha — BR3 Tech" },
      { name: "description", content: "Defina uma nova senha de acesso ao sistema da BR3 Tech." },
      { property: "og:title", content: "Redefinir senha — BR3 Tech" },
      {
        property: "og:description",
        content: "Defina uma nova senha de acesso ao sistema da BR3 Tech.",
      },
    ],
  }),
  component: Redefinir,
});

function Redefinir() {
  const navigate = useNavigate();
  const [senha, setSenha] = useState("");
  const [confirma, setConfirma] = useState("");
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [mostrarConfirma, setMostrarConfirma] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const token = useMemo(() => {
    if (typeof window === "undefined") return "";
    return (new URLSearchParams(window.location.search).get("token") || "").trim();
  }, []);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    if (token.length < 16) {
      setErro("Link inválido ou incompleto. Solicite um novo link ao administrador.");
      return;
    }

    const ok = z
      .string()
      .min(8, "A senha precisa ter pelo menos 8 caracteres")
      .max(72)
      .safeParse(senha);
    if (!ok.success) return setErro(ok.error.issues[0]!.message);
    if (senha !== confirma) return setErro("As senhas não são iguais.");

    setEnviando(true);
    try {
      await apiFetch("/api/auth/reset-password", {
        method: "POST",
        json: { token, novaSenha: senha },
      });
      toast.success("Senha alterada com sucesso. Faça login com sua nova senha.");
      navigate({ to: "/auth" });
    } catch (err) {
      setErro(
        err instanceof Error
          ? err.message
          : "Não foi possível alterar a senha. Solicite um novo link ao administrador.",
      );
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-transparent">
      <div className="px-4 py-5">
        <Logo />
      </div>
      <div className="flex flex-1 items-start justify-center px-4 pb-16 pt-6">
        <form
          onSubmit={enviar}
          className="grid w-full max-w-sm gap-4 rounded-2xl border border-border/70 bg-card/85 backdrop-blur-2xl p-6 shadow-2xl shadow-black/60"
        >
          <div className="flex justify-center mb-1">
            <Logo size="lg" showText={false} />
          </div>
          <div className="text-center">
            <h1 className="text-xl font-bold">Nova senha</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Escolha uma senha com pelo menos 8 caracteres.
            </p>
          </div>
          {!token && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
              Abra esta página utilizando o link temporário gerado pelo Administrador na tela de Usuários.
            </div>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="senha">Nova senha</Label>
            <div className="relative">
              <Input
                id="senha"
                type={mostrarSenha ? "text" : "password"}
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                maxLength={72}
                autoComplete="new-password"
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
          <div className="grid gap-1.5">
            <Label htmlFor="confirma">Confirmar senha</Label>
            <div className="relative">
              <Input
                id="confirma"
                type={mostrarConfirma ? "text" : "password"}
                value={confirma}
                onChange={(e) => setConfirma(e.target.value)}
                maxLength={72}
                autoComplete="new-password"
                className="pr-10"
              />
              <button
                type="button"
                onClick={() => setMostrarConfirma((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors p-1 focus:outline-none focus-visible:ring-1 focus-visible:ring-ring rounded"
                aria-label={
                  mostrarConfirma ? "Ocultar confirmação de senha" : "Ver confirmação de senha"
                }
                title={
                  mostrarConfirma ? "Ocultar confirmação de senha" : "Ver confirmação de senha"
                }
                tabIndex={-1}
              >
                {mostrarConfirma ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          {erro && (
            <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {erro}
            </p>
          )}
          <Button type="submit" disabled={enviando || !token}>
            {enviando ? "Salvando..." : "Salvar senha"}
          </Button>
          <div className="text-center text-xs">
            <Link to="/auth" className="text-primary hover:underline">
              Voltar para o login
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}
