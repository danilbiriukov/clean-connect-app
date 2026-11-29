import type { IAppOptions, IAppConfiguration } from "./types/index.js";
import { resolve } from "node:path";

import { loadCatalog } from "./catalog.js";

export const CATALOG = Symbol("CATALOG");
export const CLOCK = Symbol("CLOCK");

export function loadConfiguration(options: IAppOptions): IAppConfiguration {
  return {
    catalog: loadCatalog(options.catalogPath ?? resolve("data/catalog.json")),
    databasePath: options.databasePath ?? resolve("var/cleandrop.sqlite"),
    clock: options.clock ?? (() => new Date()),
  };
}
