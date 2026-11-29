import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { createApp } from "../src/server/app.js";
import type { IReceipt } from "../src/shared/types/index.js";
import { fixedNow, validOrder } from "./fixtures.js";
import { httpStatus } from "./utils/http-status.js";
import { readJson } from "./utils/json.js";

void describe("Защита локального HTTP-сервера", () => {
  let app: NestExpressApplication;
  let url: string;

  before(async () => {
    app = await createApp({
      databasePath: ":memory:",
      clock: () => fixedNow,
      logger: false,
    });
    await app.listen(0, "127.0.0.1");
    url = await app.getUrl();
  });
  after(async () => {
    await app?.close();
  });

  void it("отклоняет чужой Host до разбора тела и записи заявки", async () => {
    assert.equal(
      await httpStatus(url + "/api/catalog", {
        Host: "rebind.attacker.example",
      }),
      403,
    );
    assert.equal(
      await httpStatus(
        url + "/api/orders",
        {
          Host: "rebind.attacker.example",
          Origin: "http://rebind.attacker.example",
          "Content-Type": "application/json",
          "X-Forwarded-Host": new URL(url).host,
        },
        JSON.stringify(validOrder()),
      ),
      403,
    );
    assert.equal(
      await httpStatus(
        url + "/api/orders",
        {
          Host: "rebind.attacker.example",
          "Content-Type": "application/json",
        },
        "{".repeat(20_000),
      ),
      403,
    );
  });

  void it("проверяет локальный адрес и диапазон порта", async () => {
    for (const host of [
      "localhost.attacker.example",
      "localhost:0",
      "localhost:65536",
      "localhost:999999",
      "127.0.0.1.attacker.example",
    ]) {
      assert.equal(
        await httpStatus(url + "/api/health", { Host: host }),
        403,
        host,
      );
    }
    for (const host of [
      new URL(url).host,
      "localhost:5173",
      "LOCALHOST:80",
      "127.0.0.1",
    ]) {
      assert.equal(
        await httpStatus(url + "/api/health", { Host: host }),
        200,
        host,
      );
    }
  });

  void it("отклоняет чужой Origin и непрозрачный источник", async () => {
    for (const origin of [
      "http://attacker.example",
      "null",
      "http://localhost:5173",
      url + ".attacker.example",
    ]) {
      const response = await fetch(url + "/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: origin },
        body: JSON.stringify(validOrder()),
      });
      assert.equal(response.status, 403, origin);
    }
  });

  void it("сохраняет запросы через локальный прокси с исходным Host", async () => {
    assert.equal(
      await httpStatus(
        url + "/api/quote",
        {
          Host: "127.0.0.1:5173",
          Origin: "http://127.0.0.1:5173",
          "Content-Type": "application/json; charset=utf-8",
        },
        JSON.stringify({ items: validOrder().items }),
      ),
      200,
    );
  });

  void it("отклоняет браузерный запрос с чужого сайта", async () => {
    const response = await fetch(url + "/api/catalog", {
      headers: { "Sec-Fetch-Site": "cross-site" },
    });
    assert.equal(response.status, 403);
  });

  void it("принимает только JSON для POST", async () => {
    for (const contentType of [
      "text/plain",
      "application/x-www-form-urlencoded",
      "multipart/form-data; boundary=test",
    ]) {
      const response = await fetch(url + "/api/orders", {
        method: "POST",
        headers: { "Content-Type": contentType },
        body: JSON.stringify(validOrder()),
      });
      assert.equal(response.status, 415, contentType);
    }
  });

  void it("ограничивает размер тела и отклоняет сжатые запросы", async () => {
    const large = await fetch(url + "/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ note: "a".repeat(17_000) }),
    });
    assert.equal(large.status, 413);
    const compressed = await fetch(url + "/api/orders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Content-Encoding": "gzip",
      },
      body: JSON.stringify(validOrder()),
    });
    assert.equal(compressed.status, 415);
    assert.equal((await fetch(url + "/api/health")).status, 200);
  });

  void it("отклоняет свойства прототипа и подмену стоимости", async () => {
    for (const body of [
      '{"items":[{"serviceId":"shirt","quantity":1}],"__proto__":{"polluted":true}}',
      '{"items":[{"serviceId":"shirt","quantity":1,"priceKopecks":1}]}',
      '{"items":[{"serviceId":"shirt","quantity":1}],"constructor":{"prototype":{"polluted":true}}}',
    ]) {
      const response = await fetch(url + "/api/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
      });
      assert.equal(response.status, 400);
    }
    assert.equal(Reflect.get(Object.prototype, "polluted"), undefined);
  });

  void it("задаёт политику содержимого, встраивания и кеширования", async () => {
    const response = await fetch(url + "/api/health");
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.equal(response.headers.get("x-frame-options"), "DENY");
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(response.headers.get("referrer-policy"), "no-referrer");
    assert.equal(response.headers.get("x-powered-by"), null);
    assert.match(
      response.headers.get("content-security-policy") ?? "",
      /frame-ancestors 'none'/,
    );
    assert.doesNotMatch(
      response.headers.get("content-security-policy") ?? "",
      /unsafe-inline|unsafe-eval/,
    );
  });

  void it("после отклонённых запросов создаёт первую заявку и скрывает контакты в ответе", async () => {
    const input = validOrder();
    input.customer.name = "Я".repeat(80);
    input.customer.address = "Я".repeat(240);
    input.note = "Я".repeat(500);
    const response = await fetch(url + "/api/orders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: url,
        "Sec-Fetch-Site": "same-origin",
      },
      body: JSON.stringify(input),
    });
    assert.equal(response.status, 201);
    const receipt = await readJson<IReceipt>(response);
    assert.equal(receipt.number, "CD-000001");
    assert.equal("customer" in receipt, false);
    assert.equal("note" in receipt, false);
  });
});
