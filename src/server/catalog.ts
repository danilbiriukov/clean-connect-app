import { readFileSync } from "node:fs";
import type { ICatalog } from "../shared/types/index.js";
import {
  isNonEmptyString,
  isIntegerInRange,
} from "../shared/utils/validation.js";

/** Ошибка конфигурации останавливает запуск, вместо расчётов по повреждённым тарифам. */
export function loadCatalog(path: string): ICatalog {
  const value: unknown = JSON.parse(readFileSync(path, "utf8"));
  return validateCatalog(value);
}

export function validateCatalog(value: unknown): ICatalog {
  const data = value as ICatalog;
  if (
    !data ||
    typeof data !== "object" ||
    !isNonEmptyString(data.version) ||
    data.currency !== "RUB" ||
    !isNonEmptyString(data.city) ||
    typeof data.demo !== "boolean"
  ) {
    fail("проверьте version, currency, city и demo.");
  }
  validateServices(data.services);
  validateOrderRules(data.delivery, data.limits);
  validatePickup(data.pickup);
  return data;
}

function validateServices(services: ICatalog["services"]): void {
  if (
    !Array.isArray(services) ||
    services.length < 1 ||
    services.length > 100
  ) {
    fail("нужны 1–100 услуг.");
  }
  const ids = new Set<string>();
  for (const service of services) {
    if (
      !service ||
      !isNonEmptyString(service.id) ||
      !/^[a-z][a-z0-9-]{0,39}$/.test(service.id) ||
      ids.has(service.id) ||
      !isNonEmptyString(service.name) ||
      !isNonEmptyString(service.description) ||
      !isNonEmptyString(service.category) ||
      !["shirt", "trousers", "dress", "suit", "coat", "duvet"].includes(
        service.icon,
      ) ||
      !isIntegerInRange(service.priceKopecks, 1, 100_000_000)
    ) {
      fail("проверьте поля услуги, уникальность id и цену в копейках.");
    }
    ids.add(service.id);
  }
}

function validateOrderRules(
  delivery: ICatalog["delivery"],
  limits: ICatalog["limits"],
): void {
  if (
    !delivery ||
    !isIntegerInRange(delivery.feeKopecks, 0, 100_000_000) ||
    !isIntegerInRange(delivery.freeFromKopecks, 1, 100_000_000)
  ) {
    fail("неверные правила доставки.");
  }
  if (
    !limits ||
    !isIntegerInRange(limits.maxQuantityPerService, 1, 100) ||
    !isIntegerInRange(limits.maxItems, 1, 1000)
  ) {
    fail("неверные ограничения количества.");
  }
}

function validatePickup(pickup: ICatalog["pickup"]): void {
  if (
    !pickup ||
    !isIntegerInRange(pickup.daysAhead, 1, 60) ||
    !isNonEmptyString(pickup.timeZone) ||
    !Array.isArray(pickup.slots) ||
    pickup.slots.length === 0 ||
    pickup.slots.length > 24
  ) {
    fail("неверные настройки забора.");
  }
  try {
    new Intl.DateTimeFormat("ru", { timeZone: pickup.timeZone }).format(0);
  } catch {
    fail("неизвестный часовой пояс.");
  }
  const slotIds = new Set<string>();
  for (const slot of pickup.slots) {
    if (
      !slot ||
      !isNonEmptyString(slot.id) ||
      !isNonEmptyString(slot.label) ||
      slotIds.has(slot.id)
    ) {
      fail("интервалы должны иметь уникальные id и подписи.");
    }
    slotIds.add(slot.id);
  }
}

function fail(message: string): never {
  throw new Error(`Ошибка каталога: ${message}`);
}
