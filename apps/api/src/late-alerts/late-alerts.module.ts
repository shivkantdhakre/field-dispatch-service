import { Module } from '@nestjs/common';
import { SchedulingModule } from '../scheduling/scheduling.module';
import { LateAlertsController } from './late-alerts.controller';
import { LateAlertsService } from './late-alerts.service';

@Module({
  imports: [SchedulingModule],
  controllers: [LateAlertsController],
  providers: [LateAlertsService],
  exports: [LateAlertsService],
})
export class LateAlertsModule {}
