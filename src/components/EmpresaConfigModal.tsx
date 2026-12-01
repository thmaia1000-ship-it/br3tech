import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Building2, Loader2, Save, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { salvarEmpresaConfigFn } from "@/lib/orcamentos.functions";
import { EMPRESA_BR3_FALLBACK } from "@/lib/orcamentos-calculos";

interface EmpresaConfigModalProps {
  aberto: boolean;
  onFechar: () => void;
  empresaAtual?: Partial<typeof EMPRESA_BR3_FALLBACK> | null;
}

export function EmpresaConfigModal({ aberto, onFechar, empresaAtual }: EmpresaConfigModalProps) {
  const queryClient = useQueryClient();
  const base = { ...EMPRESA_BR3_FALLBACK, ...(empresaAtual ?? {}) };

  const [form, setForm] = useState({
    razao_social: base.razao_social || "",
    nome_fantasia: base.nome_fantasia || "",
    cnpj: base.cnpj || "",
    inscricao_estadual: base.inscricao_estadual || "",
    telefone: base.telefone || "",
    whatsapp: base.whatsapp || "",
    email: base.email || "",
    endereco: base.endereco || "",
    cidade: base.cidade || "Manaus",
    uf: base.uf || "AM",
    cep: base.cep || "",
    logo_url: base.logo_url || "/images/logo3d.jpg",
    rodape_padrao: base.rodape_padrao || "",
  });
  const [salvando, setSalvando] = useState(false);

  if (!aberto) return null;

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvando(true);
    try {
      await salvarEmpresaConfigFn({ data: form });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["orcamentos-form"] }),
        queryClient.invalidateQueries({ queryKey: ["orcamento-detalhe"] }),
      ]);
      toast.success("Dados cadastrais da empresa atualizados com sucesso!");
      onFechar();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar dados da empresa.");
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-4 backdrop-blur-sm">
      <div className="relative w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl border border-border bg-background p-5 sm:p-6 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b border-border pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold">Dados da Empresa para PDFs & Propostas</h2>
              <p className="text-xs text-muted-foreground">
                Utilizados no cabeçalho e rodapé institucional de todos os orçamentos.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onFechar}
            className="p-1 text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={salvar} className="grid gap-3 text-xs">
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="grid gap-1">
              <Label>Razão Social *</Label>
              <Input
                value={form.razao_social}
                onChange={(e) => setForm((f) => ({ ...f, razao_social: e.target.value }))}
                required
              />
            </div>
            <div className="grid gap-1">
              <Label>Nome Fantasia *</Label>
              <Input
                value={form.nome_fantasia}
                onChange={(e) => setForm((f) => ({ ...f, nome_fantasia: e.target.value }))}
                required
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            <div className="grid gap-1">
              <Label>CNPJ</Label>
              <Input
                value={form.cnpj}
                onChange={(e) => setForm((f) => ({ ...f, cnpj: e.target.value }))}
                placeholder="00.000.000/0001-00"
              />
            </div>
            <div className="grid gap-1">
              <Label>Telefone Comercial</Label>
              <Input
                value={form.telefone}
                onChange={(e) => setForm((f) => ({ ...f, telefone: e.target.value }))}
              />
            </div>
            <div className="grid gap-1">
              <Label>E-mail</Label>
              <Input
                type="email"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-4 gap-3">
            <div className="grid gap-1 sm:col-span-2">
              <Label>Endereço</Label>
              <Input
                value={form.endereco}
                onChange={(e) => setForm((f) => ({ ...f, endereco: e.target.value }))}
              />
            </div>
            <div className="grid gap-1">
              <Label>Cidade</Label>
              <Input
                value={form.cidade}
                onChange={(e) => setForm((f) => ({ ...f, cidade: e.target.value }))}
              />
            </div>
            <div className="grid gap-1">
              <Label>UF</Label>
              <Input
                maxLength={2}
                value={form.uf}
                onChange={(e) => setForm((f) => ({ ...f, uf: e.target.value.toUpperCase() }))}
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div className="grid gap-1">
              <Label>Caminho/URL do Logotipo</Label>
              <Input
                value={form.logo_url}
                onChange={(e) => setForm((f) => ({ ...f, logo_url: e.target.value }))}
              />
            </div>
            <div className="grid gap-1">
              <Label>WhatsApp (somente dígitos com 55)</Label>
              <Input
                value={form.whatsapp}
                onChange={(e) => setForm((f) => ({ ...f, whatsapp: e.target.value }))}
              />
            </div>
          </div>

          <div className="grid gap-1">
            <Label>Texto do Rodapé Institucional</Label>
            <Textarea
              rows={2}
              value={form.rodape_padrao}
              onChange={(e) => setForm((f) => ({ ...f, rodape_padrao: e.target.value }))}
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-border">
            <Button type="button" variant="outline" size="sm" onClick={onFechar}>
              Cancelar
            </Button>
            <Button type="submit" size="sm" disabled={salvando} className="gap-1.5 font-bold">
              {salvando ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              Salvar Dados da Empresa
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
