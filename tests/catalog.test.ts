import assert from "node:assert/strict";
import { test } from "node:test";
import { validateCatalog } from "../src/server/catalog.js";
import {
  invalidCatalogCases,
  maximumCatalog,
  minimumCatalog,
} from "./fixtures/catalog.js";

for (const [name, makeCatalog] of [
  ["принимает каталог на нижних границах", minimumCatalog],
  ["принимает каталог на верхних границах", maximumCatalog],
] as const) {
  void test(name, () => {
    const catalog = makeCatalog();

    const result = validateCatalog(catalog);

    assert.deepEqual(result, makeCatalog());
  });
}

for (const { name, change, message } of invalidCatalogCases) {
  void test(name, () => {
    const data = change(minimumCatalog());

    assert.throws(() => validateCatalog(data), {
      name: "Error",
      message: `Ошибка каталога: ${message}`,
    });
  });
}
