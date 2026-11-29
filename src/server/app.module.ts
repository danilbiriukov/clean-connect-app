import { Module } from "@nestjs/common";
import type { DynamicModule } from "@nestjs/common";
import type { IAppConfiguration } from "./types/index.js";
import { CATALOG, CLOCK } from "./configuration.js";
import { OrdersController } from "./orders.controller.js";
import { OrdersRepository } from "./orders.repository.js";
import { OrdersService } from "./orders.service.js";

@Module({})
export class AppModule {
  static register(configuration: IAppConfiguration): DynamicModule {
    return {
      module: AppModule,
      controllers: [OrdersController],
      providers: [
        { provide: CATALOG, useValue: configuration.catalog },
        { provide: CLOCK, useValue: configuration.clock },
        {
          provide: OrdersRepository,
          useFactory: () => new OrdersRepository(configuration.databasePath),
        },
        OrdersService,
      ],
    };
  }
}
