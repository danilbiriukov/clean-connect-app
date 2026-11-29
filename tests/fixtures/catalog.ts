import type {
  ICatalog,
  IPickupSlot,
  IService,
} from "../../src/shared/types/index.js";
import type { ICatalogCase } from "../types/catalog.js";

export function minimumCatalog() {
  return {
    version: "demo",
    currency: "RUB",
    city: "Екатеринбург",
    demo: true,
    services: [
      {
        id: "coat",
        name: "Пальто",
        description: "Химчистка пальто",
        category: "Верхняя одежда",
        icon: "coat",
        priceKopecks: 1,
      },
    ] satisfies [IService],
    delivery: { feeKopecks: 0, freeFromKopecks: 1 },
    limits: { maxQuantityPerService: 1, maxItems: 1 },
    pickup: {
      daysAhead: 1,
      timeZone: "Asia/Yekaterinburg",
      slots: [{ id: "morning", label: "09:00–12:00" }] satisfies [IPickupSlot],
    },
  } satisfies ICatalog;
}

export function maximumCatalog(): ICatalog {
  const catalog = minimumCatalog();
  const [service] = catalog.services;
  return {
    ...catalog,
    services: Array.from({ length: 100 }, (_, index) => ({
      ...service,
      id: `coat-${index}`,
      priceKopecks: 100_000_000,
    })),
    delivery: { feeKopecks: 100_000_000, freeFromKopecks: 100_000_000 },
    limits: { maxQuantityPerService: 100, maxItems: 1000 },
    pickup: {
      ...catalog.pickup,
      daysAhead: 60,
      slots: Array.from({ length: 24 }, (_, index) => ({
        id: `slot-${index}`,
        label: `Интервал ${index + 1}`,
      })),
    },
  };
}

export const invalidCatalogCases: readonly ICatalogCase[] = [
  {
    name: "отклоняет каталог со значением null",
    change: () => null,
    message: "проверьте version, currency, city и demo.",
  },
  {
    name: "отклоняет валюту USD",
    change: (catalog) => ({ ...catalog, currency: "USD" }),
    message: "проверьте version, currency, city и demo.",
  },
  {
    name: "отклоняет пустой список услуг",
    change: (catalog) => ({ ...catalog, services: [] }),
    message: "нужны 1–100 услуг.",
  },
  {
    name: "отклоняет 101 услугу",
    change: (catalog) => ({
      ...catalog,
      services: Array.from({ length: 101 }, (_, index) => ({
        ...catalog.services[0],
        id: `coat-${index}`,
      })),
    }),
    message: "нужны 1–100 услуг.",
  },
  {
    name: "отклоняет цену 0 копеек",
    change: (catalog) => ({
      ...catalog,
      services: [{ ...catalog.services[0], priceKopecks: 0 }],
    }),
    message: "проверьте поля услуги, уникальность id и цену в копейках.",
  },
  {
    name: "отклоняет название услуги из пробелов",
    change: (catalog) => ({
      ...catalog,
      services: [{ ...catalog.services[0], name: "   " }],
    }),
    message: "проверьте поля услуги, уникальность id и цену в копейках.",
  },
  {
    name: "отклоняет две услуги с одинаковым id",
    change: (catalog) => ({
      ...catalog,
      services: [catalog.services[0], { ...catalog.services[0] }],
    }),
    message: "проверьте поля услуги, уникальность id и цену в копейках.",
  },
  {
    name: "отклоняет отрицательную плату за доставку",
    change: (catalog) => ({
      ...catalog,
      delivery: { ...catalog.delivery, feeKopecks: -1 },
    }),
    message: "неверные правила доставки.",
  },
  {
    name: "отклоняет лимит корзины в 1001 позицию",
    change: (catalog) => ({
      ...catalog,
      limits: { ...catalog.limits, maxItems: 1001 },
    }),
    message: "неверные ограничения количества.",
  },
  {
    name: "отклоняет горизонт забора в 61 день",
    change: (catalog) => ({
      ...catalog,
      pickup: { ...catalog.pickup, daysAhead: 61 },
    }),
    message: "неверные настройки забора.",
  },
  {
    name: "отклоняет неизвестный часовой пояс",
    change: (catalog) => ({
      ...catalog,
      pickup: { ...catalog.pickup, timeZone: "Mars/Olympus" },
    }),
    message: "неизвестный часовой пояс.",
  },
  {
    name: "отклоняет пустой список интервалов",
    change: (catalog) => ({
      ...catalog,
      pickup: { ...catalog.pickup, slots: [] },
    }),
    message: "неверные настройки забора.",
  },
  {
    name: "отклоняет два интервала с одинаковым id",
    change: (catalog) => ({
      ...catalog,
      pickup: {
        ...catalog.pickup,
        slots: [catalog.pickup.slots[0], { ...catalog.pickup.slots[0] }],
      },
    }),
    message: "интервалы должны иметь уникальные id и подписи.",
  },
];
