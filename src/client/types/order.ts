export type TOrderStep = "services" | "checkout" | "done";

export interface IOrderFormValues {
  name: string;
  phone: string;
  address: string;
  date: string;
  slotId: string;
  note: string;
}

export interface IPendingOrderRequest {
  payload: string;
  key: string;
}
