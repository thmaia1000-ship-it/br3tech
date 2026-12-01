import { jsPDF } from "jspdf";
import { toast } from "sonner";
import { moeda, dataCurta, dataHora, linkWhatsApp } from "@/lib/br3";
import { baixarBlobComoArquivo, sanitizarNomeArquivo } from "@/lib/pdf-generator";
import {
  EMPRESA_BR3_FALLBACK,
  FORMAS_PAGAMENTO_COMERCIAL_LABEL,
  ORCAMENTO_STATUS_LABEL,
  gerarMensagemWhatsAppOrcamento,
  statusEfetivoOrcamento,
  type FormaPagamentoComercial,
  type OrcamentoStatus,
} from "@/lib/orcamentos-calculos";

export interface DadosEmpresaPdf {
  razao_social: string;
  nome_fantasia: string;
  cnpj?: string | null;
  inscricao_estadual?: string | null;
  telefone?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  endereco?: string | null;
  cidade?: string | null;
  uf?: string | null;
  logo_url?: string | null;
  rodape_padrao?: string | null;
}

export interface ItemOrcamentoPdf {
  ordem?: number;
  tipo: "produto" | "servico";
  codigo?: string | null;
  nome: string;
  descricao?: string | null;
  unidade?: string;
  quantidade: number;
  valor_unitario: number;
  desconto: number;
  valor_total: number;
}

export interface OrcamentoParaPdf {
  numero: string;
  versao: number;
  titulo: string;
  descricao?: string | null;
  data_emissao: string;
  data_validade: string;
  responsavel_nome?: string | null;
  cliente_nome: string;
  cliente_documento?: string | null;
  cliente_telefone?: string | null;
  cliente_email?: string | null;
  cliente_endereco?: string | null;
  subtotal_produtos: number;
  subtotal_servicos: number;
  desconto_itens: number;
  desconto_geral_tipo: "valor" | "percentual";
  desconto_geral_valor: number;
  desconto_geral_calculado: number;
  taxas_adicionais: number;
  frete: number;
  valor_instalacao: number;
  valor_total: number;
  valor_entrada: number;
  saldo_restante: number;
  numero_parcelas: number;
  valor_parcela: number;
  forma_pagamento: FormaPagamentoComercial;
  prazo_entrega?: string | null;
  prazo_execucao?: string | null;
  garantia?: string | null;
  condicoes_instalacao?: string | null;
  observacoes_gerais?: string | null;
  termos_condicoes?: string | null;
  status: OrcamentoStatus;
}

export interface AprovacaoParaPdf {
  cliente_identificacao: string;
  cliente_documento?: string | null;
  assinatura_data_url?: string | null;
  registrado_em: string;
  versao_orcamento: number;
  decisao: string;
}

async function carregarImagemComoDataUrl(url?: string | null): Promise<string | null> {
  if (!url || typeof window === "undefined") return null;
  if (url.startsWith("data:image/")) return url;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timeout = window.setTimeout(() => resolve(null), 2500);
    img.onload = () => {
      window.clearTimeout(timeout);
      try {
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth || 200;
        canvas.height = img.naturalHeight || 200;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
        resolve(canvas.toDataURL("image/jpeg", 0.92));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timeout);
      resolve(null);
    };
    img.src = url;
  });
}

function fmtQtd(q: number): string {
  const n = Number(q || 0);
  return Number.isInteger(n) ? String(n) : n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
}

/**
 * Gera documento PDF A4 vetorial multipágina sem cortes de linhas ou sobreposições.
 */
