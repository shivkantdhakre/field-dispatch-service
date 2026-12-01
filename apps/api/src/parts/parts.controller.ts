import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { SafeUser } from '../auth/types/authenticated-user';
import { CreatePartUsageDto } from './dto/create-part-usage.dto';
import { ListJobPartsQueryDto } from './dto/list-job-parts-query.dto';
import type {
  PaginatedPartUsagesResponseDto,
  PartUsageResponseDto,
} from './dto/part-usage-response.dto';
import { PartsService } from './parts.service';

@Controller('jobs/:jobId/parts')
export class PartsController {
  constructor(private readonly partsService: PartsService) {}

  @Roles(UserRole.TECHNICIAN)
  @Post()
  recordPart(
    @Param('jobId', new ParseUUIDPipe()) jobId: string,
    @Body() dto: CreatePartUsageDto,
    @CurrentUser() actor: SafeUser,
  ): Promise<PartUsageResponseDto> {
    return this.partsService.recordPart(jobId, dto, actor);
  }

  @Roles(UserRole.DISPATCHER, UserRole.TECHNICIAN)
  @Get()
  listParts(
    @Param('jobId', new ParseUUIDPipe()) jobId: string,
    @Query() query: ListJobPartsQueryDto,
    @CurrentUser() actor: SafeUser,
  ): Promise<PaginatedPartUsagesResponseDto> {
    return this.partsService.listParts(jobId, query, actor);
  }
}
