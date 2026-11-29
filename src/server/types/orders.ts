import type {
  IOrderInput,
  IQuote,
  IReceiptPickup,
} from "../../shared/types/index.js";

export interface ISavedOrder {
  id: number | bigint;
  created_at: string;
  snapshot: string;
  request_hash: string;
}

export interface IOrderSnapshot extends IOrderInput {
  quote: IQuote;
  pickup: IReceiptPickup;
}
