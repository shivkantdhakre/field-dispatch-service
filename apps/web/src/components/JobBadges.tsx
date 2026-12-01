import {
  AlertOctagon,
  ArrowDownCircle,
  ArrowUpCircle,
  CheckCircle2,
  CircleDashed,
  MinusCircle,
  Truck,
  UserCheck,
  Wrench,
} from 'lucide-react';
import type { JobPriority, JobStatus } from '@/lib/types';

const PRIORITY_STYLE: Record<
  JobPriority,
  { classes: string; Icon: typeof MinusCircle }
> = {
  LOW: {
    classes: 'border-[#CBD5E1] bg-[#F8FAFC] text-[#475569]',
    Icon: ArrowDownCircle,
  },
  NORMAL: {
    classes: 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]',
    Icon: MinusCircle,
  },
  HIGH: {
    classes: 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]',
    Icon: ArrowUpCircle,
  },
  URGENT: {
    classes: 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]',
    Icon: AlertOctagon,
  },
};

const STATUS_META: Record<
  JobStatus,
  { label: string; classes: string; Icon: typeof CircleDashed }
> = {
  UNASSIGNED: {
    label: 'Unassigned',
    classes: 'border-[#CBD5E1] bg-[#F1F5F9] text-[#334155]',
    Icon: CircleDashed,
  },
  ASSIGNED: {
    label: 'Assigned',
    classes: 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]',
    Icon: UserCheck,
  },
  EN_ROUTE: {
    label: 'En Route',
    classes: 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]',
    Icon: Truck,
  },
  ON_SITE: {
    label: 'On Site',
    classes: 'border-[#99F6E4] bg-[#F0FDFA] text-[#0F766E]',
    Icon: Wrench,
  },
  COMPLETED: {
    label: 'Completed',
    classes: 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]',
    Icon: CheckCircle2,
  },
};

export function PriorityBadge({ priority }: { priority: JobPriority }) {
  const { classes, Icon } = PRIORITY_STYLE[priority];
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-semibold tracking-wide uppercase ${classes}`}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      {priority}
    </span>
  );
}

export function StatusBadge({ status }: { status: JobStatus }) {
  const meta = STATUS_META[status];
  const Icon = meta.Icon;
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-semibold ${meta.classes}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {meta.label}
    </span>
  );
}

export function shortJobRef(id: string): string {
  return `#${id.slice(0, 8).toUpperCase()}`;
}
