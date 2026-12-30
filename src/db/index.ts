import { createClient, type Client, type InStatement } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { mkdirSync } from "node:fs";
import path from "node:path";
import * as schema from "./schema";

const READS = /^\s*(select|explain|pragma)\b/i;
/** How long a write waits for the ones before it before giving up. */
const WAIT_MS = 20_000;

/**
 * SQLite takes one writer at a time. Two transactions at once would fail with "database is locked", and
 * waiting inside SQLite blocks the whole process, so writes line up here instead. Reads never wait.
 * Inside a transaction, use its own handle for everything: a write through `db` would wait for itself.
 */
export function queueWrites(client: Client): Client {
  let last: Promise<void> = Promise.resolve();
  const turn = async () => {
    let done!: () => void;
    const before = last;
    const mine = new Promise<void>((r) => (done = r));
    last = before.then(() => mine);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error("Waited too long to write to the database")), WAIT_MS)));
    try {
      await Promise.race([before, late]);
    } catch (e) {
      done();
      throw e;
    } finally {
      clearTimeout(timer);
    }
    return done;
  };
  const inTurn = async <T>(fn: () => Promise<T>) => {
    const done = await turn();
    try {
      return await fn();
    } finally {
      done();
    }
  };
  return new Proxy(client, {
    get(target, key) {
      if (key === "execute")
        return (stmt: InStatement, args?: never) => {
          const run = () => (args === undefined ? target.execute(stmt) : target.execute(stmt as string, args));
          return READS.test(typeof stmt === "string" ? stmt : stmt.sql) ? run() : inTurn(run);
        };
      if (key === "batch") return (...a: Parameters<Client["batch"]>) => inTurn(() => target.batch(...a));
      if (key === "migrate") return (...a: Parameters<Client["migrate"]>) => inTurn(() => target.migrate(...a));
      if (key === "transaction")
        return async (...a: Parameters<Client["transaction"]>) => {
          const done = await turn();
          try {
            const tx = await target.transaction(...(a as []));
            for (const end of ["commit", "rollback"] as const) {
              const original = tx[end].bind(tx);
              tx[end] = () => original().finally(done);
            }
            const close = tx.close.bind(tx);
            tx.close = () => {
              close();
              done();
            };
            return tx;
          } catch (e) {
            done();
            throw e;
          }
        };
      const value = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

export type Db = ReturnType<typeof createDb>;

export function createDb(url: string) {
  // A fresh checkout has no data/ folder; SQLite won't create it.
  if (url.startsWith("file:")) mkdirSync(path.dirname(url.slice("file:".length)), { recursive: true });
  const client = queueWrites(createClient({ url }));
  return drizzle(client, { schema });
}

export async function migrateDb(db: Db) {
  await db.run("PRAGMA foreign_keys = ON");
  await migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
}

const globalForDb = globalThis as unknown as { db?: Db };

export const db = globalForDb.db ?? createDb(process.env.DATABASE_URL ?? "file:./data/readmoth.db");
if (process.env.NODE_ENV !== "production") globalForDb.db = db;

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
/** Anything that can run queries: the root handle or an open transaction. */
export type DbLike = Db | Tx;
