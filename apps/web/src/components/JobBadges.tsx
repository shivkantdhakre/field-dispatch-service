import type { JobPriority, JobStatus } from '@/lib/types';

const PRIORITY_STYLES: Record<JobPriority, string> = {
  LOW: 'bg-slate-100 text-slate-700 border-slate-200',
  NORMAL: 'bg-sky-50 text-sky-700 border-sky-200',
  HIGH: 'bg-amber-50 text-amber-800 border-amber-200',
  URGENT: 'bg-rose-50 text-rose-800 border-rose-200',
};

const STATUS_STYLES: Record<JobStatus, string> = {
  UNASSIGNED: 'bg-slate-100 text-slate-700 border-slate-200',
  ASSIGNED: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  EN_ROUTE: 'bg-amber-50 text-amber-800 border-amber-200',
  ON_SITE: 'bg-cyan-50 text-cyan-800 border-cyan-200',
  COMPLETED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

const STATUS_LABELS: Record<JobStatus, string> = {
  UNASSIGNED: 'Unassigned',
  ASSIGNED: 'Assigned',
  EN_ROUTE: 'En Route',
  ON_SITE: 'On Site',
  COMPLETED: 'Completed',
};

export function PriorityBadge({ priority }: { priority: JobPriority }) {
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${PRIORITY_STYLES[priority]}`}
    >
      {priority}
    </span>
  );
}

export function StatusBadge({ status }: { status: JobStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[status]}`}
    >
      {STATUS_LABELS[status]}
    </span>
  );
}

export function shortJobRef(id: string): string {
  return `#${id.slice(0, 8).toUpperCase()}`;
}
