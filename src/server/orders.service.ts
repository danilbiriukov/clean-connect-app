import { InputError } from "../shared/utils/input-error.js";
import { record } from "../shared/utils/validation.js";
import { Inject, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type {
  ICatalog,
  ICatalogResponse,
  IQuote,
  IReceipt,
} from "../shared/types/index.js";
import {
  calculateQuote,
  parseOrderInput,
  pickupDates,
  validateOrder,
} from "../shared/rules.js";
import { CATALOG, CLOCK } from "./configuration.js";
import { OrdersRepository } from "./orders.repository.js";

@Injectable()
export class OrdersService {
  constructor(
    @Inject(CATALOG) private readonly catalog: ICatalog,
    @Inject(CLOCK) private readonly clock: () => Date,
    @Inject(OrdersRepository) private readonly repository: OrdersRepository,
  ) {}

  getCatalog(): ICatalogResponse {
    return {
      catalog: this.catalog,
      pickupDates: pickupDates(this.catalog, this.clock()),
    };
  }

  quote(body: unknown): IQuote {
    const value = record(body);
    if (Object.keys(value).some((key) => key !== "items")) {
      throw new InputError("Переданы неизвестные поля.", "request");
    }
    return calculateQuote(value.items, this.catalog);
  }

  create(body: unknown, requestKey: string = randomUUID()): IReceipt {
    if (
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
        requestKey,
      )
    ) {
      throw new InputError(
        "Ключ повторной отправки должен быть UUID.",
        "requestKey",
      );
    }
    const parsed = parseOrderInput(body);
    const existing = this.repository.findSaved(parsed, requestKey);
    if (existing) {
      return existing;
    }
    const now = this.clock();
    const input = validateOrder(parsed, this.catalog, now);
    const quote = calculateQuote(input.items, this.catalog);
    const slot = this.catalog.pickup.slots.find(
      (candidate) => candidate.id === input.pickup.slotId,
    );
    if (!slot) {
      throw new InputError("Выберите доступный интервал забора.", "slotId");
    }
    return this.repository.save(
      input,
      quote,
      {
        ...input.pickup,
        slotLabel: slot.label,
        timeZone: this.catalog.pickup.timeZone,
      },
      now,
      requestKey,
    );
  }
}
