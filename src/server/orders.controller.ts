import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Post,
} from "@nestjs/common";
import type {
  ICatalogResponse,
  IQuote,
  IReceipt,
} from "../shared/types/index.js";
import { OrdersService } from "./orders.service.js";

@Controller()
export class OrdersController {
  constructor(@Inject(OrdersService) private readonly orders: OrdersService) {}

  @Get("health")
  health() {
    return { status: "ok", service: "cleandrop" };
  }

  @Get("catalog")
  catalog(): ICatalogResponse {
    return this.orders.getCatalog();
  }

  @Post("quote")
  @HttpCode(200)
  quote(@Body() body: unknown): IQuote {
    return this.orders.quote(body);
  }

  @Post("orders")
  create(
    @Body() body: unknown,
    @Headers("idempotency-key") requestKey?: string,
  ): IReceipt {
    return this.orders.create(body, requestKey);
  }
}
