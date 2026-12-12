import {
  Banknote,
  FileSpreadsheet,
  LayoutDashboard,
  ShieldCheck,
  Users,
  Wrench,
  type LucideIcon,
} from "lucide-react";

import type { ModuloRota } from "@/lib/permissoes";

export interface ItemMenuSistema {
  to: ModuloRota;
  label: string;
  mobileLabel: string;
  icon: LucideIcon;
}

/** Lista centralizada dos menus principais do sistema BR3 Tech. */
export const MENUS_PRINCIPAIS: readonly ItemMenuSistema[] = [
  { to: "/painel", label: "Painel", mobileLabel: "Painel", icon: LayoutDashboard },
  { to: "/ordens", label: "Ordens de serviço", mobileLabel: "Ordens", icon: Wrench },
  { to: "/orcamentos", label: "Orçamentos", mobileLabel: "Orçamentos", icon: FileSpreadsheet },
  { to: "/clientes", label: "Clientes", mobileLabel: "Clientes", icon: Users },
  { to: "/financeiro", label: "Financeiro", mobileLabel: "Financeiro", icon: Banknote },
  { to: "/usuarios", label: "Administração", mobileLabel: "Admin", icon: ShieldCheck },
] as const;
