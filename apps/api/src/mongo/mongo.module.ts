import { Global, Module } from '@nestjs/common';
import { MongoService } from './mongo.service';
import { CompletedDeliveriesService } from './completed-deliveries.service';

@Global()
@Module({
  providers: [MongoService, CompletedDeliveriesService],
  exports: [MongoService, CompletedDeliveriesService],
})
export class MongoModule {}

