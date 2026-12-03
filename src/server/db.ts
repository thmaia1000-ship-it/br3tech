import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import pg from "pg";

import { POSTGRES_BOOTSTRAP_SQL } from "./schema";

export interface SqlClient {
  query<T = Record<string, unknown>>(
    sql: string,
    params?: unknown[],
  ): Promise<{ rows: T[]; rowCount: number }>;
}

let pgTypesConfigured = false;
function configurePgTypes() {
  if (pgTypesConfigured) return;
  pgTypesConfigured = true;
  // Converte NUMERIC/DECIMAL (1700) e INT8 (20) para number; DATE (1082) permanece string YYYY-MM-DD
  pg.types.setTypeParser(1700, (val: string) => (val === null ? null : Number(val)));
  pg.types.setTypeParser(20, (val: string) => (val === null ? null : Number(val)));
  pg.types.setTypeParser(1082, (val: string) => val);
}

function normalizarLinha(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (v instanceof Date) {
      out[k] = v.toISOString();
    } else if (typeof v === "bigint") {
      out[k] = Number(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

function normalizarLinhas<T>(rows: unknown[]): T[] {
  return rows.map((r) => normalizarLinha(r as Record<string, unknown>) as T);
}

function shouldUseSsl(connectionString: string): boolean {
  const lower = connectionString.toLowerCase();
  if (lower.includes("sslmode=disable")) return false;
  if (lower.includes("sslmode=require") || lower.includes("sslmode=no-verify")) return true;
  if (lower.includes("localhost") || lower.includes("127.0.0.1")) return false;
  // URLs externas do Render (.render.com) exigem TLS; internas também suportam ou fazem fallback abaixo
  if (lower.includes(".render.com")) return true;
  return process.env["NODE_ENV"] === "production";
}

type DriverState =
  | { kind: "pg"; pool: pg.Pool }
  | { kind: "pglite"; instance: { query: Function; exec: Function; transaction: Function; close?: Function } };

let driverState: DriverState | null = null;
let readyPromise: Promise<void> | null = null;

function sanitizeConnectionStringForSsl(connectionString: string): string {
  try {
    const u = new URL(connectionString);
    if (u.searchParams.has("sslmode") && u.searchParams.get("sslmode")?.toLowerCase() !== "disable") {
      u.searchParams.delete("sslmode");
      u.searchParams.delete("ssl");
      u.searchParams.delete("uselibpqcompat");
      return u.toString();
    }
    return connectionString;
  } catch {
    return connectionString;
  }
}

function isRenderManagedRuntime(): boolean {
  return Boolean(process.env["RENDER"] || process.env["RENDER_SERVICE_ID"]);
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

async function createDriver(): Promise<DriverState> {
  configurePgTypes();
  const databaseUrl = process.env["DATABASE_URL"]?.trim();
  const explicitPgliteDir = process.env["PGLITE_DATA_DIR"]?.trim();

  if (databaseUrl) {
    const useSsl = shouldUseSsl(databaseUrl);
    const cleanedUrl = useSsl ? sanitizeConnectionStringForSsl(databaseUrl) : databaseUrl;
    const buildPool = (ssl: pg.PoolConfig["ssl"]) =>
      new pg.Pool({
        connectionString: cleanedUrl,
        max: Number(process.env["PG_POOL_MAX"] || 10),
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 8_000,
        query_timeout: 15_000,
        statement_timeout: 15_000,
        ssl,
      });

    let pool = buildPool(useSsl ? { rejectUnauthorized: false } : undefined);
    try {
      await pool.query("SELECT 1");
      return { kind: "pg", pool };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (useSsl && msg.toLowerCase().includes("does not support ssl")) {
        await pool.end().catch(() => {});
        pool = buildPool(undefined);
        try {
          await pool.query("SELECT 1");
          return { kind: "pg", pool };
        } catch (retryErr) {
          await pool.end().catch(() => {});
          throw retryErr;
        }
      }
      await pool.end().catch(() => {});
      throw err;
    }
  }

  // Em produção no Render (0.1 vCPU / 512MB RAM e disco efêmero), inicializar PGlite WASM em disco
  // leva dezenas de segundos e esgota memória; exigir DATABASE_URL explícita salvo PGLITE_DATA_DIR informado.
  if (isRenderManagedRuntime() && !explicitPgliteDir) {
    throw new Error(
      "Variável DATABASE_URL não configurada neste serviço Render. Crie ou conecte um banco PostgreSQL no Render (Environment → DATABASE_URL) para iniciar o sistema.",
    );
  }

  // Modo local sem PostgreSQL externo instalado: PGlite em disco (.data/mastertech-pg ou /tmp se somente-leitura)
  let pgliteDir = explicitPgliteDir || path.resolve(process.cwd(), ".data", "mastertech-pg");
  if (!pgliteDir.startsWith("memory://")) {
    try {
      fs.mkdirSync(pgliteDir, { recursive: true });
    } catch {
      pgliteDir = path.join(os.tmpdir(), "br3tech-pg");
      fs.mkdirSync(pgliteDir, { recursive: true });
    }
  }
  const pglitePkg = "@electric-sql/pglite";
  const mod = (await import(/* @vite-ignore */ pglitePkg)) as {
    PGlite: new (dataDir?: string, opts?: Record<string, unknown>) => DriverState["kind"] extends "pglite"
      ? never
      : { query: Function; exec: Function; transaction: Function; close?: Function };
  };
  const instance = new mod.PGlite(pgliteDir, {
    parsers: {
      1700: (val: string) => Number(val),
      20: (val: string) => Number(val),
      1082: (val: string) => val,
    },
  });
  return { kind: "pglite", instance };
}

async function execBootstrapStatements(driver: DriverState): Promise<void> {
  if (driver.kind === "pg") {
    const client = await driver.pool.connect();
    try {
      await client.query(POSTGRES_BOOTSTRAP_SQL);
    } finally {
      client.release();
    }
    return;
  }
  await driver.instance.exec(POSTGRES_BOOTSTRAP_SQL);
}

export async function ensureDbReady(): Promise<void> {
  if (!readyPromise) {
    const initStartedAt = Date.now();
    const isRemotePg = Boolean(process.env["DATABASE_URL"]?.trim());
    const bootstrapTimeoutMs = isRemotePg ? 25_000 : 90_000;

    readyPromise = withTimeout(
      (async () => {
        const driver = await createDriver();
        try {
          await execBootstrapStatements(driver);
          driverState = driver;
          console.log(
            `[BR3 DB] Banco pronto (driver=${driver.kind}) em ${Date.now() - initStartedAt}ms`,
          );
        } catch (err) {
          if (driver.kind === "pg") {
            await driver.pool.end().catch(() => {});
          } else if (typeof driver.instance.close === "function") {
            await driver.instance.close().catch(() => {});
          }
          throw err;
        }
      })(),
      bootstrapTimeoutMs,
      "Tempo limite excedido ao conectar e inicializar o banco PostgreSQL.",
    ).catch((err) => {
      driverState = null;
      readyPromise = null;
      throw err;
    });
  }
  return readyPromise;
}

export async function getDriverInfo(): Promise<"pg" | "pglite"> {
  await ensureDbReady();
  return driverState!.kind;
}

export async function dbQuery<T = Record<string, unknown>>(
  sql: string,
  params: unknown[] = [],
): Promise<{ rows: T[]; rowCount: number }> {
  await ensureDbReady();
  const state = driverState!;
  if (state.kind === "pg") {
    const res = await state.pool.query(sql, params);
    return { rows: normalizarLinhas<T>(res.rows), rowCount: res.rowCount ?? res.rows.length };
  }
  const res = (await state.instance.query(sql, params)) as { rows: unknown[]; affectedRows?: number };
  const rows = normalizarLinhas<T>(res.rows ?? []);
  return { rows, rowCount: res.affectedRows ?? rows.length };
}

export async function dbOne<T = Record<string, unknown>>(
  sql: string,
  params: unknown[] = [],
): Promise<T | null> {
  const res = await dbQuery<T>(sql, params);
  return res.rows[0] ?? null;
}

export async function dbTx<T>(fn: (tx: SqlClient) => Promise<T>): Promise<T> {
  await ensureDbReady();
  const state = driverState!;
  if (state.kind === "pg") {
    const client = await state.pool.connect();
    try {
      await client.query("BEGIN");
      const tx: SqlClient = {
        async query<R = Record<string, unknown>>(sql: string, params: unknown[] = []) {
          const res = await client.query(sql, params);
          return { rows: normalizarLinhas<R>(res.rows), rowCount: res.rowCount ?? res.rows.length };
        },
      };
      const out = await fn(tx);
      await client.query("COMMIT");
      return out;
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  return (await state.instance.transaction(async (rawTx: { query: Function }) => {
    const tx: SqlClient = {
      async query<R = Record<string, unknown>>(sql: string, params: unknown[] = []) {
        const res = (await rawTx.query(sql, params)) as { rows: unknown[]; affectedRows?: number };
        const rows = normalizarLinhas<R>(res.rows ?? []);
        return { rows, rowCount: res.affectedRows ?? rows.length };
      },
    };
    return await fn(tx);
  })) as T;
}

export async function resetDbConnectionForTests(): Promise<void> {
  if (driverState?.kind === "pg") {
    await driverState.pool.end().catch(() => {});
  } else if (driverState?.kind === "pglite" && typeof driverState.instance.close === "function") {
    await driverState.instance.close().catch(() => {});
  }
  driverState = null;
  readyPromise = null;
}
