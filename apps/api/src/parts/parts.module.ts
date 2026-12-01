import { Module } from '@nestjs/common';
import { EventsModule } from '../events/events.module';
import { SchedulingModule } from '../scheduling/scheduling.module';
import { PartsController } from './parts.controller';
import { PartsService } from './parts.service';

@Module({
  imports: [SchedulingModule, EventsModule],
  controllers: [PartsController],
  providers: [PartsService],
  exports: [PartsService],
})
export class PartsModule {}
