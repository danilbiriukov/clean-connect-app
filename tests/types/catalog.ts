import type { minimumCatalog } from "../fixtures/catalog.js";

export interface ICatalogCase {
  name: string;
  change: (catalog: ReturnType<typeof minimumCatalog>) => unknown;
  message: string;
}
