import { afterAll, beforeAll, describe, expect, it } from "bun:test";

process.env["PGLITE_DATA_DIR"] = "memory://br3-api-integration-test";
process.env["AUTH_SECRET"] = "test-secret-key-br3tech-integration-0123456789abcdef";

import { handleApiRequest } from "../src/server/api";
import { ensureDbReady, resetDbConnectionForTests } from "../src/server/db";

function extractSessionCookie(res: Response): string {
  const setCookie = res.headers.get("set-cookie") || "";
  const firstPart = setCookie.split(";")[0] || "";
  return firstPart;
}

async function apiJson(
  path: string,
  options: {
    method?: string;
    cookie?: string;
    body?: unknown;
  } = {},
) {
  const headers: Record<string, string> = {};
  if (options.cookie) headers["cookie"] = options.cookie;
  if (options.body !== undefined) headers["content-type"] = "application/json";

  const req = new Request(`http://localhost:8080${path}`, {
    method: options.method || "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const res = await handleApiRequest(req);
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  return { res, data, cookie: extractSessionCookie(res) };
}

describe("BR3 Tech Self-Hosted PostgreSQL API Integration", () => {
  let adminCookie = "";
  let techCookie = "";
  let clienteId = "";
  let pecaId = "";
  let osId = "";
  let orcamentoId = "";
  let shareToken = "";

  beforeAll(async () => {
    await resetDbConnectionForTests();
    await ensureDbReady();
  });

  afterAll(async () => {
    await resetDbConnectionForTests();
  });

  it("1. boots schema cleanly with zero fake users and reports health", async () => {
    const { res, data } = await apiJson("/api/health");
    expect(res.status).toBe(200);
    expect(data.ok).toBe(true);
    expect(data.driver).toBe("pglite");
    expect(data.usuarios).toBe(0);
    expect(data.precisaPrimeiroAdmin).toBe(true);

    const sess = await apiJson("/api/auth/session");
    expect(sess.data.authenticated).toBe(false);
    expect(sess.data.precisaPrimeiroAdmin).toBe(true);
  });

  it("2. blocks protected routes before authentication", async () => {
    const { res } = await apiJson("/api/clientes");
    expect(res.status).toBe(401);
  });

  it("3. creates first admin once via bootstrap-admin and rejects duplicate bootstrap", async () => {
    const boot = await apiJson("/api/auth/bootstrap-admin", {
      method: "POST",
      body: {
        nome: "Administrador MasterTech",
        email: "admin@br3tech.local",
        senha: "SenhaForte@2026",
      },
    });
    expect(boot.res.status).toBe(201);
    expect(boot.data.user.role).toBe("admin");
    expect(boot.cookie).toContain("br3_session=");
    adminCookie = boot.cookie;

    const dup = await apiJson("/api/auth/bootstrap-admin", {
      method: "POST",
      body: {
        nome: "Outro Admin",
        email: "outro@br3tech.local",
        senha: "OutraSenha@2026",
      },
    });
    expect(dup.res.status).toBe(409);
  });

  it("4. enforces password check on login, creates technician, tests password reset link", async () => {
    const wrong = await apiJson("/api/auth/login", {
      method: "POST",
      body: { email: "admin@br3tech.local", senha: "errada" },
    });
    expect(wrong.res.status).toBe(401);

    const createTech = await apiJson("/api/usuarios", {
      method: "POST",
      cookie: adminCookie,
      body: {
        nome: "Técnico Bancada",
        email: "tecnico@br3tech.local",
        senha: "TecSenha@123",
        role: "tecnico",
      },
    });
    expect(createTech.res.status).toBe(201);
    const techId = createTech.data.usuario.id as string;

    const resetLink = await apiJson(`/api/usuarios/${techId}/reset-link`, {
      method: "POST",
      cookie: adminCookie,
    });
    expect(resetLink.res.status).toBe(200);
    const resetPath = String(resetLink.data.resetPath);
    const rawToken = new URLSearchParams(resetPath.split("?")[1] || "").get("token") || "";
    expect(rawToken.length).toBeGreaterThanOrEqual(32);

    const applyReset = await apiJson("/api/auth/reset-password", {
      method: "POST",
      body: { token: rawToken, novaSenha: "NovaTecSenha@2026" },
    });
    expect(applyReset.res.status).toBe(200);

    const techLogin = await apiJson("/api/auth/login", {
      method: "POST",
      body: { email: "tecnico@br3tech.local", senha: "NovaTecSenha@2026" },
    });
    expect(techLogin.res.status).toBe(200);
    techCookie = techLogin.cookie;

    const forbiddenUsers = await apiJson("/api/usuarios", { cookie: techCookie });
    expect(forbiddenUsers.res.status).toBe(403);
  });

  it("5. manages clientes, pecas, OS lifecycle and admin-authorized reopening", async () => {
    const cli = await apiJson("/api/clientes", {
      method: "POST",
      cookie: adminCookie,
      body: {
        nome: "Empresa Cliente Teste Ltda",
        telefone: "(92) 99999-0000",
        documento: "12.345.678/0001-90",
        email: "cliente@teste.com",
      },
    });
    expect(cli.res.status).toBe(201);
    clienteId = cli.data.cliente.id;

    const peca = await apiJson("/api/pecas", {
      method: "POST",
      cookie: adminCookie,
      body: {
        nome: "Tela OLED iPhone 15 Pro",
        codigo: "PEC-15PRO",
        quantidade: 5,
        quantidade_minima: 1,
        custo: 450,
        preco: 850,
      },
    });
    expect(peca.res.status).toBe(201);
    pecaId = peca.data.peca.id;

    const osCreate = await apiJson("/api/ordens", {
      method: "POST",
      cookie: techCookie,
      body: {
        cliente_id: clienteId,
        aparelho: "iPhone 15 Pro",
        defeito_relatado: "Tela trincada sem imagem",
        valor_pecas: 850,
        valor_mao_obra: 200,
      },
    });
    expect(osCreate.res.status).toBe(201);
    osId = osCreate.data.ordem.id;
    expect(osCreate.data.ordem.numero).toContain("OS-");

    const closeOs = await apiJson(`/api/ordens/${osId}`, {
      method: "PATCH",
      cookie: adminCookie,
      body: {
        status: "entregue",
        historico: { status: "entregue", observacao: "Aparelho entregue após testes." },
      },
    });
    expect(closeOs.res.status).toBe(200);
    expect(closeOs.data.ordem.status).toBe("entregue");

    const forbiddenReopen = await apiJson(`/api/ordens/${osId}`, {
      method: "PATCH",
      cookie: techCookie,
      body: { status: "em_diagnostico" },
    });
    expect(forbiddenReopen.res.status).toBe(403);

    const reopenWithAdmin = await apiJson(`/api/ordens/${osId}/reabrir`, {
      method: "POST",
      cookie: techCookie,
      body: {
        adminEmail: "admin@br3tech.local",
        adminSenha: "SenhaForte@2026",
        motivo: "Cliente retornou para ajuste de vedação",
        novoStatus: "em_reparo",
      },
    });
    expect(reopenWithAdmin.res.status).toBe(200);
    expect(reopenWithAdmin.data.ordem.status).toBe("em_reparo");
  });

  it("6. syncs standalone receipts without duplicating existing records", async () => {
    const payload = [
      {
        id: "local-rec-1",
        numero: "REC-LEGACY-001",
        clienteNome: "Empresa Cliente Teste Ltda",
        valor: 350,
        valorExtenso: "trezentos e cinquenta reais",
        referente: "Troca de conector USB-C",
        formaPagamento: "pix",
        dataEmissao: "2026-12-01T10:00:00.000Z",
        cidade: "Manaus - AM",
        emitenteNome: "BR3 Tech",
        modeloImpressao: "duas_vias",
      },
    ];

    const sync1 = await apiJson("/api/recibos/sincronizar", {
      method: "POST",
      cookie: adminCookie,
      body: { locais: payload },
    });
    expect(sync1.res.status).toBe(200);
    expect(sync1.data.recibos.length).toBe(1);

    const sync2 = await apiJson("/api/recibos/sincronizar", {
      method: "POST",
      cookie: adminCookie,
      body: { locais: payload },
    });
    expect(sync2.res.status).toBe(200);
    expect(sync2.data.recibos.length).toBe(1);
  });

  it("7. runs full Orçamentos flow: save, public token approval, notification, venda conversion & stock decrement", async () => {
    const hoje = new Date().toISOString().slice(0, 10);
    const validade = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);

    const saved = await apiJson("/api/orcamentos/salvar", {
      method: "POST",
      cookie: adminCookie,
      body: {
        titulo: "Troca de Frontal OLED + Higienização",
        data_emissao: hoje,
        data_validade: validade,
        cliente_id: clienteId,
        cliente_nome: "Empresa Cliente Teste Ltda",
        cliente_documento: "12.345.678/0001-90",
        desconto_geral_tipo: "valor",
        desconto_geral_valor: 50,
        taxas_adicionais: 0,
        frete: 20,
        valor_instalacao: 30,
        valor_entrada: 500,
        numero_parcelas: 2,
        forma_pagamento: "pix",
        status: "aguardando_aprovacao",
        itens: [
          {
            ordem: 0,
            tipo: "produto",
            peca_id: pecaId,
            codigo: "PEC-15PRO",
            nome: "Tela OLED iPhone 15 Pro",
            unidade: "UN",
            quantidade: 2,
            valor_unitario: 850,
            desconto: 0,
          },
          {
            ordem: 1,
            tipo: "servico",
            codigo: "SRV-TELA",
            nome: "Instalação Especializada",
            unidade: "SERV",
            quantidade: 1,
            valor_unitario: 150,
            desconto: 0,
          },
        ],
      },
    });
    expect(saved.res.status).toBe(200);
    orcamentoId = saved.data.id;
    // (2*850 + 150) - 50 + 20 + 30 = 1850
    expect(Number(saved.data.valor_total)).toBe(1850);

    const tokenRes = await apiJson(`/api/orcamentos/${orcamentoId}/token`, {
      method: "POST",
      cookie: adminCookie,
      body: { diasValidade: 7 },
    });
    expect(tokenRes.res.status).toBe(200);
    shareToken = tokenRes.data.token;

    const pubGet = await apiJson(`/api/public/orcamento/${shareToken}`);
    expect(pubGet.res.status).toBe(200);
    expect(pubGet.data.orcamento.numero).toContain("ORC-");

    const pubApprove = await apiJson(`/api/public/orcamento/${shareToken}/responder`, {
      method: "POST",
      body: {
        decisao: "aprovado",
        identificacao: "Diretor Financeiro",
        assinaturaDataUrl: "data:image/png;base64,iVBORw0KGgo=",
      },
    });
    expect(pubApprove.res.status).toBe(200);
    expect(pubApprove.data.status).toBe("aprovado");

    const notif = await apiJson("/api/orcamentos/notificacoes/nao-lidas", { cookie: adminCookie });
    expect(notif.data.total).toBeGreaterThanOrEqual(1);

    const conv = await apiJson(`/api/orcamentos/${orcamentoId}/converter-venda`, {
      method: "POST",
      cookie: adminCookie,
      body: { gerarContasReceber: true, marcarEntradaPaga: true, baixarEstoque: true },
    });
    expect(conv.res.status).toBe(200);
    expect(conv.data.venda_numero).toContain("VND-");

    const pecasAfter = await apiJson("/api/pecas", { cookie: adminCookie });
    const pecaAtual = (pecasAfter.data.pecas as Array<{ id: string; quantidade: number }>).find(
      (p) => p.id === pecaId,
    );
    expect(pecaAtual?.quantidade).toBe(3);

    const fin = await apiJson("/api/financeiro", { cookie: adminCookie });
    expect(fin.res.status).toBe(200);
    expect(fin.data.vendas.length).toBe(1);
    expect(fin.data.contasReceber.length).toBeGreaterThanOrEqual(2);
  });

  it("8. issues QR auto-login session and exports sanitized admin JSON backup", async () => {
    const qr = await apiJson("/api/auth/qr-token", { method: "POST", cookie: techCookie });
    expect(qr.res.status).toBe(200);
    expect(typeof qr.data.token).toBe("string");

    const sess = await apiJson("/api/auth/token-session", {
      method: "POST",
      body: { token: qr.data.token },
    });
    expect(sess.res.status).toBe(200);
    expect(sess.data.user.email).toBe("tecnico@br3tech.local");
    expect(sess.cookie).toContain("br3_session=");

    const backup = await apiJson("/api/admin/backup-json", { cookie: adminCookie });
    expect(backup.res.status).toBe(200);
    const serialized = JSON.stringify(backup.data);
    expect(serialized).not.toContain("password_hash");
    expect(serialized).not.toContain("scrypt:");
    expect(backup.data.tabelas.orcamentos.length).toBe(1);
  });

  it("9. fails fast on Render when DATABASE_URL is missing instead of stalling inside disk PGlite", async () => {
    const prevRender = process.env["RENDER"];
    const prevDbUrl = process.env["DATABASE_URL"];
    const prevPglite = process.env["PGLITE_DATA_DIR"];
    try {
      await resetDbConnectionForTests();
      process.env["RENDER"] = "true";
      delete process.env["DATABASE_URL"];
      delete process.env["PGLITE_DATA_DIR"];

      const t0 = Date.now();
      const health = await apiJson("/api/health");
      const elapsed = Date.now() - t0;
      expect(elapsed).toBeLessThan(2000);
      expect(health.res.status).toBe(503);
      expect(health.data.ok).toBe(false);
      expect(String(health.data.error)).toContain("DATABASE_URL");
    } finally {
      if (prevRender === undefined) delete process.env["RENDER"];
      else process.env["RENDER"] = prevRender;
      if (prevDbUrl === undefined) delete process.env["DATABASE_URL"];
      else process.env["DATABASE_URL"] = prevDbUrl;
      if (prevPglite === undefined) delete process.env["PGLITE_DATA_DIR"];
      else process.env["PGLITE_DATA_DIR"] = prevPglite;
      await resetDbConnectionForTests();
    }
  });
});
