import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { createApp } from "../src/server/app.js";
import { OrdersRepository } from "../src/server/orders.repository.js";
import { calculateQuote } from "../src/shared/rules.js";
import { catalog, fixedNow, validOrder } from "./fixtures.js";
import type {
  ICatalogResponse,
  IQuote,
  IReceipt,
} from "../src/shared/types/index.js";
import type { IOrderSnapshot } from "../src/server/types/index.js";
import { readJson } from "./utils/json.js";

void describe("NestJS HTTP API и SQLite", () => {
  let app: NestExpressApplication;
  let url: string;
  const directory = mkdtempSync(join(tmpdir(), "cleandrop-api-"));
  const databasePath = join(directory, "orders.sqlite");

  async function start(catalogPath?: string) {
    app = await createApp({
      databasePath,
      ...(catalogPath === undefined ? {} : { catalogPath }),
      clock: () => fixedNow,
      logger: false,
    });
    await app.listen(0, "127.0.0.1");
    url = await app.getUrl();
  }

  function post(path: string, body: unknown, key?: string) {
    return fetch(url + "/api/" + path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(key ? { "Idempotency-Key": key } : {}),
      },
      body: JSON.stringify(body),
    });
  }

  function orderCount() {
    const database = new DatabaseSync(databasePath, { readOnly: true });
    try {
      return Number(
        database.prepare("SELECT COUNT(*) AS count FROM orders").get()!.count,
      );
    } finally {
      database.close();
    }
  }

  before(() => start());
  after(async () => {
    await app?.close();
    rmSync(directory, { recursive: true, force: true });
  });

  void it("возвращает состояние сервиса и каталог с доступными датами", async () => {
    const health = await fetch(url + "/api/health");
    assert.equal(health.status, 200);
    assert.equal((await readJson(health)).status, "ok");
    const response = await fetch(url + "/api/catalog");
    const data = await readJson<ICatalogResponse>(response);
    assert.equal(response.status, 200);
    assert.equal(data.catalog.version, catalog.version);
    assert.equal(data.pickupDates[0], "2026-11-06");
  });

  void it("рассчитывает стоимость через HTTP", async () => {
    const response = await post("quote", { items: validOrder().items });
    assert.equal(response.status, 200);
    assert.equal((await readJson<IQuote>(response)).totalKopecks, 182900);
  });

  void it("возвращает HTTP 400 при ошибочном количестве", async () => {
    const response = await post("quote", {
      items: [{ serviceId: "shirt", quantity: -1 }],
    });
    assert.equal(response.status, 400);
    assert.equal((await readJson(response)).field, "items");
  });

  void it("обрабатывает повреждённый JSON", async () => {
    const response = await fetch(url + "/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{broken",
    });
    assert.equal(response.status, 400);
    assert.equal(orderCount(), 0);
  });

  void it("отклоняет ошибочную заявку без записи в SQLite", async () => {
    const order = validOrder();
    order.customer.phone = "123";
    const response = await post("orders", order);
    assert.equal(response.status, 400);
    assert.equal((await readJson(response)).field, "phone");
    assert.equal(orderCount(), 0);
  });

  void it("сохраняет заявку, повторяет ответ по тому же ключу и защищает от подмены", async () => {
    const key = randomUUID();
    const first = await post("orders", validOrder(), key);
    const receipt = await readJson<IReceipt>(first);
    assert.equal(first.status, 201);
    assert.equal(receipt.number, "CD-000001");
    assert.equal(receipt.status, "new");
    assert.equal(receipt.quote.totalKopecks, 182900);
    assert.equal(receipt.pickup.slotLabel, "09:00–12:00");
    const second = await post("orders", validOrder(), key);
    assert.equal(second.status, 201);
    assert.deepEqual(await second.json(), receipt);
    assert.equal(orderCount(), 1);
    const changed = validOrder();
    const changedItem = changed.items.find(
      (item) => item.serviceId === "shirt",
    );
    assert.ok(changedItem);
    changedItem.quantity = 3;
    const conflict = await post("orders", changed, key);
    assert.equal(conflict.status, 409);
    assert.equal(orderCount(), 1);
  });

  void it("выдаёт разные номера конкурентным заявкам с разными ключами", async () => {
    const responses = await Promise.all(
      Array.from({ length: 3 }, () =>
        post("orders", validOrder(), randomUUID()),
      ),
    );
    assert.ok(responses.every((response) => response.status === 201));
    const receipts = await Promise.all(
      responses.map((response) => readJson<IReceipt>(response)),
    );
    assert.equal(new Set(receipts.map((receipt) => receipt.number)).size, 3);
    assert.equal(orderCount(), 4);
  });

  void it("при параллельной повторной отправке сохраняет только одну заявку", async () => {
    const key = randomUUID();
    const responses = await Promise.all(
      Array.from({ length: 3 }, () => post("orders", validOrder(), key)),
    );
    const receipts = await Promise.all(
      responses.map((response) => readJson<IReceipt>(response)),
    );
    assert.equal(new Set(receipts.map((receipt) => receipt.number)).size, 1);
    assert.equal(orderCount(), 5);
  });

  void it("сохраняет старые цены после перезапуска с новым каталогом", async () => {
    await app.close();
    const updated = structuredClone(catalog);
    updated.version = "demo-next";
    const shirt = updated.services.find((service) => service.id === "shirt");
    assert.ok(shirt);
    shirt.priceKopecks = 45000;
    const path = join(directory, "updated-catalog.json");
    writeFileSync(path, JSON.stringify(updated));
    await start(path);
    const response = await post("orders", validOrder());
    assert.equal(response.status, 409);
    const database = new DatabaseSync(databasePath, { readOnly: true });
    try {
      const row = database
        .prepare("SELECT snapshot FROM orders WHERE id = 1")
        .get()!;
      const saved = JSON.parse(String(row.snapshot)) as IOrderSnapshot;
      assert.equal(saved.quote.totalKopecks, 182900);
      assert.equal(saved.quote.lines[0]?.priceKopecks, 39000);
    } finally {
      database.close();
    }
    const quote = await post("quote", { items: validOrder().items });
    assert.equal((await readJson<IQuote>(quote)).totalKopecks, 194900);
    assert.equal(orderCount(), 5);
  });
});

