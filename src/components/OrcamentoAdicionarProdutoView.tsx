import {
  OrcamentoAdicionarItemView,
  type OrcamentoAdicionarItemViewProps,
} from "@/components/OrcamentoAdicionarItemView";

type OrcamentoAdicionarProdutoViewProps = Omit<OrcamentoAdicionarItemViewProps, "tipo">;

export function OrcamentoAdicionarProdutoView(props: OrcamentoAdicionarProdutoViewProps) {
  return <OrcamentoAdicionarItemView tipo="produto" {...props} />;
}
