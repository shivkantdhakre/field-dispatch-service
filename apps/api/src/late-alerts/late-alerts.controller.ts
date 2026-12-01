import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { SafeUser } from '../auth/types/authenticated-user';
import { DismissLateAlertDto } from './dto/dismiss-late-alert.dto';
import type {
  DismissLateAlertResponseDto,
  PaginatedLateAlertsResponseDto,
} from './dto/late-alert-response.dto';
import { ListLateAlertsQueryDto } from './dto/list-late-alerts-query.dto';
import { LateAlertsService } from './late-alerts.service';

@Controller('late-alerts')
@Roles(UserRole.DISPATCHER)
export class LateAlertsController {
  constructor(private readonly lateAlertsService: LateAlertsService) {}

  @Get()
  list(
    @Query() query: ListLateAlertsQueryDto,
  ): Promise<PaginatedLateAlertsResponseDto> {
    return this.lateAlertsService.list(query);
  }

  @HttpCode(HttpStatus.OK)
  @Post(':jobId/dismiss')
  dismiss(
    @Param('jobId', new ParseUUIDPipe()) jobId: string,
    @Body() dto: DismissLateAlertDto,
    @CurrentUser() actor: SafeUser,
  ): Promise<DismissLateAlertResponseDto> {
    return this.lateAlertsService.dismiss(jobId, dto, actor);
  }
}
