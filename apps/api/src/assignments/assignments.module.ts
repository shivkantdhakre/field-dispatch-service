import { Module } from '@nestjs/common';
import { EventsModule } from '../events/events.module';
import { SchedulingModule } from '../scheduling/scheduling.module';
import { AssignmentsController } from './assignments.controller';
import { AssignmentsService } from './assignments.service';
import { BulkAssignmentsController } from './bulk-assignments.controller';

@Module({
  imports: [SchedulingModule, EventsModule],
  controllers: [AssignmentsController, BulkAssignmentsController],
  providers: [AssignmentsService],
  exports: [AssignmentsService],
})
export class AssignmentsModule {}
