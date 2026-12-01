import { Module } from '@nestjs/common';
import { JobEventService } from './job-event.service';

@Module({
  providers: [JobEventService],
  exports: [JobEventService],
})
export class EventsModule {}
