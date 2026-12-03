import {
  AlertTriangle,
  ArrowUp,
  CheckCircle2,
  CircleDashed,
  Clock,
  Minus,
  Navigation,
  UserCheck,
  Wrench,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { JobPriority, JobStatus } from '@/lib/types';
import { cn } from '@/lib/utils';

const PRIORITY_STYLES: Record<
  JobPriority,
  { label: string; badge: string; icon: typeof Minus }
> = {
  LOW: {
    label: 'Low',
    badge: 'border-[#DCE6F5] bg-[#F5F8FD] text-[#475569]',
    icon: Minus,
  },
  NORMAL: {
    label: 'Normal',
    badge: 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]',
    icon: Clock,
  },
  HIGH: {
    label: 'High',
    badge: 'border-[#FDE047] bg-[#FEF9C3] text-[#854D0E]',
    icon: ArrowUp,
  },
  URGENT: {
    label: 'Urgent',
    badge: 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]',
    icon: AlertTriangle,
  },
};

const STATUS_STYLES: Record<
  JobStatus,
  { label: string; badge: string; dot: string; icon: typeof CircleDashed }
> = {
  UNASSIGNED: {
    label: 'Unassigned',
    badge: 'border-[#DCE6F5] bg-[#F5F8FD] text-[#334155]',
    dot: 'bg-[#64748B]',
    icon: CircleDashed,
  },
  ASSIGNED: {
    label: 'Assigned',
    badge: 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]',
    dot: 'bg-[#1D4ED8]',
    icon: UserCheck,
  },
  EN_ROUTE: {
    label: 'En Route',
    badge: 'border-[#FDE047] bg-[#FEF9C3] text-[#854D0E]',
    dot: 'bg-[#CA8A04]',
    icon: Navigation,
  },
  ON_SITE: {
    label: 'On Site',
    badge: 'border-[#BAE6FD] bg-[#E0F2FE] text-[#0369A1]',
    dot: 'bg-[#0284C7]',
    icon: Wrench,
  },
  COMPLETED: {
    label: 'Completed',
    badge: 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]',
    dot: 'bg-[#15803D]',
    icon: CheckCircle2,
  },
};

export function PriorityBadge({ priority }: { priority: JobPriority }) {
  const cfg = PRIORITY_STYLES[priority];
  const Icon = cfg.icon;
  return (
    <Badge
      className={cn(
        'text-[11px] font-bold tracking-wide uppercase',
        cfg.badge,
      )}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{cfg.label}</span>
    </Badge>
  );
}

export function StatusBadge({ status }: { status: JobStatus }) {
  const cfg = STATUS_STYLES[status];
  const Icon = cfg.icon;
  return (
    <Badge className={cn('text-xs font-semibold', cfg.badge)}>
      <span
        aria-hidden="true"
        className={cn('h-1.5 w-1.5 rounded-full', cfg.dot)}
      />
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{cfg.label}</span>
    </Badge>
  );
}

export function shortJobRef(id: string): string {
  return `#${id.slice(0, 8).toUpperCase()}`;
}