export async function gerarOrcamentoPdfA4({
  orcamento,
  itens,
  empresa: empresaInput,
  aprovacao,
}: {
  orcamento: OrcamentoParaPdf;
  itens: ItemOrcamentoPdf[];
  empresa?: DadosEmpresaPdf | null | undefined;
  aprovacao?: AprovacaoParaPdf | null | undefined;
}): Promise<{ blob: Blob; file: File; url: string; doc: jsPDF; paginas: number }> {
  const empresa = { ...EMPRESA_BR3_FALLBACK, ...(empresaInput ?? {}) };
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = 210;
  const pageHeight = 297;
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2; // 186mm
  const footerReservedY = 282; // Espaço reservado para rodapé institucional

  const logoDataUrl = await carregarImagemComoDataUrl(empresa.logo_url || "/images/logo3d.jpg");

  const efetivoStatus = statusEfetivoOrcamento(orcamento.status, orcamento.data_validade);
  const statusLabel = ORCAMENTO_STATUS_LABEL[efetivoStatus] || orcamento.status;

  let y = 12;

  const desenharCabecalhoPagina = (primeiraPagina: boolean) => {
    if (primeiraPagina) {
      // Faixa superior esmeralda sutil
      doc.setFillColor(16, 185, 129);
      doc.rect(marginX, 10, contentWidth, 1.4, "F");

      let textStartX = marginX;
      if (logoDataUrl) {
        try {
          doc.addImage(logoDataUrl, "JPEG", marginX, 13.5, 16, 16);
          textStartX = marginX + 19;
        } catch {
          textStartX = marginX;
        }
      }

      doc.setFont("helvetica", "bold");
      doc.setFontSize(13);
      doc.setTextColor(15, 23, 42);
      doc.text(empresa.nome_fantasia || "BR3 Tech", textStartX, 18.5);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(71, 85, 105);
      doc.text(empresa.razao_social || "BR3 Tech Laboratório de Tecnologia", textStartX, 22.5);

      const linhaContato = [
        empresa.cnpj ? `CNPJ: ${empresa.cnpj}` : null,
        empresa.telefone ? `Tel/WhatsApp: ${empresa.telefone}` : null,
        empresa.email ? `E-mail: ${empresa.email}` : null,
      ]
        .filter(Boolean)
        .join("  ·  ");
      doc.text(linhaContato, textStartX, 26.5);

      const linhaEndereco = [
        empresa.endereco,
        empresa.cidade && empresa.uf ? `${empresa.cidade}/${empresa.uf}` : null,
      ]
        .filter(Boolean)
        .join(" — ");
      if (linhaEndereco) {
        doc.text(linhaEndereco, textStartX, 30.2);
      }

      // Bloco direito: Número do Orçamento
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(pageWidth - marginX - 58, 13.5, 58, 18.5, 2, 2, "FD");

      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(5, 150, 105);
      doc.text("ORÇAMENTO COMERCIAL", pageWidth - marginX - 29, 18, { align: "center" });

      doc.setFontSize(11);
      doc.setTextColor(15, 23, 42);
      doc.text(`${orcamento.numero} (v${orcamento.versao})`, pageWidth - marginX - 29, 23, {
        align: "center",
      });

      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(71, 85, 105);
      doc.text(
        `Emissão: ${dataCurta(orcamento.data_emissao)} · Validade: ${dataCurta(orcamento.data_validade)}`,
        pageWidth - marginX - 29,
        27,
        { align: "center" },
      );

      doc.setFont("helvetica", "bold");
      doc.setFontSize(7);
      doc.setTextColor(30, 41, 59);
      doc.text(`Status: ${statusLabel.toUpperCase()}`, pageWidth - marginX - 29, 30.5, {
        align: "center",
      });

      y = 35.5;
    } else {
      // Cabeçalho compacto nas páginas seguintes
      doc.setFillColor(248, 250, 252);
      doc.rect(marginX, 10, contentWidth, 9, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      doc.text(
        `${empresa.nome_fantasia} — Orçamento ${orcamento.numero} (v${orcamento.versao}) · ${orcamento.cliente_nome}`,
        marginX + 3,
        15.8,
      );
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(71, 85, 105);
      doc.text(`Validade: ${dataCurta(orcamento.data_validade)}`, pageWidth - marginX - 3, 15.8, {
        align: "right",
      });
      y = 23;
    }
  };

  const garantirEspaco = (alturaNecessaria: number, aoQuebrar?: () => void) => {
    if (y + alturaNecessaria > footerReservedY) {
      doc.addPage();
      desenharCabecalhoPagina(false);
      if (aoQuebrar) aoQuebrar();
    }
  };

  desenharCabecalhoPagina(true);

  // Quadro de Identificação & Dados do Cliente
  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(255, 255, 255);

  const clienteLinhas = [
    `Cliente: ${orcamento.cliente_nome}${orcamento.cliente_documento ? `   ·   CPF/CNPJ: ${orcamento.cliente_documento}` : ""}`,
    [
      orcamento.cliente_telefone ? `Tel/WhatsApp: ${orcamento.cliente_telefone}` : null,
      orcamento.cliente_email ? `E-mail: ${orcamento.cliente_email}` : null,
      orcamento.responsavel_nome ? `Responsável: ${orcamento.responsavel_nome}` : null,
    ]
      .filter(Boolean)
      .join("   ·   "),
    orcamento.cliente_endereco ? `Endereço: ${orcamento.cliente_endereco}` : null,
  ].filter(Boolean) as string[];

  const tituloWrapped = doc.splitTextToSize(
    `Proposta: ${orcamento.titulo}`,
    contentWidth - 6,
  ) as string[];
  const descWrapped = orcamento.descricao
    ? (doc.splitTextToSize(orcamento.descricao, contentWidth - 6) as string[])
    : [];

  const clienteBoxAltura =
    8 +
    clienteLinhas.length * 4.5 +
    tituloWrapped.length * 4.2 +
    Math.min(descWrapped.length, 4) * 3.8;

  garantirEspaco(clienteBoxAltura + 4);
  doc.roundedRect(marginX, y, contentWidth, clienteBoxAltura, 1.5, 1.5, "S");

  let innerY = y + 5;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(tituloWrapped, marginX + 3, innerY);
  innerY += tituloWrapped.length * 4.2;

  if (descWrapped.length > 0) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(descWrapped.slice(0, 4), marginX + 3, innerY);
    innerY += Math.min(descWrapped.length, 4) * 3.8 + 1;
  }

  doc.setDrawColor(241, 245, 249);
  doc.line(marginX + 3, innerY - 0.5, pageWidth - marginX - 3, innerY - 0.5);
  innerY += 3.5;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.2);
  doc.setTextColor(30, 41, 59);
  for (const linha of clienteLinhas) {
    const split = doc.splitTextToSize(linha, contentWidth - 6) as string[];
    doc.text(split, marginX + 3, innerY);
    innerY += split.length * 4.2;
  }

  y += clienteBoxAltura + 5;

  // Tabela de Produtos e Serviços
  const cols = [
    { key: "idx", label: "#", w: 7, align: "center" as const },
    { key: "tipo", label: "Tipo", w: 15, align: "left" as const },
    { key: "codigo", label: "Cód.", w: 18, align: "left" as const },
    { key: "nome", label: "Descrição do Produto / Serviço", w: 72, align: "left" as const },
    { key: "unid", label: "Un.", w: 11, align: "center" as const },
    { key: "qtd", label: "Qtd.", w: 13, align: "right" as const },
    { key: "unit", label: "Unit.", w: 18, align: "right" as const },
    { key: "desc", label: "Desc.", w: 14, align: "right" as const },
    { key: "total", label: "Total", w: 18, align: "right" as const },
  ];

  const desenharCabecalhoTabela = () => {
    doc.setFillColor(15, 23, 42);
    doc.rect(marginX, y, contentWidth, 7, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(255, 255, 255);

    let x = marginX;
    for (const c of cols) {
      const tx = c.align === "right" ? x + c.w - 1.5 : c.align === "center" ? x + c.w / 2 : x + 1.5;
      doc.text(c.label, tx, y + 4.7, { align: c.align });
      x += c.w;
    }
    y += 7;
  };

  garantirEspaco(16);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text("ITENS DO ORÇAMENTO (PRODUTOS E SERVIÇOS)", marginX, y);
  y += 2.5;
  desenharCabecalhoTabela();

  itens.forEach((item, idx) => {
    const descColW = cols[3]!.w - 3;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    const nomeLinhas = doc.splitTextToSize(item.nome, descColW) as string[];
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.2);
    const detalheLinhas = item.descricao
      ? (doc.splitTextToSize(item.descricao, descColW) as string[])
      : [];

    const rowHeight = Math.max(7.5, nomeLinhas.length * 3.8 + detalheLinhas.length * 3.3 + 2.8);

    garantirEspaco(rowHeight + 1, desenharCabecalhoTabela);

    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(marginX, y, contentWidth, rowHeight, "F");
    }
    doc.setDrawColor(226, 232, 240);
    doc.line(marginX, y + rowHeight, pageWidth - marginX, y + rowHeight);

    const textY = y + 4.2;
    let x = marginX;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.6);
    doc.setTextColor(51, 65, 85);

    // #
    doc.text(String(idx + 1), x + cols[0]!.w / 2, textY, { align: "center" });
    x += cols[0]!.w;

    // Tipo
    doc.text(item.tipo === "produto" ? "Produto" : "Serviço", x + 1.5, textY);
    x += cols[1]!.w;

    // Código
    doc.text((item.codigo || "—").slice(0, 12), x + 1.5, textY);
    x += cols[2]!.w;

    // Nome + Descrição
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(nomeLinhas, x + 1.5, textY);
    if (detalheLinhas.length > 0) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.1);
      doc.setTextColor(100, 116, 139);
      doc.text(detalheLinhas, x + 1.5, textY + nomeLinhas.length * 3.8);
    }
    x += cols[3]!.w;

    // Unidade
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.6);
    doc.setTextColor(51, 65, 85);
    doc.text(item.unidade || "UN", x + cols[4]!.w / 2, textY, { align: "center" });
    x += cols[4]!.w;

    // Quantidade
    doc.text(fmtQtd(item.quantidade), x + cols[5]!.w - 1.5, textY, { align: "right" });
    x += cols[5]!.w;

    // Unitário
    doc.text(moeda(item.valor_unitario), x + cols[6]!.w - 1.5, textY, { align: "right" });
    x += cols[6]!.w;

    // Desconto
    doc.text(item.desconto > 0 ? `-${moeda(item.desconto)}` : "—", x + cols[7]!.w - 1.5, textY, {
      align: "right",
    });
    x += cols[7]!.w;

    // Total item
    doc.setFont("helvetica", "bold");
    doc.setTextColor(15, 23, 42);
    doc.text(moeda(item.valor_total), x + cols[8]!.w - 1.5, textY, { align: "right" });

    y += rowHeight;
  });

  y += 5;

  // Bloco Resumo Financeiro
  const linhasResumo: Array<{ label: string; valor: string; destaque?: boolean }> = [
    { label: "Subtotal de Produtos", valor: moeda(orcamento.subtotal_produtos) },
    { label: "Subtotal de Serviços", valor: moeda(orcamento.subtotal_servicos) },
  ];
  if (orcamento.desconto_itens > 0) {
    linhasResumo.push({
      label: "Descontos Individuais",
      valor: `- ${moeda(orcamento.desconto_itens)}`,
    });
  }
  if (orcamento.desconto_geral_calculado > 0) {
    linhasResumo.push({
      label:
        orcamento.desconto_geral_tipo === "percentual"
          ? `Desconto Geral (${orcamento.desconto_geral_valor}%)`
          : "Desconto Geral",
      valor: `- ${moeda(orcamento.desconto_geral_calculado)}`,
    });
  }
  if (orcamento.taxas_adicionais > 0) {
    linhasResumo.push({
      label: "Taxas Adicionais",
      valor: `+ ${moeda(orcamento.taxas_adicionais)}`,
    });
  }
  if (orcamento.frete > 0) {
    linhasResumo.push({ label: "Frete / Deslocamento", valor: `+ ${moeda(orcamento.frete)}` });
  }
  if (orcamento.valor_instalacao > 0) {
    linhasResumo.push({ label: "Instalação", valor: `+ ${moeda(orcamento.valor_instalacao)}` });
  }
  if (orcamento.valor_entrada > 0) {
    linhasResumo.push({ label: "Valor de Entrada", valor: moeda(orcamento.valor_entrada) });
    linhasResumo.push({ label: "Saldo Restante", valor: moeda(orcamento.saldo_restante) });
  }
  if (orcamento.numero_parcelas > 1) {
    linhasResumo.push({
      label: "Parcelamento Estimado",
      valor: `${orcamento.numero_parcelas}x de ${moeda(orcamento.valor_parcela)}`,
    });
  }

  const alturaResumo = Math.max(28, linhasResumo.length * 4.7 + 14);
  garantirEspaco(alturaResumo + 4);

  // Esquerda: Resumo Pagamento / Direita: Totais
  const boxResumoW = 92;
  const boxResumoX = pageWidth - marginX - boxResumoW;
  const boxCondRápidaW = contentWidth - boxResumoW - 4;

  // Caixa lateral esquerda com condições de pagamento resumidas e total destaque
  doc.setFillColor(240, 253, 244);
  doc.setDrawColor(16, 185, 129);
  doc.roundedRect(marginX, y, boxCondRápidaW, alturaResumo, 1.5, 1.5, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(6, 95, 70);
  doc.text("VALOR TOTAL DO ORÇAMENTO", marginX + 4, y + 6.5);

  doc.setFontSize(17);
  doc.setTextColor(4, 120, 87);
  doc.text(moeda(orcamento.valor_total), marginX + 4, y + 14.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(30, 41, 59);
  const pgtoTxt = `Forma de pagamento: ${FORMAS_PAGAMENTO_COMERCIAL_LABEL[orcamento.forma_pagamento] || orcamento.forma_pagamento}`;
  doc.text(pgtoTxt, marginX + 4, y + 20.5);
  if (orcamento.numero_parcelas > 1) {
    doc.text(
      `Parcelamento: ${orcamento.numero_parcelas}x de ${moeda(orcamento.valor_parcela)}`,
      marginX + 4,
      y + 25,
    );
  }

  // Tabela direita de decomposição de valores
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(boxResumoX, y, boxResumoW, alturaResumo, 1.5, 1.5, "FD");

  let ry = y + 5.5;
  for (const lr of linhasResumo) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.8);
    doc.setTextColor(71, 85, 105);
    doc.text(lr.label, boxResumoX + 3, ry);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(15, 23, 42);
    doc.text(lr.valor, boxResumoX + boxResumoW - 3, ry, { align: "right" });
    ry += 4.5;
  }

  doc.setDrawColor(16, 185, 129);
  doc.line(boxResumoX + 3, ry - 1, boxResumoX + boxResumoW - 3, ry - 1);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(4, 120, 87);
  doc.text("TOTAL FINAL", boxResumoX + 3, ry + 4);
  doc.text(moeda(orcamento.valor_total), boxResumoX + boxResumoW - 3, ry + 4, { align: "right" });

  y += alturaResumo + 6;

  // Seção de Condições Comerciais, Prazos, Garantias e Observações
  const blocosTexto: Array<{ titulo: string; conteudo: string }> = [
    orcamento.prazo_entrega
      ? { titulo: "Prazo de Entrega", conteudo: orcamento.prazo_entrega }
      : null,
    orcamento.prazo_execucao
      ? { titulo: "Prazo de Execução", conteudo: orcamento.prazo_execucao }
      : null,
    orcamento.garantia
      ? { titulo: "Garantia dos Produtos e Serviços", conteudo: orcamento.garantia }
      : null,
    orcamento.condicoes_instalacao
      ? { titulo: "Condições de Instalação", conteudo: orcamento.condicoes_instalacao }
      : null,
    orcamento.observacoes_gerais
      ? { titulo: "Observações Gerais", conteudo: orcamento.observacoes_gerais }
      : null,
    orcamento.termos_condicoes
      ? { titulo: "Termos e Condições Comerciais", conteudo: orcamento.termos_condicoes }
      : null,
  ].filter(Boolean) as Array<{ titulo: string; conteudo: string }>;

  if (blocosTexto.length > 0) {
    garantirEspaco(16);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text("CONDIÇÕES COMERCIAIS E OBSERVAÇÕES", marginX, y);
    y += 3.5;

    for (const bloco of blocosTexto) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      const linhas = doc.splitTextToSize(bloco.conteudo, contentWidth - 6) as string[];
      const h = 6 + linhas.length * 3.8 + 2;
      garantirEspaco(h + 2);

      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(marginX, y, contentWidth, h, 1.2, 1.2, "FD");

      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.8);
      doc.setTextColor(15, 23, 42);
      doc.text(bloco.titulo, marginX + 3, y + 4.3);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.8);
      doc.setTextColor(51, 65, 85);
      doc.text(linhas, marginX + 3, y + 8.3);

      y += h + 2.5;
    }
  }

  // Campo para Assinatura / Aceite
  y += 3;
  garantirEspaco(38);

  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(marginX, y, contentWidth, 34, 1.5, 1.5, "S");

  if (aprovacao && aprovacao.decisao === "aprovado") {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(4, 120, 87);
    doc.text("ACEITE DIGITAL REGISTRADO", marginX + 4, y + 6);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(30, 41, 59);
    doc.text(
      `Aprovado por: ${aprovacao.cliente_identificacao}${aprovacao.cliente_documento ? ` (${aprovacao.cliente_documento})` : ""}`,
      marginX + 4,
      y + 11.5,
    );
    doc.text(
      `Data/Hora: ${dataHora(aprovacao.registrado_em)}   ·   Versão aprovada: v${aprovacao.versao_orcamento}`,
      marginX + 4,
      y + 16.5,
    );

    if (aprovacao.assinatura_data_url) {
      try {
        doc.addImage(aprovacao.assinatura_data_url, "PNG", pageWidth - marginX - 58, y + 4, 52, 20);
      } catch {
        // Ignora imagem malformada
      }
    }
    doc.line(pageWidth - marginX - 60, y + 25.5, pageWidth - marginX - 4, y + 25.5);
    doc.setFontSize(7);
    doc.text("Assinatura do Cliente / Aprovador", pageWidth - marginX - 32, y + 29.5, {
      align: "center",
    });
  } else {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(
      "ACEITE FORMAL DO ORÇAMENTO: Autorizo o fornecimento / execução conforme condições acima.",
      marginX + 4,
      y + 6.5,
    );

    const colAssW = (contentWidth - 20) / 2;
    doc.setDrawColor(148, 163, 184);
    doc.line(marginX + 6, y + 22, marginX + 6 + colAssW, y + 22);
    doc.line(pageWidth - marginX - 6 - colAssW, y + 22, pageWidth - marginX - 6, y + 22);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.8);
    doc.setTextColor(30, 41, 59);
    doc.text(orcamento.cliente_nome, marginX + 6 + colAssW / 2, y + 26, { align: "center" });
    doc.text(empresa.nome_fantasia || "BR3 Tech", pageWidth - marginX - 6 - colAssW / 2, y + 26, {
      align: "center",
    });

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text("Assinatura do Cliente · Data: ____/____/______", marginX + 6 + colAssW / 2, y + 30, {
      align: "center",
    });
    doc.text(
      `Responsável: ${orcamento.responsavel_nome || "Equipe Comercial"}`,
      pageWidth - marginX - 6 - colAssW / 2,
      y + 30,
      { align: "center" },
    );
  }

  // Rodapé institucional e numeração exata de páginas em todas as folhas
  const totalPaginas = doc.getNumberOfPages();
  for (let p = 1; p <= totalPaginas; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.line(marginX, pageHeight - 13, pageWidth - marginX, pageHeight - 13);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);

    const textoRodape =
      empresa.rodape_padrao ||
      `${empresa.nome_fantasia} · CNPJ: ${empresa.cnpj || "—"} · ${empresa.telefone || "(92) 99236-5757"}`;
    doc.text(textoRodape.slice(0, 115), marginX, pageHeight - 8.5);

    doc.setFont("helvetica", "bold");
    doc.text(`Página ${p} de ${totalPaginas}`, pageWidth - marginX, pageHeight - 8.5, {
      align: "right",
    });
  }

  const blob = doc.output("blob");
  const nomeArquivo = sanitizarNomeArquivo(
    `Orcamento-${orcamento.numero}-v${orcamento.versao}.pdf`,
  );
  const file = new File([blob], nomeArquivo, { type: "application/pdf" });
  const url = URL.createObjectURL(blob);

  return { blob, file, url, doc, paginas: totalPaginas };
}

