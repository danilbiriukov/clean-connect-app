import { InputError } from "../shared/utils/input-error";
import type {
  IPendingOrderRequest,
  IOrderFormValues,
  TOrderStep,
} from "./types/index";
import { useEffect, useRef, useState } from "react";
import type {
  IBasketItem,
  ICatalog,
  IOrderInput,
  IReceipt,
} from "../shared/types/index";
import {
  calculateQuote,
  parseOrderInput,
  validateOrder,
} from "../shared/rules";
import { createOrder, getQuote } from "./api";
import { orderError } from "./utils/errors";

const EMPTY_FORM: IOrderFormValues = {
  name: "",
  phone: "",
  address: "",
  date: "",
  slotId: "",
  note: "",
};

export function useOrder(catalog: ICatalog) {
  const [basket, setBasket] = useState<IBasketItem[]>([]);
  const [form, setForm] = useState<IOrderFormValues>(EMPTY_FORM);
  const [step, setStep] = useState<TOrderStep>("services");
  const [receipt, setReceipt] = useState<IReceipt | null>(null);
  const [error, setError] = useState<InputError | null>(null);
  const [busy, setBusy] = useState(false);
  const requestController = useRef<AbortController | null>(null);
  const pendingOrder = useRef<IPendingOrderRequest | null>(null);

  useEffect(() => () => requestController.current?.abort(), []);

  const count = basket.reduce((sum, item) => sum + item.quantity, 0);
  const quote = basket.length > 0 ? calculateQuote(basket, catalog) : null;

  function goTo(next: TOrderStep) {
    setStep(next);
    setError(null);
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function changeQuantity(serviceId: string, delta: number) {
    if (
      requestController.current ||
      !catalog.services.some((service) => service.id === serviceId)
    ) {
      return;
    }
    setError(null);
    setBasket((current) => {
      const quantity =
        (current.find((item) => item.serviceId === serviceId)?.quantity ?? 0) +
        delta;
      const total =
        current.reduce((sum, item) => sum + item.quantity, 0) + delta;
      if (
        quantity > catalog.limits.maxQuantityPerService ||
        total > catalog.limits.maxItems
      ) {
        return current;
      }
      if (quantity <= 0) {
        return current.filter((item) => item.serviceId !== serviceId);
      }
      const exists = current.some((item) => item.serviceId === serviceId);
      return exists
        ? current.map((item) =>
            item.serviceId === serviceId ? { serviceId, quantity } : item,
          )
        : [...current, { serviceId, quantity }];
    });
  }

  function changeField(field: keyof IOrderFormValues, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
    setError(null);
  }

  async function checkout() {
    if (!quote || requestController.current) {
      return;
    }
    const controller = new AbortController();
    requestController.current = controller;
    setBusy(true);
    setError(null);
    try {
      const result = await getQuote(basket, controller.signal);
      if (controller.signal.aborted) {
        return;
      }
      if (result.catalogVersion !== catalog.version) {
        throw new InputError(
          "Тарифы изменились. Обновите страницу.",
          "catalogVersion",
          409,
        );
      }
      goTo("checkout");
    } catch (error: unknown) {
      if (!controller.signal.aborted) {
        setError(orderError(error));
      }
    } finally {
      requestController.current = null;
      if (!controller.signal.aborted) {
        setBusy(false);
      }
    }
  }

  async function submit() {
    if (requestController.current) {
      return;
    }
    setError(null);
    let input: IOrderInput;
    try {
      const parsed = parseOrderInput({
        catalogVersion: catalog.version,
        items: basket,
        customer: { name: form.name, phone: form.phone, address: form.address },
        pickup: { date: form.date, slotId: form.slotId },
        note: form.note,
      });
      input =
        pendingOrder.current?.payload === JSON.stringify(parsed)
          ? parsed
          : validateOrder(parsed, catalog);
    } catch (error: unknown) {
      setError(orderError(error));
      return;
    }
    const payload = JSON.stringify(input);
    if (pendingOrder.current?.payload !== payload) {
      pendingOrder.current = { payload, key: crypto.randomUUID() };
    }
    const controller = new AbortController();
    requestController.current = controller;
    setBusy(true);
    try {
      const saved = await createOrder(
        input,
        pendingOrder.current.key,
        controller.signal,
      );
      if (!controller.signal.aborted) {
        pendingOrder.current = null;
        setReceipt(saved);
        goTo("done");
      }
    } catch (error: unknown) {
      if (!controller.signal.aborted) {
        setError(orderError(error));
      }
    } finally {
      requestController.current = null;
      if (!controller.signal.aborted) {
        setBusy(false);
      }
    }
  }

  return {
    basket,
    form,
    step,
    receipt,
    error,
    busy,
    count,
    quote,
    goTo,
    changeQuantity,
    changeField,
    checkout,
    submit,
  };
}
