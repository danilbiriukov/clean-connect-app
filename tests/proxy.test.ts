import assert from "node:assert/strict";
import { it } from "node:test";
import { createServer } from "vite";
import { createApp } from "../src/server/app.js";
import type { IQuote } from "../src/shared/types/index.js";
import { fixedNow, validOrder } from "./fixtures.js";
import { readJson } from "./utils/json.js";

void it("оформляет запрос стоимости через настоящий прокси Vite с исходным Origin", async () => {
  const app = await createApp({
    databasePath: ":memory:",
    clock: () => fixedNow,
    logger: false,
  });
  let vite: Awaited<ReturnType<typeof createServer>> | undefined;
  try {
    await app.listen(0, "127.0.0.1");
    vite = await createServer({
      configFile: "vite.config.mts",
      logLevel: "silent",
      server: {
        port: 0,
        watch: null,
        hmr: false,
        proxy: { "/api": { target: await app.getUrl() } },
      },
    });
    await vite.listen();
    const address = vite.httpServer?.address();
    assert.ok(address && typeof address === "object");
    const origin = `http://127.0.0.1:${address.port}`;
    const response = await fetch(origin + "/api/quote", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: origin,
        "Sec-Fetch-Site": "same-origin",
      },
      body: JSON.stringify({ items: validOrder().items }),
    });
    assert.equal(response.status, 200);
    assert.equal((await readJson<IQuote>(response)).totalKopecks, 182900);
  } finally {
    await vite?.close();
    await app.close();
  }
});