export async function baixarOrcamentoPdfA4(params: {
  orcamento: OrcamentoParaPdf;
  itens: ItemOrcamentoPdf[];
  empresa?: DadosEmpresaPdf | null | undefined;
  aprovacao?: AprovacaoParaPdf | null | undefined;
}) {
  const res = await gerarOrcamentoPdfA4(params);
  baixarBlobComoArquivo(res.blob, res.file.name);
  URL.revokeObjectURL(res.url);
  return res;
}

export async function compartilharOrcamentoWhatsAppComPdf(params: {
  orcamento: OrcamentoParaPdf;
  itens: ItemOrcamentoPdf[];
  empresa?: DadosEmpresaPdf | null | undefined;
  aprovacao?: AprovacaoParaPdf | null | undefined;
  linkPublico?: string | null | undefined;
  telefoneDestino?: string | null | undefined;
}) {
  const fone = (params.telefoneDestino ?? params.orcamento.cliente_telefone ?? "").trim();
  if (!fone) {
    toast.error("Cliente não possui telefone/WhatsApp cadastrado.");
    return;
  }

  const msg = gerarMensagemWhatsAppOrcamento({
    numero: params.orcamento.numero,
    titulo: params.orcamento.titulo,
    clienteNome: params.orcamento.cliente_nome,
    valorTotal: params.orcamento.valor_total,
    dataValidade: params.orcamento.data_validade,
    linkPublico: params.linkPublico,
    empresaNome: params.empresa?.nome_fantasia || "BR3 Tech",
    empresaTelefone: params.empresa?.telefone || "(92) 99236-5757",
  });

  const toastId = toast.loading("Preparando orçamento em PDF e link WhatsApp...");
  try {
    const res = await gerarOrcamentoPdfA4(params);
    toast.dismiss(toastId);

    if (
      typeof navigator !== "undefined" &&
      navigator.canShare &&
      navigator.canShare({ files: [res.file] })
    ) {
      try {
        await navigator.share({
          title: `Orçamento ${params.orcamento.numero}`,
          text: msg,
          files: [res.file],
        });
        toast.success("Orçamento compartilhado com PDF anexado!");
        URL.revokeObjectURL(res.url);
        return;
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") {
          URL.revokeObjectURL(res.url);
          return;
        }
      }
    }

    baixarBlobComoArquivo(res.blob, res.file.name);
    URL.revokeObjectURL(res.url);
    try {
      await navigator.clipboard.writeText(msg);
    } catch {
      // Ignora erro de permissão de clipboard
    }

    window.open(linkWhatsApp(fone, msg), "_blank", "noopener,noreferrer");
    toast.success(`PDF ${res.file.name} baixado e WhatsApp aberto com a mensagem pronta!`);
  } catch (err) {
    toast.dismiss(toastId);
    toast.error(err instanceof Error ? err.message : "Erro ao gerar PDF do orçamento.");
  }
}
