import { InputError } from "../shared/utils/input-error.js";
import type { ISavedOrder, IOrderSnapshot } from "./types/index.js";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import type { OnApplicationShutdown } from "@nestjs/common";
import type { IOrderInput, IQuote, IReceipt } from "../shared/types/index.js";

export class OrdersRepository implements OnApplicationShutdown {
  private readonly database: DatabaseSync;

  constructor(path: string) {
    if (path !== ":memory:") {
      mkdirSync(dirname(path), { recursive: true });
    }
    this.database = new DatabaseSync(path);
    try {
      this.initialize();
    } catch (error) {
      this.database.close();
      throw error;
    }
  }

  private initialize(): void {
    this.database.exec("PRAGMA busy_timeout = 5000");
    this.database.exec("BEGIN IMMEDIATE");
    try {
      this.database.exec(`
        CREATE TABLE IF NOT EXISTS orders (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          created_at TEXT NOT NULL,
          status TEXT NOT NULL CHECK (status = 'new'),
          snapshot TEXT NOT NULL CHECK (json_valid(snapshot))
        )
      `);
      const columns = this.database.prepare("PRAGMA table_info(orders)").all();
      for (const name of ["request_key", "request_hash"]) {
        if (!columns.some((column) => column.name === name)) {
          this.database.exec(`ALTER TABLE orders ADD COLUMN ${name} TEXT`);
        }
      }
      this.database.exec(
        "CREATE UNIQUE INDEX IF NOT EXISTS orders_request_key ON orders(request_key)",
      );
      this.database.exec("COMMIT");
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }

  findSaved(input: IOrderInput, requestKey: string): IReceipt | null {
    const row = this.database
      .prepare(
        "SELECT id, created_at, snapshot, request_hash FROM orders WHERE request_key = ?",
      )
      .get(requestKey) as ISavedOrder | undefined;
    if (!row) {
      return null;
    }
    const requestHash = this.hash(input);
    if (row.request_hash !== requestHash) {
      throw new InputError(
        "Этот запрос уже использован для другого заказа. Начните оформление заново.",
        "requestKey",
        409,
      );
    }
    const snapshot = JSON.parse(row.snapshot) as IOrderSnapshot;
    return {
      number: `CD-${String(row.id).padStart(6, "0")}`,
      status: "new",
      statusLabel: "Новый",
      createdAt: row.created_at,
      quote: snapshot.quote,
      pickup: snapshot.pickup,
    };
  }

  save(
    input: IOrderInput,
    quote: IQuote,
    pickup: IReceipt["pickup"],
    now: Date,
    requestKey: string,
  ): IReceipt {
    // Уникальный индекс защищает от одинаковых запросов в нескольких процессах.
    this.database
      .prepare(
        `
      INSERT INTO orders (created_at, status, snapshot, request_key, request_hash)
      VALUES (?, ?, ?, ?, ?) ON CONFLICT(request_key) DO NOTHING
    `,
      )
      .run(
        now.toISOString(),
        "new",
        JSON.stringify({ ...input, quote, pickup }),
        requestKey,
        this.hash(input),
      );
    const receipt = this.findSaved(input, requestKey);
    if (!receipt) {
      throw new Error("Не удалось прочитать сохранённую заявку.");
    }
    return receipt;
  }

  private hash(input: IOrderInput): string {
    return createHash("sha256").update(JSON.stringify(input)).digest("hex");
  }

  onApplicationShutdown(): void {
    if (this.database.isOpen) {
      this.database.close();
    }
  }
}
