import type { ICatalog } from "../../shared/types/index.js";

export interface IAppOptions {
  catalogPath?: string;
  databasePath?: string;
  clock?: () => Date;
  logger?: false;
}

export interface IAppConfiguration {
  catalog: ICatalog;
  databasePath: string;
  clock: () => Date;
}