void describe("Совместимость сохранённых заявок", () => {
  void it("возвращает прежний ответ по ключу после смены каталога и календаря", async () => {
    const directory = mkdtempSync(join(tmpdir(), "cleandrop-replay-"));
    const databasePath = join(directory, "orders.sqlite");
    const catalogPath = join(directory, "catalog.json");
    const key = randomUUID();
    const input = validOrder();
    const legacyInput = {
      ...input,
      customer: { ...input.customer, phone: "+79991234567" },
    };
    const quote = calculateQuote(input.items, catalog);
    const pickup = {
      ...input.pickup,
      slotLabel: "09:00–12:00",
      timeZone: "Asia/Yekaterinburg",
    };
    const database = new DatabaseSync(databasePath);
    database.exec(`CREATE TABLE orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL,
      status TEXT NOT NULL, snapshot TEXT NOT NULL, request_key TEXT, request_hash TEXT
    )`);
    database
      .prepare(
        "INSERT INTO orders(created_at,status,snapshot,request_key,request_hash) VALUES(?,?,?,?,?)",
      )
      .run(
        fixedNow.toISOString(),
        "new",
        JSON.stringify({ ...legacyInput, quote, pickup }),
        key,
        createHash("sha256").update(JSON.stringify(legacyInput)).digest("hex"),
      );
    database.close();
    const updated = structuredClone(catalog);
    updated.version = "next-version";
    updated.services = updated.services.filter(
      (service) => service.id !== "shirt",
    );
    writeFileSync(catalogPath, JSON.stringify(updated));
    const app = await createApp({
      databasePath,
      catalogPath,
      clock: () => new Date("2026-11-20T12:00:00Z"),
      logger: false,
    });
    try {
      await app.listen(0, "127.0.0.1");
      const url = await app.getUrl();
      async function send(body: unknown, requestKey: string) {
        return fetch(url + "/api/orders", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": requestKey,
          },
          body: JSON.stringify(body),
        });
      }
      const response = await send(input, key);
      assert.equal(response.status, 201);
      assert.deepEqual(await response.json(), {
        number: "CD-000001",
        status: "new",
        statusLabel: "Новый",
        createdAt: fixedNow.toISOString(),
        quote,
        pickup,
      });
      const changed = await send({ ...input, note: "Другой комментарий" }, key);
      assert.equal(changed.status, 409);
      assert.equal((await readJson(changed)).field, "requestKey");
      const fresh = await send(input, randomUUID());
      assert.equal(fresh.status, 409);
      assert.equal((await readJson(fresh)).field, "catalogVersion");
    } finally {
      await app.close();
      rmSync(directory, { recursive: true, force: true });
    }
  });

  void it("обновляет старую схему без потери записей", async () => {
    const directory = mkdtempSync(join(tmpdir(), "cleandrop-migration-"));
    const databasePath = join(directory, "orders.sqlite");
    let database = new DatabaseSync(databasePath);
    const snapshot = JSON.stringify({ quote: { totalKopecks: 78900 } });
    database.exec(
      "CREATE TABLE orders (id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL, status TEXT NOT NULL, snapshot TEXT NOT NULL, request_key TEXT)",
    );
    database
      .prepare("INSERT INTO orders(created_at,status,snapshot) VALUES(?,?,?)")
      .run(fixedNow.toISOString(), "new", snapshot);
    database.close();
    const app = await createApp({
      databasePath,
      clock: () => fixedNow,
      logger: false,
    });
    try {
      await app.listen(0, "127.0.0.1");
      const response = await fetch((await app.getUrl()) + "/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validOrder()),
      });
      assert.equal(response.status, 201);
      assert.equal((await readJson<IReceipt>(response)).number, "CD-000002");
      database = new DatabaseSync(databasePath, { readOnly: true });
      try {
        assert.equal(
          database.prepare("SELECT snapshot FROM orders WHERE id=1").get()!
            .snapshot,
          snapshot,
        );
        assert.equal(
          database.prepare("SELECT COUNT(*) AS count FROM orders").get()!.count,
          2,
        );
      } finally {
        database.close();
      }
    } finally {
      await app.close();
      rmSync(directory, { recursive: true, force: true });
    }
  });

  void it("закрывает SQLite и откатывает схему при неудачной миграции", () => {
    const directory = mkdtempSync(
      join(tmpdir(), "cleandrop-failed-migration-"),
    );
    const databasePath = join(directory, "orders.sqlite");
    const database = new DatabaseSync(databasePath);
    database.exec(
      "CREATE TABLE orders (id INTEGER PRIMARY KEY, created_at TEXT, status TEXT, snapshot TEXT, request_key TEXT)",
    );
    database.exec(
      "INSERT INTO orders VALUES(1,'now','new','{}','duplicate'),(2,'now','new','{}','duplicate')",
    );
    database.close();
    try {
      assert.throws(
        () => new OrdersRepository(databasePath),
        /UNIQUE constraint/,
      );
      const reopened = new DatabaseSync(databasePath);
      try {
        assert.equal(
          reopened
            .prepare("PRAGMA table_info(orders)")
            .all()
            .some((column) => column.name === "request_hash"),
          false,
        );
      } finally {
        reopened.close();
      }
      rmSync(databasePath);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
