import type {
  IBasketItem,
  ICatalogResponse,
  IOrderInput,
  IQuote,
  IReceipt,
} from "../shared/types/index";
import { request } from "./utils/request";

export function getCatalog(signal: AbortSignal): Promise<ICatalogResponse> {
  return request("catalog", { signal });
}

export function getQuote(
  items: IBasketItem[],
  signal: AbortSignal,
): Promise<IQuote> {
  return request("quote", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items }),
    signal,
  });
}

export function createOrder(
  input: IOrderInput,
  requestKey: string,
  signal: AbortSignal,
): Promise<IReceipt> {
  return request("orders", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": requestKey,
    },
    body: JSON.stringify(input),
    signal,
  });
}
