import { Module } from '@nestjs/common';
import { SchedulingModule } from '../scheduling/scheduling.module';
import { JobEventService } from './job-event.service';
import { JobEventsController } from './job-events.controller';

@Module({
  imports: [SchedulingModule],
  controllers: [JobEventsController],
  providers: [JobEventService],
  exports: [JobEventService],
})
export class EventsModule {}
