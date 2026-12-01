import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { JobEventType, JobStatus, Prisma, UserRole } from '@prisma/client';
import type { SafeUser } from '../auth/types/authenticated-user';
import { JobEventService } from '../events/job-event.service';
import {
  assertJobReadableByActor,
  assertTechnicianActivelyAssigned,
} from '../jobs/job-access.helper';
import { PrismaService } from '../prisma/prisma.service';
import {
  JOB_MUTATION_TX_OPTIONS,
  SchedulingService,
} from '../scheduling/scheduling.service';
import type { CreatePartUsageDto } from './dto/create-part-usage.dto';
import type { ListJobPartsQueryDto } from './dto/list-job-parts-query.dto';
import type {
  PaginatedPartUsagesResponseDto,
  PartUsageResponseDto,
} from './dto/part-usage-response.dto';

const DECIMAL_10_2_SYNTAX_PATTERN = /^\d{1,10}(?:\.\d{1,2})?$/;
const MAX_PART_QUANTITY = new Prisma.Decimal('99999999.99');

@Injectable()
export class PartsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly schedulingService: SchedulingService,
    private readonly jobEventService: JobEventService,
  ) {}

  async recordPart(
    jobId: string,
    dto: CreatePartUsageDto,
    actor: SafeUser,
  ): Promise<PartUsageResponseDto> {
    if (actor.role !== UserRole.TECHNICIAN) {
      throw new ForbiddenException(
        'Only technicians can record parts used on a job',
      );
    }

    const { decimal: quantityDecimal, canonical: canonicalQuantity } =
      this.parsePositiveQuantityOrThrow(dto.quantity);

    return this.prisma.$transaction(async (tx) => {
      await this.schedulingService.lockJobRowsForUpdate(tx, [jobId]);

      const job = await tx.job.findUnique({
        where: { id: jobId },
        select: {
          id: true,
          status: true,
          archivedAt: true,
        },
      });

      if (!job) {
        throw new NotFoundException('Job not found');
      }

      await assertTechnicianActivelyAssigned(tx, job.id, actor.id);

      if (job.archivedAt !== null) {
        throw new ConflictException(
          'Archived jobs cannot have parts recorded',
        );
      }

      if (job.status === JobStatus.COMPLETED) {
        throw new ConflictException(
          'Completed jobs cannot have parts recorded',
        );
      }

      if (job.status === JobStatus.UNASSIGNED) {
        throw new ConflictException(
          'Unassigned jobs cannot have parts recorded',
        );
      }

      const createdAt =
        await this.schedulingService.getTransactionTimestamp(tx);

      const createdPart = await tx.partUsage.create({
        data: {
          jobId: job.id,
          partName: dto.partName,
          quantity: quantityDecimal,
          recordedById: actor.id,
          createdAt,
        },
        include: {
          recordedBy: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      });

      await this.jobEventService.recordEvent(tx, {
        jobId: job.id,
        actorId: actor.id,
        eventType: JobEventType.PART_RECORDED,
        metadata: {
          partUsageId: createdPart.id,
          partName: createdPart.partName,
          quantity: canonicalQuantity,
        },
      });

      return this.mapPartUsageToDto(createdPart);
    }, JOB_MUTATION_TX_OPTIONS);
  }

  async listParts(
    jobId: string,
    query: ListJobPartsQueryDto,
    actor: SafeUser,
  ): Promise<PaginatedPartUsagesResponseDto> {
    await assertJobReadableByActor(this.prisma, jobId, actor);

    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 50;
    const skip = (page - 1) * pageSize;

    const [parts, total] = await Promise.all([
      this.prisma.partUsage.findMany({
        where: { jobId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: pageSize,
        include: {
          recordedBy: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      }),
      this.prisma.partUsage.count({ where: { jobId } }),
    ]);

    return {
      data: parts.map((part) => this.mapPartUsageToDto(part)),
      meta: {
        page,
        pageSize,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
      },
    };
  }

  private parsePositiveQuantityOrThrow(raw: string): {
    decimal: Prisma.Decimal;
    canonical: string;
  } {
    const trimmed = raw.trim();
    if (!DECIMAL_10_2_SYNTAX_PATTERN.test(trimmed)) {
      throw new BadRequestException(
        'quantity must be a positive decimal number with at most 2 fractional digits (max 99999999.99)',
      );
    }

    let parsed: Prisma.Decimal;
    try {
      parsed = new Prisma.Decimal(trimmed);
    } catch {
      throw new BadRequestException('quantity is not a valid decimal number');
    }

    if (!parsed.isFinite() || parsed.lte(0)) {
      throw new BadRequestException('quantity must be greater than 0');
    }

    if (parsed.gt(MAX_PART_QUANTITY)) {
      throw new BadRequestException(
        'quantity exceeds maximum supported DECIMAL(10,2) value (99999999.99)',
      );
    }

    return {
      decimal: parsed,
      canonical: parsed.toFixed(2),
    };
  }

  private mapPartUsageToDto(part: {
    id: string;
    jobId: string;
    partName: string;
    quantity: Prisma.Decimal;
    createdAt: Date;
    recordedBy: { id: string; name: string };
  }): PartUsageResponseDto {
    return {
      id: part.id,
      jobId: part.jobId,
      partName: part.partName,
      quantity: part.quantity.toFixed(2),
      createdAt: part.createdAt.toISOString(),
      recordedBy: {
        id: part.recordedBy.id,
        name: part.recordedBy.name,
      },
    };
  }
}
