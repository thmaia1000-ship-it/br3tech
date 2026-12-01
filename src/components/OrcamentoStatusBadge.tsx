import {
  ORCAMENTO_STATUS_CLASS,
  ORCAMENTO_STATUS_LABEL,
  statusEfetivoOrcamento,
  type OrcamentoStatus,
} from "@/lib/orcamentos-calculos";

interface OrcamentoStatusBadgeProps {
  status: OrcamentoStatus;
  dataValidade?: string;
  convertidoOsId?: string | null;
  className?: string;
}

export function OrcamentoStatusBadge({
  status,
  dataValidade,
  convertidoOsId,
  className = "",
}: OrcamentoStatusBadgeProps) {
  const efetivo = dataValidade ? statusEfetivoOrcamento(status, dataValidade) : status;
  const label =
    efetivo === "convertido" && convertidoOsId
      ? "Convertido em OS"
      : ORCAMENTO_STATUS_LABEL[efetivo];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold tracking-tight whitespace-nowrap ${ORCAMENTO_STATUS_CLASS[efetivo]} ${className}`}
    >
      {label}
    </span>
  );
}
